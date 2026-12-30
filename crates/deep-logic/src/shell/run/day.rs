use serde_json::{json, Value};

use super::{Run, STEP};
use crate::daily::DAY;
use crate::shell::refused;

impl Run<'_> {
    pub(super) fn day(&mut self) -> Result<i32, Value> {
        let step = self.step;
        let [seconds, offset] = self.clock.at(step, STEP).map_err(|r| {
            let what = r["what"].as_str().unwrap_or_default().to_string();
            refused("bad_input", what, json!({"source": "clock"}))
        })?;
        let shift = match self.plants.daily_adds_offset {
            true => offset * 60.0,
            false => 0.0,
        };
        let day = ((seconds + shift) / DAY).floor() as i32;
        self.dailies
            .push(json!({"step": self.step, "reading": [seconds, offset], "day": day}));
        Ok(day)
    }
}
