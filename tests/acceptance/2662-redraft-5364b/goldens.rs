mod common;

use common::*;
use deep_logic::{Logic, Planted};
use serde_json::{json, Value};

const ID: &str = "#2662.7a6f9cf9";
const STEPS: i64 = 240;

const SHAPER: &str = r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 2048))
  (global $s (mut f64) (f64.const 0.5))
  (global $n (mut i64) (i64.const 1))
  (func (export "init") (param $seed i64) (global.set $n (i64.or (local.get $seed) (i64.const 1))))
  (func (export "step") (param $k i64) (local $j i32) (local $v f64)
    (global.set $n (i64.add (i64.mul (global.get $n) (i64.const 6364136223846793005)) (i64.const 1442695040888963407)))
    (global.set $s (f64.add (f64.mul (global.get $s) (f64.const 0.75)) (f64.load (i32.const 0))))
    (loop $w
      (local.set $v (f64.sqrt (f64.add (f64.abs (global.get $s))
        (f64.convert_i32_u (i32.popcnt (i32.wrap_i64 (i64.shr_u (global.get $n) (i64.extend_i32_u (local.get $j)))))))))
      (f64.store (i32.add (i32.const 2048) (i32.shl (local.get $j) (i32.const 3))) (f64.div (local.get $v) (f64.const 3)))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br_if $w (i32.lt_u (local.get $j) (i32.const 8))))))"#;

const SCALER: &str = r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 2048))
  (func (export "init") (param i64))
  (func (export "step") (param $k i64) (local $j i32)
    (loop $w
      (v128.store (i32.add (i32.const 2048) (i32.shl (local.get $j) (i32.const 4)))
        (f64x2.add (f64x2.mul (v128.load (i32.shl (local.get $j) (i32.const 4))) (f64x2.splat (f64.const 0.5)))
          (f64x2.splat (f64.convert_i64_s (i64.rem_u (local.get $k) (i64.const 13))))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br_if $w (i32.lt_u (local.get $j) (i32.const 2))))))"#;

fn line(call: &str) -> Value {
    let (a, b) = (program(SHAPER), program(SCALER));
    let items: [(&str, &[u8], Value); 2] = [
        ("a", &a, json!({"reads": ["gain"], "writes": {"x": {"type": "f64", "count": 8}}, "checkpoint": {"every": 40}})),
        ("b", &b, json!({"reads": ["a.x"], "writes": {"y": {"type": "f64", "count": 4, "interpolate": "linear"}}, "checkpoint": {"every": 40}})),
    ];
    let piece = document(5364, json!({"gain": {"kind": "slider"}}), &items);
    let entry = |step: i64, value: f64| json!({"t": step * SECOND / 60, "seq": 0, "control": "gain", "value": value, "writer": "you", "player": 1});
    json!({"call": call, "piece": piece, "steps": STEPS, "track": [entry(2, 0.5), entry(61, -2.25), entry(62, 3.0), entry(181, 0.0625)]})
}

fn differences_from_the_recorded_golden(golden: &Value, base: &Value) -> Vec<String> {
    let mut out = Vec::new();
    for id in ["a", "b"] {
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
fn ac6_7a6f9cf9_a_golden_recorded_at_adr_0107s_units_hashes_the_same_step_for_step_and_verifies_pass() {
    let reply = Logic::new(Planted::default()).handle(&line("golden"));
    assert_eq!(reply["ok"], json!(true), "{ID}: the golden is recorded: {}", reply.to_string().chars().take(400).collect::<String>());
    let now = reply["golden"].clone();
    if std::env::var_os(PRINT).is_some() {
        println!("FIXTURE golden.json {now}");
    }
    let base = recorded_fixture(ID, "golden.json");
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
