use std::collections::BTreeMap;

use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::{Program, State};
use serde_json::{Map, Value};

use super::placed::Placed;
use crate::gltf::planted;
use crate::gltf::skinned::{Play, Skeleton};

pub const SHAPES: [&str; 9] = ["A", "B", "C", "D", "E", "F", "G", "H", "X"];
const FADE_MS: f64 = 60.0;

pub struct Stack {
    pub weights: Vec<Vec<f64>>,
    pub visemes: BTreeMap<String, f64>,
}

type Goals = BTreeMap<String, BTreeMap<String, f64>>;

pub struct Face {
    goals: Goals,
    pub mouth: Vec<String>,
    fade: i64,
}

fn names_in(skeleton: &Skeleton, name: &str) -> bool {
    skeleton
        .skinned
        .iter()
        .any(|n| n.names.iter().any(|t| t == name))
}

pub fn face(skeleton: &Skeleton, item: &str, params: &Value) -> Result<Option<Face>, String> {
    let Some(v) = params.get("visemes") else {
        return Ok(None);
    };
    let at = format!("out_of_range: items/{item}/params/visemes");
    let map = v
        .get("map")
        .and_then(Value::as_object)
        .ok_or(format!("{at}/map"))?;
    let mut goals = Goals::new();
    let mut mouth: Vec<String> = Vec::new();
    for (shape, to) in map {
        if !SHAPES.contains(&shape.as_str()) {
            return Err(format!("{at}/map/{shape}"));
        }
        let mixed: BTreeMap<String, f64> = match to {
            Value::String(t) => BTreeMap::from([(t.clone(), 1.0)]),
            Value::Object(o) => (o.iter())
                .map(|(t, w)| {
                    Ok((
                        t.clone(),
                        w.as_f64().ok_or(format!("{at}/map/{shape}/{t}"))?,
                    ))
                })
                .collect::<Result<_, String>>()?,
            _ => return Err(format!("{at}/map/{shape}")),
        };
        for t in mixed.keys() {
            if !names_in(skeleton, t) {
                return Err(format!("ref_unresolved: {t}"));
            }
            if !mouth.contains(t) {
                mouth.push(t.clone());
            }
        }
        goals.insert(shape.clone(), mixed);
    }
    let fade_ms = match v.get("fade") {
        None => FADE_MS,
        Some(f) => f
            .as_f64()
            .filter(|f| *f > 0.0)
            .ok_or(format!("{at}/fade"))?,
    };
    let fade = fade_ms * deep_canvas::grammar::FLICKS_PER_SECOND as f64 / 1e3;
    Ok(Some(Face {
        goals,
        mouth,
        fade: fade as i64,
    }))
}

impl Face {
    fn goal(&self, shape: &str, target: &str) -> f64 {
        (self.goals.get(shape))
            .filter(|_| shape != "X")
            .and_then(|g| g.get(target))
            .copied()
            .unwrap_or(0.0)
    }

    pub fn parts(&self, rows: &[(i64, String)], t: i64) -> BTreeMap<String, f64> {
        let mut out: BTreeMap<String, f64> = self.mouth.iter().map(|m| (m.clone(), 0.0)).collect();
        let mut from: BTreeMap<String, f64> = out.clone();
        for (k, (at, shape)) in rows.iter().enumerate().filter(|(_, (at, _))| *at <= t) {
            let end = rows.get(k + 1).map_or(t, |(next, _)| (*next).min(t));
            let s = match self.fade > 0 {
                true => ((end - at) as f64 / self.fade as f64).min(1.0),
                false => 1.0,
            };
            let held = planted("viseme_others_held");
            for m in &self.mouth {
                let start = from[m];
                let goal = match self.goal(shape, m) {
                    g if held && g == 0.0 => start,
                    g => g,
                };
                let v = start + (goal - start) * s;
                out.insert(m.clone(), v);
            }
            from.clone_from(&out);
        }
        out
    }
}

