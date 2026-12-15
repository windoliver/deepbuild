use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const ACCESS_CODES: [&str; 6] = [
    "access.rebind",
    "access.hold",
    "access.caption",
    "access.text",
    "access.color",
    "access.motion",
];

fn fighter_params() -> Value {
    json!({"bots": {"fighter": {"reaction": {"type": "number", "default": 0.3, "unit": "s"}}}})
}

#[test]
fn the_dump_lists_the_actions_controls_toggle_with_its_default_none() {
    let dir = std::env::temp_dir().join(format!("deep-show-access-{}", std::process::id()));
    let status = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .args(["kinds", "--dump"])
        .arg(&dir)
        .status()
        .expect("deep-show starts");
    assert!(status.success());
    let file = std::fs::read_dir(&dir)
        .expect("the dump folder")
        .next()
        .expect("one dump")
        .expect("an entry")
        .path();
    let dump: Value =
        serde_json::from_slice(&std::fs::read(file).expect("the dump")).expect("JSON");
    let _ = std::fs::remove_dir_all(&dir);
    let controls = dump["registries"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|r| r["name"] == "control@1")
        .expect("the dump lists control@1");
    let actions = controls["entries"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|e| e["name"] == "actions")
        .expect("control@1 lists actions");
    let fields = actions["fields"].as_array().expect("fields");
    let toggle = fields.iter().find(|f| f["name"] == "toggle");
    let toggle = toggle.unwrap_or_else(|| panic!("actions lists toggle: {fields:?}"));
    assert_eq!(toggle["type"], json!("string"));
    assert_eq!(toggle["default"], json!("none"));
}

#[test]
fn the_check_kind_slot_lists_each_fills_codes_and_the_params_it_declares() {
    let evidence =
        std::env::temp_dir().join(format!("deep-show-access-run-{}", std::process::id()));
    let scenario = json!({
        "evidence": evidence,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 3002, "ppid": 1, "start": 3000}],
        "panels": {"main": {"rect": [0, 0, 640, 360]}},
        "docs": {},
        "installed": [
            {"slot": "check.kind@1", "fill": "access.game", "codes": ACCESS_CODES, "kit": {"verdict": "PASS"}},
            {"slot": "check.kind@1", "fill": "side.feel", "codes": ["side.feel"], "kit": {"verdict": "PASS"}},
            {"slot": "check.kind@1", "fill": "playtest", "codes": ["playtest.band"], "params": fighter_params(), "kit": {"verdict": "PASS"}},
        ],
        "calls": [{"call": "deep_kinds", "op": "list", "registry": "check.kind@1"}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let _ = std::fs::remove_dir_all(&evidence);
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    assert_eq!(answer["ok"], json!(true), "{answer}");
    let reply = &answer["replies"][0];
    let slot = reply["registries"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|r| r["name"] == "check.kind@1")
        .unwrap_or_else(|| panic!("the listing holds check.kind@1: {reply}"));
    let fills = slot["fills"].as_array().expect("fills");
    let field = |name: &str, key: &str| {
        let f = fills.iter().find(|f| f["name"] == name);
        f.unwrap_or_else(|| panic!("check.kind@1 lists {name}: {fills:?}"))[key].clone()
    };
    assert_eq!(field("access.game", "codes"), json!(ACCESS_CODES));
    assert_eq!(field("side.feel", "codes"), json!(["side.feel"]));
    assert_eq!(field("playtest", "params"), fighter_params());
    assert_eq!(field("side.feel", "params"), Value::Null);
}

#[test]
fn the_job_kind_slot_lists_each_kinds_output_checks_params_and_outputs() {
    let evidence =
        std::env::temp_dir().join(format!("deep-show-job-listing-{}", std::process::id()));
    let outputs = json!({
        "height": {"media": "image/png"},
        "flow": {"media": "image/png"},
        "deposit": {"media": "image/png"},
    });
    let params = json!({"type": "object", "properties": {"thermal": {"type": "object"}}});
    let scenario = json!({
        "evidence": evidence,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 3002, "ppid": 1, "start": 3000}],
        "panels": {"main": {"rect": [0, 0, 640, 360]}},
        "docs": {},
        "installed": [
            {"slot": "job.kind@1", "fill": "erode", "codes": ["erode.volume", "erode.drainage"], "params": params, "outputs": outputs, "kit": {"verdict": null}},
        ],
        "calls": [{"call": "deep_kinds", "op": "list", "registry": "job.kind@1"}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let _ = std::fs::remove_dir_all(&evidence);
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    assert_eq!(answer["ok"], json!(true), "{answer}");
    let reply = &answer["replies"][0];
    let slot = reply["registries"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|r| r["name"] == "job.kind@1")
        .unwrap_or_else(|| panic!("the listing holds job.kind@1: {reply}"));
    let fills = slot["fills"].as_array().expect("fills");
    let erode = fills.iter().find(|f| f["name"] == "erode");
    let erode = erode.unwrap_or_else(|| panic!("job.kind@1 lists erode: {fills:?}"));
    assert_eq!(erode["codes"], json!(["erode.volume", "erode.drainage"]));
    assert_eq!(erode["params"], params);
    assert_eq!(erode["outputs"], outputs);
}
