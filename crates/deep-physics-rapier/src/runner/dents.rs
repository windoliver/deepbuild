use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_physics::backend::{JointState, PanelState, State};
use deep_canvas_physics::doc::World;
use serde_json::{json, Map, Value};

use super::{Run, Track};
use crate::Twin;

pub const PLANTED: [&str; 4] = [
    "dent_world_down",
    "dent_uncapped",
    "repair_off_track",
    "latch_disables_joint",
];

pub fn planted(name: &str, run: &mut Run) -> bool {
    run.twin = match name {
        "dent_world_down" => Twin::DentWorldDown,
        "dent_uncapped" => Twin::DentUncapped,
        "repair_off_track" => Twin::RepairOffTrack,
        "latch_disables_joint" => Twin::LatchDisablesJoint,
        _ => return false,
    };
    true
}

type Offsets = Arc<[[f32; 3]]>;

#[derive(Default)]
pub(super) struct Crash {
    panels: BTreeMap<String, Vec<(u64, Offsets)>>,
    latches: BTreeMap<String, Vec<bool>>,
    read: BTreeMap<String, Vec<Value>>,
}

pub(super) fn is_panel(w: &World, id: &str) -> bool {
    let named = id.split_once('#');
    named.is_some_and(|(body, item)| {
        let dents = w.bodies.get(body).and_then(|b| b.dents.as_ref());
        dents.is_some_and(|d| d.items.iter().any(|i| i == item))
    })
}

pub(super) fn dented(w: &World) -> bool {
    w.bodies.values().any(|b| b.dents.is_some())
}

fn repaired(s: &mut State, track: &Track, k: u64) {
    let inputs = track.by_step.get(&k).into_iter().flatten();
    for i in inputs.filter(|i| i.kind == "repair") {
        let body = |id: &str| id.split_once('#').is_some_and(|(b, _)| b == i.target);
        for p in s.panels.iter_mut().filter(|p| body(&p.id)) {
            p.offsets = p.offsets.iter().map(|_| [0.0; 3]).collect();
            p.deepest = 0.0;
        }
    }
}

pub(super) fn left(panels: &[PanelState], asked: impl Fn(&str) -> bool) -> Map<String, Value> {
    let panels = panels.iter().filter(|p| asked(&p.id));
    panels
        .map(|p| (p.id.clone(), json!([{"dent": p.deepest}])))
        .collect()
}

impl Crash {
    pub(super) fn of(call: &Value, w: &World) -> Crash {
        let named = call.get("read").and_then(Value::as_array);
        let named = named.into_iter().flatten().filter_map(Value::as_str);
        let read = named.filter(|id| is_panel(w, id));
        Crash {
            read: read.map(|id| (id.to_string(), Vec::new())).collect(),
            ..Crash::default()
        }
    }

    pub(super) fn note(&mut self, mut s: State, track: &Track, k: u64) -> State {
        for p in &s.panels {
            if let Some(read) = self.read.get_mut(&p.id) {
                read.push(json!({"dent": p.deepest}));
            }
        }
        repaired(&mut s, track, k);
        for p in &s.panels {
            let kept = self.panels.entry(p.id.clone()).or_default();
            if kept.last().is_none_or(|(_, last)| *last != p.offsets) {
                kept.push((k, p.offsets.clone()));
            }
        }
        s
    }

    pub(super) fn latched(&mut self, w: &World, joints: &[JointState]) {
        for j in joints {
            if w.joints.get(&j.id).is_some_and(|x| x.latch.is_some()) {
                self.latches.entry(j.id.clone()).or_default().push(j.given);
            }
        }
    }

    pub(super) fn reply(&self, reply: &mut Value, call: &Value) {
        if !self.panels.is_empty() {
            let asked: Option<Vec<u64>> = call
                .get("dents")
                .and_then(Value::as_array)
                .map(|a| a.iter().filter_map(Value::as_u64).collect());
            let mut bodies = Map::new();
            for (id, kept) in &self.panels {
                let (body, item) = id.split_once('#').unwrap_or((id, ""));
                let row = |step: u64, o: &Offsets| json!({"step": step, "offsets": &o[..]});
                let rows: Vec<Value> = match &asked {
                    None => kept.iter().map(|(k, o)| row(*k, o)).collect(),
                    Some(steps) => steps
                        .iter()
                        .filter_map(|s| {
                            let (_, o) = kept.iter().rev().find(|(k, _)| k <= s)?;
                            Some(row(*s, o))
                        })
                        .collect(),
                };
                let items = bodies.entry(body).or_insert_with(|| json!({}));
                items[item] = Value::Array(rows);
            }
            reply["dents"] = Value::Object(bodies);
        }
        if !self.read.is_empty() {
            reply["panels"] = json!(self.read);
        }
        if !self.latches.is_empty() {
            reply["latches"] = json!(self.latches);
        }
    }
}
