use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use deep_fonts as _;
use deep_text::{Shaper, Spec};

struct Counting;

thread_local! {
    static COUNTING: Cell<bool> = const { Cell::new(false) };
    static COUNT: Cell<u64> = const { Cell::new(0) };
}

fn note() {
    let _ = COUNTING.try_with(|on| {
        if on.get() {
            let _ = COUNT.try_with(|n| n.set(n.get() + 1));
        }
    });
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note();
        unsafe { System.alloc(layout) }
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        note();
        unsafe { System.alloc_zeroed(layout) }
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        note();
        unsafe { System.realloc(ptr, layout, new_size) }
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

const STRINGS: usize = 1000;
const MOST_PER_STRING: f64 = 8.5;

fn table_cell(r: usize, c: usize) -> String {
    format!(
        "r{r} c{c} {:08x}",
        (r as u32).wrapping_mul(2_654_435_761) ^ c as u32
    )
}

fn table_label(text: &str) -> Spec<'_> {
    Spec {
        size: 13.,
        weight: 400,
        line_height: Some(18.),
        width: None,
        tabular: false,
        mask: true,
        ..Spec::label(text)
    }
}

#[test]
fn a_new_one_line_label_shapes_in_eight_and_a_half_allocations_or_fewer() {
    let mut shaper = Shaper::new();
    for warm in ["warm 0", "r0 c0 deadbeef"] {
        shaper.shape(&table_label(warm));
    }
    let texts: Vec<String> = (0..STRINGS).map(|k| table_cell(k / 8 + 1, k % 8)).collect();
    let mut kept = Vec::with_capacity(STRINGS);
    COUNTING.with(|on| on.set(true));
    for text in &texts {
        kept.push(shaper.shape(&table_label(text)));
    }
    COUNTING.with(|on| on.set(false));
    let allocations = COUNT.with(Cell::get);
    assert!(kept
        .iter()
        .all(|run| run.lines == 1 && !run.glyphs.is_empty()));
    let per_string = allocations as f64 / STRINGS as f64;
    println!("{allocations} allocations for {STRINGS} new labels, {per_string:.2} a label");
    assert!(
        per_string <= MOST_PER_STRING,
        "{per_string:.2} allocations a new label, over {MOST_PER_STRING}"
    );
}
