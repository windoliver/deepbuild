mod common;

use common::*;
use deep_logic::world::rollback::{Plant, Ring};
use deep_logic::world::Record;
use serde_json::json;

const ID: &str = "#4471.14985d4b";

const BEAT: &str = r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (global (export "emits_at") i32 (i32.const 8192))
  (func (export "init") (param i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const 8196) (i32.wrap_i64 (local.get $k)))
    (i32.store (i32.const 8200) (i32.const 0))
    (i32.store (i32.const 8192) (i32.const 1))))"#;

fn occurrence_steps(rec: &Record, piece: &deep_logic::piece::Piece) -> Vec<i64> {
    rec.occurrences(piece)["beat"]
        .as_array()
        .unwrap_or_else(|| panic!("{ID}: beat has an occurrence list"))
        .iter()
        .map(|r| r["step"].as_i64().expect("a row's step"))
        .collect()
}

#[test]
fn rolling_back_from_step_12_to_step_10_and_running_10_to_11_leaves_no_occurrence_from_abandoned_step_12() {
    let piece = checked_piece("beat", BEAT, json!({"step_rate": 60, "emits": {"hit": {"max_per_step": 1}}}))
        .unwrap_or_else(|r| panic!("{ID}: the piece is checked: {r}"));
    let step = piece.items[0].step;
    let mut rec = Record::default();
    let mut w = world_with_ring(&piece, &mut rec);
    let mut ring = Ring::new(&mut w, 16, Plant::None);
    for k in 0..=12 {
        ring.snap(&mut w, k);
        w.run_through(k * step, &mut rec);
    }
    assert_eq!(occurrence_steps(&rec, &piece), (0..=12).collect::<Vec<_>>(), "{ID}: the abandoned timeline emits one occurrence a step through step 12");
    ring.roll_back(&mut w, 10, 10 * step, &mut rec)
        .unwrap_or_else(|e| panic!("{ID}: the ring rolls back to step 10: {e}"));
    for k in 10..=11 {
        ring.snap(&mut w, k);
        w.run_through(k * step, &mut rec);
    }
    let steps = occurrence_steps(&rec, &piece);
    assert_eq!(steps.iter().filter(|k| **k == 12).count(), 0, "{ID}: 0 occurrences from abandoned step 12 after the new timeline runs 10..11: {steps:?}");
    assert_eq!(steps, (0..=11).collect::<Vec<_>>(), "{ID}: the occurrences are the new timeline's, steps 0 to 11");
}
