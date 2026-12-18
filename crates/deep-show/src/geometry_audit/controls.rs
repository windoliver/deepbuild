use serde_json::{json, Value};

pub(crate) fn with_control(doc: &Value, id: &str, value: f64) -> Value {
    let mut out = doc.clone();
    if let Some(c) = out
        .pointer_mut(&format!("/controls/{id}"))
        .and_then(Value::as_object_mut)
    {
        let named = |list: Vec<String>| {
            let at = usize::try_from(value as i64).ok();
            at.and_then(|i| list.get(i).cloned()).map(Value::String)
        };
        let set = match c.get("kind").and_then(Value::as_str) {
            Some("toggle") => Some(Value::Bool(value != 0.0)),
            Some("choice") => named(option_names(c.get("options"))),
            Some("stages") => named(stage_names(c)),
            _ => None,
        };
        c.insert("default".into(), set.unwrap_or_else(|| json!(value)));
    }
    out
}

pub(super) fn angle_as_control(doc: &Value, spread: &str) -> (Value, String) {
    let target = format!("items/{spread}/params/angle");
    let id = format!("{spread}-angle");
    let mut out = doc.clone();
    for section in ["drivers", "channels"] {
        if let Some(m) = out.get_mut(section).and_then(Value::as_object_mut) {
            m.retain(|_, w| w["target"] != target.as_str());
        }
    }
    if let Some(m) = out.as_object_mut() {
        let controls = m.entry("controls").or_insert_with(|| json!({}));
        controls[&id] = json!({"kind": "slider", "class": "document", "label": id, "range": [0, 180], "default": 0});
        let drivers = m.entry("drivers").or_insert_with(|| json!({}));
        drivers[&id] = json!({"target": target, "expr": "v", "vars": {"v": format!("controls/{id}/value")}, "fallback": 0});
    }
    (out, id)
}

pub(super) fn option_names(options: Option<&Value>) -> Vec<String> {
    let list = options.and_then(Value::as_array).into_iter().flatten();
    list.filter_map(Value::as_str).map(str::to_string).collect()
}

pub(super) fn stage_names(control: &serde_json::Map<String, Value>) -> Vec<String> {
    let stages = control.get("stages").and_then(Value::as_object);
    stages
        .into_iter()
        .flatten()
        .map(|(k, _)| k.clone())
        .collect()
}
