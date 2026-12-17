use deep_canvas_effects::graph::{inline_functions, Functions};
use serde_json::{json, Value};

use crate::Planted;

pub(crate) fn plant(mut doc: Value, planted: Option<Planted>) -> Value {
    if planted != Some(Planted::BumpUnbounded) {
        return doc;
    }
    let mut functions = Functions::new();
    functions.insert("core.bump@1".into(), unbounded());
    let items = doc.get_mut("items").and_then(Value::as_object_mut);
    for item in items.into_iter().flat_map(|m| m.values_mut()) {
        if !item["kind"].as_str().is_some_and(|k| k.starts_with("gpu.")) {
            continue;
        }
        if let Ok(params) = inline_functions(&item["params"], &functions, false) {
            item["params"] = params;
        }
    }
    doc
}

fn unbounded() -> Value {
    let mut bump = deep_canvas_scene3d::gpu::functions()
        .remove("core.bump@1")
        .unwrap_or_default();
    if let Some(steps) = bump["steps"].as_object_mut() {
        steps.retain(|id, _| !BOUNDS.contains(&id.as_str()));
        for (id, op, x) in [
            ("n", "normalize@1", "n0"),
            ("sx", "ddx@1", "p"),
            ("sy", "ddy@1", "p"),
            ("hx", "ddx@1", "height"),
            ("hy", "ddy@1", "height"),
            ("nb", "normalize@1", "nb0"),
        ] {
            steps.insert(id.into(), json!({"op": op, "args": {"x": x}}));
        }
    }
    bump
}

const BOUNDS: [&str; 14] = [
    "nl", "nl1", "ni", "nu", "pc", "sx0", "sy0", "hc", "hx0", "hy0", "bl", "bl1", "bi", "bu",
];
