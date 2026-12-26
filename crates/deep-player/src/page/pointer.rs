use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

use super::{fail, Player};

#[wasm_bindgen]
impl Player {
    pub fn input(&mut self, control: &str, value: &str) -> Result<(), JsValue> {
        let value: Value = serde_json::from_str(value).map_err(fail)?;
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        if let Some(p) = self.played.as_mut() {
            if p.document().get(deep_canvas_input::local::FIELD).is_none() {
                return p.enter(self.sealed, control, value, &read).map_err(fail);
            }
            let t = p.step_at() * p.step;
            let Some(player) = self.pads.pointer(p.document(), t) else {
                return Ok(());
            };
            let entry = json!({"t": t, "control": control, "value": value, "writer": "you", "player": player});
            p.written(self.sealed, vec![entry], &read).map_err(fail)?;
        }
        Ok(())
    }

    pub fn look_control(&self) -> Option<String> {
        let doc = self.played.as_ref()?.document();
        let controls = doc.get("controls")?.as_object()?;
        let look = |(_, c): &(&String, &Value)| {
            c.get("kind") == Some(&json!("actions")) && c.get("look").is_some_and(Value::is_object)
        };
        controls.iter().find(look).map(|(id, _)| id.clone())
    }

    pub fn look(&mut self, dx: f64, dy: f64, raw: bool) -> Result<(), JsValue> {
        let Some(control) = self.look_control() else {
            return Ok(());
        };
        let units = |px: f64| (px * deep_canvas_input::look::UNITS_PER_PX).round() as i32;
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        if let Some(p) = self.played.as_mut() {
            let t = p.step_at() * p.step;
            let Some(player) = self.pads.pointer(p.document(), t) else {
                return Ok(());
            };
            self.looks += 1;
            let entry = json!({"t": t, "control": control, "value": {"dx": units(dx), "dy": units(dy), "raw": raw},
                "writer": "you", "serial": self.looks, "player": player});
            p.written(self.sealed, vec![entry], &read).map_err(fail)?;
        }
        Ok(())
    }
}
