use serde_json::{Map, Value};

use super::{join, JointKind, Reader};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Line {
    pub stall: f64,
    pub free_speed: f64,
}

impl Reader {
    pub(super) fn line(&mut self, m: &Map<String, Value>, p: &str) -> Option<Line> {
        let (stall, free) = (m.get("stall"), m.get("free_speed"));
        if stall.is_none() && free.is_none() {
            return None;
        }
        if let (None, Some(v)) | (Some(v), None) = (stall, free) {
            let missing = if stall.is_none() {
                "stall"
            } else {
                "free_speed"
            };
            let what = format!("{p} writes one of stall and free_speed without the other");
            self.refuse("out_of_range", join(p, missing), v, what);
            return None;
        }
        let at = |r: &mut Self, key| r.num(m, key, p, 1.0, f64::MIN_POSITIVE, f64::MAX);
        Some(Line {
            stall: at(self, "stall"),
            free_speed: at(self, "free_speed"),
        })
    }
}

const BESIDE_STALL: [&str; 6] = [
    "max_torque",
    "max_force",
    "hz",
    "damping_ratio",
    "stall",
    "free_speed",
];

impl Reader {
    pub(super) fn stall_at_rest(
        &mut self,
        m: &Map<String, Value>,
        p: &str,
        kind: JointKind,
        velocity: bool,
    ) -> Option<f64> {
        let own = match kind {
            JointKind::Hinge => "stall_torque",
            JointKind::Slider => "stall_force",
            _ => "",
        };
        for key in ["stall_torque", "stall_force"]
            .into_iter()
            .filter(|k| *k != own)
        {
            if let Some(v) = m.get(key) {
                let what = match own {
                    "" => format!("{p}'s {key} runs on a hinge's or a slider's motor only"),
                    "stall_torque" => format!(
                        "{p} is a hinge's motor, whose stall is written stall_torque, not {key}"
                    ),
                    _ => format!(
                        "{p} is a slider's motor, whose stall is written stall_force, not {key}"
                    ),
                };
                self.refuse("out_of_range", join(p, key), v, what);
            }
        }
        if own.is_empty() || !m.contains_key(own) {
            return None;
        }
        let stall = self.num(m, own, p, 1.0, f64::MIN_POSITIVE, f64::MAX);
        if !velocity {
            let what = format!(
                "{p}'s {own} runs on a velocity motor only; a position motor's line isn't run"
            );
            self.refuse(
                "physics.unsupported",
                join(p, own),
                &Value::from("position"),
                what,
            );
        }
        for key in BESIDE_STALL {
            if let Some(v) = m.get(key) {
                let what = format!("{p} writes {key} beside {own}: a stall motor's torque is its own line, stall × (1 − speed ÷ target), with no cap or gain");
                self.refuse("out_of_range", join(p, key), v, what);
            }
        }
        if let Some(v) = m.get("target").filter(|t| t.as_f64() == Some(0.0)) {
            let what = format!("{p}'s target is its no-load speed beside {own}, and it can't be 0");
            self.refuse("out_of_range", join(p, "target"), v, what);
        }
        Some(stall)
    }
}
