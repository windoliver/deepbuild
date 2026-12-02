use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::{Server, VISIBILITY_LEAK};
use crate::copy::Array;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Scope {
    All,
    Owner,
    Team,
    Spatial,
}

impl Scope {
    pub fn named(word: &str) -> Option<Scope> {
        match word {
            "all" => Some(Scope::All),
            "owner" => Some(Scope::Owner),
            "team" => Some(Scope::Team),
            "spatial" => Some(Scope::Spatial),
            _ => None,
        }
    }
}

pub struct Masks {
    scoped: Vec<(String, Scope)>,
    radius: f64,
    arrays: Vec<Array>,
}

pub struct Eye<'a> {
    masks: &'a Masks,
    player: u8,
    owned: BTreeMap<&'a str, Vec<[f64; 3]>>,
}

fn item_of(path: &str) -> &str {
    path.split_once('.').map_or(path, |(item, _)| item)
}

fn element(a: &Array, i: usize) -> Option<&[f64]> {
    a.values.get(a.width * i..a.width * (i + 1))
}

impl Masks {
    pub fn new(cfg: &Server, arrays: Vec<Array>) -> Masks {
        Masks {
            scoped: cfg.visibility.clone(),
            radius: cfg.radius,
            arrays,
        }
    }

    pub fn hides_any(&self) -> bool {
        self.scoped.iter().any(|(_, s)| *s != Scope::All)
    }

    fn scope(&self, path: &str) -> Scope {
        self.scoped
            .iter()
            .find(|(p, _)| p == path)
            .map_or(Scope::All, |(_, s)| *s)
    }

    fn array(&self, item: &str, name: &str) -> Option<&Array> {
        self.arrays
            .iter()
            .find(|a| a.path.split_once('.') == Some((item, name)))
    }

    fn int(&self, item: &str, name: &str, i: usize) -> Option<i64> {
        let a = self.array(item, name).filter(|a| a.width == 1)?;
        a.values.get(i).map(|v| *v as i64)
    }

    fn pos(&self, item: &str, i: usize) -> Option<[f64; 3]> {
        let a = self.array(item, "pos").filter(|a| a.width == 3)?;
        element(a, i)?.try_into().ok()
    }

    pub fn eye(&self, player: u8) -> Eye<'_> {
        let mut owned = BTreeMap::new();
        for (path, _) in self.scoped.iter().filter(|(_, s)| *s == Scope::Spatial) {
            let item = item_of(path);
            let count = self.array(item, "owner").map_or(0, |a| a.values.len());
            let mine = (0..count)
                .filter(|j| self.int(item, "owner", *j) == Some(i64::from(player)))
                .filter_map(|j| self.pos(item, j))
                .collect();
            owned.insert(item, mine);
        }
        Eye {
            masks: self,
            player,
            owned,
        }
    }

    pub fn body(&self, eye: Option<&Eye>) -> Vec<u8> {
        let mut out = (self.arrays.len() as u16).to_le_bytes().to_vec();
        for a in &self.arrays {
            out.extend((a.path.len() as u16).to_le_bytes());
            out.extend(a.path.as_bytes());
            out.push(a.width as u8);
            let sent: Vec<usize> = (0..a.values.len() / a.width.max(1))
                .filter(|i| eye.is_none_or(|e| e.sees(&a.path, *i)))
                .collect();
            out.extend((sent.len() as u32).to_le_bytes());
            for i in sent {
                out.extend((i as u32).to_le_bytes());
                for v in element(a, i).into_iter().flatten() {
                    out.extend(v.to_le_bytes());
                }
            }
        }
        out
    }
}

impl Eye<'_> {
    pub fn sees(&self, path: &str, i: usize) -> bool {
        let m = self.masks;
        let scope = m.scope(path);
        let item = item_of(path);
        if scope == Scope::All || m.int(item, "owner", i) == Some(i64::from(self.player)) {
            return true;
        }
        match scope {
            Scope::All | Scope::Owner => false,
            Scope::Team => {
                let mine = usize::from(self.player)
                    .checked_sub(1)
                    .and_then(|j| m.int(item, "player_team", j));
                mine.is_some() && m.int(item, "team", i) == mine
            }
            Scope::Spatial => {
                let here = m.pos(item, i);
                let near = |t: &[f64; 3], h: &[f64; 3]| {
                    let d: f64 = (0..3).map(|k| (t[k] - h[k]).powi(2)).sum();
                    d.sqrt() < m.radius
                };
                here.is_some_and(|h| {
                    self.owned
                        .get(item)
                        .is_some_and(|o| o.iter().any(|t| near(t, &h)))
                })
            }
        }
    }
}

pub fn frame(step: i64, players: &[u8], body: &[u8]) -> Vec<u8> {
    let mut out = step.to_le_bytes().to_vec();
    out.push(players.len() as u8);
    out.extend(players);
    out.extend(body);
    out
}

pub fn body(frame: &[u8]) -> &[u8] {
    let n = frame.get(8).map_or(0, |n| usize::from(*n));
    frame.get(9 + n..).unwrap_or_default()
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let (a, rest) = self.0.split_at_checked(n)?;
        self.0 = rest;
        Some(a)
    }

    fn u16(&mut self) -> Option<usize> {
        Some(usize::from(u16::from_le_bytes(
            self.take(2)?.try_into().ok()?,
        )))
    }

    fn u32(&mut self) -> Option<usize> {
        usize::try_from(u32::from_le_bytes(self.take(4)?.try_into().ok()?)).ok()
    }
}

pub fn sent(frame: &[u8]) -> Option<Vec<(String, Vec<usize>)>> {
    let header = 9 + usize::from(*frame.get(8)?);
    if frame.len() < header {
        return None;
    }
    let mut r = Reader(body(frame));
    let mut out = Vec::new();
    for _ in 0..r.u16()? {
        let len = r.u16()?;
        let path = String::from_utf8(r.take(len)?.to_vec()).ok()?;
        let width = usize::from(r.take(1)?[0]);
        let mut indices = Vec::new();
        for _ in 0..r.u32()? {
            indices.push(r.u32()?);
            r.take(8 * width)?;
        }
        out.push((path, indices));
    }
    r.0.is_empty().then_some(out)
}

pub fn leaks(eye: &Eye, frame: &[u8]) -> Vec<Value> {
    let leak = |path: Value, index: Value| json!({"code": VISIBILITY_LEAK, "player": eye.player, "array_path": path, "index": index});
    let Some(sent) = sent(frame) else {
        return vec![leak(Value::Null, Value::Null)];
    };
    sent.iter()
        .flat_map(|(path, indices)| {
            indices
                .iter()
                .filter(|i| !eye.sees(path, **i))
                .map(move |i| leak(json!(path), json!(i)))
        })
        .collect()
}
