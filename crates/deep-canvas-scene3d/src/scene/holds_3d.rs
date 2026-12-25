use serde_json::Value;

use super::is_3d;

fn is_3d_or_contributed(kind: &str) -> bool {
    is_3d(kind)
        || crate::contributed::draws(kind)
        || matches!(
            kind,
            "mesh.asset@1" | "mesh.sequence@1" | "mesh.logic@1" | "mesh.ribbon@1"
        )
}

pub fn has_3d(doc: &Value) -> bool {
    super::mapped::spread(doc) || marks_3d(doc)
}

pub fn holds_nothing_3d(doc: &Value) -> bool {
    let kinds = doc.get("items").and_then(Value::as_object);
    !has_3d(doc)
        && !(kinds.into_iter().flatten())
            .filter_map(|(_, item)| item.get("kind")?.as_str())
            .any(|kind| crate::spec::SCENE3D.contains(&kind))
}

fn marks_3d(doc: &Value) -> bool {
    doc.get("items")
        .and_then(Value::as_object)
        .is_some_and(|items| {
            items.values().any(|i| {
                i.get("kind")
                    .and_then(Value::as_str)
                    .is_some_and(is_3d_or_contributed)
            })
        })
}
