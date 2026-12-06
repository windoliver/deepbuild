use deep_canvas_physics::backend::{rotate, State};
use deep_canvas_physics::doc::{BodyKind, JointKind, World};
use serde_json::{json, Value};

pub(super) struct Expect {
    settle: Option<(u64, f64)>,
    max_speed: Option<f64>,
    joint_error: Option<f64>,
}

fn speed(v: [f64; 3]) -> f64 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}

fn moving(w: &World, id: &str) -> bool {
    w.bodies.get(id).is_none_or(|b| b.kind == BodyKind::Dynamic)
}

impl Expect {
    pub(super) fn of(expect: &Value, step_rate: f64) -> Expect {
        let settle = expect.get("settle").and_then(|s| {
            let by = s.get("by")?.as_f64()?;
            let limit = s.get("speed").and_then(Value::as_f64).unwrap_or(0.05);
            Some(((by * step_rate).round() as u64, limit))
        });
        let joint_error = expect
            .pointer("/joints/max_error")
            .and_then(|e| e.as_f64().or_else(|| e.get("m")?.as_f64()));
        Expect {
            settle,
            max_speed: expect.get("max_speed").and_then(Value::as_f64),
            joint_error,
        }
    }

    pub(super) fn settings(&self, step_rate: f64) -> Value {
        json!({
            "settle": self.settle.map(|(k, s)| json!({"by": k as f64 / step_rate, "speed": s})),
            "max_speed": self.max_speed,
            "joints": self.joint_error.map(|e| json!({"max_error": e})),
        })
    }

    pub(super) fn step(&self, k: u64, w: &World, state: &State, failures: &mut Vec<Value>) {
        let has = |f: &Vec<Value>, rule: &str| f.iter().any(|x| x["rule"] == rule);
        if let Some((at, limit)) = self.settle.filter(|(at, _)| *at == k) {
            let fast = state
                .bodies
                .iter()
                .filter(|b| moving(w, &b.id) && !b.sleeping)
                .map(|b| (b, speed(b.linear)))
                .filter(|(_, s)| *s > limit);
            if let Some((b, s)) = fast.max_by(|x, y| x.1.total_cmp(&y.1)) {
                failures.push(json!({"rule": "settle", "id": b.id, "step": at, "measured": s, "limit": limit,
                    "what": format!("{} still moves at {s:.4} m/s at step {at}, its settle time, past settle.speed {limit} m/s", b.id),
                    "fix": "Damp it, raise the friction it rests on, let it start nearer rest, or give it longer to settle"}));
            }
        }
        if let Some(limit) = self.max_speed.filter(|_| !has(failures, "max_speed")) {
            let fast = state
                .bodies
                .iter()
                .map(|b| (b, speed(b.linear)))
                .filter(|(_, s)| *s > limit);
            if let Some((b, s)) = fast.max_by(|x, y| x.1.total_cmp(&y.1)) {
                failures.push(json!({"rule": "max_speed", "id": b.id, "step": k, "measured": s, "limit": limit,
                    "what": format!("{} moves at {s:.4} m/s at step {k}, past max_speed {limit} m/s", b.id),
                    "fix": "Find what throws it: a launch, a spring stiffer than the step resolves, or bodies built overlapping"}));
            }
        }
        if let Some(limit) = self.joint_error.filter(|_| !has(failures, "joints")) {
            let at = |body: &Option<String>, p: [f64; 3]| -> Option<[f64; 3]> {
                let Some(id) = body else { return Some(p) };
                let b = state.bodies.iter().find(|b| &b.id == id)?;
                let r = rotate(b.rot, p);
                Some([b.pos[0] + r[0], b.pos[1] + r[1], b.pos[2] + r[2]])
            };
            for (id, j) in w.joints.iter().filter(|(_, j)| j.active) {
                let (Some(a), Some(b)) = (at(&j.a.body, j.a.point), at(&j.b.body, j.b.point))
                else {
                    continue;
                };
                if !matches!(
                    j.kind,
                    JointKind::Ball | JointKind::Hinge | JointKind::Fixed
                ) {
                    continue;
                }
                let e = speed([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
                if e > limit {
                    failures.push(json!({"rule": "joints", "id": id, "step": k, "measured": e, "limit": limit,
                        "what": format!("joint {id}'s anchors are {e:.4} m apart at step {k}, past joints.max_error {limit} m"),
                        "fix": "Raise the world's substeps, make the joint articulated, or bring its two bodies' masses nearer"}));
                    break;
                }
            }
        }
    }
}
