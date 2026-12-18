use std::path::PathBuf;

use serde_json::{json, Value};

use super::issue;

pub(crate) fn read_payload(path: &PathBuf) -> Result<Value, Vec<Value>> {
    let refused = |actual: Value, why: String| vec![issue("out_of_range", "doc", actual, &why)];
    let text = std::fs::read_to_string(path).map_err(|e| refused(json!(path), e.to_string()))?;
    let mut doc: Value =
        serde_json::from_str(&text).map_err(|e| refused(Value::Null, e.to_string()))?;
    shaped(&mut doc)
        .map_err(|(code, path)| vec![issue(code, &path, Value::Null, "unread shapes")])?;
    Ok(doc)
}

pub(crate) fn shaped(doc: &mut Value) -> Result<(), (&'static str, String)> {
    let Some(map) = doc.as_object_mut() else {
        return Ok(());
    };
    deep_canvas_marks::data::geo::inlined(map, &crate::effects::authored::asset)
        .map_err(|r| (r.code, r.path))
}
