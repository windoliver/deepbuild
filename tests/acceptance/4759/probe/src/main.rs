use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::RefCell;
use std::io::Read;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

use deep_canvas::columns::baked::{Arrays, Baked, BakedStep, Elem};
use deep_canvas_scene3d::contributed::{Fills, Memo};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::evaluate_sourced;
use deep_canvas_scene3d::scene::Labels;
use serde_json::{json, Value};

const FLICKS_PER_STEP: i64 = 705_600_000 / 60;

static ON: AtomicBool = AtomicBool::new(false);
static COUNT: AtomicU64 = AtomicU64::new(0);
static BYTES: AtomicU64 = AtomicU64::new(0);
static LARGEST: AtomicU64 = AtomicU64::new(0);

struct Counting;

fn counted(size: usize) {
    if ON.load(Ordering::Relaxed) {
        COUNT.fetch_add(1, Ordering::Relaxed);
        BYTES.fetch_add(size as u64, Ordering::Relaxed);
        LARGEST.fetch_max(size as u64, Ordering::Relaxed);
    }
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        counted(layout.size());
        unsafe { System.alloc(layout) }
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        counted(layout.size());
        unsafe { System.alloc_zeroed(layout) }
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        counted(new_size);
        unsafe { System.realloc(ptr, layout, new_size) }
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static GLOBAL: Counting = Counting;

fn start() {
    COUNT.store(0, Ordering::SeqCst);
    BYTES.store(0, Ordering::SeqCst);
    LARGEST.store(0, Ordering::SeqCst);
    ON.store(true, Ordering::SeqCst);
}

fn stop() -> Value {
    ON.store(false, Ordering::SeqCst);
    json!({
        "count": COUNT.load(Ordering::SeqCst),
        "bytes": BYTES.load(Ordering::SeqCst),
        "largest": LARGEST.load(Ordering::SeqCst),
    })
}

fn column(elem: Elem, slots: usize) -> Baked {
    Baked {
        elem,
        count: slots,
        every: FLICKS_PER_STEP,
        linear: false,
        steps: vec![BakedStep {
            step: 0,
            changed: vec![[0, slots as u64]],
            cut: Vec::new(),
            runs: vec![(0, vec![0; slots * elem.size()])],
        }],
    }
}

fn crowd_columns(slots: usize) -> Arrays {
    Arrays::from([
        ("crowd.live".to_string(), column(Elem::Bool, slots)),
        ("crowd.gen".to_string(), column(Elem::I32, slots)),
        ("crowd.pos".to_string(), column(Elem::Vec3, slots)),
    ])
}

fn crowd_step(arrays: &mut Arrays, slots: usize, k: i64) {
    for (form, baked) in arrays.iter_mut() {
        let step = &mut baked.steps[0];
        step.step = k;
        let rows = &mut step.runs[0].1;
        for i in 0..slots {
            match form.as_str() {
                "crowd.pos" => {
                    let x = (i % 400) as f64 - 200.0;
                    let y = if ((i / 1000) as i64) <= k { 0.25 } else { 0.0 };
                    let z = (i / 400) as f64 - 125.0;
                    for (c, v) in [x, y, z].into_iter().enumerate() {
                        rows[i * 24 + c * 8..i * 24 + c * 8 + 8].copy_from_slice(&v.to_le_bytes());
                    }
                }
                _ => rows[i * 4..i * 4 + 4].copy_from_slice(&1u32.to_le_bytes()),
            }
        }
    }
}

fn main() {
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).expect("a line on stdin");
    let line: Value = serde_json::from_str(&input).expect("a JSON line");
    let slots = line["slots"].as_u64().expect("slots") as usize;
    let warm = line["warm"].as_u64().expect("warm") as i64;
    let frames = line["frames"].as_u64().expect("frames") as i64;
    let look = Look3::read(&line["look"]).expect("a look");
    let doc = &line["doc"];
    let mut labels = Labels::new();
    let memo = RefCell::new(Memo::default());
    let mut arrays = crowd_columns(slots);
    let none = |_: &str| -> Option<Vec<u8>> { None };
    let mut readings = Vec::new();
    let mut drawn = Vec::new();
    for n in 0..warm + frames {
        crowd_step(&mut arrays, slots, n);
        let fills = Fills {
            outlines: &[],
            module: &[],
            planted: None,
            memo: Some(&memo),
            clock_ms: None,
            logic: Some(&arrays),
        };
        let t = n * FLICKS_PER_STEP;
        start();
        let scene = evaluate_sourced(doc, t, &look, &mut labels, &none, fills);
        let reading = stop();
        let scene = match scene {
            Ok(scene) => scene,
            Err(refused) => {
                println!("{}", json!({"refused": format!("{refused:?}"), "frame": n}));
                return;
            }
        };
        if n >= warm {
            readings.push(reading);
            let fed: u64 = scene.layers.iter().flat_map(|l| l.fed.values()).map(|&n| u64::from(n)).sum();
            let watched = scene
                .layers
                .iter()
                .flat_map(|l| l.solids.iter())
                .find(|s| s.id == "swarm#5000.1")
                .map(|s| s.model[1][3]);
            drawn.push(json!({"fed": fed, "slot_5000_y": watched}));
        }
    }
    println!("{}", json!({"slots": slots, "frames": readings, "drawn": drawn}));
}
