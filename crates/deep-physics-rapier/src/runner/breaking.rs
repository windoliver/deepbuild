use deep_canvas_physics::backend::Backend;
use serde_json::{json, Value};

use super::{Run, Trace};
use crate::breakable::Plant;
use crate::{Rapier, Twin};

pub const PLANTED: [&str; 1] = ["bond_load_carried"];

pub fn planted(name: &str, run: &mut Run) -> bool {
    if name != PLANTED[0] {
        return false;
    }
    run.twin = Twin::Breaks(Plant::CarriesLoad);
    true
}

pub(super) fn note(t: &mut Trace, b: &Rapier) {
    t.backend = json!({"rigid_bodies": b.held().rigid_bodies});
    let k = t.step_hashes.len().saturating_sub(1);
    for s in b.breaks.states(&b.world) {
        let e = t.breaks.entry(s.id).or_insert_with(|| {
            json!({"pool": s.pool, "active": [], "asleep": [], "iterations": [], "drawn": [], "slots": [], "of": []})
        });
        let was: Vec<u64> = e["of"]
            .as_array()
            .map(|a| a.iter().filter_map(Value::as_u64).collect())
            .unwrap_or_default();
        for (p, slot) in s.of.iter().enumerate() {
            if was.get(p).copied().unwrap_or(0) != u64::from(*slot) {
                if let Some(a) = e["slots"].as_array_mut() {
                    a.push(json!([k, p, slot]));
                }
            }
        }
        e["of"] = json!(s.of);
        let drawn = if s.drawn { "pieces" } else { "source" };
        for (k, v) in [
            ("active", json!(s.released)),
            ("asleep", json!(s.asleep)),
            ("iterations", json!(s.passes)),
            ("drawn", json!(drawn)),
        ] {
            if let Some(a) = e[k].as_array_mut() {
                a.push(v);
            }
        }
    }
}

pub(super) fn reply(reply: &mut Value, t: &Trace) {
    if !t.breaks.is_empty() {
        let mut all = t.breaks.clone();
        for e in all.values_mut().filter_map(Value::as_object_mut) {
            e.remove("of");
        }
        reply["breakables"] = Value::Object(all);
    }
    if !t.backend.is_null() {
        reply["backend"] = t.backend.clone();
    }
}
