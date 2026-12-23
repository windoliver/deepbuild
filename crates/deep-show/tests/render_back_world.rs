//! Render-back of a 3D scene draws each item where its world's output puts it at the frame's time,
//! as `deep_show` draws it (#2293's outputs, read back at a time): a ball kicked across a floor,
//! its pose an output to the scene's ball, is drawn at 0.5 s three metres on, not at its kick spot.

mod common;

use serde_json::{json, Value};

const DOC: &str = "01JB0522F0000000000000000B";

fn scene() -> Value {
    let world = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4, "gravity": [0, -9.81, 0],
        "mode": "dynamic", "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 16, "particles": 0},
        "contact_materials": {"ground": {"friction": 0.6, "restitution": 0, "density": 1000},
                              "leather": {"friction": 0.5, "restitution": 0.4, "density": 80}},
        "shapes": {"floor": {"kind": "box", "half": [30, 0.1, 30]}, "ball": {"kind": "sphere", "radius": 0.11}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "ground"}], "pose": {"pos": [0, -0.1, 0]}},
            "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "leather"}], "pose": {"pos": [0, 0.11, 0]},
                     "mass": 0.43, "velocity": {"linear": [6, 3, 0.4]}}},
        "outputs": {"ball": {"from": "ball", "read": "pose", "to": "items/ball/at"}}});
    let item = |id: &str, order: &str, kind: &str, params: Value, at: Value| json!({"id": id, "name": id, "order": order, "kind": kind, "params": params, "at": at});
    json!({"format": 1, "profile": "scene", "title": "Kicked", "description": "A ball kicked across a floor.",
           "size": [320, 180], "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
           "requires": {"modules": {"scene3d": "^1"}}, "worlds": {"lab": world},
           "items": {
               "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                       "params": {"projection": "perspective", "position": [4, 3, 14], "target": [4, 0.5, 0], "fov": 40}},
               "ground": item("ground", "a1", "mark.box@1", json!({"size": [18, 0.2, 7], "paint": {"fill": {"role": "muted"}}}), json!({"pos": [4, -0.1, 0]})),
               "ball": item("ball", "a2", "mark.sphere@1", json!({"size": [0.6, 0.6, 0.6], "paint": {"fill": {"role": "ink"}}}), json!({"pos": [0, 0.11, 0]}))}})
}

#[test]
fn render_back_draws_a_body_where_its_world_puts_it() {
    let root = common::temp("render-back-world");
    let half = 705_600_000 / 2;
    let back = |t: i64| json!({"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": t, "rev": 1, "size": [320, 180]});
    let calls = json!([
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene(), "include": ["issues"]},
        back(0),
        back(half),
        // The same document again, drawn at 0.5 s: deep_show's own 3D frame, outputs applied.
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene(), "t": "0.5s",
         "size": [320, 180], "include": ["pixels"]},
    ]);
    let answer = common::run(&common::scenario(&root, &[DOC], calls));
    let _ = std::fs::remove_dir_all(&root);
    let first = &answer["replies"][0];
    assert_eq!(
        first["outcome"], "presented",
        "the scene is presented: {first}"
    );
    let [start, moved, shown] = [1, 2, 3].map(|i| common::frame_hash(&answer, i));
    assert_ne!(start, moved, "at 0.5 s the ball has moved three metres from its kick spot, so the frame differs from 0 s");
    assert_eq!(moved, shown, "render-back at 0.5 s draws the frame deep_show draws at 0.5 s, the ball where its world puts it");
}

#[cfg(target_os = "macos")]
#[test]
fn the_window_draws_a_body_where_render_back_draws_it() {
    let half = 705_600_000 / 2;
    let scenario = json!({
        "display": [320, 180],
        "window": [320, 180],
        "panels": {"main": {"rect": [0, 0, 320, 180]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene(), "include": ["issues"]},
            {"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": half, "rev": 1, "size": [320, 180]},
        ],
        "t": half,
    });
    let (_, answer) = common::window("window-world", scenario);
    let ball = |rows: &Value, what: &str| -> Vec<f64> {
        let row = (rows.as_array().into_iter().flatten())
            .find(|r| r["id"] == "ball")
            .unwrap_or_else(|| panic!("{what} lists the ball: {rows}"));
        (row["box"].as_array().into_iter().flatten())
            .filter_map(Value::as_f64)
            .collect()
    };
    let window = ball(&answer["items"], "the window");
    let back = ball(&answer["replies"][1]["visible"], "render_back at 0.5 s");
    assert!(
        window.len() == 4 && window.iter().zip(&back).all(|(a, b)| (a - b).abs() <= 1.0),
        "at 0.5 s the window draws the ball at {window:?}, render_back at {back:?}: the window must draw it where its world puts it"
    );
}
