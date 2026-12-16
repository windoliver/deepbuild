use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene};
use serde_json::{json, Map, Value};

const AC3: &str = "AC3 #2658.911e1b33";
const RESTING: usize = 200;
const STEP: f64 = 0.1;
const LIFT: f64 = 0.5;

struct Counting;

thread_local! {
    static COUNTING: Cell<bool> = const { Cell::new(false) };
    static BYTES: Cell<u64> = const { Cell::new(0) };
}

fn note(size: usize) {
    if COUNTING.with(Cell::get) {
        BYTES.with(|b| b.set(b.get() + size as u64));
    }
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note(layout.size());
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        note(new_size);
        unsafe { System.realloc(ptr, layout, new_size) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

fn bytes_asked(f: impl FnOnce()) -> u64 {
    BYTES.with(|b| b.set(0));
    COUNTING.with(|c| c.set(true));
    f();
    COUNTING.with(|c| c.set(false));
    BYTES.with(Cell::get)
}

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).expect("the look reads")
}

fn box_id(k: usize) -> String {
    format!("b{k:03}")
}

fn stack_of_resting_boxes(description: String) -> Value {
    let mut items = Map::new();
    let mut constraints = Map::new();
    items.insert("cam".into(), json!({"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0", "layer": "main",
        "params": {"projection": "perspective", "target": [0, 10, 0], "orbit": {"azimuth": 30, "elevation": 20, "distance": 60}, "fov": 45, "near": 0.1, "far": 500}}));
    items.insert("floor".into(), json!({"id": "floor", "kind": "mark.box@1", "name": "floor", "order": "a1", "layer": "main",
        "params": {"size": [4, STEP, 4], "paint": {"fill": {"role": "ground"}}}}));
    for k in 0..RESTING {
        let id = box_id(k);
        let on = if k == 0 { "floor".to_string() } else { box_id(k - 1) };
        items.insert(id.clone(), json!({"id": id, "kind": "mark.box@1", "name": id, "order": format!("b{k:03}"), "layer": "main",
            "params": {"size": [1, STEP, 1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, declared_height(k), 0]}}));
        constraints.insert(format!("rest_{id}"), json!({"owner": id, "kind": "rest_on", "on": on}));
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "description": description,
        "size": [128, 96], "camera": "cam", "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "constraints": constraints, "items": items,
    })
}

fn declared_height(k: usize) -> f64 {
    (k + 1) as f64 * STEP + LIFT
}

fn height_of(scene: &Scene, id: &str) -> f64 {
    let solid = scene.layers.iter().flat_map(|l| &l.solids).find(|s| s.id == id);
    solid.unwrap_or_else(|| panic!("{AC3}: the scene draws {id}")).model[1][3]
}

fn evaluated_with(description: String) -> (u64, Scene) {
    let doc = stack_of_resting_boxes(description);
    let look = look();
    let mut labels = Labels::new();
    let mut scene = None;
    let asked = bytes_asked(|| scene = Some(evaluate(&doc, 0, &look, &mut labels).expect("the scene evaluates")));
    (asked, scene.expect("the scene evaluates"))
}

#[test]
fn ac3_911e1b33_a_scene_of_200_items_each_resting_on_another_evaluates_with_no_copy_of_its_document() {
    let (short, rested) = evaluated_with(String::new());
    let top = box_id(RESTING - 1);
    let dropped = declared_height(RESTING - 1) - height_of(&rested, &top);
    assert!(
        dropped > LIFT / 2.0,
        "{AC3}: the 200 rests ran, so {top} drops from where it was declared onto the stack below it; it dropped {dropped} m"
    );
    let (long, _) = evaluated_with("x".repeat(4 << 20));
    assert!(
        long < short + (1 << 20),
        "{AC3}: 4 MiB of description cost the evaluation of 200 resting items {} bytes more ({long} against {short}), under 1 MiB is the bound",
        long.saturating_sub(short)
    );
}
