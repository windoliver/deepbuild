use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const PICTURE_SHA: &str = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

fn step(op: &str, args: Value) -> Value {
    json!({"op": op, "args": args})
}

fn stepped_reading_picture() -> Value {
    let steps = json!({
        "e": step("element@1", json!({})),
        "gx": step("rem@1", json!({"a": "e", "b": 8})),
        "gy": step("div@1", json!({"a": "e", "b": 8})),
        "at": step("compose@1", json!({"x": "gx", "y": "gy"})),
        "p_t": step("load@1", json!({"tex": "picture", "ixy": "at"})),
        "p": step("split@1", json!({"x": "p_t", "pick": "x"})),
        "w": step("store@1", json!({"tex": "grid", "ixy": "at", "v": "p"})),
    });
    json!({"kind": "gpu.compute@1", "params": {
        "origin": "composed", "about": "A grid stepped from an image named by hash.",
        "inputs": {"picture": {"type": "texture", "from": {"texture": PICTURE_SHA}}},
        "steps": steps,
        "outputs": {"grid": {"texture": {"format": "r32float", "size": [8, 8]},
                             "carry": {"every": 60, "budget": 16777216}}},
        "elements": 64, "workgroup": 256, "stepped": {"rate": 60},
        "cost": {"ns_per_element": 1}}})
}

fn scene() -> Value {
    let items = [
        (
            "cam",
            json!({"kind": "camera@1", "params": {"projection": "perspective",
                       "position": [0, 2, 7], "target": [0, 0, 0], "fov": 40}}),
        ),
        (
            "b0",
            json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1],
                      "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0, 0]}}),
        ),
        ("grow", stepped_reading_picture()),
    ];
    let mut named = serde_json::Map::new();
    for (k, (id, mut item)) in items.into_iter().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
        named.insert(id.to_string(), item);
    }
    json!({"format": 1, "id": "stepped-picture", "profile": "scene", "title": "stepped-picture",
        "description": "A #4681 fixture.", "size": [64, 64], "camera": "cam", "transport": {"span": "10s"},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}, "budget": {"class": "showpiece"},
        "layers": {"main": {"writer": "agent:alpha", "title": "Main", "order": "a0"}}, "items": named})
}

fn view3d_on_noop(dir: &std::path::Path, call: Value) -> Value {
    let line = json!({"out": dir, "calls": [call]}).to_string();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .args(["run", "--backend", "noop"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    assert_eq!(answer["ok"], true, "the scenario ran: {answer}");
    answer["replies"][0].clone()
}

#[test]
fn a_stepped_operator_reading_an_image_the_call_does_not_hold_is_refused_asset_missing() {
    let dir = std::env::temp_dir().join(format!("deep-4681-stepped-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let doc = scene();
    let path = dir.join("stepped.json");
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(&doc);
    let call = json!({"call": "view3d", "doc": path, "look": look, "size": [64, 64], "fps": 60,
                      "frames": 1, "assets": {}});
    let reply = view3d_on_noop(&dir, call);
    assert_eq!(reply["code"], "asset_missing", "refused: {reply}");
    assert!(
        reply
            .to_string()
            .contains("items/grow/params/inputs/picture"),
        "the refusal names the input: {reply}"
    );
}
