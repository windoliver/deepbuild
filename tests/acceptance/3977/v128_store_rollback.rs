mod common;

use common::*;
use deep_logic::world::rollback::{Plant, Ring};
use deep_logic::world::Record;
use serde_json::json;

const ID: &str = "#3977.1f5399fe";
const PAGE: usize = 65_536;
const PAGE_3: usize = 3 * PAGE;

const SPLATS: &str = r#"(module (memory (export "memory") 4 4)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (func (export "init") (param i64))
  (func (export "step") (param $k i64)
    (v128.store (i32.const 196624) (i8x16.splat (i32.add (i32.wrap_i64 (local.get $k)) (i32.const 1))))))"#;

#[test]
fn rolling_back_to_step_4_restores_page_3_that_only_v128_store_wrote_bit_for_bit() {
    let piece = checked_piece("splats", SPLATS, json!({"step_rate": 60}))
        .unwrap_or_else(|r| panic!("{ID}: a logic item that stores a v128 is checked: {r}"));
    let step = piece.items[0].step;
    let mut rec = Record::default();
    let mut w = started_world(&piece, true, &mut rec);
    let mut ring = Ring::new(&mut w, 16, Plant::None);
    let mut before = Vec::new();
    for k in 0..=8 {
        before.push(w.peek("splats", PAGE_3, PAGE).expect("page 3 reads"));
        ring.snap(&mut w, k);
        w.run_through(k * step, &mut rec);
    }
    assert_eq!(w.peek("splats", PAGE_3 + 16, 16).as_deref(), Some("09".repeat(16).as_str()), "{ID}: step 8's v128.store left splat 9 on page 3");
    assert_eq!(&before[4][32..64], "04".repeat(16), "{ID}: before step 4 page 3 holds step 3's splat 4");
    ring.roll_back(&mut w, 4, 4 * step, &mut rec)
        .unwrap_or_else(|e| panic!("{ID}: the ring rolls back to step 4: {e}"));
    let after = w.peek("splats", PAGE_3, PAGE).expect("page 3 reads");
    assert_eq!(&after[32..64], "04".repeat(16), "{ID}: the rollback restores the 16 bytes v128.store wrote on page 3");
    assert!(after == before[4], "{ID}: page 3 after the rollback is bit for bit page 3 before step 4");
}
