mod common;

use common::*;
use deep_logic::world::{track_of, Record, World};
use deep_logic::Planted;
use serde_json::json;

const ID: &str = "#3977.44a757d6";
const WHOLE: &str = "0102030405060708090a0b0c0d0e0f10";

const HOLDER: &str = r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (global $v (mut v128) (v128.const i64x2 0 0))
  (func (export "init") (param i64) (global.set $v (v128.const i8x16 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16)))
  (func (export "step") (param $k i64)
    (v128.store (i32.const 4096) (global.get $v))
    (i32.store (i32.const 1024) (i64.eqz (local.get $k)))))"#;

fn holder() -> std::rc::Rc<deep_logic::piece::Piece> {
    checked_piece("v", HOLDER, json!({"step_rate": 60, "writes": {"request": {"type": "i32"}}, "saves": {"slots": 1, "request": "request"}}))
        .unwrap_or_else(|r| panic!("{ID}: a logic item with a v128 global and a save slot is checked: {r}"))
}

#[test]
fn a_save_written_at_step_0_and_opened_keeps_all_16_bytes_of_a_v128_global() {
    let piece = holder();
    let step = piece.items[0].step;
    let mut rec = Record::default();
    let mut w = started_world(&piece, false, &mut rec);
    w.held = Some(Vec::new());
    w.run_through(0, &mut rec);
    assert_eq!(w.peek("v", 4096, 16).as_deref(), Some(WHOLE), "{ID}: step 0 stores the v128 global as init set it");
    let held = w.held.take().unwrap_or_default();
    assert_eq!(held.len(), 1, "{ID}: step 0 writes one save");
    let bytes = held[0].bytes(1);
    let mut opened_rec = Record::default();
    let (mut opened, _) = deep_logic::saves::open_held(&piece, &deep_canvas_sandbox::rewrite::hash(&bytes), &bytes, &[], "", &mut opened_rec)
        .unwrap_or_else(|e| panic!("{ID}: the save opens: {e}"));
    opened.run_through(step, &mut opened_rec);
    assert_eq!(opened.peek("v", 4096, 16).as_deref(), Some(WHOLE), "{ID}: after the save opens, step 1 stores all 16 bytes of the v128 global");
}

#[test]
fn a_snapshot_loaded_into_a_fresh_world_keeps_all_16_bytes_of_a_v128_global() {
    let piece = holder();
    let step = piece.items[0].step;
    let mut rec = Record::default();
    let mut w = started_world(&piece, false, &mut rec);
    w.run_through(0, &mut rec);
    let saved = World::saved_of(&w.snapshot());
    let mut loaded = World::from_saved(piece.clone(), track_of(&[]), &saved, Planted::default())
        .unwrap_or_else(|e| panic!("{ID}: the snapshot loads: {e}"));
    let mut loaded_rec = Record::default();
    loaded.run_through(step, &mut loaded_rec);
    assert_eq!(loaded.peek("v", 4096, 16).as_deref(), Some(WHOLE), "{ID}: after the snapshot loads, step 1 stores all 16 bytes of the v128 global");
}
