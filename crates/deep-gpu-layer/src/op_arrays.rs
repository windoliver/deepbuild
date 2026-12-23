use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::columns::baked::{self, Steps};
use deep_canvas::columns::{self, Mapped, Read};
use deep_canvas_scene3d::scene::{OpArray, Scene};
use serde_json::{json, Map, Value};

use crate::refusal::Refusal;
use crate::view3d_reply::Row;
use crate::Planted;

pub(crate) const KEEPS_PREVIOUS_STEP: &str = "array_keeps_previous_step";
pub(crate) const SKIPS_CHANGED_RANGES: &str = "array_skips_changed_ranges";
pub(crate) const PLANTED: [&str; 2] = [KEEPS_PREVIOUS_STEP, SKIPS_CHANGED_RANGES];

const MAX_ELEMENTS: u64 = 256;

#[derive(Clone, Copy)]
enum Word {
    F32,
    I32,
    U32,
}

enum Source {
    Baked(baked::Baked),
    Json(Value),
}

impl Source {
    fn steps(&self) -> &dyn Steps {
        match self {
            Source::Baked(b) => b,
            Source::Json(v) => v,
        }
    }

    fn json(&self) -> Value {
        match self {
            Source::Baked(b) => b.to_json(),
            Source::Json(v) => v.clone(),
        }
    }
}

struct Input {
    key: String,
    op: String,
    name: String,
    path: String,
    source: Source,
    read: Read,
    word: Word,
    lanes: usize,
    count: usize,
    every: i64,
    default: Vec<u32>,
    excursions: Vec<(i64, usize, f64)>,
    last: Option<Mapped>,
    sent: Option<Arc<Vec<u32>>>,
}

#[derive(Default)]
pub(crate) struct Feed {
    inputs: Vec<Input>,
}

pub(crate) struct Frame {
    pub arrays: BTreeMap<String, OpArray>,
    pub issues: Vec<Value>,
    pub uploads: Map<String, Value>,
}

fn reading(as_: &str, ty: &str) -> Option<(Read, Word, usize)> {
    let of = |a: &str| Read::of(&json!({ "as": a }), ty);
    let whole = || Read::whole(&json!({"as": "f32"}), ty);
    match (as_, ty) {
        ("f32", "f64") => Some((of("f32")?, Word::F32, 1)),
        ("i32", "i32") => Some((of("i32")?, Word::I32, 1)),
        ("u32", "i32") => Some((of("u32")?, Word::U32, 1)),
        ("u32", "bool") => Some((of("u8")?, Word::U32, 1)),
        ("vec2", "vec2") => Some((whole()?, Word::F32, 2)),
        ("vec4", "vec3" | "quat") => Some((whole()?, Word::F32, 4)),
        _ => None,
    }
}

fn word(w: Word, v: f64) -> u32 {
    match w {
        Word::F32 => (v as f32).to_bits(),
        Word::I32 => (v as i32) as u32,
        Word::U32 => v as u32,
    }
}

fn defaults(v: &Value, w: Word, lanes: usize) -> Vec<u32> {
    let numbers: Vec<f64> = match v {
        Value::Array(l) => l.iter().map(|x| x.as_f64().unwrap_or(0.0)).collect(),
        Value::Bool(b) => vec![f64::from(u8::from(*b))],
        v => vec![v.as_f64().unwrap_or(0.0)],
    };
    (0..lanes)
        .map(|k| word(w, numbers.get(k).copied().unwrap_or(0.0)))
        .collect()
}

