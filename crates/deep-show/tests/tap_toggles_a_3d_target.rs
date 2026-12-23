mod common;

use serde_json::{json, Value};

const DOC: &str = "01JC0687T00000000000000001";
const F: i64 = 705_600_000;

fn replies(calls: Vec<Value>) -> Vec<Value> {
    let store = common::Store::new("0687-tap");
    common::replies(&json!({
        "evidence": store.0,
        "sessions": {"s": {"thread": "t", "name": "A", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 3000, "ppid": 1, "start": 100}, {"pid": 4100, "ppid": 3000, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 800, 450]}},
        "docs": {DOC: {"panel": "main"}},
        "clock": {"refresh_hz": 60, "lead": 0, "check": 0},
        "calls": calls,
    }))
}

fn input(kind: &str, at: i64) -> Value {
    json!({"call": "input", "panel": "main", "event": {"type": kind, "pos": [400, 225]}, "at": at})
}

#[test]
fn a_tap_on_a_toggle_s_3d_target_turns_it_over_each_time() {
    let mut calls = vec![
        json!({"call": "deep_show", "session": "s", "doc": DOC, "document": common::lamp([800, 450]), "include": ["issues"], "at": F}),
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
