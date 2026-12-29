use deep_canvas::ease::{self, Named};
use deep_canvas::grammar::FLICKS_PER_SECOND;
use serde_json::{Map, Value};

use super::{named_of, refuse, spring_of, time_of, Along, Ctx, Refused, Switch};

impl Switch {
    fn mix(&self, d: i64) -> f64 {
        if d >= self.span {
            return 1.0;
        }
        match self.along {
            Along::Linear => d as f64 / self.span as f64,
            Along::Ease(ease) => ease.at(d as f64 / self.span as f64),
            Along::Spring(spring) => {
                let seconds = d as f64 / FLICKS_PER_SECOND as f64;
                (1.0 - spring.at(1.0, 0.0, seconds).e).clamp(0.0, 1.0)
            }
        }
    }

    pub(crate) fn chosen(&self, t: i64) -> bool {
        let upto = self.changes.partition_point(|c| c.0 <= t);
        upto.checked_sub(1)
            .map_or(&self.first, |i| &self.changes[i].1)
            == &self.case
    }

    pub fn weight(&self, t: i64) -> f64 {
        if let Some(seek) = crate::states::seek_point() {
            let mut moved = self.clone();
            moved
                .changes
                .iter_mut()
                .filter(|c| c.0 <= seek && seek - c.0 < self.span)
                .for_each(|c| c.0 = seek);
            return moved.weighed(t);
        }
        self.weighed(t)
    }

    fn weighed(&self, t: i64) -> f64 {
        let dropped = crate::states::planted(crate::states::FADE_DROPPED);
        let mut left = 1.0;
        let mut weight = 0.0;
        let mut at = t;
        let upto = self.changes.partition_point(|c| c.0 <= t);
        for (k, (tc, value)) in self.changes[..upto].iter().rev().enumerate() {
            let mix = match dropped && k > 0 {
                true => 1.0,
                false => self.mix(at - tc),
            };
            if self.array {
                at = *tc;
            }
            if *value == self.case {
                weight += left * mix;
            }
            left *= 1.0 - mix;
            if left == 0.0 {
                return weight;
            }
        }
        if self.first == self.case {
            weight += left;
        }
        weight
    }
}

pub(super) fn switch_of(s: &Map<String, Value>, ctx: &Ctx, path: &str) -> Result<Switch, Refused> {
    let (control, array) = match (s.get("control"), s.get("on")) {
        (Some(Value::String(c)), None) => (c, false),
        (None, Some(Value::String(on))) if crate::blend2::array_path(on) => (on, true),
        _ => return refuse("bad_doc", path),
    };
    let Some(case) = s.get("case") else {
        return refuse("bad_doc", path);
    };
    let span = time_of(s.get("span"), ctx, &format!("{path}/span"))?;
    if span <= 0 {
        return refuse("bad_time", format!("{path}/span"));
    }
    let along = match (s.get("ease"), s.get("spring")) {
        (None, None) => Along::Ease(Named::Penner(ease::Family::Quad, ease::Side::InOut)),
        (Some(Value::String(e)), None) if e == "linear" => Along::Linear,
        (Some(e), None) => Along::Ease(named_of(e, &format!("{path}/ease"))?),
        (None, Some(Value::Object(spring))) => {
            Along::Spring(spring_of(spring, &format!("{path}/spring"))?)
        }
        _ => return refuse("bad_doc", path),
    };
    let sync = match s.get("sync").and_then(Value::as_str) {
        None | Some("none") => false,
        Some("next_loop_phase") => true,
        Some(_) => return refuse("bad_doc", format!("{path}/sync")),
    };
    let restart = s.get("restart") == Some(&Value::Bool(true));
    if (sync && array) || ((restart || s.contains_key("set")) && !array) {
        return refuse("bad_doc", path);
    }
    Ok(Switch {
        control: control.clone(),
        array,
        restart,
        case: case.clone(),
        span,
        along,
        sync,
        first: Value::Null,
        changes: Vec::new(),
    })
}
