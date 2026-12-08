use deep_canvas_physics::backend::Targets;
use deep_canvas_physics::motor;
use serde_json::{json, Value};

use super::{issue, most_tested, Run};

impl Run {
    pub(super) fn time(&self, call: &Value) -> Option<Value> {
        let steps = call.get("steps").and_then(Value::as_u64);
        let built = self
            .subject(call)?
            .and_then(|(world, _)| self.build(&world));
        let (w, mut b) = match built {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let Some(threads) = super::threads(call) else {
            return Some(json!({"ok": false, "code": "bad_input"}));
        };
        b.threads = threads;
        let track = match self.track(&w, call) {
            Ok(t) => t,
            Err(e) => return Some(e),
        };
        let (mut ms, mut solver_ms) = (Vec::new(), Vec::new());
        let mut top = Vec::new();
        let motors = motor::Motors::of(&w, self.falls);
        for k in 0..steps? {
            let inputs = track.by_step.get(&k).map_or(&[][..], Vec::as_slice);
            let (at, solved) = (std::time::Instant::now(), b.solved());
            let stepped = motor::step(&mut b, &w, motors, inputs, &Targets::default());
            ms.push(at.elapsed().as_secs_f64() * 1e3);
            solver_ms.push((b.solved() - solved).as_secs_f64() * 1e3);
            if let Err(r) = stepped {
                return Some(json!({"ok": false, "issues": [issue(&r)]}));
            }
            top.push(most_tested(&w, &b));
        }
        Some(
            json!({"ok": true, "target": self.build.target, "ms": ms, "solver_ms": solver_ms, "top": top, "threads": b.threads}),
        )
    }
}
