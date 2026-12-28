mod common;

use common::*;
use deep_logic::world::Record;
use serde_json::{json, Value};

const ID: &str = "#4471.9b50b971";

fn holding_v128(low_lane: i64) -> String {
    format!(
        r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (global $v (mut v128) (v128.const i64x2 0 0))
  (func (export "init") (param i64) (global.set $v (v128.const i64x2 {low_lane} 0)))
  (func (export "step") (param $k i64)))"#
    )
}

fn hashes_after_step_0(low_lane: i64) -> (Value, Value) {
    let piece = checked_piece("v", &holding_v128(low_lane), json!({"step_rate": 60}))
        .unwrap_or_else(|r| panic!("{ID}: a logic item with a v128 global is checked: {r}"));
    let mut rec = Record::default();
    let mut w = world_with_ring(&piece, &mut rec);
    w.run_through(0, &mut rec);
    let step_hash = rec.rows().get(&0).and_then(|(items, _)| items.get("v")).map(|row| row["hash"].clone()).unwrap_or(Value::Null);
    (step_hash, w.deep_hashes()["v"].clone())
}

#[test]
fn two_states_differing_only_in_a_v128_global_have_distinct_step_and_deep_hashes() {
    let (step_a, deep_a) = hashes_after_step_0(1);
    let (step_b, deep_b) = hashes_after_step_0(2);
    assert!(step_a.is_string() && deep_a.is_string(), "{ID}: step 0 has a step hash and a deep hash: {step_a} {deep_a}");
    assert_ne!(step_a, step_b, "{ID}: the step hashes differ when only the v128 global differs");
    assert_ne!(deep_a, deep_b, "{ID}: the deep hashes differ when only the v128 global differs");
}