pub fn occurrences(doc: &Map<String, Value>, item: &str) -> Vec<(i64, String)> {
    let list = doc
        .get("occurrences")
        .and_then(|o| o.get(format!("{item}.visemes")))
        .and_then(Value::as_array);
    let mut rows: Vec<(i64, String)> = (list.into_iter().flatten())
        .filter(|r| r.get("kind").is_none_or(|k| k == "viseme"))
        .filter_map(|r| {
            Some((
                r.get("t")?.as_f64()? as i64,
                r.get("shape")?.as_str()?.to_string(),
            ))
        })
        .collect();
    rows.sort_by_key(|(t, _)| *t);
    rows
}

pub fn muted(placed: &Placed, mouth: &[String]) -> impl Fn(&str) -> bool {
    let kept = [placed.only.clone(), placed.mask.clone()];
    let (except, mouth) = (placed.except.clone(), mouth.to_vec());
    let whole = !planted("except_mouth_ignored");
    move |t: &str| {
        let named = |list: &[String]| {
            (list.iter()).any(|n| n == t || (whole && n == "mouth" && mouth.iter().any(|m| m == t)))
        };
        kept.iter().flatten().any(|names| !named(names)) || named(&except)
    }
}

pub fn morph_name(skeleton: &Skeleton, name: &str) -> bool {
    let morphs = skeleton.skinned.iter().any(|n| !n.names.is_empty());
    (name == "mouth" && morphs) || names_in(skeleton, name)
}

fn clip_weights(
    skeleton: &Skeleton,
    plays: &[(&Placed, &Play)],
    (mouth, authored): (&[String], Option<&Map<String, Value>>),
) -> Vec<Vec<f64>> {
    let given = |name: &str| authored.and_then(|a| a.get(name)?.as_f64());
    let mut out: Vec<Vec<f64>> = (skeleton.skinned.iter())
        .map(|n| {
            (n.names.iter().zip(&n.rest_weights))
                .map(|(name, w)| given(name).unwrap_or(*w))
                .collect()
        })
        .collect();
    let mut unmixed: Option<Vec<Vec<f64>>> = None;
    for (placed, play) in plays {
        let off = muted(placed, mouth);
        if play.mix && unmixed.is_none() {
            unmixed = Some(out.clone());
        }
        let (clips, nodes) = match &play.from {
            Some(b) => (&b.skeleton.clips, Some(&b.nodes)),
            None => (&skeleton.clips, None),
        };
        let Some(clip) = clips.get(play.clip) else {
            continue;
        };
        for c in &clip.weights {
            let node = match nodes {
                Some(map) => map.get(c.node).copied().flatten(),
                None => Some(c.node),
            };
            let Some(node) = node else {
                continue;
            };
            let sampler = &clip.samplers[c.sampler];
            let Some(v) = sampler.sample(play.seconds, false) else {
                continue;
            };
            let first = sampler.first().unwrap_or_else(|| v.clone());
            for (k, n) in skeleton
                .skinned
                .iter()
                .enumerate()
                .filter(|(_, n)| n.node == node)
            {
                for (i, name) in n.names.iter().enumerate().take(v.len()) {
                    if off(name) {
                        continue;
                    }
                    let w = &mut out[k][i];
                    let under = (unmixed.as_ref().filter(|_| play.mix)).map_or(*w, |u| u[k][i]);
                    *w = match play.add {
                        true => *w + (v[i] - first.get(i).copied().unwrap_or(v[i])) * play.weight,
                        false => *w + (v[i] - under) * play.weight,
                    };
                }
            }
        }
    }
    out
}

struct Own {
    value: f64,
    over: bool,
}

