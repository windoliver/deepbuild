use serde_json::Value;

pub(super) fn unstamped(doc: &Value) -> Value {
    let mut payload = doc.clone();
    if let Some(d) = payload.as_object_mut() {
        d.remove("layers");
        d.remove("id");
        if let Some(Value::Object(items)) = d.get_mut("items") {
            for item in items.values_mut() {
                if let Some(i) = item.as_object_mut() {
                    i.remove("layer");
                }
            }
        }
    }
    payload
}
