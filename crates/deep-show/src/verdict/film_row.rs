use serde_json::{json, Map, Value};

use super::done;
use crate::hub::Requirement;

pub(super) fn film_row(
    r: &Requirement,
    issues: &[Value],
    blocked: &[Value],
    not_run: &[&str],
) -> Value {
    let mut row = Map::new();
    row.insert("id".into(), json!(r.id));
    row.insert("kind".into(), r.check["kind"].clone());
    row.insert("machines".into(), json!("any"));
    row.insert("determinism".into(), json!("exact"));
    row.insert("issues".into(), json!(issues));
    if !not_run.is_empty() {
        row.insert("not_run".into(), json!(not_run));
    }
    if !blocked.is_empty() {
        return done(row, "BLOCKED", blocked.to_vec());
    }
    let result = if issues.iter().any(|i| i["severity"] == "error") {
        "FAIL"
    } else {
        "PASS"
    };
    done(row, result, Vec::new())
}
