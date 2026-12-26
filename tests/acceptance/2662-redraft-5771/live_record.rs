use std::collections::BTreeSet;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_canvas_sandbox::rewrite::hash;
use deep_logic::world::record_values;
use deep_logic::Logic;
use serde_json::{json, Map, Value};

const ID: &str = "#2662.671c059c";
const STEPS: i64 = 1000;
const FRAMES_AT_60_HZ: usize = 1998;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/2662-redraft-5771/live_bake.json");
const PRINT: &str = "DEEP_57715771RECORD";

const PROGRAM: &str = r#"(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (func (export "init") (param $seed i64) (local $i i32)
    (loop $fill
      (i32.store (i32.add (i32.const 8192) (i32.shl (local.get $i) (i32.const 2)))
        (i32.shl (i32.and (i32.add (i32.mul (local.get $i) (i32.const 421)) (i32.const 17)) (i32.const 1023)) (i32.const 2)))
      (br_if $fill (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 1))) (i32.const 1024))))
    (i32.store (i32.const 4096) (i32.wrap_i64 (local.get $seed))))
  (func (export "step") (param $k i64) (local $p i32) (local $i i32) (local $sum f64)
    (local.set $p (i32.load (i32.const 4100)))
    (local.set $sum (f64.load (i32.const 4104)))
    (local.set $i (i32.const 32))
    (loop $chase
      (local.set $p (i32.load (i32.add (i32.const 8192) (local.get $p))))
      (local.set $sum (f64.add (local.get $sum) (f64.convert_i32_u (local.get $p))))
      (br_if $chase (local.tee $i (i32.sub (local.get $i) (i32.const 1)))))
    (i32.store (i32.const 4096)
      (i32.add (i32.load (i32.const 4096)) (i32x4.extract_lane 2 (v128.load (i32.add (i32.const 8192) (local.get $p))))))
    (i32.store (i32.const 4100) (local.get $p))
    (f64.store (i32.const 4104) (local.get $sum))))"#;

fn chasing_piece_at_30_hz() -> Value {
    let program = wat::parse_str(PROGRAM).unwrap_or_else(|e| panic!("{ID}: the chasing program assembles: {e}"));
    let sha = hash(&program);
    let params = json!({"program": sha, "step_rate": 30, "writes": {"x": {"type": "i32", "count": 2}, "sum": {"type": "f64"}}});
    json!({"seed": 7, "assets": {&sha: B64.encode(&program)}, "items": {"chase": {"kind": "logic@1", "params": params}}})
}

fn without_readings(value: &Value) -> Value {
    match value {
        Value::Object(map) => Value::Object(
            map.iter()
                .filter(|(key, _)| *key != "ns" && !key.ends_with("_ns"))
                .map(|(key, v)| (key.clone(), without_readings(v)))
                .collect::<Map<String, Value>>(),
        ),
        Value::Array(list) => Value::Array(list.iter().map(without_readings).collect()),
        other => other.clone(),
    }
}

fn record_written_by(bake: &Value) -> Value {
    let steps = bake["steps"].as_array().unwrap_or_else(|| panic!("{ID}: the bake lists its steps: {bake}"));
    let fuel: Vec<Value> = steps.iter().map(|s| json!([s["step"], s["items"]["chase"]["fuel"]])).collect();
    let sections: Map<String, Value> = ["keys", "steps", "checkpoints", "ranges", "occurrences", "traps"]
        .iter()
        .map(|name| (name.to_string(), json!(hash(without_readings(&bake[*name]).to_string().as_bytes()))))
        .collect();
    json!({"rows": steps.len(), "fuel": fuel, "sections": sections})
}

fn recording_at_the_base() -> Value {
    let text = std::fs::read_to_string(RECORDING).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the record recorded at the base {RECORDING} reads: {e}"));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the record recorded at the base is JSON: {e}"))
}

#[test]
fn criterion_671c059c_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value_and_a_bake_of_the_same_steps_writes_the_recorded_record() {
    let piece = chasing_piece_at_30_hz();
    let mut logic = Logic::default();
    let opened = logic.handle(&json!({"call": "view", "piece": piece, "span": 40.0}));
    assert_eq!(opened["ok"], json!(true), "{ID}: the live view opens: {opened}");
    let session = opened["session"].clone();
    let before = record_values();
    let mut stepped = BTreeSet::new();
    let mut last = Value::Null;
    for _ in 0..FRAMES_AT_60_HZ {
        last = logic.handle(&json!({"call": "frame", "session": session, "play": true}));
        assert_eq!(last["ok"], json!(true), "{ID}: a live frame plays: {last}");
        for ended in last["ended"]["chase"].as_array().into_iter().flatten() {
            stepped.insert(ended["step"].as_i64().unwrap_or(-1));
        }
    }
    let built = record_values() - before;
    assert_eq!((last["at"].clone(), last["stale"].clone()), (json!(STEPS), json!(false)), "{ID}: the live view's last frame draws step {}: {last}", STEPS - 1);
    let missing: Vec<i64> = (0..STEPS).filter(|k| !stepped.contains(k)).collect();
    assert!(missing.is_empty(), "{ID}: the live view stepped each of its first {STEPS} steps, missing {missing:?}");
    assert_eq!(built, 0, "{ID}: a live view stepped {STEPS} times with no reader builds no record value, built {built}");

    let bake = logic.handle(&json!({"call": "bake", "piece": piece, "steps": STEPS}));
    assert_eq!(bake["ok"], json!(true), "{ID}: the same steps bake: {bake}");
    let counted = record_values() - before - built;
    assert!(counted >= STEPS as u64, "{ID}: the count reads a bake's record values, {counted} over {STEPS} steps");
    let now = record_written_by(&bake);
    if std::env::var_os(PRINT).is_some() {
        println!("RECORDING {now}");
    }
    let base = recording_at_the_base();
    let differ: Vec<String> = ["rows", "sections"]
        .iter()
        .filter(|name| base[**name] != now[**name])
        .map(|name| format!("{name}: the base {}, now {}", base[*name], now[*name]))
        .chain(
            base["fuel"]
                .as_array()
                .into_iter()
                .flatten()
                .zip(now["fuel"].as_array().into_iter().flatten())
                .find(|(b, n)| b != n)
                .map(|(b, n)| format!("first step charged other fuel: the base {b}, now {n}")),
        )
        .collect();
    assert!(
        differ.is_empty() && base["fuel"] == now["fuel"],
        "{ID}: a bake of the live view's {STEPS} steps writes the record written at the base ({}):\n  {}",
        base["commit"],
        differ.join("\n  ")
    );
}
