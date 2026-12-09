use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JC0687T00000000000000004";

fn lamp() -> Value {
    json!({"format": 1, "profile": "figure", "title": "Lamp", "description": "A lamp you tap.",
        "size": [800, 600], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "motion": "^1", "input": "^1"}},
        "transport": {"span": "10s", "frame_rate": [60, 1]},
        "controls": {"lit": {"kind": "toggle", "class": "document", "label": "Tap the lamp",
            "role": "switch", "default": false, "targets": {"lamp": "lamp"}}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0",
                "params": {"projection": "orthographic", "target": [0, 0, 0],
                    "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "view_width": 8}},
            "lamp": {"id": "lamp", "kind": "mark.box@1", "name": "lamp", "order": "a1",
                "params": {"size": [2, 2, 2]}, "at": {"pos": [0, 0, 0]}}}})
}

fn answers(name: &str, lines: Vec<Value>) -> (Vec<Value>, std::path::PathBuf) {
    let root = std::env::temp_dir().join(format!("deep-show-0687-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the store");
    let session = json!({"thread": "t", "name": "A", "process": {"pid": 0, "start": 0}});
    let world = json!({"world": {"evidence": root, "record": {}, "sessions": {"s": session},
        "panels": {"main": {"rect": [0, 0, 800, 600]}}, "docs": {DOC: {"panel": "main"}}}});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("canvas")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    let mut stdin = child.stdin.take().expect("stdin");
    for line in std::iter::once(world).chain(lines) {
        writeln!(stdin, "{line}").expect("written");
    }
    drop(stdin);
    let out = BufReader::new(child.stdout.take().expect("stdout"));
    let read = out
        .lines()
        .map(|l| serde_json::from_str(&l.expect("a line")).expect("JSON"))
        .collect();
    child.wait().expect("deep-show ends");
    (read, root)
}

fn input(kind: &str) -> Value {
    json!({"call": {"call": "input", "panel": "main", "event": {"type": kind, "pos": [400, 300]}, "hid": true}})
}

#[test]
fn a_tap_presents_the_revision_again_with_its_entry_on_the_scene_s_track() {
    let (a, root) = answers(
        "scene",
        vec![
            json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": lamp()}}),
            input("down"),
            input("up"),
        ],
    );
    assert_eq!(a[1]["reply"]["outcome"], "presented", "{}", a[1]);
    let up = &a[3];
    assert_eq!(
        up["reply"]["appended"][0]["control"], "lit",
        "the tap enters the toggle: {up}"
    );
    let presented = &up["reply"]["presented"];
    assert_eq!(presented["doc"], DOC, "the tap presents nothing: {up}");
    let scene = presented["layers"]
        .as_array()
        .into_iter()
        .flatten()
        .find_map(|l| l["scene"].as_str())
        .expect("a 3D layer names its scene");
    let bytes = std::fs::read(root.join(&scene[..2]).join(&scene[2..])).expect("the scene");
    let doc: Value = serde_json::from_slice(&bytes).expect("a JSON scene");
    std::fs::remove_dir_all(&root).ok();
    let track: Vec<(Value, Value)> = doc["track"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|e| (e["control"].clone(), e["value"].clone()))
        .collect();
    assert_eq!(
        track,
        vec![(json!("lit"), json!(true))],
        "the scene the app draws holds the tap"
    );
}

fn board() -> Value {
    json!({"format": 1, "profile": "board", "title": "Jar", "description": "A jar you tap.",
        "size": [800, 600],
        "requires": {"modules": {"motion": "^1", "input": "^1", "text": "^1"}},
        "transport": {"span": "10s", "frame_rate": [60, 1]},
        "data": {"j": 0},
        "controls": {"jar": {"kind": "toggle", "class": "document", "label": "Tap the jar",
            "role": "switch", "default": false, "targets": {"jar": "jar"}}},
        "drivers": {"jj": {"target": "data/j", "expr": "v*120", "vars": {"v": "controls/jar/value"}, "range": [0, 120]}},
        "items": {
            "jar": {"id": "jar", "kind": "rect@1", "name": "jar", "order": "a1",
                "params": {"box": [0, 0, 800, 600], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0, 0]}},
            "tag": {"id": "tag", "kind": "text@1", "name": "tag", "order": "a2",
                "params": {"font": "body", "size": 64, "box": {"w": 600, "h": 90}, "template": "{data/j} J"},
                "at": {"pos": [40, 130, 0]}}}})
}

#[test]
fn a_tap_on_a_board_presents_a_picture_drawn_with_its_entry() {
    let (a, root) = answers(
        "board",
        vec![
            json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": board()}}),
            input("down"),
            input("up"),
        ],
    );
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(a[1]["reply"]["outcome"], "presented", "{}", a[1]);
    let picture = |p: &Value| p["layers"][0]["picture"].as_str().map(str::to_string);
    let before = picture(&a[1]["presented"]).expect("the board's picture");
    let up = &a[3];
    assert_eq!(up["reply"]["appended"][0]["control"], "jar", "{up}");
    let after = picture(&up["reply"]["presented"]).expect("the tap presents a picture");
    assert_ne!(before, after, "the picture the app draws holds the tap");
}

fn shot_lamp() -> Value {
    let mut doc = lamp();
    doc["items"]["lamp"]["at"]["pos"] = json!([6, 0, 0]);
    doc["shots"] = json!({"s1": {"start": "0s", "end": "10s", "camera": "cam", "move": "hold",
        "target": [6, 0, 0], "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}}});
    doc
}

fn input_at(kind: &str, t: i64) -> Value {
    json!({"call": {"call": "input", "panel": "main", "event": {"type": kind, "pos": [400, 300], "t": t}, "hid": true}})
}

#[test]
fn a_tap_hits_what_the_shot_on_screen_at_its_frame_shows() {
    let t = 2 * 705_600_000;
    let (a, root) = answers(
        "shot",
        vec![
            json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": shot_lamp()}}),
            input_at("down", t),
            input_at("up", t),
        ],
    );
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(a[1]["reply"]["outcome"], "presented", "{}", a[1]);
    assert_eq!(
        a[3]["reply"]["appended"][0]["control"], "lit",
        "the shot frames the lamp at the panel's centre: {}",
        a[3]
    );
}

fn wide_lamp() -> Value {
    let mut doc = lamp();
    doc["size"] = json!([960, 632]);
    doc["items"]["lamp"]["params"]["size"] = json!([0.4, 0.4, 0.4]);
    doc
}

fn input_on(kind: &str, pos: [f64; 2]) -> Value {
    json!({"call": {"call": "input", "panel": "main", "event": {"type": kind, "pos": pos}, "hid": true}})
}

#[test]
fn a_tap_hits_where_the_frame_fitted_to_the_panel_draws_the_lamp() {
    let centre = [400.0, 632.0 * (800.0 / 960.0) / 2.0];
    let (a, root) = answers(
        "fitted",
        vec![
            json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": wide_lamp()}}),
            input_on("down", centre),
            input_on("up", centre),
        ],
    );
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(a[1]["reply"]["outcome"], "presented", "{}", a[1]);
    assert_eq!(
        a[3]["reply"]["appended"][0]["control"], "lit",
        "the lamp draws at the centre of the frame fitted from the panel's top left: {}",
        a[3]
    );
}
