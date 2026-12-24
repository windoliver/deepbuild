use std::collections::BTreeMap;
use std::f64::consts::PI;

use deep_canvas_physics::backend::JointState;
use deep_canvas_physics::doc::{JointKind, World};
use serde_json::{json, Value};

pub(super) struct Work {
    last: BTreeMap<String, f64>,
    sums: BTreeMap<String, Vec<f64>>,
}

fn per_unit(w: &World, id: &str) -> f64 {
    if w.joints[id].kind == JointKind::Hinge {
        PI / 180.0
    } else {
        1.0
    }
}

impl Work {
    pub(super) fn new(w: &World, joints: &[JointState]) -> Work {
        let mut work = Work {
            last: BTreeMap::new(),
            sums: BTreeMap::new(),
        };
        for j in joints
            .iter()
            .filter(|j| {
                let motor = w.joints.get(&j.id).and_then(|d| d.motor.as_ref());
                motor.is_some_and(|m| m.pose.is_none())
            })
        {
            if let Some(c) = j.coordinate {
                work.last.insert(j.id.clone(), c);
                work.sums.insert(j.id.clone(), vec![0.0]);
            }
        }
        work
    }

    pub(super) fn step(&mut self, w: &World, joints: &[JointState]) {
        for (id, sum) in &mut self.sums {
            let now = joints
                .iter()
                .find(|j| &j.id == id)
                .and_then(|j| Some((j.motor, j.coordinate?)));
            let done = match (now, self.last.get_mut(id)) {
                (Some((load, c)), Some(last)) => {
                    let moved = c - *last;
                    *last = c;
                    load * moved * per_unit(w, id)
                }
                _ => 0.0,
            };
            let before = sum.last().copied().unwrap_or(0.0);
            sum.push(before + done);
        }
    }

    pub(super) fn most(&self, from: usize, to: usize) -> Option<(&str, f64)> {
        self.sums
            .iter()
            .map(|(id, s)| (id.as_str(), s[to] - s[from]))
            .max_by(|a, b| a.1.total_cmp(&b.1))
    }
}

pub(super) fn failure(w: &World, joint: &str, step: usize, g: f64, limit: f64) -> Value {
    let j = &w.joints[joint];
    let body = j.b.body.clone().or_else(|| j.a.body.clone());
    json!({"rule": "energy", "id": body, "ids": [body, joint], "step": step, "measured": g, "limit": limit,
        "what": format!("joint {joint}'s motor did work of {:.2}% of the world's energy in the second to step {step}, past energy.max_gain {limit}", g * 100.0),
        "fix": "Lower the motor's max torque or force, or start it with an input"})
}
