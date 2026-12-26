/// The kinds [`super::frame`] reads: every other kind is one the marks module doesn't know.
pub const KINDS: &[&str] = &[
    "rect@1",
    "circle@1",
    "path@1",
    "text@1",
    "image@1",
    "marks@1",
    "axis@1",
    "scale@1",
    "mask@1",
    "group@1",
    "star@1",
    "frame@1",
    "series@1",
    "matte@1",
    "axes3d@1",
    "vector_field@1",
    "grid_image@1",
    "sources@1",
    "nine_patch@1",
];

/// The kinds of [`KINDS`] the data module owns: R1's mark sets, scales and axes, which marks2d
/// draws for it (the data module's manifest). A build without the data module lacks them.
pub const DATA_KINDS: &[&str] = &[
    "marks@1",
    "axis@1",
    "scale@1",
    "axes3d@1",
    "vector_field@1",
    "grid_image@1",
    "sources@1",
];

/// The canvas module that owns one of [`KINDS`]: the data module's, or marks2d's.
pub fn module_of(kind: &str) -> &'static str {
    if DATA_KINDS.contains(&kind) {
        "data"
    } else {
        "marks2d"
    }
}

pub fn items_2d(doc: &serde_json::Value, keep: impl Fn(&str) -> bool) -> serde_json::Value {
    use serde_json::Value;
    let mut out = doc.clone();
    if let Some(items) = out.get_mut("items").and_then(Value::as_object_mut) {
        items.retain(|id, item| {
            let kind = item.get("kind").and_then(Value::as_str).unwrap_or("");
            keep(id) && (KINDS.contains(&kind) || deep_canvas_geo::map::is_map(item))
        });
    }
    if let Some(Value::Object(mut constraints)) = out.get("constraints").cloned() {
        let kept = |id: &str| out["items"].get(id).is_some();
        constraints.retain(|_, c| c["owner"].as_str().is_some_and(kept));
        out["constraints"] = constraints.into();
    }
    let stages = (out.get_mut("controls").and_then(Value::as_object_mut))
        .into_iter()
        .flat_map(|controls| controls.values_mut())
        .filter_map(|control| control.get_mut("stages")?.as_object_mut())
        .flat_map(|stages| stages.values_mut());
    for stage in stages.filter_map(Value::as_object_mut) {
        stage.remove("shot");
    }
    out
}
