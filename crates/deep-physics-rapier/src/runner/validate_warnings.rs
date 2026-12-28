use deep_canvas_physics::check::{fix, mass_ratios, motor_steps, MASS_RATIO, MOTOR_STEP};
use deep_canvas_physics::doc::World;
use serde_json::{json, Value};

use super::Run;
use crate::Rapier;

impl Run {
    pub(super) fn mass_ratios(&self, w: &World, b: &Rapier) -> Vec<Value> {
        let mass = |id: &str| {
            let declared = w.bodies.get(id).and_then(|x| x.mass);
            if self.declared_masses_only {
                declared
            } else {
                declared.or_else(|| b.shapes_mass(id))
            }
        };
        mass_ratios(w, mass)
            .into_iter()
            .map(|(joint, a, b, ratio)| {
                let what = format!("joint {joint} holds {a} and {b}, whose masses differ by {ratio:.4}:1, more than 10:1, so the chain jitters or blows apart");
                json!({"check": "document.validate", "code": MASS_RATIO, "severity": "warning",
                       "ids": [joint, a, b], "path": format!("joints/{joint}"), "actual": ratio,
                       "ratio": ratio, "t": Value::Null, "what": what, "fix": fix(MASS_RATIO)})
            })
            .collect()
    }

    pub(super) fn motor_steps(w: &World, b: &Rapier) -> Vec<Value> {
        motor_steps(w, |j| b.inverse_inertia(j))
            .into_iter()
            .map(|(joint, change, free)| {
                let what = format!("joint {joint}'s motor can change its speed by {change:.4} in one step at its stall, more than a quarter of its free speed {free}, so the step can't follow its line");
                json!({"check": "document.validate", "code": MOTOR_STEP, "severity": "warning",
                       "ids": [joint], "path": format!("joints/{joint}/motor"), "actual": change,
                       "t": Value::Null, "what": what, "fix": fix(MOTOR_STEP)})
            })
            .collect()
    }
}
