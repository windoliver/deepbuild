#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIZE: [u32; 2] = [320, 240];
const LOGIC_STEP: i64 = 11_760_000;
const FRAMES_A_SECOND: u64 = 2;
const STOPPED_AT: u64 = FRAMES_A_SECOND;
const LATER: u64 = 2 * FRAMES_A_SECOND;

fn sparks(draw: &Value, stops: bool) -> Value {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": id, "layer": "main", "kind": kind, "params": params});
    let mut doc = json!({
        "format": 1, "id": "sparks-5984", "profile": "scene", "title": "Sparks", "description": "A fountain of sparks.",
        "size": SIZE, "camera": "cam", "seed": 5984, "transport": {"span": "4s"},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1", "logic": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": item("cam", "camera@1", json!({"projection": "perspective", "position": [0, 1, 6], "target": [0, 1, 0], "fov": 45})),
            "chip": item("chip", "mark.box@1", json!({"size": [0.1, 0.1, 0.1], "paint": {"fill": {"role": "ink"}}})),
            "night": item("night", "sky@1", json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]})),
            "sparks": item("sparks", "particles@1", json!({
                "count": 64, "life": 1.2, "emit": {"rate": 40}, "size": 12, "opacity": 1, "draw": draw,
                "motion": {"ballistic": {"v0": [2, 4], "gravity": [0, -9.81, 0], "drag": 0.3}},
                "color": [{"at": 0, "role": "ink"}, {"at": 1, "role": "ink"}]})),
        },
    });
    if stops {
        let rates = json!([{"step": 0, "changed": [[0, 1]], "values": [[0, [1.0]]]},
                           {"step": 60, "changed": [[0, 1]], "values": [[0, [0.0]]]}]);
        doc["time_remaps"] =
            json!({"slow": {"target": "sparks", "map": {"logic": {"rate": "rules.rate"}}}});
        doc["arrays"] = json!({"rules.rate": {"type": "f64", "count": 1, "every": LOGIC_STEP, "linear": false, "steps": rates}});
    }
    doc
}

fn drawn(name: &str, doc: &Value) -> [Vec<u8>; 2] {
    let dir = std::env::temp_dir().join(format!("deep-5984-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let path = dir.join("doc.json");
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = json!({"roles": {"ink": "#ffffff", "ground": "#000000"}});
    let call = json!({"call": "view3d", "doc": path, "look": look, "size": SIZE, "fps": FRAMES_A_SECOND,
                      "frames": LATER + 1, "capture": [STOPPED_AT, LATER], "targets": ["final"]});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": dir, "calls": [call]}).to_string();
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    let frames = &answer["replies"][0]["frames"];
    let at = |k: u64| picture(&dir, &frames[k as usize]["final"], &answer);
    let pictures = [STOPPED_AT, LATER].map(at);
    std::fs::remove_dir_all(&dir).ok();
    pictures
}

fn picture(dir: &Path, name: &Value, answer: &Value) -> Vec<u8> {
    let name = name
        .as_str()
        .unwrap_or_else(|| panic!("a captured frame: {answer}"));
    let png = image::open(dir.join(format!("{name}.png"))).expect("the frame's PNG");
    png.to_rgba8().into_raw()
}

fn holds_still_while_stopped(name: &str, draw: Value) {
    let [then, later] = drawn(&format!("{name}-playing"), &sparks(&draw, false));
    assert!(then != later, "{name}: sparks at full speed move");
    let [stopped, held] = drawn(&format!("{name}-stopped"), &sparks(&draw, true));
    assert!(
        stopped == then,
        "{name}: sparks stopped at 1 s draw as they were at 1 s"
    );
    assert!(
        held == stopped,
        "{name}: sparks stopped at 1 s hold still until 2 s"
    );
}

#[test]
fn sparks_drawn_as_dots_hold_still_while_their_time_is_stopped() {
    holds_still_while_stopped("dots", json!("spark"));
}

#[test]
fn sparks_drawn_as_meshes_hold_still_while_their_time_is_stopped() {
    holds_still_while_stopped("meshes", json!({"mesh": {"of": ["chip"]}}));
}
