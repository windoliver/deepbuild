#![allow(dead_code)]

use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::{Mutex, MutexGuard};

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

pub const AC4: &str = "AC4 #1562.3afd8158";
pub const FLICKS: i64 = 705_600_000;
pub const FPS: i64 = 60;
pub const WARM_UP: u64 = 3;
pub const LAST: u64 = 2 * FPS as u64;
pub const SIZE: [u32; 2] = [320, 240];

struct Counting;

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        deep_gpu::alloc::note();
        unsafe { System.alloc(layout) }
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        deep_gpu::alloc::note();
        unsafe { System.alloc_zeroed(layout) }
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        deep_gpu::alloc::note();
        unsafe { System.realloc(ptr, layout, size) }
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static COUNTING: Counting = Counting;

static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

pub fn one_at_a_time() -> MutexGuard<'static, ()> {
    ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn physical_look() -> Look3 {
    Look3::read(&json!({
        "basis": "physical",
        "roles": {"ground": "#101114", "block": "#ff8a1e", "crate": "#20c0b0", "post": "#8a50ff", "accent": "#1aa3c8"},
        "tone_map": "none",
        "ground_3d": {"kind": "none"}
    }))
    .expect("the physical look reads")
}

fn mark_box(id: &str, order: usize, size: [f64; 3], pos: [f64; 3], role: &str) -> (String, Value) {
    (
        id.to_string(),
        json!({"id": id, "name": id, "order": format!("a{order:03}"), "layer": "main", "kind": "mark.box@1",
               "params": {"size": size, "paint": {"fill": {"role": role}}}, "at": {"pos": pos}}),
    )
}

pub fn thin_box_beside_moving_box() -> Value {
    let items: serde_json::Map<String, Value> = [
        (
            "cam".to_string(),
            json!({"id": "cam", "name": "cam", "order": "a000", "layer": "main", "kind": "camera@1",
                   "params": {"projection": "perspective", "position": [-2.5, 5, 9], "target": [-2.5, 0.5, 0], "fov": 55}}),
        ),
        mark_box("a_mover", 1, [0.6, 0.6, 0.6], [-1.25, 0.3, 0.0], "post"),
        mark_box("b_base", 2, [2.0, 1.0, 2.0], [0.0, 0.5, 0.0], "block"),
        mark_box("c_slab", 3, [0.8, 0.02, 0.8], [0.5, 0.99, 0.0], "crate"),
    ]
    .into_iter()
    .collect();
    json!({
        "format": 1, "id": "doc-1562-moving", "profile": "scene", "title": "Thin box beside a moving box",
        "size": SIZE, "seed": 1562, "camera": "cam",
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "transport": {"span": "4s"},
        "channels": {"slide": {"target": "items/a_mover/at/pos/0", "type": "f32",
            "keys": {"k0": {"t": "0s", "value": -1.25, "interp": "linear"}, "k1": {"t": "4s", "value": -7.25, "interp": "linear"}}}},
        "items": items,
    })
}

pub fn frame_time(n: u64) -> i64 {
    n as i64 * FLICKS / FPS
}

pub struct Play {
    frames: Frames,
    labels: Labels,
    look: Look3,
}

impl Play {
    pub fn start() -> Play {
        let look = physical_look();
        let mut labels = Labels::new();
        let frames = Frames::new(&thin_box_beside_moving_box(), &look, &mut labels).expect("the fixture opens");
        Play { frames, labels, look }
    }

    pub fn scene(&mut self, n: u64) -> Scene {
        self.frames
            .at(frame_time(n), SIZE, &Default::default(), &mut self.labels)
            .expect("the frame evaluates")
            .clone()
    }

    pub fn look(&self) -> &Look3 {
        &self.look
    }
}

pub fn prepare_allocations(planted: Planted) -> (u64, Vec<(u64, u64)>) {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend opens");
    let device = gpu.device();
    deep_gpu::alloc::core_thread();
    let mut play = Play::start();
    let mut renderer = Renderer::new(&device, planted);
    let first = play.scene(0);
    deep_gpu::alloc::start();
    renderer.prepare(&device, &first, play.look());
    let cold = deep_gpu::alloc::stop();
    draw_offscreen(&device, &mut renderer, &first, play.look(), None);
    for n in 1..WARM_UP {
        let scene = play.scene(n);
        draw_offscreen(&device, &mut renderer, &scene, play.look(), None);
    }
    let mut counted = Vec::new();
    for n in WARM_UP..=LAST {
        let scene = play.scene(n);
        deep_gpu::alloc::start();
        renderer.prepare(&device, &scene, play.look());
        counted.push((n, deep_gpu::alloc::stop()));
        draw_offscreen(&device, &mut renderer, &scene, play.look(), None);
    }
    (cold, counted)
}

pub fn allocating(counted: &[(u64, u64)]) -> Vec<String> {
    counted
        .iter()
        .filter(|(_, k)| *k > 0)
        .map(|(n, k)| format!("frame {n}: prepare made {k} heap allocations"))
        .collect()
}
