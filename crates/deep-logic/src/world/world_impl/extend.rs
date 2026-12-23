use serde_json::Value;

pub(super) fn extend(v: &mut Value, fields: Value) {
    if let (Some(o), Value::Object(f)) = (v.as_object_mut(), fields) {
        o.extend(f);
    }
}
