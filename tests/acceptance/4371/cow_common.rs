#![allow(dead_code)]

use std::alloc::{GlobalAlloc, Layout, System};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::OnceLock;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_logic::piece::{self, History, Piece};
use deep_logic::world::{track_of, Record, World};
use deep_logic::Planted;
use serde_json::{json, Map, Value};

pub const ID: &str = "#4371.19d24ab0";
pub const MIB: u64 = 1 << 20;
pub const MEMORY_BYTES: u64 = 16 * MIB;
pub const CHECKPOINTS: i64 = 1_200;
pub const PROBE_STEPS: i64 = 60;

pub struct LiveHeap;

static LIVE: AtomicI64 = AtomicI64::new(0);

unsafe impl GlobalAlloc for LiveHeap {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        LIVE.fetch_add(layout.size() as i64, Ordering::Relaxed);
        unsafe { System.alloc(layout) }
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        LIVE.fetch_add(layout.size() as i64, Ordering::Relaxed);
        unsafe { System.alloc_zeroed(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        LIVE.fetch_sub(layout.size() as i64, Ordering::Relaxed);
        unsafe { System.dealloc(ptr, layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        LIVE.fetch_add(new_size as i64 - layout.size() as i64, Ordering::Relaxed);
        unsafe { System.realloc(ptr, layout, new_size) }
    }
}

pub fn live_heap_bytes() -> i64 {
    LIVE.load(Ordering::Relaxed)
}

pub fn resident_bytes() -> i64 {
    let out = std::process::Command::new("ps")
        .args(["-o", "rss=", "-p", &std::process::id().to_string()])
        .output()
        .unwrap_or_else(|e| panic!("{ID}: ps reads this process's resident memory: {e}"));
    let kib: i64 = String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse()
        .unwrap_or_else(|e| panic!("{ID}: ps answers a resident size in KiB: {e}"));
    kib * 1024
}

pub fn suite_disk_cache_dir() -> &'static PathBuf {
    static DIR: OnceLock<PathBuf> = OnceLock::new();
    DIR.get_or_init(|| {
        let dir = std::env::temp_dir().join(format!("deep-4371-wasm-cache-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap_or_else(|e| panic!("{} is made: {e}", dir.display()));
        std::env::set_var("DEEP_WASM_CACHE_DIR", &dir);
        dir
    })
}

const PROGRAM: &str = r#"(module (memory (export "memory") 256 256)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (global $g (mut i64) (i64.const 1))
  (func (export "init") (param i64))
  (func $touch (param $page i32) (param $k i64)
    (i64.store (i32.add (i32.mul (local.get $page) (i32.const 65536)) (i32.mul (i32.wrap_i64 (i64.rem_u (local.get $k) (i64.const 8192))) (i32.const 8)))
      (i64.add (global.get $g) (i64.extend_i32_u (local.get $page)))))
  (func (export "step") (param $k i64) (local $base i32)
    (global.set $g (i64.add (i64.mul (global.get $g) (i64.const 6364136223846793005)) (local.get $k)))
    (local.set $base (i32.add (i32.const 1) (i32.mul (i32.wrap_i64 (i64.rem_u (local.get $k) (i64.const 85))) (i32.const 3))))
    (call $touch (local.get $base) (local.get $k))
    (call $touch (i32.add (local.get $base) (i32.const 1)) (local.get $k))
    (call $touch (i32.add (local.get $base) (i32.const 2)) (local.get $k))
    (f64.store (i32.const 1024) (f64.convert_i64_s (global.get $g)))))"#;

pub fn piece_of_16_mib_writing_4_pages_a_step() -> Rc<Piece> {
    let bytes = wat::parse_str(PROGRAM).unwrap_or_else(|e| panic!("{ID}: the program assembles: {e}"));
    let sha = deep_canvas_sandbox::rewrite::hash(&bytes);
    let params = json!({
        "program": sha,
        "writes": {"g": {"type": "f64"}},
        "budget": {"memory": 16},
        "checkpoint": {"every": 1, "budget": 64u64 << 30}
    });
    let mut assets = Map::new();
    assets.insert(sha, json!(B64.encode(&bytes)));
    let document = json!({"seed": 4371, "controls": {}, "assets": assets, "items": {"m": {"kind": "logic@1", "params": params}}});
    let piece = piece::check(&document, &Planted::default(), &mut History::new())
        .unwrap_or_else(|r| panic!("{ID}: the piece is checked: {}", r.0));
    Rc::new(piece)
}

pub fn quiet_record() -> Record {
    let mut rec = Record::default();
    rec.deferred = true;
    rec
}

pub fn world_of(piece: &Rc<Piece>, store: bool, planted: Planted, rec: &mut Record) -> World {
    World::new(piece.clone(), track_of(&[]), store, planted, rec, None).unwrap_or_else(|e| panic!("{ID}: the world starts: {e}"))
}

pub fn full_state_hash(world: &mut World) -> String {
    world.deep_hashes().get("m").and_then(Value::as_str).unwrap_or("none").to_string()
}

pub fn straight_hashes(piece: &Rc<Piece>, at: &[i64]) -> BTreeMap<i64, String> {
    let until = at.iter().max().copied().unwrap_or(0) + 1;
    let mut hashes = BTreeMap::new();
    let mut rec = quiet_record();
    let mut world = world_of(piece, false, Planted::default(), &mut rec);
    world.run(until, &mut rec, &mut |w, k| {
        if at.contains(&k) {
            hashes.insert(k, full_state_hash(w));
        }
    });
    hashes
}

pub const SEEKS: [i64; 6] = [1_100, 1_199, 600, 601, 7, 0];

pub fn probe_targets() -> Vec<i64> {
    let mut at: Vec<i64> = SEEKS.iter().flat_map(|&c| [c, c + PROBE_STEPS]).collect();
    at.sort_unstable();
    at.dedup();
    at
}

pub fn seek_and_continuation_problems(world: &mut World, straight: &BTreeMap<i64, String>) -> Vec<String> {
    let mut problems = Vec::new();
    for &c in &SEEKS {
        if let Err(e) = world.seek(c) {
            problems.push(format!("the seek to checkpoint {c} failed: {e}"));
            continue;
        }
        let now = full_state_hash(world);
        if now != straight[&c] {
            problems.push(format!("the seek to checkpoint {c} holds full-state hash {now}, not the straight run's {}", straight[&c]));
        }
        let mut rec = quiet_record();
        world.run(c + PROBE_STEPS, &mut rec, &mut |_, _| {});
        let on = full_state_hash(world);
        if on != straight[&(c + PROBE_STEPS)] {
            problems.push(format!(
                "the continuation probe from checkpoint {c} holds full-state hash {on} after {PROBE_STEPS} steps, not the straight run's {}",
                straight[&(c + PROBE_STEPS)]
            ));
        }
    }
    if !world.failed().is_empty() {
        problems.push(format!("the item trapped: {:?}", world.failed()));
    }
    problems
}
