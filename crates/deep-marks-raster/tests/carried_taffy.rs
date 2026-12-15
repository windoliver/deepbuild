use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use deep_canvas_marks::dirty::{Class, Dirty};
use deep_canvas_marks::layout::{solve_items, Kept};
use deep_text::Shaper;
use serde_json::{json, Map, Value};

struct Counting;

thread_local! {
    static COUNTING: Cell<bool> = const { Cell::new(false) };
    static ALLOCATIONS: Cell<u64> = const { Cell::new(0) };
}

fn note_allocation() {
    if COUNTING.try_with(Cell::get).unwrap_or(false) {
        let _ = ALLOCATIONS.try_with(|c| c.set(c.get() + 1));
    }
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note_allocation();
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        note_allocation();
        unsafe { System.realloc(ptr, layout, new_size) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

fn rect(id: &str, parent: &str, order: String, h: f64) -> Value {
    json!({"id": id, "kind": "rect@1", "parent": parent, "order": order,
           "params": {"box": [0, 0, 60, h], "width": "fixed", "height": "fixed"}})
}

fn column_with_a_nested_row() -> Map<String, Value> {
    let mut items = Map::new();
    items.insert(
        "col".into(),
        json!({"id": "col", "kind": "frame@1", "order": "a0",
               "params": {"layout": "column", "gap": 4, "padding": 8}, "at": {"pos": [10.0, 20.0, 0.0]}}),
    );
    for k in 0..30 {
        let id = format!("col.k{k:02}");
        items.insert(id.clone(), rect(&id, "col", format!("b{k:02}"), 12.0));
    }
    items.insert(
        "row".into(),
        json!({"id": "row", "kind": "frame@1", "parent": "col", "order": "c0", "params": {"layout": "row", "gap": 2}}),
    );
    for k in 0..3 {
        let id = format!("row.k{k}");
        items.insert(id.clone(), rect(&id, "row", format!("d{k}"), 8.0));
    }
    items
}

fn resized(items: &mut Map<String, Value>, dirty: &mut Dirty, step: usize) {
    let id = if step.is_multiple_of(2) {
        "col.k07"
    } else {
        "row.k1"
    };
    let h = if step % 4 < 2 { 19.5 } else { 12.0 };
    items[id]["params"]["box"] = json!([0, 0, 60, h]);
    dirty.stamp(items, id, Class::Geometry);
}

#[test]
fn a_kept_layout_relays_a_column_and_a_nested_row_after_a_resize_without_allocating() {
    let mut items = column_with_a_nested_row();
    let mut dirty = Dirty::default();
    let mut kept = Kept::default();
    let mut shaper = Shaper::new();
    kept.solve(&items, None, &dirty, &mut shaper)
        .expect("the cold solve lays the column out");
    for step in 0..16 {
        resized(&mut items, &mut dirty, step);
        kept.solve(&items, None, &dirty, &mut shaper)
            .expect("a warm-up solve lays the column out");
    }
    let mut allocations = 0;
    for step in 16..32 {
        resized(&mut items, &mut dirty, step);
        ALLOCATIONS.with(|c| c.set(0));
        COUNTING.with(|c| c.set(true));
        let solved = kept.solve(&items, None, &dirty, &mut shaper).is_ok();
        COUNTING.with(|c| c.set(false));
        allocations += ALLOCATIONS.with(Cell::get);
        assert!(
            solved,
            "the retained solve lays the column out after step {step}"
        );
    }
    assert_eq!(
        allocations, 0,
        "16 warm resizes allocated {allocations} times"
    );
    let kept = kept
        .solve(&items, None, &dirty, &mut shaper)
        .expect("the retained solve lays the column out")
        .clone();
    let fresh = solve_items(&items, None, &mut shaper).expect("a fresh solve lays the column out");
    assert_eq!(kept, fresh, "the retained boxes are a fresh solve's");
}
