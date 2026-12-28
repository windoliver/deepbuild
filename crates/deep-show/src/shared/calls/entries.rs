use deep_canvas::document::ID_MAPS;
use serde_json::Value;

pub(super) fn entry_deletes(mut patch: Value, doc: &Value) -> (Value, Vec<(String, String)>) {
    let mut entries = Vec::new();
    if let Some(ops) = patch.get_mut("ops").and_then(Value::as_array_mut) {
        ops.retain(|op| {
            if op.get("op").and_then(Value::as_str) != Some("delete") {
                return true;
            }
            let Some(id) = op.get("id").and_then(Value::as_str) else {
                return true;
            };
            if doc["items"].get(id).is_some() {
                return true;
            }
            match ID_MAPS
                .iter()
                .find(|m| doc.get(**m).and_then(|x| x.get(id)).is_some())
            {
                Some(map) => {
                    entries.push((map.to_string(), id.to_string()));
                    false
                }
                None => true,
            }
        });
    }
    (patch, entries)
}
