use base64::{engine::general_purpose::STANDARD, Engine};
use deep_canvas_sandbox::rewrite::hash;
use serde_json::{json, Map, Value};

pub const PRINT: &str = "DEEP_5771B_RECORD";
pub const ITEM: &str = "mover";

const FOLDER: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/2662-redraft-5771b");

const PROGRAM: &str = r#"(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (func (export "init") (param $seed i64) (local $i i32)
    (loop $fill
      (i64.store offset=8192 (i32.shl (local.get $i) (i32.const 3))
        (i64.add (local.get $seed) (i64.mul (i64.extend_i32_u (local.get $i)) (i64.const 0x9e3779b97f4a7c15))))
      (br_if $fill (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 1))) (i32.const 4096)))))
  (func (export "step") (param $k i64) (local $p i32) (local $n i32) (local $s i64) (local $v v128)
    (local.set $p (i32.load (i32.const 4096)))
    (local.set $s (i64.load (i32.const 4100)))
    (local.set $n (i32.const 64))
    (loop $chase
      (local.set $s (i64.add (local.get $s) (i64.load offset=8192 (i32.shl (i32.and (local.get $p) (i32.const 4095)) (i32.const 3)))))
      (local.set $p (i32.add (i32.wrap_i64 (local.get $s)) (i32.load8_u offset=8192 (i32.and (local.get $p) (i32.const 32767)))))
      (local.set $v (i32x4.add (local.get $v) (v128.load offset=8192 (i32.and (local.get $p) (i32.const 32752)))))
      (local.set $v (v128.load32_lane offset=8192 2 (i32.and (local.get $p) (i32.const 32764)) (local.get $v)))
      (i64.store offset=8192 (i32.shl (i32.and (local.get $p) (i32.const 4095)) (i32.const 3)) (i64.xor (local.get $s) (local.get $k)))
      (br_if $chase (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (i32.store (i32.const 4096) (local.get $p))
    (i64.store (i32.const 4100) (local.get $s))
    (i32.store (i32.const 4108) (i32x4.extract_lane 2 (local.get $v)))))"#;

pub fn piece_with_loads_and_stores(step_rate: u32) -> Value {
    let program = wat::parse_str(PROGRAM).expect("the program assembles");
    let sha = hash(&program);
    let params = json!({"program": sha, "step_rate": step_rate, "writes": {"v": {"type": "i32", "count": 4}}});
    let mut assets = Map::new();
    assets.insert(sha, json!(STANDARD.encode(&program)));
    json!({"seed": 2662, "assets": assets, "items": {"mover": {"kind": "logic@1", "params": params}}})
}

pub fn recorded_at_the_base(id: &str, file: &str) -> Value {
    let path = format!("{FOLDER}/{file}");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("BLOCKED: {id}: the base's recording {path} reads: {e}"));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("BLOCKED: {id}: the base's recording {path} is JSON: {e}"))
}
