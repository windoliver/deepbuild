mod common;

use serde_json::{json, Value};

const DOC: &str = "01JC6113P00000000000000001";

fn trail_beside_an_unknown_kind() -> Value {
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": id, "params": params});
    let mut lamp = item(
        "mark.box@1",
        "lamp",
        json!({"size": [0.3, 0.3, 0.3], "paint": {"fill": {"role": "lamp"}}}),
    );
    lamp["at"] = json!({"pos": [0, 1, 0]});
    let mut sparkles = item(
        "particles@1",
        "sparkles",
        json!({
        "count": 4096, "life": [0.6, 1.4], "size": 3, "opacity": 1,
        "color": [{"at": 0, "role": "spark"}, {"at": 1, "role": "glint"}],
        "emit": {"anchor": "lamp", "shape": "sphere", "rate": 900, "span": 3},
        "motion": {"drift": {"amplitude": 0.4, "frequency": 0.7}}, "draw": "spark", "seed": 17}),
    );
    sparkles["at"] = json!({"pos": [0, 1.2, 0]});
    json!({"format": 1, "profile": "figure", "title": "Trail", "description": "A sparkle trail over a lamp.",
    "size": [800, 600], "camera": "cam", "seed": 7, "transport": {"span": "3s"},
    "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
    "items": {
        "cam": item("camera@1", "cam", json!({"projection": "perspective", "position": [0, 2, 9], "target": [0, 1.2, 0], "fov": 45})),
        "lamp": lamp,
        "sparkles": sparkles,
        "mystery": item("made.up@1", "mystery", json!({})),
    }})
}

fn presented(document: Value) -> (Value, Value) {
    let store = common::Store::new("6113");
    let show =
        json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": document}});
    let answer = common::canvas(&[common::world(&store.0, DOC), show]).remove(1);
    let scene = common::scene(&store.0, &answer["presented"]);
    (answer["reply"].clone(), scene)
}

fn skipped_kinds(reply: &Value) -> Vec<String> {
    (reply["notices"].as_array().into_iter().flatten())
        .filter(|n| n["code"] == "unknown_kind")
        .filter_map(|n| n["actual"].as_str().map(str::to_string))
        .collect()
}

fn drawn_items(scene: &Value) -> Vec<String> {
    let mut ids: Vec<String> = scene["items"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(id, _)| id.clone())
        .collect();
    ids.sort();
    ids
}

#[test]
fn a_kind_the_build_does_not_know_is_still_named_and_left_out_of_the_scene() {
    let (reply, scene) = presented(trail_beside_an_unknown_kind());
    assert_eq!(
        skipped_kinds(&reply),
        vec!["made.up@1".to_string()],
        "{reply}"
    );
    assert_eq!(drawn_items(&scene), ["cam", "lamp", "sparkles"], "{reply}");
}
