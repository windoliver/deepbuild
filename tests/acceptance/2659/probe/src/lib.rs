use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::io::Read;

use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::{Options, Program};
use deep_fonts as _;
use serde_json::{json, Value};

struct Counting;

thread_local! {
    static COUNTING: Cell<bool> = const { Cell::new(false) };
    static COUNT: Cell<u64> = const { Cell::new(0) };
}

fn note() {
    if COUNTING.with(Cell::get) {
        COUNT.with(|c| c.set(c.get() + 1));
    }
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note();
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        note();
        unsafe { System.realloc(ptr, layout, new_size) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

fn allocations(f: impl FnOnce()) -> u64 {
    COUNT.with(|c| c.set(0));
    COUNTING.with(|c| c.set(true));
    f();
    COUNTING.with(|c| c.set(false));
    COUNT.with(Cell::get)
}

fn counted(name: &str, doc: &Value, frames: i64, step: i64, options: Options) -> Value {
    let Some(map) = doc.as_object() else {
        return json!({"name": name, "refused": "not an object"});
    };
    let program = match Program::compile_with(map, options) {
        Ok(p) => p,
        Err(r) => return json!({"name": name, "refused": r.code, "path": r.path}),
    };
    let mut state = program.state();
    program.evaluate(0, Validity::Full, &mut state);
    let mut moved = 0.0;
    let count = allocations(|| {
        for k in 1..=frames {
            program.evaluate(k * step, Validity::Full, &mut state);
            moved += state.slots.iter().sum::<f64>();
        }
    });
    json!({"name": name, "allocations": count, "frames": frames, "finite": moved.is_finite()})
}

pub fn run(options: fn() -> Options) {
    let mut text = String::new();
    std::io::stdin()
        .read_to_string(&mut text)
        .expect("a request on stdin");
    let request: Value = serde_json::from_str(&text).expect("the request is JSON");
    let frames = request["frames"].as_i64().unwrap_or(100);
    let step = request["step"].as_i64().unwrap_or(11_760_000);
    let results: Vec<Value> = request["docs"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|d| {
            counted(
                d["name"].as_str().unwrap_or_default(),
                &d["doc"],
                frames,
                step,
                options(),
            )
        })
        .collect();
    println!("{}", json!({"results": results}));
}
