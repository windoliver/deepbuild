use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JC0687T00000000000000001";
const F: i64 = 705_600_000;

fn lamp() -> Value {
    json!({"format": 1, "profile": "figure", "title": "Lamp", "description": "A lamp you tap.",
        "size": [800, 450], "camera": "cam",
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

fn replies(calls: Vec<Value>) -> Vec<Value> {
    let root = std::env::temp_dir().join(format!("deep-show-0687-tap-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the store");
    let scenario = json!({
        "evidence": root,
        "sessions": {"s": {"thread": "t", "name": "A", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 3000, "ppid": 1, "start": 100}, {"pid": 4100, "ppid": 3000, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 800, 450]}},
        "docs": {DOC: {"panel": "main"}},
        "clock": {"refresh_hz": 60, "lead": 0, "check": 0},
        "calls": calls,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    std::fs::remove_dir_all(&root).ok();
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    answer["replies"].as_array().expect("replies").clone()
}

fn input(kind: &str, at: i64) -> Value {
    json!({"call": "input", "panel": "main", "event": {"type": kind, "pos": [400, 225]}, "at": at})
}

#[test]
fn a_tap_on_a_toggle_s_3d_target_turns_it_over_each_time() {
    let mut calls = vec![
        json!({"call": "deep_show", "session": "s", "doc": DOC, "document": lamp(), "include": ["issues"], "at": F}),
        json!({"call": "scope", "panel": "main", "at": F + F / 10}),
    ];
    for k in 0..2 {
        let t = 2 * F + k * F;
        calls.push(input("down", t));
        calls.push(input("up", t + F / 20));
    }
    let r = replies(calls);
    assert_eq!(r[0]["outcome"], "presented", "{}", r[0]);
    let values: Vec<Value> = r[2..]
        .iter()
        .flat_map(|x| x["appended"].as_array().cloned().unwrap_or_default())
        .filter(|e| e["control"] == "lit")
        .map(|e| e["value"].clone())
        .collect();
    assert_eq!(
        values,
        vec![json!(true), json!(false)],
        "two taps on the lamp turn the toggle on, then off"
    );
}
