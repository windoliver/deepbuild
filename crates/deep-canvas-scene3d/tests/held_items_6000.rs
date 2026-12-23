use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use serde_json::{json, Value};

fn eyes_with_a_kit(turned: f64) -> Value {
    let block = |id: &str, parent: Option<&str>, at: [f64; 3]| {
        json!({"id": id, "kind": "mark.box@1", "layer": "main", "order": id, "name": id, "parent": parent,
            "params": {"size": [0.1, 0.1, 0.1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": at}})
    };
    json!({
        "format": 1, "profile": "scene", "size": [100, 100], "camera": "eyes", "transport": {"span": "1s"},
        "layers": {"main": {"writer": "author", "title": "Main", "order": "a0"}},
        "collections": {"kit": {"members": ["torch", "mug"], "held": {"camera": "eyes", "fov": 90, "depth": [0.05, 3]}}},
        "items": {
            "eyes": {"id": "eyes", "kind": "camera@1", "layer": "main", "order": "a0", "name": "eyes",
                "params": {"projection": "perspective", "position": [4, 2, 0], "target": [4.0 + turned, 2, turned - 1.0], "fov": 30}},
            "torch": block("torch", None, [0.0, 0.0, -1.0]), "lens": block("lens", Some("torch"), [0.0, 0.5, 0.0]),
            "mug": block("mug", None, [-0.5, 0.0, -1.0]), "road": block("road", None, [4.0, 2.0, -4.0])
        },
        "channels": {"raise": {"target": "items/torch/at/pos/1", "type": "f32", "keys": {
            "a": {"t": "0s", "value": 0, "interp": "linear"}, "b": {"t": "1s", "value": 1, "interp": "linear"}}}}
    })
}

fn at(doc: &Value, seconds: f64) -> Scene {
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let mut labels = Labels::new();
    let mut frames = Frames::new(doc, &look, &mut labels).unwrap();
    let t = (seconds * deep_canvas::grammar::FLICKS_PER_SECOND as f64) as i64;
    let still = Default::default();
    frames.at(0, [100, 100], &still, &mut labels).unwrap();
    frames.at(t, [100, 100], &still, &mut labels).unwrap();
    frames.scene().clone()
}

fn named_at(scene: &Scene, pixel: [f64; 2]) -> Vec<String> {
    let hits = deep_canvas_scene3d::hit::through(scene, &[(pixel, true)]);
    hits.concat().into_iter().map(|h| h.item).collect()
}

#[test]
fn a_held_collection_stays_at_its_place_in_the_picture_with_the_children_its_members_carry() {
    for turned in [0.0, 1.0] {
        let scene = at(&eyes_with_a_kit(turned), 0.0);
        let places =
            [[50.0, 50.0], [50.0, 25.0], [25.0, 50.0]].map(|p| named_at(&scene, p).join(" "));
        assert_eq!(
            places,
            ["torch", "lens", "mug"],
            "the eyes turned by {turned}"
        );
    }
}

#[test]
fn a_channel_raises_a_held_item_in_the_picture_and_uncovers_what_the_scene_has_there() {
    let raised = at(&eyes_with_a_kit(0.0), 0.5);
    assert_eq!(named_at(&raised, [50.0, 25.0]), ["torch"]);
    assert_eq!(named_at(&raised, [50.0, 50.0]), ["road"]);
}
