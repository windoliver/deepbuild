use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB4372V00000000000000001";
const SESSION: &str = "sess-alpha";

fn picture(sha: &str) -> Value {
    json!({"id": "hlg.picture", "kind": "image@1", "name": "Recording", "order": "a1", "layer": "main",
        "params": {"asset": sha, "box": [0, 0, 64, 64], "fit": "contain", "alt": "A recording",
            "frames": {"start": "0s", "in": "0s", "rate": [1, 1]}}})
}

fn strip(sha: &str) -> Value {
    json!({"id": "hlg.strip", "kind": "media.strip@1", "name": "Strip", "order": "b1",
        "params": {"track": 1, "src": {"asset": sha}, "start": "0s", "in": "0s", "rate": [1, 1]}})
}

fn patch(n: u32, ops: Value) -> Value {
    json!({"call": "deep_show", "session": SESSION, "doc": DOC,
        "patch": {"patch": format!("01JB4372Q{n:017}"), "doc": DOC, "base": 0, "reason": "r", "ops": ops}})
}

fn run(calls: Vec<Value>) -> Vec<Value> {
    let root = std::env::temp_dir().join(format!(
        "deep-show-4372-hlg-{}-{:?}",
        std::process::id(),
        std::thread::current().id()
    ));
    let _ = std::fs::remove_dir_all(&root);
    let bytes = include_bytes!("fixtures/hlg.mp4");
    let sha: String = Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let dir = root.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the evidence folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the recording");
    let calls: Vec<Value> = calls
        .into_iter()
        .map(|c| serde_json::from_str(&c.to_string().replace("{sha}", &sha)).expect("a call"))
        .collect();
    let doc = json!({"format": 1, "profile": "film", "title": "Recordings",
        "description": "An HLG recording and an empty group.", "requires": {"modules": {"media": "^1", "scene3d": "^1"}},
        "size": [64, 64], "transport": {"frame_rate": [30, 1], "span": "10s"},
        "assets": {"hlg.mp4": {"sha256": sha, "license": "CC0-1.0"}},
        "layers": {"main": {"writer": "agent:thread-alpha", "title": "Alpha", "order": "a0"}},
        "items": {"hlg.picture": picture(&sha),
            "box": {"id": "box", "kind": "group@1", "name": "Box", "order": "c0", "layer": "main", "params": {}}}});
    let scenario = json!({
        "evidence": root,
        "sessions": {SESSION: {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 64, 64]}},
        "docs": {DOC: {"panel": "main", "document": doc}},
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

fn transfer_ids(reply: &Value) -> Vec<String> {
    let issues = reply["issues"].as_array().cloned().unwrap_or_default();
    let named = issues
        .iter()
        .filter(|i| i["code"] == "unsupported_transfer");
    named
        .flat_map(|i| i["ids"].as_array().cloned().unwrap_or_default())
        .map(|id| id.as_str().unwrap_or_default().to_string())
        .collect()
}

#[test]
fn a_patch_after_a_refused_one_still_names_the_hlg_video_its_document_draws() {
    let replies = run(vec![
        patch(
            1,
            json!([{"op": "delete", "id": "hlg.picture"}, {"op": "create", "item": strip("{sha}")}]),
        ),
        patch(
            2,
            json!([{"op": "set", "id": "box", "path": "items/box/name", "value": "Boxed"}]),
        ),
    ]);
    assert_eq!(replies[0]["outcome"], "refused", "{}", replies[0]);
    assert_eq!(transfer_ids(&replies[0]), ["hlg.strip"], "{}", replies[0]);
    assert_eq!(replies[1]["outcome"], "refused", "{}", replies[1]);
    assert_eq!(transfer_ids(&replies[1]), ["hlg.picture"], "{}", replies[1]);
}

#[test]
fn an_hlg_point_set_is_refused_and_an_hlg_sky_background_is_not() {
    let points = json!({"id": "hlg.points", "kind": "mark.point@1", "name": "Points", "order": "d1", "layer": "main",
        "params": {"from": {"video": {"asset": "{sha}", "frames": {"start": "0s", "in": 0, "rate": [1, 1]},
            "near": 1, "far": 5, "fov": [60, 45], "step": 2}}}});
    let sky = json!({"id": "hlg.sky", "kind": "sky@1", "name": "Sky", "order": "e1", "layer": "main",
        "params": {"background": {"video": {"asset": "{sha}", "frames": {"start": "0s", "in": 0, "rate": [1, 1]}}}}});
    let replies = run(vec![
        patch(
            1,
            json!([{"op": "delete", "id": "hlg.picture"}, {"op": "create", "item": points}, {"op": "create", "item": sky.clone()}]),
        ),
        patch(
            2,
            json!([{"op": "delete", "id": "hlg.picture"}, {"op": "create", "item": sky}]),
        ),
    ]);
    assert_eq!(transfer_ids(&replies[0]), ["hlg.points"], "{}", replies[0]);
    assert!(transfer_ids(&replies[1]).is_empty(), "{}", replies[1]);
}
