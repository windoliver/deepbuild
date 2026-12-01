use serde_json::{json, Value};

use super::{critical_path, first_stray, of, BlockOrder, Plants};

const MEMORY: u64 = 65_536;

fn program(exports: &str) -> Vec<u8> {
    wat::parse_str(format!(
        r#"(module (memory (export "memory") 1 1)
  (global (export "out_at") i32 (i32.const 4096))
  (global (export "scratch_at") i32 (i32.const 8192))
  {exports})"#
    ))
    .expect("a program")
}

fn with_block() -> Vec<u8> {
    program(r#"(func (export "block") (param i64 i32)) (func (export "join") (param i64))"#)
}

fn refused(parallel: Value, given: &[u8]) -> String {
    of(&parallel, given, MEMORY, 1_000_000, Plants::default()).expect_err("a refusal")["what"]
        .as_str()
        .expect("what")
        .to_string()
}

fn regions(blocks: u64, stride: u64, scratch: u64) -> Value {
    json!({"blocks": blocks, "out": [{"at": "out_at", "stride": stride}],
        "scratch": [{"at": "scratch_at", "bytes": scratch}]})
}

#[test]
fn a_block_count_outside_2_to_64_is_refused_and_one_inside_is_taken() {
    for blocks in [1, 65] {
        assert!(refused(regions(blocks, 8, 8), &with_block()).contains("from 2 to 64"));
    }
    let taken = of(
        &regions(2, 8, 8),
        &with_block(),
        MEMORY,
        1_000_000,
        Plants::default(),
    );
    let taken = taken.expect("two blocks of the default fuel");
    assert_eq!((taken.blocks, taken.fuel, taken.join), (2, 500_000, true));
}

#[test]
fn a_region_past_memory_or_over_another_is_refused_by_name() {
    assert!(refused(regions(8, 8_000, 8), &with_block()).contains("passes the end of memory"));
    assert!(refused(regions(8, 1_024, 8), &with_block()).contains("overlaps its out region 0"));
    assert!(refused(regions(8, 8, 70_000), &with_block()).contains("count of bytes"));
}

#[test]
fn a_program_without_block_or_with_another_signature_is_refused() {
    let want = "exports block(k: i64, b: i32)";
    assert!(refused(regions(2, 8, 8), &program("")).contains(want));
    let narrow = program(r#"(func (export "block") (param i64))"#);
    assert!(refused(regions(2, 8, 8), &narrow).contains(want));
    let join = program(r#"(func (export "block") (param i64 i32)) (func (export "join"))"#);
    assert!(refused(regions(2, 8, 8), &join).contains("join(k: i64)"));
}

#[test]
fn the_critical_path_is_the_whole_fuel_less_the_blocks_plus_the_busiest_thread() {
    let blocks = [799_997i64; 8];
    assert_eq!(critical_path(7_299_986, &blocks, 4), 2_500_004);
    assert_eq!(critical_path(7_299_986, &blocks, 1), 7_299_986);
    assert_eq!(critical_path(100, &[10, 40, 20, 5], 2), 100 - 75 + 45);
}

#[test]
fn a_shuffle_starts_each_block_once_and_is_the_same_for_one_seed_and_step() {
    let mut out_of_order = false;
    for k in 0..40 {
        let order = BlockOrder::Shuffle(212_002).started(8, k);
        let mut sorted = order.clone();
        sorted.sort_unstable();
        assert_eq!(sorted, (0..8).collect::<Vec<u32>>());
        assert_eq!(order, BlockOrder::Shuffle(212_002).started(8, k));
        out_of_order |= order != sorted;
    }
    assert!(out_of_order);
    assert_eq!(BlockOrder::Descending.started(3, 0), vec![2, 1, 0]);
}

#[test]
fn the_first_stray_byte_is_the_lowest_outside_the_blocks_own_ranges() {
    let before = vec![0u8; 2 * 65_536];
    let mut memory = before.clone();
    for at in [100, 4_100, 4_200, 8_196, 70_000] {
        memory[at] = 1;
    }
    let own = [4_096..4_160, 8_192..8_200];
    assert_eq!(first_stray(&own, &memory, &before, &[0, 1]), Some(100));
    memory[100] = 0;
    assert_eq!(first_stray(&own, &memory, &before, &[0, 1]), Some(4_200));
    memory[4_200] = 0;
    assert_eq!(first_stray(&own, &memory, &before, &[0, 1]), Some(70_000));
    assert_eq!(first_stray(&own, &memory, &before, &[0]), None);
}
