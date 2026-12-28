use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_canvas_sandbox::rewrite::hash;
use deep_logic::Logic;
use serde_json::{json, Value};

const ID: &str = "#2662.7a6f9cf9";
const STEPS: i64 = 300;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/2662-redraft-5771/golden.json");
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

fn chasing_piece_at_60_hz() -> Value {
    let program = wat::parse_str(PROGRAM).unwrap_or_else(|e| panic!("{ID}: the chasing program assembles: {e}"));
    let sha = hash(&program);
    let params = json!({"program": sha, "step_rate": 60, "writes": {"x": {"type": "i32", "count": 2}, "sum": {"type": "f64"}}});
    json!({"seed": 7, "assets": {&sha: B64.encode(&program)}, "items": {"chase": {"kind": "logic@1", "params": params}}})
}

fn golden_recorded_at_the_base() -> Value {
    let text = std::fs::read_to_string(RECORDING).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the golden recorded at the base {RECORDING} reads: {e}"));
    let recorded: Value = serde_json::from_str(&text).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the golden recorded at the base is JSON: {e}"));
    recorded["golden"].clone()
}

#[test]
fn criterion_7a6f9cf9_a_golden_recorded_at_the_base_matches_step_for_step_and_verifies_pass() {
    let piece = chasing_piece_at_60_hz();
    let mut logic = Logic::default();
    let now = logic.handle(&json!({"call": "golden", "piece": piece, "steps": STEPS}));
    assert_eq!(now["ok"], json!(true), "{ID}: the piece's golden records: {now}");
    if std::env::var_os(PRINT).is_some() {
        println!("RECORDING {}", json!({"golden": now["golden"]}));
    }
    let base = golden_recorded_at_the_base();
    let theirs = base["step_hashes"]["chase"].as_array().unwrap_or_else(|| panic!("BLOCKED: {ID}: the golden recorded at the base lists its step hashes"));
    let mine = now["golden"]["step_hashes"]["chase"].as_array().unwrap_or_else(|| panic!("{ID}: the golden lists its step hashes: {now}"));
    assert_eq!(theirs.len() as i64, STEPS, "{ID}: the golden recorded at the base holds a hash for each of its {STEPS} steps");
    let first = (0..theirs.len().max(mine.len())).find(|k| theirs.get(*k) != mine.get(*k));
    assert!(first.is_none(), "{ID}: the golden matches the one recorded at the base step for step, first differing at step {first:?}: the base {:?}, now {:?}", first.and_then(|k| theirs.get(k)), first.and_then(|k| mine.get(k)));
    assert_eq!(now["golden"]["checkpoint_hashes"], base["checkpoint_hashes"], "{ID}: the golden's checkpoints match the ones recorded at the base");
    let verified = logic.handle(&json!({"call": "golden_verify", "piece": piece, "steps": STEPS, "golden": base}));
    assert_eq!(
        (verified["verdict"].clone(), verified["first_step"].clone(), verified["keys_match"].clone()),
        (json!("PASS"), Value::Null, json!(true)),
        "{ID}: the golden recorded at the base verifies PASS: {verified}"
    );
}
