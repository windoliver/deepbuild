use base64::{engine::general_purpose::STANDARD, Engine};
use deep_logic::world::step_blocks::{answer_as, Form};
use deep_logic::{Logic, Planted};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const PROGRAM: &str = r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (global (export "out_at") i32 (i32.const 2048))
  (global (export "scratch_at") i32 (i32.const 4096))
  (func (export "init") (param i64))
  (func (export "step") (param i64))
  (func (export "block") (param $k i64) (param $b i32)
    (if (i32.eq (local.get $b) (i32.const 1)) (then unreachable))
    (i32.store (i32.add (i32.const 2048) (i32.mul (local.get $b) (i32.const 8))) (local.get $b))))"#;

fn trapping_step(form: Form) -> Value {
    let program = wat::parse_str(PROGRAM).expect("a program");
    let hash: String = Sha256::digest(&program)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    let params = json!({"program": hash, "writes": {"v": {"type": "f64", "count": 1}},
        "budget": {"fuel": 100_000},
        "parallel": {"blocks": 8, "out": [{"at": "out_at", "stride": 8}],
            "scratch": [{"at": "scratch_at", "bytes": 8}], "fuel": 100_000}});
    let mut assets = serde_json::Map::new();
    assets.insert(hash, json!(STANDARD.encode(&program)));
    let piece = json!({"seed": 5711, "class": "showpiece", "assets": assets,
        "items": {"blocks": {"kind": "logic@1", "params": params}}});
    answer_as(form);
    let baked = Logic::new(Planted::default())
        .handle(&json!({"call": "bake", "piece": piece, "track": [], "steps": 1, "threads": 4}));
    assert_eq!(baked["traps"][0]["block"], 1, "{baked}");
    baked["steps"][0]["items"]["blocks"].clone()
}

#[test]
fn a_step_that_traps_records_the_blocks_dealt_round_robin_up_to_each_threads_first_trap() {
    for _ in 0..20 {
        let on_four = trapping_step(Form::WorkerBuffers);
        assert_eq!(on_four["order"], json!([0, 1, 2, 3, 4, 6, 7]), "{on_four}");
        assert_eq!(on_four["blocks"][5], 0, "{on_four}");
    }
    let in_one = trapping_step(Form::OneInstance);
    assert_eq!(in_one["order"], json!([0, 1]), "{in_one}");
}
