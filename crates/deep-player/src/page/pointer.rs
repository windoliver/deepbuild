use deep_canvas_input::local::FIELD;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

use super::{fail, Player};
use crate::play::Played;

#[wasm_bindgen]
impl Player {
    pub fn input(&mut self, control: &str, value: &str) -> Result<(), JsValue> {
        let value: Value = serde_json::from_str(value).map_err(fail)?;
        let read = |sha: &str| self.files.get(sha).cloned();
        let alone = |p: &&mut Played| p.document().get(FIELD).is_none();
        if let Some(p) = self.played.as_mut().filter(alone) {
            return p.enter(self.sealed, control, value, &read).map_err(fail);
        }
        self.pointed(json!({"control": control, "value": value}))
            .map(drop)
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
        let value = json!({"dx": units(dx), "dy": units(dy), "raw": raw});
        let entry = json!({"control": control, "value": value, "serial": self.looks + 1});
        self.looks += u32::from(self.pointed(entry)?);
        Ok(())
    }
}

impl Player {
    fn pointed(&mut self, mut entry: Value) -> Result<bool, JsValue> {
        self.write(|pads, doc, t| {
            let Some(player) = pads.pointer(doc, t) else {
                return Vec::new();
            };
            entry["t"] = json!(t);
            entry["writer"] = json!("you");
            entry["player"] = json!(player);
            vec![entry]
        })
    }
}
