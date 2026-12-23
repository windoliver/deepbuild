use std::sync::Arc;

use serde_json::{json, Value};

use crate::canon::{self, NoShape};

pub fn canonical(value: &Value) -> Vec<u8> {
    canon::canonical_bytes(value, &NoShape)
        .unwrap_or_else(|_| serde_json::to_vec(value).unwrap_or_default())
}

pub(super) fn without_negative_zero(value: &mut Value) {
    match value {
        Value::Number(n) if is_float_zero(n) => *value = json!(0),
        Value::Array(list) => list.iter_mut().for_each(without_negative_zero),
        Value::Object(map) => map.values_mut().for_each(without_negative_zero),
        _ => {}
    }
}

fn is_float_zero(n: &serde_json::Number) -> bool {
    n.is_f64() && n.as_f64() == Some(0.0)
}

fn holds_float_zero(value: &Value) -> bool {
    match value {
        Value::Number(n) => is_float_zero(n),
        Value::Array(list) => list.iter().any(holds_float_zero),
        Value::Object(map) => map.values().any(holds_float_zero),
        _ => false,
    }
}

pub fn with_whole_zeros(mut held: Arc<Value>) -> Arc<Value> {
    if holds_float_zero(&held) {
        without_negative_zero(Arc::make_mut(&mut held));
    }
    held
}
