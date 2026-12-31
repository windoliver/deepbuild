use serde_json::{json, Map, Value};

use super::{refused, Behavior, Gesture, Refused, Session};
use crate::look::{LOCK_ENDS, RELEASE_KEY};
use crate::track::Sample;

impl Session {
    pub(super) fn leaving_op(
        &mut self,
        kind: &str,
        op: &Map<String, Value>,
        t: Option<i64>,
    ) -> Option<Result<Value, Refused>> {
        let escapes = kind == "key" && self.dragging() && !self.look_locked() && escapes(op);
        if !escapes && kind != "input_leaves" {
            return None;
        }
        let Some(t) = t else {
            return Some(Err(refused("bad_input", "t")));
        };
        if escapes {
            self.advance(t, true);
            return Some(Ok(self.drag_ends(t, None)));
        }
        let cause = match op.get("cause").and_then(Value::as_str) {
            Some("window") => LOCK_ENDS[1],
            Some("card") => LOCK_ENDS[2],
            _ => return Some(Err(refused("bad_input", "cause"))),
        };
        Some(Ok(self.input_left(cause, t)))
    }

    fn dragging(&self) -> bool {
        matches!(self.gesture, Some(Gesture::Drag(_))) || self.games.pressed()
    }

    fn drag_ends(&mut self, t: i64, cause: Option<&'static str>) -> Value {
        let mut out = self.point_ends(t);
        match self.gesture.take() {
            Some(Gesture::Drag(mut d)) => {
                let c = &self.controls[d.control];
                let value = match cause {
                    None => d.began,
                    Some(_) => d.value,
                };
                let on_path = self.knob(c, value).filter(|_| c.behavior == Behavior::Path);
                d.samples.push(Sample {
                    t: self.stamp(t),
                    value: json!(value),
                    at: on_path.map(|r| [r[0] + r[2] / 2.0, r[1] + r[3] / 2.0]),
                    px: None,
                });
                let dropped = self.yours(
                    d.control,
                    d.t0,
                    json!(value),
                    Some(d.samples),
                    d.serial,
                    cause,
                );
                self.end(t);
                out = json!({"value": value, "appended": 1, "dropped": dropped});
            }
            Some(Gesture::Pick { .. }) => self.end(t),
            None => {}
        }
        out
    }

    fn input_left(&mut self, cause: &'static str, t: i64) -> Value {
        self.advance(t, true);
        let named = match self.planted.drag_names_card {
            true => LOCK_ENDS[2],
            false => cause,
        };
        let drag = match self.planted.drag_runs_on {
            true => Value::Null,
            false => self.drag_ends(t, Some(named)),
        };
        let mut out = self.actions_left(cause, t);
        for count in ["appended", "dropped"] {
            let both = [&drag, &out].map(|d| d[count].as_u64().unwrap_or(0));
            out[count] = json!(both[0] + both[1]);
        }
        out
    }
}

fn escapes(op: &Map<String, Value>) -> bool {
    let named = |field: &str| op.get(field).and_then(Value::as_str) == Some(RELEASE_KEY);
    (named("key") || named("code")) && op.get("phase").and_then(Value::as_str) != Some("up")
}
