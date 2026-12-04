use std::path::Path;

use serde_json::{json, Value};

pub(super) fn stored(dir: &str, key: &str) -> Option<Value> {
    let text = std::fs::read_to_string(Path::new(dir).join(format!("{key}.json"))).ok()?;
    serde_json::from_str(&text).ok()
}

pub(super) fn keep(dir: &str, key: &str, record: &Value) -> Result<(), Value> {
    let dir = Path::new(dir);
    std::fs::create_dir_all(dir)
        .and_then(|()| {
            let tmp = dir.join(format!("{key}.json.{}.tmp", std::process::id()));
            std::fs::write(&tmp, record.to_string())?;
            std::fs::rename(&tmp, dir.join(format!("{key}.json")))
        })
        .map_err(|e| json!({"ok": false, "code": "store", "what": format!("the bake couldn't be kept in the store: {e}")}))
}
