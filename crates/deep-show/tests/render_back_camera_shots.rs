mod common;

use serde_json::{json, Value};

const DOC: &str = "01JB4867H0000000000000000G";

fn scene(shots: bool, camera: &str) -> Value {
    let item = |id: &str, order: &str, kind: &str, params: Value, at: Value| json!({"id": id, "name": id, "order": order, "kind": kind, "params": params, "at": at});
    let cam = |id: &str, order: &str, position: Value| {
        json!({"id": id, "name": id, "order": order, "kind": "camera@1",
        "params": {"projection": "perspective", "position": position, "target": [0, 0, 0], "fov": 40}})
    };
    let mut doc = json!({"format": 1, "profile": "scene", "title": "Two views", "description": "A box seen by two cameras.",
           "size": [160, 120], "camera": camera, "transport": {"span": "2s", "frame_rate": [30, 1]},
           "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
           "items": {
               "cam": cam("cam", "a0", json!([0, 0, 6])),
               "alt": cam("alt", "a1", json!([0, 6, 0.01])),
               "box": item("box", "a2", "mark.box@1", json!({"size": [1, 0.2, 2], "paint": {"fill": {"role": "ink"}}}), json!({"pos": [0, 0, 0]}))}});
    if shots {
        doc["shots"] = json!({"open": {"start": "0s", "end": "2s", "camera": "cam", "move": "hold",
            "target": [0, 0, 0], "orbit": {"azimuth": 0, "elevation": 0, "distance": 6}}});
    }
    doc
}

#[test]
fn render_back_through_a_named_camera_draws_its_view_while_shots_pose_another() {
    let root = common::temp("render-back-camera-shots");
    const PLAIN: &str = "01JB4867H0000000000000000H";
    let scenario = json!({
        "evidence": root,
        "sessions": common::alpha(),
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}, PLAIN: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene(true, "cam"), "include": ["issues"]},
            {"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": 0, "rev": 1, "size": [160, 120]},
            {"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": 0, "rev": 1, "size": [160, 120], "camera": "alt"},
            {"call": "deep_show", "session": "sess-alpha", "doc": PLAIN, "document": scene(false, "alt"), "include": ["issues"]},
            {"call": "render_back", "session": "sess-alpha", "doc": PLAIN, "t": 0, "rev": 1, "size": [160, 120]},
        ],
    });
    let answer = common::run(&scenario);
    let _ = std::fs::remove_dir_all(&root);
    let [shot, named, alone] = [1, 2, 4].map(|i| common::frame_hash(&answer, i));
    assert_ne!(shot, alone, "the two cameras see the box differently");
    assert_eq!(
        named, alone,
        "render-back through alt draws alt's view, not the shot's camera"
    );
}

#[test]
fn a_frame_read_back_while_a_shot_is_on_shows_the_scene_deep_show_presents() {
    let root = common::temp("read-back-in-a-shot");
    let calls = json!([
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene(true, "cam"), "include": ["pixels"]},
        {"call": "eval", "doc": DOC, "t": 0, "pixels": true},
    ]);
    let answer = common::run(&common::scenario(&root, &[DOC], calls));
    let ink = common::ink(&root, &answer, 0);
    let _ = std::fs::remove_dir_all(&root);
    assert!(ink > 0, "the box is in the picture");
    let [presented, read_back] = [0, 1].map(|i| common::frame_hash(&answer, i));
    assert_eq!(read_back, presented);
}
