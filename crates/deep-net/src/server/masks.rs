use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::delta::{Decoder, State};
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

pub fn leaks(eye: &Eye, frame: &[u8]) -> Vec<Value> {
    let leak = |path: Value, index: Value| json!({"code": VISIBILITY_LEAK, "player": eye.player, "array_path": path, "index": index});
    let Some(sent) = super::delta::sent(frame) else {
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

pub fn captured(cfg: &Server, player: u8, frames: &[Vec<u8>]) -> Vec<Value> {
    let mut decoder = Decoder::new(cfg.delta_window);
    let mut found = Vec::new();
    for frame in frames {
        decoder.take(frame);
        let arrays = decoder.state().map(arrays_of).unwrap_or_default();
        let masks = Masks::new(cfg, arrays);
        found.extend(leaks(&masks.eye(player), frame));
    }
    found
}

fn arrays_of(state: &State) -> Vec<Array> {
    let mut out: Vec<Array> = Vec::new();
    for (path, i, values) in state.elements() {
        let at = match out.iter().position(|a| a.path == path) {
            Some(at) => at,
            None => {
                out.push(Array {
                    path,
                    width: values.len(),
                    values: Vec::new(),
                });
                out.len() - 1
            }
        };
        let a = &mut out[at];
        let end = (i + 1) * a.width;
        if a.values.len() < end {
            a.values.resize(end, 0.0);
        }
        a.values[i * a.width..end].copy_from_slice(&values);
    }
    out
}
