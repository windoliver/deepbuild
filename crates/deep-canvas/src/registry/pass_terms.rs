use serde_json::Value;

use super::{Pass, Registrar};

#[derive(Clone, Copy, Debug)]
pub struct Spread {
    pub by: &'static str,
    pub times: fn(&Value) -> f64,
}

pub type PassOn = fn(&Value, &Value) -> bool;

impl Registrar {
    pub fn pass(&mut self, name: &str, place: &str) -> &mut Self {
        self.passes.push(Pass {
            name: name.into(),
            place: place.into(),
            kind: String::new(),
            shader: "",
            steps: Vec::new(),
            declared: None,
            on: None,
            spread: None,
            covers: None,
        });
        self
    }

    pub fn pass_declares(&mut self, terms: Option<crate::cost::Terms>) -> &mut Self {
        if let Some(last) = self.passes.last_mut() {
            last.declared = terms;
        }
        self
    }

    pub fn pass_on(&mut self, on: Option<PassOn>) -> &mut Self {
        if let Some(last) = self.passes.last_mut() {
            last.on = on;
        }
        self
    }

    pub fn pass_covers(&mut self, covers: Option<fn(&Value) -> f64>) -> &mut Self {
        if let Some(last) = self.passes.last_mut() {
            last.covers = covers;
        }
        self
    }

    pub fn pass_spread(&mut self, by: &'static str, times: fn(&Value) -> f64) -> &mut Self {
        if let Some(last) = self.passes.last_mut() {
            last.spread = Some(Spread { by, times });
        }
        self
    }
}
