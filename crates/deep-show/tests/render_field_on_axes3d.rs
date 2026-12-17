use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const FIELD: &str = "01JB1978F0000000000000000A";
const BARE: &str = "01JB1978F0000000000000000B";
const SIZE: [u32; 2] = [640, 360];

fn scene(with_field: bool) -> Value {
    let item = |id: &str, order: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": order, "kind": kind, "params": params});
    let scale = |id: &str, order: &str| {
        item(
            id,
            order,
            "scale@1",
            json!({"type": "linear", "domain": [-4, 4], "range": &id[..1], "nice": false}),
        )
    };
    let mut items = json!({
        "cam": item("cam", "a0", "camera@1", json!({"projection": "orthographic", "target": [0, 0, 0],
                    "orbit": {"azimuth": 35, "elevation": 25, "distance": 30}, "view_width": 14, "near": 0.1, "far": 200})),
        "sky": item("sky", "a1", "sky@1", json!({"top": [0.9, 0.9, 0.9, 1], "low": [0.9, 0.9, 0.9, 1],
                    "ambient_top": [0.6, 0.6, 0.6], "ambient_low": [0.3, 0.3, 0.3]})),
        "xs": scale("xs", "a2"), "ys": scale("ys", "a3"), "zs": scale("zs", "a4"),
        "axes": item("axes", "a5", "axes3d@1", json!({"x": "xs", "y": "ys", "z": "zs", "lengths": [8, 8, 8], "up": "z"})),
    });
    if with_field {
        items["field"] = item(
            "field",
            "a6",
            "vector_field@1",
            json!({"fn": {"x": "x / 2", "y": "0 - y / 2", "z": "0"}, "axes": "axes",
                   "arrows": {"grid": {"x": [-3, 3, 1], "y": [-3, 3, 1], "z": [0, 0, 1]},
                              "color": {"by": "magnitude", "ramp": ["ink", "ink"], "domain": [0, 2]}}}),
        );
    }
    json!({"format": 1, "profile": "scene", "title": "Field on axes", "description": "A slope field drawn on 3D axes.",
           "size": SIZE, "camera": "cam", "requires": {"modules": {"data": "^1", "scene3d": "^1"}}, "items": items})
}

#[test]
fn a_vector_field_on_3d_axes_draws_its_arrows() {
    let root = std::env::temp_dir().join(format!("deep-show-field-axes3d-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the store");
    let show = |doc: &str, with_field: bool| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc,
        "document": scene(with_field), "size": SIZE, "include": ["issues", "pixels"]})
    };
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}, "side": {"rect": [0, 0, 800, 600]}},
        "docs": {FIELD: {"panel": "main"}, BARE: {"panel": "side"}},
        "calls": [show(FIELD, true), show(BARE, false)],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    let replies = &answer["replies"];
    let ink = |i: usize| {
        assert_eq!(
            replies[i]["outcome"], "presented",
            "reply {i} is presented: {}",
            replies[i]
        );
        let sha = replies[i]["snapshots"][0]["sha256"]
            .as_str()
            .unwrap_or_else(|| panic!("reply {i} draws a frame: {}", replies[i]));
        let png = std::fs::read(root.join(&sha[..2]).join(&sha[2..])).expect("the snapshot");
        image::load_from_memory(&png)
            .expect("a PNG")
            .to_rgb8()
            .pixels()
            .filter(|p| p.0.iter().all(|c| *c < 80))
            .count()
    };
    let (field, bare) = (ink(0), ink(1));
    let _ = std::fs::remove_dir_all(&root);
    assert!(
        field >= bare + 100,
        "the field's 49 arrows add their ink to the axes: {field} ink pixels with them, {bare} without"
    );
}
