use deep_canvas::camera::Offsets;
use deep_canvas_scene3d::follow::meshes;
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use serde_json::{json, Value};

fn walker_carrying_a_lamp(moving: &str) -> Value {
    let block = |id: &str, parent: Option<&str>| {
        json!({"id": id, "kind": "mark.box@1", "layer": "main", "order": id, "name": id, "parent": parent,
            "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0, 0]}})
    };
    json!({
        "format": 1, "profile": "scene", "size": [64, 64], "camera": "eyes",
        "transport": {"span": "1s"},
        "layers": {"main": {"writer": "author", "title": "Main", "order": "a0"}},
        "collections": {"walker": {"members": ["body"]}},
        "items": {
            "eyes": {"id": "eyes", "kind": "camera@1", "layer": "main", "order": "a0", "name": "Eyes",
                "params": {"projection": "perspective", "position": [0, 0, 4], "target": [0, 0, 0], "leaves_out": ["walker"]}},
            "body": block("body", None), "lamp": block("lamp", Some("body")), "road": block("road", None)
        },
        "channels": {"stride": {"target": moving, "type": "f32", "keys": {
            "a": {"t": "0s", "value": 1, "interp": "linear"}, "b": {"t": "1s", "value": 2, "interp": "linear"}}}}
    })
}

#[test]
fn a_view_its_viewer_turns_still_leaves_out_the_walker_and_the_lamp_it_carries() {
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let turned = Offsets {
        azimuth: 20.0,
        ..Offsets::default()
    };
    let drawn = ["items/body/at/pos/0", "items/road/params/size/0"].map(|moving| {
        let mut labels = Labels::new();
        let mut frames = Frames::new(&walker_carrying_a_lamp(moving), &look, &mut labels).unwrap();
        let fast = frames.is_fast();
        let scene = frames.at(0, [64, 64], &turned, &mut labels).unwrap();
        let ids: Vec<String> = meshes(scene).into_iter().map(|(id, _)| id).collect();
        (fast, ids.join(" "))
    });
    assert_eq!(drawn, [(true, "road".into()), (false, "road".into())]);
}
