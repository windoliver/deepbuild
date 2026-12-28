use super::{chain, norm, reach, with_control, Iv, Program, Solid, TRANSFORM};
use deep_canvas::document::packs::{postfix, ExprStep};
use deep_canvas::geometry_audit::Travel;
use deep_canvas_popup::model::Folded;
use serde_json::{json, Value};
use std::collections::BTreeMap;

pub(super) struct Frames {
    pages: [String; 2],
    roots: BTreeMap<String, usize>,
}

fn page(driver: &Value, angle: &str) -> Option<usize> {
    use ExprStep::{Bin, Name, Num};
    let steps = postfix(driver["expr"].as_str()?).ok()?;
    let (name, offset, side) = match steps.as_slice() {
        [Num(c), Name(x), Num(0.5), Bin('*'), Bin('-')]
        | [Num(c), Name(x), Num(2.), Bin('/'), Bin('-')] => (x, *c, 1),
        [Name(x), Num(0.5), Bin('*'), Num(c), Bin('-')]
        | [Name(x), Num(2.), Bin('/'), Num(c), Bin('-')] => (x, -*c, 0),
        _ => return None,
    };
    if driver["vars"][name] != angle || offset.abs() > 360. || offset.fract() != 0. {
        return None;
    }
    Some(side)
}

impl Frames {
    pub(super) fn new(doc: &Value, folded: &Folded) -> Self {
        let id = &folded.spread.id;
        let mut out = Self {
            pages: folded.spread.pages.each_ref().map(|p| format!("{id}#{p}")),
            roots: BTreeMap::new(),
        };
        let angle = format!("items/{id}/params/angle");
        for (key, driver) in doc["drivers"].as_object().into_iter().flatten() {
            let Some(side) = page(driver, &angle) else {
                continue;
            };
            let Some(root) = driver["target"]
                .as_str()
                .and_then(|s| s.strip_prefix("items/"))
                .and_then(|s| s.strip_suffix("/at/rot/2"))
            else {
                continue;
            };
            let item = &doc["items"][root];
            if item["kind"] != "group@1"
                || item.get("parent").is_some()
                || item["at"].get("pivot").is_some()
            {
                continue;
            }
            let mut fixed = doc.clone();
            fixed["drivers"].as_object_mut().unwrap().remove(key);
            let Ok(program) = Program::compile(fixed.as_object().unwrap()) else {
                continue;
            };
            let Some(i) = program.items.iter().position(|s| s == root) else {
                continue;
            };
            let base = i * TRANSFORM;
            if !program.writes(base..base + TRANSFORM)
                && program.state().slots[base..base + 5]
                    .iter()
                    .all(|&v| v == 0.)
            {
                out.roots.insert(root.into(), side);
            }
        }
        out
    }

    fn local(
        &self,
        doc: &Value,
        p: &Program,
        s: &Solid,
        spread: &dyn Fn(usize) -> Option<f64>,
    ) -> Vec<(usize, f64)> {
        if let Some(side) = self.pages.iter().position(|id| id == &s.id) {
            return vec![(side, 0.)];
        }
        let mut frames = Vec::new();
        if !p.assemblies.is_empty() || doc.get("constraints").is_some() || s.part_of.is_some() {
            return frames;
        }
        let mut distance = 0.;
        let path = chain(doc, &s.id);
        let mut slots = Vec::new();
        for id in &path {
            let Some(i) = p.items.iter().position(|s| s == id) else {
                return frames;
            };
            let base = i * TRANSFORM;
            if doc["items"][id]["at"].get("scale").is_some() || p.writes(base + 6..base + 9) {
                return frames;
            }
            slots.push(base);
        }
        for (id, base) in path.iter().zip(slots) {
            frames.push((base + 2, distance));
            if let Some(side) = self.roots.get(id) {
                frames.push((*side, distance));
            }
            if (3..6).any(|k| spread(base + k) != Some(0.)) {
                break;
            }
            let [Some(x), Some(y), Some(z)] = [0, 1, 2].map(|k| spread(base + k)) else {
                break;
            };
            distance += norm([x, y, z]);
        }
        frames
    }
}

pub(super) fn over(
    doc: &Value,
    id: &str,
    a: f64,
    b: f64,
    t: i64,
    solids: &[Solid],
    frames: Option<&Frames>,
) -> Travel {
    let mut stretched = with_control(doc, id, a);
    if let Some(c) = stretched
        .pointer_mut(&format!("/controls/{id}"))
        .and_then(Value::as_object_mut)
    {
        c.insert("range".into(), json!([a, b]));
    }
    let Some(program) = stretched.as_object().and_then(|m| Program::compile(m).ok()) else {
        return Travel {
            world: vec![None; solids.len()],
            frames: Vec::new(),
        };
    };
    let secs = t as f64 / deep_canvas::grammar::FLICKS_PER_SECOND as f64;
    let spread = |slot: usize| -> Option<f64> {
        if program.time_only(slot) {
            return Some(0.0);
        }
        let iv: Iv = program.slot_bound_over(slot, Iv::point(secs))?;
        iv.is_bounded().then_some(iv.hi - iv.lo)
    };
    Travel {
        world: reach(&stretched, t, &program, solids, &spread),
        frames: frames.map_or_else(Vec::new, |f| {
            solids
                .iter()
                .map(|s| f.local(&stretched, &program, s, &spread))
                .collect()
        }),
    }
}
