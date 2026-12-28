mod common;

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
    let dump = common::kinds("access");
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

fn fills(name: &str, slot: &str, installed: Value) -> Vec<Value> {
    let evidence = common::temp(name);
    let scenario = json!({
        "evidence": evidence,
        "sessions": common::alpha(),
        "processes": [{"pid": 3002, "ppid": 1, "start": 3000}],
        "panels": {"main": {"rect": [0, 0, 640, 360]}},
        "docs": {},
        "installed": installed,
        "calls": [{"call": "deep_kinds", "op": "list", "registry": slot}],
    });
    let answer = common::run(&scenario);
    let _ = std::fs::remove_dir_all(&evidence);
    assert_eq!(answer["ok"], json!(true), "{answer}");
    let reply = &answer["replies"][0];
    let listed = (reply["registries"].as_array().into_iter().flatten())
        .find(|r| r["name"] == slot)
        .unwrap_or_else(|| panic!("the listing holds {slot}: {reply}"));
    listed["fills"].as_array().expect("fills").clone()
}

fn named<'a>(fills: &'a [Value], name: &str) -> &'a Value {
    let fill = fills.iter().find(|f| f["name"] == name);
    fill.unwrap_or_else(|| panic!("the slot lists {name}: {fills:?}"))
}

#[test]
fn the_check_kind_slot_lists_each_fills_codes_and_the_params_it_declares() {
    let fills = fills(
        "access-run",
        "check.kind@1",
        json!([
            {"slot": "check.kind@1", "fill": "access.game", "codes": ACCESS_CODES, "kit": {"verdict": "PASS"}},
            {"slot": "check.kind@1", "fill": "side.feel", "codes": ["side.feel"], "kit": {"verdict": "PASS"}},
            {"slot": "check.kind@1", "fill": "playtest", "codes": ["playtest.band"], "params": fighter_params(), "kit": {"verdict": "PASS"}},
        ]),
    );
    let field = |name: &str, key: &str| named(&fills, name)[key].clone();
    assert_eq!(field("access.game", "codes"), json!(ACCESS_CODES));
    assert_eq!(field("side.feel", "codes"), json!(["side.feel"]));
    assert_eq!(field("playtest", "params"), fighter_params());
    assert_eq!(field("side.feel", "params"), Value::Null);
}

#[test]
fn the_job_kind_slot_lists_each_kinds_output_checks_params_and_outputs() {
    let outputs = json!({
        "height": {"media": "image/png"},
        "flow": {"media": "image/png"},
        "deposit": {"media": "image/png"},
    });
    let params = json!({"type": "object", "properties": {"thermal": {"type": "object"}}});
    let fills = fills(
        "job-listing",
        "job.kind@1",
        json!([
            {"slot": "job.kind@1", "fill": "erode", "codes": ["erode.volume", "erode.drainage"], "params": params, "outputs": outputs, "kit": {"verdict": null}},
        ]),
    );
    let erode = named(&fills, "erode");
    assert_eq!(erode["codes"], json!(["erode.volume", "erode.drainage"]));
    assert_eq!(erode["params"], params);
    assert_eq!(erode["outputs"], outputs);
}
