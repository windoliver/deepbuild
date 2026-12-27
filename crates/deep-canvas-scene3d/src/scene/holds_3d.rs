use deep_canvas::document::entries_in;
use serde_json::Value;

use super::is_3d;

fn is_3d_or_contributed(kind: &str) -> bool {
    is_3d(kind)
        || crate::contributed::draws(kind)
        || crate::building::KINDS.contains(&kind)
        || matches!(
            kind,
            "mesh.asset@1" | "mesh.sequence@1" | "mesh.logic@1" | "mesh.ribbon@1"
        )
}

pub fn has_3d(doc: &Value) -> bool {
    super::mapped::spread(doc) || marks_3d(doc)
}

fn kinds(doc: &Value) -> impl Iterator<Item = &str> {
    entries_in(doc.get("items")).filter_map(|(_, item)| item.get("kind")?.as_str())
}

pub fn holds_nothing_3d(doc: &Value) -> bool {
    !has_3d(doc) && !kinds(doc).any(|kind| crate::spec::SCENE3D.contains(&kind))
}

pub fn holds_only_3d(doc: &Value) -> bool {
    kinds(doc).all(|kind| {
        kind == "camera@1" || is_3d_or_contributed(kind) || crate::spec::SCENE3D.contains(&kind)
    })
}

fn marks_3d(doc: &Value) -> bool {
    kinds(doc).any(is_3d_or_contributed)
}
