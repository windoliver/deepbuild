use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JC5876P3000000000000000001";
const COUNTS_TO_A_MILLION: &str = "0061736d0100000001050160017e000303020000050401010101060d027f004180080b7f004180100b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a220202000b1d01017f0340200141016a220141c0843d490d000b41801020013602000b";
const COUNTS_TO_A_THOUSAND: &str = "0061736d0100000001050160017e000303020000050401010101060d027f004180080b7f004180100b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a210202000b1c01017f0340200141016a220141e807490d000b41801020013602000b";

fn unhex(s: &str) -> Vec<u8> {
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).expect("hex"))
        .collect()
}

fn stored(root: &Path, program: &str) -> String {
    let bytes = unhex(program);
    let sha = format!("{:x}", Sha256::digest(&bytes));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the store");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), &bytes).expect("the program");
    sha
}

fn counter(id: &str, order: &str, program: &str, fuel: u64) -> Value {
    json!({"id": id, "name": id, "order": order, "kind": "logic@1", "params": {
        "program": program, "step_rate": 60, "writes": {"n": {"type": "i32"}}, "budget": {"fuel": fuel}}})
}

fn game(root: &Path) -> Value {
    let (busy, tick) = (
        stored(root, COUNTS_TO_A_MILLION),
        stored(root, COUNTS_TO_A_THOUSAND),
    );
    json!({"format": 1, "profile": "scene", "title": "Counting", "description": "A box on a floor beside two counting logic items.",
           "size": [320, 180], "camera": "cam", "transport": {"span": "2s", "frame_rate": [60, 1]},
           "requires": {"modules": {"scene3d": "^1"}},
           "items": {
               "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                       "params": {"projection": "perspective", "position": [0, 3, 8], "target": [0, 0.5, 0], "fov": 40}},
               "ground": {"id": "ground", "name": "ground", "order": "a1", "kind": "mark.box@1",
                          "params": {"size": [10, 0.2, 10], "paint": {"fill": {"role": "muted"}}}, "at": {"pos": [0, -0.1, 0]}},
               "busy": counter("busy", "a2", &busy, 10_000_000),
               "tick": counter("tick", "a3", &tick, 1_000_000)}})
}

fn read(root: &PathBuf) -> (Value, Value) {
    let scenario = json!({
        "evidence": root,
        "planted": "frame_cost_any_machine",
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": game(root), "include": ["issues"]},
            {"call": "deep_query", "session": "sess-alpha", "doc": DOC, "what": "frame_cost", "of": {"t": "0s"}, "at": "step", "window": 30},
        ],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    (answer["replies"][0].clone(), answer["replies"][1].clone())
}

fn row<'a>(rows: &'a [Value], kind: &str, id: &str) -> &'a Value {
    rows.iter()
        .find(|r| r["kind"] == kind && r["id"] == id)
        .unwrap_or_else(|| panic!("a {kind} row {id} in {rows:?}"))
}

#[test]
fn each_logic_item_reads_its_step_time_and_fuel_and_the_cpu_rows_add_up_to_the_frame() {
    let root =
        std::env::temp_dir().join(format!("deep-show-frame-cost-cpu-{}", std::process::id()));
    let (shown, reply) = read(&root);
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(shown["outcome"], "presented", "{shown}");
    assert_eq!(reply["status"], "MEASURED", "{reply}");
    let rows = reply["rows"].as_array().expect("rows").clone();
    let (busy, tick) = (row(&rows, "logic", "busy"), row(&rows, "logic", "tick"));
    let ms = |r: &Value| r["cpu_ms"].as_f64().expect("cpu_ms");
    let fuel = |r: &Value| r["fuel"].as_f64().expect("fuel");
    assert!(
        ms(busy) > ms(tick),
        "busy steps longer than tick: {busy} {tick}"
    );
    assert!(
        fuel(busy) > 100.0 * fuel(tick),
        "busy burns more fuel: {busy} {tick}"
    );
    let cpu: Vec<&Value> = rows
        .iter()
        .filter(|r| r["kind"] == "logic" || r["kind"] == "module")
        .collect();
    let sum: f64 = cpu.iter().map(|r| ms(r)).sum();
    let frame = reply["frame"]["cpu_ms"]["p50"]
        .as_f64()
        .expect("frame cpu p50");
    assert!(
        (sum - frame).abs() <= 0.05 * frame,
        "CPU rows sum to {sum} ms, the frame to {frame} ms: {rows:?}"
    );
    let first_cpu = cpu
        .iter()
        .max_by(|a, b| ms(a).total_cmp(&ms(b)))
        .expect("a CPU row");
    let at = |r: &Value| rows.iter().position(|x| x == r).expect("listed");
    assert!(
        cpu.iter().all(|r| at(r) >= at(first_cpu)),
        "the slowest CPU row comes first of them: {rows:?}"
    );
}