fn own_field(program: &Program, state: &State, item: &str, field: [&str; 3]) -> Option<Own> {
    let at = |owner: &str, f: &[String]| owner == item && f.iter().map(String::as_str).eq(field);
    let driven = (program.motion.drivers.iter()).any(|d| at(&d.target.owner, &d.target.field));
    if driven {
        let path: Vec<String> = field.iter().map(|f| f.to_string()).collect();
        let value = *state.slots.get(program.slot_of(item, &path)?)?;
        return Some(Own { value, over: true });
    }
    let k = (program.motion.channels.iter()).position(|c| at(&c.target.owner, &c.target.field))?;
    let value = *program.channel_values(state, k)?.first()?;
    Some(Own {
        value,
        over: !program.motion.channels[k].add,
    })
}

fn authored<'a>(doc: &'a Map<String, Value>, item: &str, at: &str) -> Option<&'a Value> {
    doc.get("items")?.get(item)?.get("params")?.pointer(at)
}

pub fn stacked(
    skeleton: &Skeleton,
    plays: &[(&Placed, &Play)],
    (doc, item, params): (&Map<String, Value>, &str, &Value),
    (program, t): (&Program, i64),
) -> Result<Stack, String> {
    let face = face(skeleton, item, params)?;
    let mouth = face.as_ref().map_or(&[][..], |f| &f.mouth[..]);
    let constants = authored(doc, item, "/weights").and_then(Value::as_object);
    let mut weights = clip_weights(skeleton, plays, (mouth, constants));
    let doc_t = program.position(t).0;
    let visemes = match &face {
        Some(f) => f.parts(&occurrences(doc, item), doc_t),
        None => BTreeMap::new(),
    };
    let mut state = program.state();
    program.evaluate_local(t, Validity::Full, &mut state);
    let given = (authored(doc, item, "/visemes/influence").and_then(Value::as_f64)).unwrap_or(1.0);
    let influence = match own_field(program, &state, item, ["params", "visemes", "influence"]) {
        _ if planted("visemes_ignore_influence") => 1.0,
        Some(Own { value, over: true }) => value,
        Some(Own { value, over: false }) => given + value,
        None => given,
    };
    let keyed = plays.iter().any(|(_, play)| {
        let clips = play
            .from
            .as_ref()
            .map_or(&skeleton.clips, |b| &b.skeleton.clips);
        clips.get(play.clip).is_some_and(|c| !c.weights.is_empty())
    });
    for (k, n) in skeleton.skinned.iter().enumerate() {
        for (i, name) in n.names.iter().enumerate() {
            let w = &mut weights[k][i];
            if let Some(part) = visemes.get(name) {
                *w += part * influence;
            }
            let own = own_field(program, &state, item, ["params", "weights", name]);
            if keyed && own.is_some() && planted("weights_second_writer") {
                return Err(format!(
                    "second_writer: items/{item}/params/weights/{name} and the placements keying it"
                ));
            }
            match own {
                Some(Own { value, over: true }) => *w = value,
                Some(Own { value, over: false }) => *w += value,
                None => {}
            }
        }
    }
    let named = params.get("weights").and_then(Value::as_object);
    for name in named.into_iter().flatten().map(|(n, _)| n) {
        if !names_in(skeleton, name) {
            return Err(format!("ref_unresolved: {name}"));
        }
    }
    Ok(Stack { weights, visemes })
}

pub fn kept(
    memo: Option<&std::cell::RefCell<crate::contributed::Memo>>,
    item: &str,
    now: Vec<Vec<f64>>,
) -> Vec<Vec<f64>> {
    let Some(mut memo) = memo.and_then(|m| m.try_borrow_mut().ok()) else {
        return now;
    };
    let flat: Vec<f64> = now.iter().flatten().copied().collect();
    let Some(was) = memo.tracks.insert(format!("{item}#weights"), flat) else {
        return now;
    };
    let mut at = was.into_iter();
    now.iter()
        .map(|w| w.iter().map(|x| at.next().unwrap_or(*x)).collect())
        .collect()
}

#[cfg(test)]
mod tests;
