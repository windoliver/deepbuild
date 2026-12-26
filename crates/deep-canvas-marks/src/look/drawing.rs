use std::sync::Arc;

use serde_json::{Map, Value};

use super::Refusal;

pub(super) fn drawing_of(def: &Map<String, Value>) -> Option<Arc<Value>> {
    let drawn = ["ground", "lines", "time"].iter();
    let drawn = drawn.copied().any(|field| def.contains_key(field));
    drawn.then(|| Arc::new(Value::Object(def.clone())))
}

pub(super) fn drawn_fields(def: &Map<String, Value>) -> Result<(), Refusal> {
    let mut drawn = Value::Object(def.clone());
    deep_canvas::grammar::lower_frame_literals(&mut drawn, (1920, 1080));
    match &drawn {
        Value::Object(drawn) => deep_canvas_drawn::spec::check(drawn).map_err(|r| match r.code {
            "out_of_range" => Refusal::Range(r.path),
            _ => Refusal::Bad(r.path),
        }),
        _ => Ok(()),
    }
}
