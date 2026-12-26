use base64::{engine::general_purpose::STANDARD as B64, Engine as _};

use super::*;
use crate::piece::{check, History};

const PAGE_LEN: usize = PAGE as usize;

#[test]
fn a_whole_checkpoint_one_page_long_takes_a_later_checkpoints_page_one_bit_exactly() {
    let mut earlier = vec![0u8; PAGE_LEN];
    earlier[..4].copy_from_slice(&[1, 2, 3, 4]);
    let mut page_one = vec![0u8; PAGE_LEN];
    page_one[PAGE_LEN - 4..].copy_from_slice(&[5, 6, 7, 8]);
    let later = Memory::Pages(BTreeMap::from([(1, page_one.clone())]));
    let Memory::Whole(m) = merge(Some(Memory::Whole(earlier.clone())), later) else {
        panic!("a whole memory");
    };
    assert_eq!(m.len(), 2 * PAGE_LEN);
    assert_eq!(&m[..PAGE_LEN], earlier.as_slice());
    assert_eq!(&m[PAGE_LEN..], page_one.as_slice());
}

const EMITTER: &str = r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (global (export "emits_at") i32 (i32.const 2048))
  (func (export "init") (param i64)) (func (export "step") (param i64)))"#;

fn emitting_piece() -> Piece {
    let bytes = wat::parse_str(EMITTER).expect("a program");
    let sha = rewrite::hash(&bytes);
    let piece = json!({"seed": 0, "assets": {&sha: B64.encode(&bytes)},
        "items": {"e": {"kind": "logic@1", "params": {"program": sha, "emits": {"hit": {}}}}}});
    check(&piece, &Planted::default(), &mut History::new()).expect("the piece checks")
}

fn emitted_at(steps: &[i64]) -> Record {
    let mut rec = Record::default();
    for k in steps {
        let row = json!([{"kind": "hit", "a": k, "b": 0}]);
        let (_, arrays) = rec.steps.entry(*k).or_default();
        arrays.insert("e.occurrences".into(), row);
    }
    rec
}

fn occurrence_steps(lists: &Map<String, Value>) -> Vec<i64> {
    lists["e"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| r["step"].as_i64())
        .collect()
}

#[test]
fn going_back_from_step_12_to_10_and_running_10_and_11_leaves_no_occurrence_at_step_12() {
    let piece = emitting_piece();
    let before = emitted_at(&[9, 10, 11, 12]);
    let again = emitted_at(&[10, 11]);
    let lists = before.occurrences_after(&[&again], 10..13, &piece);
    assert_eq!(occurrence_steps(&lists), vec![9, 10, 11]);
}

#[test]
fn a_seek_that_runs_its_steps_again_keeps_the_bakes_rows_after_them() {
    let piece = emitting_piece();
    let baked = emitted_at(&[6, 12, 18, 24]);
    let again = emitted_at(&[12]);
    let lists = baked.occurrences_after(&[&again], 10..15, &piece);
    assert_eq!(occurrence_steps(&lists), vec![6, 12, 18, 24]);
}

#[test]
fn globals_differing_only_in_a_v128_encode_differently_for_the_step_and_full_state_hashes() {
    let one = [Val::I32(7), Val::V128(1u128.into())];
    let other = [Val::I32(7), Val::V128((1u128 << 127).into())];
    assert_ne!(encode_globals(&one), encode_globals(&other));
    let mut v128 = vec![5];
    v128.extend((1u128 << 127).to_le_bytes());
    assert!(encode_globals(&other).ends_with(&v128));
}

const A_PAGE_A_STEP: &str = r#"(module (memory (export "memory") 8 8)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (func (export "init") (param i64)) (func (export "step") (param $k i64)
    (i64.store (i32.mul (i32.add (i32.const 1) (i32.wrap_i64 (i64.rem_u (local.get $k) (i64.const 7)))) (i32.const 65536))
      (i64.add (local.get $k) (i64.const 1)))))"#;

#[test]
fn a_steps_snapshot_holds_its_memory_as_it_is_and_shares_every_page_the_step_left_alone() {
    let bytes = wat::parse_str(A_PAGE_A_STEP).expect("a program");
    let sha = rewrite::hash(&bytes);
    let piece = json!({"seed": 0, "assets": {&sha: B64.encode(&bytes)},
        "items": {"e": {"kind": "logic@1", "params": {"program": sha, "checkpoint": {"every": 4}}}}});
    let piece = Rc::new(check(&piece, &Planted::default(), &mut History::new()).expect("a piece"));
    let mut rec = Record::default();
    let mut world = World::new(
        piece.clone(),
        track_of(&[]),
        false,
        Planted::default(),
        &mut rec,
        None,
    )
    .expect("the program starts");
    let mut before = world.snapshot().remove(0).memory;
    for k in 0..20 {
        world.run_through(k * piece.items[0].step, &mut rec);
        let now = world.snapshot().remove(0).memory;
        assert!(flat(&now) == world.lives[0].memory(), "step {k}");
        let copied: Vec<usize> = (0..8)
            .filter(|p| !std::sync::Arc::ptr_eq(&now[*p], &before[*p]))
            .collect();
        let (seed, written) = (0, 1 + k as usize % 7);
        assert_eq!(copied, vec![seed, written], "step {k}");
        before = now;
    }
}
