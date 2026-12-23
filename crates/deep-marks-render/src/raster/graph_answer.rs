use std::collections::BTreeMap;

use deep_canvas_graph::view::Drawn;
use serde_json::{json, Value};

pub(super) fn graph_answer(g: &Drawn) -> Value {
    let boxes = |m: &BTreeMap<String, [f64; 4]>| {
        Value::Object(m.iter().map(|(k, b)| (k.clone(), json!(b))).collect())
    };
    json!({
        "nodes": boxes(&g.nodes),
        "groups": Value::Object(g.groups.iter().map(|(k, b)| {
            (k.clone(), json!({"box": b.rect, "title": b.title}))
        }).collect()),
        "routes": Value::Object(g.routes.iter().map(|(k, r)| {
            (k.clone(), json!(r.iter().map(|p| [p.0, p.1]).collect::<Vec<_>>()))
        }).collect()),
    })
}
