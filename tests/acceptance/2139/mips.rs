use std::alloc::{GlobalAlloc, Layout, System};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering};

use deep_canvas_effects::check::read_and_check;
use deep_canvas_effects::chrome_fx::backdrop;
use deep_canvas_effects::interp::{self, Env, Image};
use serde_json::{json, Value};

struct Counting;

static ALLOCATED: AtomicUsize = AtomicUsize::new(0);

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        ALLOCATED.fetch_add(layout.size(), Ordering::SeqCst);
        System.alloc(layout)
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        System.dealloc(ptr, layout)
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        ALLOCATED.fetch_add(new_size, Ordering::SeqCst);
        System.realloc(ptr, layout, new_size)
    }
}

#[global_allocator]
static COUNTING: Counting = Counting;

const SIZE: u32 = 64;

fn pass_reading_src_with(id: &str, read: Value) -> Value {
    json!({
        "id": id,
        "kind": "pass",
        "origin": "pack",
        "about": "Reads src at each pixel's screen uv at lod 0.",
        "inputs": {
            "src": {
                "type": "texture",
                "from": { "texture": { "target": { "op": "core", "output": "color" } } },
                "range": [-65504.0, 65504.0]
            }
        },
        "steps": {
            "s1_screen_uv": { "op": "screen_uv@1" },
            "s2_read": read
        },
        "outputs": { "color": "s2_read", "blend": "replace" },
        "cost": { "ns_per_px": 1.0 },
        "resolution": "full"
    })
}

fn sample_grad_at_lod_zero() -> Value {
    pass_reading_src_with(
        "acceptance.lod_zero_grad@1",
        json!({ "op": "sample_grad@1", "args": { "tex": "src", "uv": "s1_screen_uv", "dx": [0.0, 0.0], "dy": [0.0, 0.0] } }),
    )
}

fn plain_sample() -> Value {
    pass_reading_src_with(
        "acceptance.plain_sample@1",
        json!({ "op": "sample@1", "args": { "tex": "src", "uv": "s1_screen_uv", "lod": 0.0 } }),
    )
}

fn run_over_backdrop(graph: &Value, img: &Image) -> (Image, usize) {
    let c = read_and_check(graph).unwrap_or_else(|e| panic!("{} is refused: {e:?}", graph["id"]));
    let env = Env {
        t: 0.0,
        seed: 0,
        clip: [0.0; 16],
        inverse_clip: [0.0; 16],
        eye: [0.0; 4],
        inputs: interp::inputs(&c, &BTreeMap::new(), &BTreeMap::new()),
        textures: BTreeMap::from([("src".to_string(), img)]),
        normals: [[0.0; 3]; 3],
    };
    let before = ALLOCATED.load(Ordering::SeqCst);
    let out = interp::pass(&c, &env, [SIZE, SIZE]).expect("the pass runs");
    (out, ALLOCATED.load(Ordering::SeqCst) - before)
}

fn bytes_of_one_mip_chain(w: u32, h: u32) -> usize {
    let (mut w, mut h, mut bytes) = (w, h, 0usize);
    loop {
        bytes += (w as usize) * (h as usize) * std::mem::size_of::<[f64; 4]>();
        if w == 1 && h == 1 {
            return bytes;
        }
        w = (w / 2).max(1);
        h = (h / 2).max(1);
    }
}

#[test]
fn sampling_a_64_by_64_backdrop_at_lod_zero_every_pixel_builds_its_mip_chain_at_most_once_with_unchanged_bytes() {
    let img = backdrop(SIZE, SIZE);
    let (direct, direct_bytes) = run_over_backdrop(&plain_sample(), &img);
    let (graded, graded_bytes) = run_over_backdrop(&sample_grad_at_lod_zero(), &img);
    assert_eq!(graded, direct, "the lod 0 pass's output differs from today's bilinear read of level 0");
    let chain = bytes_of_one_mip_chain(SIZE, SIZE);
    let extra = graded_bytes.saturating_sub(direct_bytes);
    assert!(
        extra < 2 * chain,
        "the pass allocated {extra} bytes more than a plain sample, {:.0} mip chains of {chain} bytes",
        extra as f64 / chain as f64
    );
}
