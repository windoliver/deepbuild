use std::io::Write;
use std::process::{Command, Stdio};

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
    let root = std::env::temp_dir().join(format!(
        "deep-show-render-back-camera-shots-{}",
        std::process::id()
    ));
    const PLAIN: &str = "01JB4867H0000000000000000H";
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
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
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let _ = std::fs::remove_dir_all(&root);
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    let replies = &answer["replies"];
    let sha = |i: usize| {
        replies[i]["snapshots"][0]["sha256"]
            .as_str()
            .unwrap_or_else(|| panic!("reply {i} draws a frame: {}", replies[i]))
            .to_string()
    };
    let (shot, named, alone) = (sha(1), sha(2), sha(4));
    assert_ne!(shot, alone, "the two cameras see the box differently");
    assert_eq!(
        named, alone,
        "render-back through alt draws alt's view, not the shot's camera"
    );
}
