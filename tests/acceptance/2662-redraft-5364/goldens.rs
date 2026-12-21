#[path = "../2662/common.rs"]
mod common;

use common::*;
use deep_logic::{Logic, Planted};
use serde_json::{json, Value};

const ID: &str = "#2662.7a6f9cf9";
const STEPS: i64 = 240;

fn recorded(name: &str) -> Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/2662-redraft-5364/fixtures").join(name);
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("BLOCKED: {ID}: {} reads: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("BLOCKED: {ID}: {} is JSON: {e}", path.display()))
}

fn mixer(reads: u32, count: u32) -> Vec<u8> {
    program(&format!(
        r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 4096))
  (global $g (mut i64) (i64.const 7))
  (func (export "init") (param $seed i64) (global.set $g (i64.and (local.get $seed) (i64.const 1023))))
  (func (export "step") (param $k i64) (local $j i32)
    (loop $read
      (global.set $g (i64.add (i64.mul (global.get $g) (i64.const 1099511628211)) (i64.load (local.get $j))))
      (local.set $j (i32.add (local.get $j) (i32.const 8)))
      (br_if $read (i32.lt_u (local.get $j) (i32.const {reads}))))
    (global.set $g (i64.xor (global.get $g) (local.get $k)))
    (local.set $j (i32.const 0))
    (loop $write
      (f64.store (i32.add (i32.const 4096) (i32.mul (local.get $j) (i32.const 8)))
        (f64.convert_i64_u (i64.add (i64.and (global.get $g) (i64.const 1048575)) (i64.extend_i32_u (local.get $j)))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br_if $write (i32.lt_u (local.get $j) (i32.const {count}))))))"#
    ))
}

fn line(call: &str) -> Value {
    let (a, b, c) = (mixer(512, 8), mixer(128, 8), mixer(256, 4));
    let items: [(&str, &[u8], Value); 3] = [
        ("a", &a, json!({"reads": ["wind"], "writes": {"x": {"type": "f64", "count": 8}}, "checkpoint": {"every": 30}})),
        ("b", &b, json!({"reads": ["a.x"], "writes": {"y": {"type": "f64", "count": 8, "interpolate": "linear"}}, "checkpoint": {"every": 30}})),
        ("c", &c, json!({"reads": ["a.x", "b.y"], "writes": {"z": {"type": "f64", "count": 4}}, "checkpoint": {"every": 30}})),
    ];
    let piece = document(2662, json!({"wind": {"kind": "slider"}}), &items);
    let entry = |step: i64, value: f64| json!({"t": step * SECOND / 60, "seq": 0, "control": "wind", "value": value, "writer": "you", "player": 1});
    json!({"call": call, "piece": piece, "steps": STEPS, "track": [entry(3, 0.25), entry(37, -1.5), entry(38, 4.0), entry(200, 0.125)]})
}

fn differences_from_the_recorded_golden(golden: &Value, base: &Value) -> Vec<String> {
    let mut out = Vec::new();
    for id in ["a", "b", "c"] {
        let list = |g: &Value, field: &str| g[field][id].as_array().cloned().unwrap_or_default();
        let (now, then) = (list(golden, "step_hashes"), list(base, "step_hashes"));
        if then.len() as i64 != STEPS {
            out.push(format!("the recorded golden holds {} step hashes of {id}, not {STEPS}", then.len()));
        }
        if let Some(k) = first_difference(&now, &then) {
            out.push(format!("{id}'s step {k} hashes {}, not the recorded {}", now.get(k).unwrap_or(&Value::Null), then.get(k).unwrap_or(&Value::Null)));
        }
        let (now, then) = (list(&untimed(golden), "checkpoint_hashes"), list(&untimed(base), "checkpoint_hashes"));
        if let Some(n) = first_difference(&now, &then) {
            out.push(format!("{id}'s checkpoint {n} is {}, not the recorded {}", now.get(n).unwrap_or(&Value::Null), then.get(n).unwrap_or(&Value::Null)));
        }
    }
    if golden["occurrences_hash"] != base["occurrences_hash"] {
        out.push("the occurrences hash differs from the recorded one".to_string());
    }
    out
}

#[test]
fn ac6_7a6f9cf9_a_golden_recorded_on_a_base_with_adr_0107s_units_matches_step_for_step_and_verifies_pass() {
    let reply = Logic::new(Planted::default()).handle(&line("golden"));
    assert_eq!(reply["ok"], json!(true), "{ID}: the golden is recorded: {}", reply.to_string().chars().take(400).collect::<String>());
    let now = reply["golden"].clone();
    if std::env::var_os("DEEP_5364_PRINT").is_some() {
        println!("FIXTURE golden.json {now}");
    }
    let base = recorded("golden.json");
    let found = differences_from_the_recorded_golden(&now, &base["golden"]);
    assert!(found.is_empty(), "{ID}: every logic golden hashes as recorded at {}: {found:?}", base["base"]);
    let mut verify = line("golden_verify");
    verify["golden"] = base["golden"].clone();
    let verdict = Logic::new(Planted::default()).handle(&verify);
    assert_eq!(
        verdict["verdict"],
        json!("PASS"),
        "{ID}: the golden recorded at {} verifies against this build's bake: {}",
        base["base"],
        verdict.to_string().chars().take(600).collect::<String>()
    );
}
