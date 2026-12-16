use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JD1075D00000000000000001";
const FLICKS: i64 = 705_600_000;
const BREAKOUT: &str = include_str!("../gallery/physics_04_breakout.json");
const PROGRAM: &[u8] = include_bytes!("../gallery/physics_04_breakout.wasm");

fn replies(calls: Vec<Value>) -> Vec<Value> {
    let sha = format!("{:x}", Sha256::digest(PROGRAM));
    let root = std::env::temp_dir().join(format!("deep-show-1075-{}", std::process::id()));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the store");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), PROGRAM).expect("the program");
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 3000, "ppid": 1, "start": 100}, {"pid": 4100, "ppid": 3000, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 1200, 800]}},
        "docs": {DOC: {"panel": "main"}},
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

#[test]
fn a_world_baked_on_a_track_takes_what_the_logic_items_fire_on_that_track() {
    let document: Value = serde_json::from_str(BREAKOUT).expect("the example");
    let paddle = json!({"t": 87 * FLICKS / 60, "control": "move", "value": 1.46, "writer": "you", "player": 1, "seq": 0});
    let r = replies(vec![
        json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document}),
        json!({"call": "physics_bake", "doc": DOC, "world": "court", "track": [paddle]}),
    ]);
    assert_eq!(r[0]["outcome"], "presented", "{}", r[0]);
    let inputs = r[1]["inputs"].as_array().into_iter().flatten();
    let fired = inputs.filter(|i| i["from"] == "logic:game");
    let hits = fired.filter(|i| i["input"].as_str().is_some_and(|n| n.starts_with("hit")));
    let mut thrown: Vec<&str> = hits.filter_map(|i| i["target"].as_str()).collect();
    thrown.sort_unstable();
    let bricks: Vec<String> = (0..8).map(|k| format!("brick{k}")).collect();
    assert_eq!(
        thrown, bricks,
        "on the track whose paddle clears the wall, the court's bake throws out every brick: {}",
        r[1]
    );
}