impl Feed {
    pub(crate) fn of(doc: &Value, logic: &crate::fed::Baked) -> Result<Feed, Refusal> {
        let mut inputs = Vec::new();
        for (id, item) in doc["items"].as_object().into_iter().flatten() {
            if deep_canvas_effects::module::operator_of(id, item).is_none() {
                continue;
            }
            let declared = item["params"]["inputs"].as_object().into_iter().flatten();
            for (name, input) in declared {
                let Some(from) = input["from"].get("array") else {
                    continue;
                };
                let path = format!("items/{id}/params/inputs/{name}");
                let refused = |code: &str| Refusal::new(code, path.clone());
                let form = from["source"].as_str().unwrap_or_default();
                let source = match (logic.array(form), doc["arrays"].get(form)) {
                    (Some(b), _) => Source::Baked(b.clone()),
                    (None, Some(v)) => Source::Json(v.clone()),
                    (None, None) => return Err(refused("ref_unresolved")),
                };
                let Some((ty, n, every, _)) = source.steps().shape() else {
                    return Err(refused("bad_column"));
                };
                let count = from["count"].as_u64().unwrap_or(0);
                if count == 0 || count > MAX_ELEMENTS || n as u64 != count {
                    return Err(refused("bad_column"));
                }
                let as_ = from["as"].as_str().unwrap_or_default();
                let (read, w, lanes) = reading(as_, ty).ok_or_else(|| refused("bad_column"))?;
                let excursions = columns::excursions(&read, &source.json());
                inputs.push(Input {
                    key: format!("{id}/{name}"),
                    op: id.clone(),
                    name: name.clone(),
                    default: defaults(&input["default"], w, lanes),
                    path,
                    source,
                    read,
                    word: w,
                    lanes,
                    count: n,
                    every: every.max(1),
                    excursions,
                    last: None,
                    sent: None,
                });
            }
        }
        Ok(Feed { inputs })
    }

    pub(crate) fn put(
        &mut self,
        scene: &mut Scene,
        t: i64,
        fresh: bool,
        planted: Option<Planted>,
    ) -> Option<Frame> {
        if self.inputs.is_empty() {
            return None;
        }
        let plant = match planted {
            Some(Planted::Named(name)) => Some(name),
            _ => None,
        };
        let mut f = self.frame(t, fresh, plant);
        scene.op_arrays = std::mem::take(&mut f.arrays);
        Some(f)
    }

    fn frame(&mut self, t: i64, fresh: bool, planted: Option<&str>) -> Frame {
        let mut out = Frame {
            arrays: BTreeMap::new(),
            issues: Vec::new(),
            uploads: Map::new(),
        };
        for i in &mut self.inputs {
            let at = match planted {
                Some(KEEPS_PREVIOUS_STEP) => t - i.every,
                _ => t,
            };
            let last = if fresh { None } else { i.last.as_ref() };
            let before = last.map(|m| m.step);
            let Some(m) = columns::mapped(&i.read, i.source.steps(), at, last) else {
                continue;
            };
            let mut words = Vec::with_capacity(i.count * i.lanes);
            for row in 0..i.count {
                if m.hidden[row] {
                    words.extend_from_slice(&i.default);
                    continue;
                }
                let v = &m.values[row * m.per..(row + 1) * m.per];
                words.extend((0..i.lanes).map(|k| word(i.word, v.get(k).copied().unwrap_or(0.0))));
            }
            let ranges: Vec<[u32; 2]> = match (i.sent.as_deref(), fresh, planted) {
                (None, ..) | (_, true, _) => vec![[0, words.len() as u32]],
                (Some(_), false, Some(SKIPS_CHANGED_RANGES)) => Vec::new(),
                (Some(sent), false, _) => differing(sent, &words, i.lanes),
            };
            let words = Arc::new(words);
            let since = i.sent.replace(Arc::clone(&words));
            let raised = i
                .excursions
                .iter()
                .filter(|(step, _, _)| *step <= m.step && before.is_none_or(|b| *step > b));
            for &(step, row, value) in raised {
                let issue = columns::out_of_range(&i.op, &i.name, &i.path, row, value, step);
                out.issues.push(issue.to_json());
            }
            out.uploads.insert(i.key.clone(), json!(ranges));
            out.arrays.insert(
                i.key.clone(),
                OpArray {
                    words,
                    ranges,
                    since,
                },
            );
            i.last = Some(m);
        }
        out
    }
}

fn differing(sent: &[u32], words: &[u32], lanes: usize) -> Vec<[u32; 2]> {
    let mut out: Vec<[u32; 2]> = Vec::new();
    let pairs = sent.chunks(lanes).zip(words.chunks(lanes)).enumerate();
    for (e, _) in pairs.filter(|(_, (a, b))| a != b) {
        let [from, to] = [e * lanes, (e + 1) * lanes].map(|w| w as u32);
        match out.last_mut() {
            Some(r) if r[1] == from => r[1] = to,
            _ => out.push([from, to]),
        }
    }
    out
}

impl Frame {
    pub(crate) fn report(self, row: &mut Row, counts: bool) {
        row.put("issues", self.issues);
        if counts {
            row.put("array_uploads", self.uploads);
        }
    }
}
