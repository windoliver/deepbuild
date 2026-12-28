use std::time::Instant;

use deep_canvas::document::Issue;
use deep_canvas_marks::terrain::{expand, Plant, KIND};
use serde_json::{json, Map, Value};

pub(crate) fn expand_all(
    doc: &Map<String, Value>,
    plant: Plant,
) -> (Vec<Value>, Vec<Issue>, Value) {
    let (mut expansions, mut issues, mut expand_ms) = (Vec::new(), Vec::new(), Map::new());
    let items = doc.get("items").and_then(Value::as_object);
    for (id, item) in items.into_iter().flatten() {
        if item.get("kind").and_then(Value::as_str) != Some(KIND) {
            continue;
        }
        let start = Instant::now();
        let expanded = expand(id, item, plant);
        expand_ms.insert(id.clone(), json!(start.elapsed().as_secs_f64() * 1000.0));
        match expanded {
            Ok((name, set)) => expansions.push(json!({"instance": id, "derived": {name: set}})),
            Err(r) => issues.push(Issue::error(r.code, id, r.path, *r.actual, &r.message)),
        }
    }
    (expansions, issues, Value::Object(expand_ms))
}
