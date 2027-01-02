use deep_canvas_media::mix::Strip;
use serde_json::{json, Map, Value};

use super::quantize::Lines;

pub(crate) const OFFSETS_FROM_LIVE_CLOCK: &str = "spawn_offsets_from_live_clock";
pub(crate) const REQUANTIZES_EACH_BLOCK: &str = "spawn_requantizes_each_block";
pub(crate) const SEEK_RESTORES_ONLY_NEW_VOICE: &str = "seek_restores_only_new_voice";

pub(crate) struct Gridded {
    pub(super) spawn: String,
    pub(super) lines: Option<Lines>,
    pub(super) computed: u64,
    pub(super) waits: Vec<i64>,
}

#[derive(Default)]
pub(crate) struct Planning {
    pub(super) grids: Vec<Gridded>,
    pub(super) fades: Vec<(String, i64, i64)>,
    pub(crate) spatial: std::collections::BTreeMap<String, deep_canvas_media::mix::Spatial>,
    pub(crate) places:
        std::collections::BTreeMap<String, std::sync::Arc<deep_canvas_media::place_keys::Placing>>,
    pub(crate) voiced: Vec<String>,
}

impl Planning {
    pub(crate) fn report(&self) -> Value {
        let spawns: Map<String, Value> = (self.grids.iter())
            .map(|g| (g.spawn.clone(), json!({"grid_lines": g.computed})))
            .collect();
        Value::Object(spawns)
    }

    pub(crate) fn requantize_for(&mut self, blocks: i64) {
        for g in &mut self.grids {
            let Some(lines) = &g.lines else { continue };
            for _ in 0..blocks {
                for wait in &g.waits {
                    g.computed += u64::from(lines.first_at_or_after(*wait).is_some());
                }
            }
        }
    }

    pub(crate) fn silence_ending_at(&self, seek: i64, strips: &mut [Strip]) -> bool {
        let ending = |id: &str| {
            let mut fades = self.fades.iter();
            fades.any(|(strip, from, end)| strip == id && (*from..*end).contains(&seek))
        };
        let mut silenced = false;
        for strip in strips.iter_mut().filter(|s| ending(&s.id)) {
            strip.disabled = vec![(i64::MIN, i64::MAX)];
            silenced = true;
        }
        silenced
    }
}

pub(crate) fn rows_on_a_clock_started_at(seek: i64, doc: &mut Value) {
    let lists = doc.get_mut("occurrences").and_then(Value::as_object_mut);
    for rows in lists.into_iter().flat_map(|l| l.values_mut()) {
        let stepped = |r: &Value| {
            Some((
                r.get("step")?.as_i64()?,
                r.get("t")?.as_i64()?,
                r.get("offset")?.as_i64()?,
            ))
        };
        let rows = rows.as_array_mut().into_iter().flatten();
        let mut offset_rows: Vec<(&mut Value, i64, i64, i64)> = rows
            .filter_map(|r| stepped(r).map(|(step, t, offset)| (r, step, t, offset)))
            .collect();
        let Some(step_length) = (offset_rows.iter())
            .find(|(_, step, ..)| *step > 0)
            .map(|(_, step, t, offset)| (t - offset) / step)
            .filter(|length| *length > 0)
        else {
            continue;
        };
        let first = seek.div_euclid(step_length);
        for (row, step, t, _) in &mut offset_rows {
            if *step >= first {
                row["t"] = json!(*t + seek - first * step_length);
            }
        }
    }
}
