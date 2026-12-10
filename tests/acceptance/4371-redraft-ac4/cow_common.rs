#![allow(dead_code)]

use std::collections::BTreeMap;
use std::rc::Rc;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_logic::piece::{self, History, Piece};
use deep_logic::world::{track_of, Record, World};
use deep_logic::Planted;
use serde_json::json;

pub const ID: &str = "#4371.19d24ab0";
pub const ITEM: &str = "f";
pub const PAGE: u64 = 65_536;
pub const MEMORY: u64 = 16 * 1024 * 1024;
pub const CHECKPOINTS: i64 = 1_200;
pub const LAST_CHECKPOINT: i64 = CHECKPOINTS - 1;
pub const PAGES_PER_STEP: u32 = 4;
pub const PROBE_STEPS: i64 = 60;
pub const SEEKS: [i64; 6] = [1100, 1199, 600, 601, 7, 0];

const PROGRAM: &str = r#"(module (memory (export "memory") 256 256)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (global $sum (mut i64) (i64.const 0))
  (func (export "init") (param i64))
  (func (export "step") (param $k i64) (local $j i32) (local $base i32) (local $v i64)
    (loop $pages
      (local.set $base (select (i32.const 4096)
        (i32.mul
          (i32.add (i32.const 1) (i32.rem_u (i32.add (i32.mul (i32.wrap_i64 (local.get $k)) (i32.const 3)) (i32.sub (local.get $j) (i32.const 1))) (i32.const 255)))
          (i32.const 65536))
        (i32.eqz (local.get $j))))
      (local.set $v (i64.add (i64.mul (i64.add (local.get $k) (i64.const 1)) (i64.const -7046029254386353131)) (i64.extend_i32_u (local.get $j))))
      (global.set $sum (i64.add (global.get $sum) (local.get $v)))
      (i64.store (local.get $base) (global.get $sum))
      (i64.store (i32.add (local.get $base) (i32.add (i32.const 8) (i32.and (i32.mul (i32.wrap_i64 (local.get $k)) (i32.const 8)) (i32.const 32760)))) (local.get $v))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br_if $pages (i32.lt_u (local.get $j) (i32.const 4))))))"#;

pub fn pages_written_by_step(k: i64) -> Vec<u32> {
    let mut pages: Vec<u32> = std::iter::once(0).chain((0..PAGES_PER_STEP - 1).map(|j| 1 + ((3 * k as u32 + j) % 255))).collect();
    pages.sort_unstable();
    pages
}

pub fn sixteen_mib_piece(planted: Planted) -> Rc<Piece> {
    let bytes = wat::parse_str(PROGRAM).unwrap_or_else(|e| panic!("{ID}: the program assembles: {e}"));
    let sha = deep_canvas_sandbox::rewrite::hash(&bytes);
    let params = json!({
        "program": sha,
        "budget": {"memory": 16},
        "checkpoint": {"every": 1, "budget": 1u64 << 40}
    });
    let document = json!({"seed": 4371, "assets": {&sha: B64.encode(&bytes)}, "items": {ITEM: {"kind": "logic@1", "params": params}}});
    let piece = piece::check(&document, &planted, &mut History::new())
        .unwrap_or_else(|r| panic!("{ID}: the 16 MiB piece is checked: {}", r.0));
    Rc::new(piece)
}

pub fn world_of(piece: &Rc<Piece>, keeps_ring: bool, planted: Planted, rec: &mut Record) -> World {
    World::new(piece.clone(), track_of(&[]), keeps_ring, planted, rec, None)
        .unwrap_or_else(|e| panic!("{ID}: the world starts: {e}"))
}

pub fn probe_steps() -> Vec<i64> {
    SEEKS.iter().flat_map(|c| [*c, c + PROBE_STEPS]).collect()
}

pub fn run_to_collecting_digests(world: &mut World, until: i64, rec: &mut Record, wanted: &[i64], digests: &mut BTreeMap<i64, String>) {
    world.run(until, rec, &mut |w, k| {
        if wanted.contains(&k) {
            digests.insert(k, item_digest(w));
        }
    });
}

pub fn item_digest(world: &mut World) -> String {
    world
        .deep_digests()
        .into_iter()
        .find(|(id, _)| id == ITEM)
        .map(|(_, d)| d)
        .unwrap_or_else(|| panic!("{ID}: the world has item {ITEM}"))
}

pub fn deep_hashes_by_step(rec: &Record) -> BTreeMap<i64, String> {
    rec.deep(ITEM).into_iter().collect()
}

pub struct StraightRun {
    pub deep: BTreeMap<i64, String>,
    pub digests: BTreeMap<i64, String>,
}

pub fn straight_run_without_ring(piece: &Rc<Piece>, at_last_checkpoint: &mut dyn FnMut()) -> StraightRun {
    let mut rec = Record::default();
    let mut world = world_of(piece, false, Planted::default(), &mut rec);
    let mut digests = BTreeMap::new();
    run_to_collecting_digests(&mut world, LAST_CHECKPOINT, &mut rec, &probe_steps(), &mut digests);
    at_last_checkpoint();
    run_to_collecting_digests(&mut world, LAST_CHECKPOINT + PROBE_STEPS, &mut rec, &probe_steps(), &mut digests);
    StraightRun { deep: deep_hashes_by_step(&rec), digests }
}

pub fn ring_world_run_through_all_checkpoints(piece: &Rc<Piece>, planted: Planted) -> (World, Record) {
    let mut rec = Record::default();
    rec.deferred = true;
    let mut world = world_of(piece, true, planted, &mut rec);
    world.run(LAST_CHECKPOINT, &mut rec, &mut |_, _| {});
    (world, rec)
}

pub fn seek_and_continuation_mismatches(ring: &World, straight: &StraightRun) -> Vec<String> {
    let mut problems = Vec::new();
    for c in SEEKS {
        let mut back = match ring.restore(c, None) {
            Ok(w) => w,
            Err(e) => {
                problems.push(format!("checkpoint {c}: the seek restores it: {e}"));
                continue;
            }
        };
        let restored = item_digest(&mut back);
        if Some(&restored) != straight.digests.get(&c) {
            problems.push(format!(
                "checkpoint {c}: full-state hash right after the seek {restored} differs from the straight run's {:?}",
                straight.digests.get(&c)
            ));
        }
        let mut rec = Record::default();
        let mut digests = BTreeMap::new();
        let end = c + PROBE_STEPS;
        run_to_collecting_digests(&mut back, end, &mut rec, &[end], &mut digests);
        let probe = deep_hashes_by_step(&rec);
        for k in c..=end {
            if probe.get(&k) != straight.deep.get(&k) {
                problems.push(format!(
                    "checkpoint {c}: continuation probe step {k} full-state hash {:?} differs from the straight run's {:?}",
                    probe.get(&k),
                    straight.deep.get(&k)
                ));
                break;
            }
        }
        if digests.get(&end) != straight.digests.get(&end) {
            problems.push(format!(
                "checkpoint {c}: full-state hash after the {PROBE_STEPS}-step continuation probe {:?} differs from the straight run's {:?}",
                digests.get(&end),
                straight.digests.get(&end)
            ));
        }
    }
    problems
}
