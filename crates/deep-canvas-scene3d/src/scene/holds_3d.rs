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
        || entries_in(doc.get("items")).any(|(_, item)| sky_video(item))
}

fn sky_video(item: &Value) -> bool {
    item.get("kind").and_then(Value::as_str) == Some("sky@1")
        && item.pointer("/params/background/video").is_some()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::has_3d;

    fn camera_and_sky(sky: serde_json::Value) -> serde_json::Value {
        json!({"items": {
            "cam": {"kind": "camera@1", "params": {"position": [0, 0, 0], "target": [0, 0, -1]}},
            "sky": {"kind": "sky@1", "params": sky}}})
    }

    #[test]
    fn a_camera_under_a_sky_video_is_a_3d_scene_and_under_a_plain_sky_is_not() {
        let video = json!({"background": {"video": {"asset": "ab".repeat(32)}}});
        assert!(has_3d(&camera_and_sky(video)));
        assert!(!has_3d(&camera_and_sky(json!({"ambient_top": [0, 0, 0]}))));
        assert!(!has_3d(
            &json!({"items": {"pic": {"kind": "image@1", "params": {"background": {"video": {}}}}}})
        ));
    }
}
