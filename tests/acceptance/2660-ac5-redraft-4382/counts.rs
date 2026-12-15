#![cfg(target_os = "macos")]
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::sync::Arc;

use deep_canvas_marks::path::Mesh;
use deep_marks_render::mesh_path;
use deep_shell::ui::{point, px, FillOptions, FillRule, Path, PathBuilder, PathStyle, Pixels};
use deep_text::{Shaper, Spec};

const ID: &str = "#2660.d4682fc0";
const TRIANGLES: usize = 1_000;
const OFFSET: [f32; 2] = [12.0, 7.0];

struct Counting;

thread_local! {
    static COUNTING: Cell<bool> = const { Cell::new(false) };
    static ALLOCATIONS: Cell<u64> = const { Cell::new(0) };
    static BYTES: Cell<u64> = const { Cell::new(0) };
    static LARGE_FROM: Cell<usize> = const { Cell::new(usize::MAX) };
    static LARGE: Cell<u64> = const { Cell::new(0) };
}

fn note(size: usize) {
    if COUNTING.with(Cell::get) {
        ALLOCATIONS.with(|c| c.set(c.get() + 1));
        BYTES.with(|c| c.set(c.get() + size as u64));
        if size >= LARGE_FROM.with(Cell::get) {
            LARGE.with(|c| c.set(c.get() + 1));
        }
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

#[derive(Clone, Copy, Debug)]
struct Count {
    allocations: u64,
    bytes: u64,
    large: u64,
}

fn counted<T>(large_from: usize, f: impl FnOnce() -> T) -> (T, Count) {
    LARGE_FROM.with(|c| c.set(large_from));
    ALLOCATIONS.with(|c| c.set(0));
    BYTES.with(|c| c.set(0));
    LARGE.with(|c| c.set(0));
    COUNTING.with(|c| c.set(true));
    let out = f();
    COUNTING.with(|c| c.set(false));
    let count = Count {
        allocations: ALLOCATIONS.with(Cell::get),
        bytes: BYTES.with(Cell::get),
        large: LARGE.with(Cell::get),
    };
    (out, count)
}

#[test]
fn a_warm_shape_of_a_text_that_fits_builds_its_key_once() {
    let text =
        "Every warm shape of this line reads its run from the cache, never shaping it again. "
            .repeat(60);
    let spec = Spec {
        width: Some(1_000_000.0),
        ..Spec::label(&text)
    };
    let mut shaper = Shaper::new();
    let cold = shaper.shape(&spec);
    assert!(
        !cold.ellipsized && !cold.glyphs.is_empty(),
        "{ID}: the {}-byte text was cut to fit or shaped to no glyphs, so it is no text that fits",
        text.len()
    );
    let (warm, count) = counted(text.len(), || shaper.shape(&spec));
    assert!(
        Arc::ptr_eq(&cold, &warm),
        "{ID}: the warm shape is not the run the cold shape kept in the cache"
    );
    assert_eq!(
        count.large,
        1,
        "{ID}: a warm shape of a {}-byte text that fits made {} allocations of at least the text's length, one per copy of the text a key holds; it builds its key once ({count:?})",
        text.len(),
        count.large
    );
}

fn mesh() -> Mesh {
    let mut mesh = Mesh::default();
    for k in 0..TRIANGLES {
        let (x, y) = ((k % 40) as f32 * 3.0, (k / 40) as f32 * 3.0);
        let at = mesh.vertices.len() as u32;
        mesh.vertices.extend([[x, y], [x + 2.0, y], [x, y + 2.0]]);
        mesh.indices.extend([at, at + 1, at + 2]);
    }
    mesh
}

fn built_from_empty(
    triangles: impl IntoIterator<Item = [[f32; 2]; 3]>,
    offset: [f32; 2],
) -> Option<Path<Pixels>> {
    let mut builder = PathBuilder::fill().with_style(PathStyle::Fill(FillOptions {
        fill_rule: FillRule::NonZero,
    }));
    let at = |p: [f32; 2]| point(px(p[0] + offset[0]), px(p[1] + offset[1]));
    for [a, b, c] in triangles {
        builder.move_to(at(a));
        builder.line_to(at(b));
        builder.line_to(at(c));
        builder.close();
    }
    builder.build().ok()
}

fn built_after_copying_the_triangles(mesh: &Mesh, offset: [f32; 2]) -> Option<Path<Pixels>> {
    let triangles: Vec<[[f32; 2]; 3]> = mesh.triangles().collect();
    built_from_empty(triangles, offset)
}

fn path_problem(
    painted: Option<Path<Pixels>>,
    from_paint: Count,
    empty: &Path<Pixels>,
    from_empty: Count,
) -> Option<String> {
    if painted.map(|p| format!("{p:?}")) != Some(format!("{empty:?}")) {
        return Some(format!(
            "{ID}: the painted path is not the {TRIANGLES} triangles a builder started empty builds"
        ));
    }
    if from_paint.allocations > from_empty.allocations {
        return Some(format!(
            "{ID}: the painted {TRIANGLES}-triangle mesh built its path in {} allocations, a builder started empty in {} for the same triangles ({from_paint:?} against {from_empty:?})",
            from_paint.allocations, from_empty.allocations
        ));
    }
    if from_paint.bytes > from_empty.bytes {
        return Some(format!(
            "{ID}: the painted {TRIANGLES}-triangle mesh asked the heap for {} bytes, {} more than a builder started empty for the same triangles: a copy of its vertices beyond the builder's ({from_paint:?} against {from_empty:?})",
            from_paint.bytes,
            from_paint.bytes - from_empty.bytes
        ));
    }
    None
}

fn judged(paint: impl Fn(&Mesh, [f32; 2]) -> Option<Path<Pixels>>) -> Option<String> {
    let mesh = mesh();
    assert_eq!(mesh.triangles().count(), TRIANGLES);
    paint(&mesh, OFFSET);
    built_from_empty(mesh.triangles(), OFFSET);
    let (empty, from_empty) = counted(usize::MAX, || built_from_empty(mesh.triangles(), OFFSET));
    let (painted, from_paint) = counted(usize::MAX, || paint(&mesh, OFFSET));
    let empty = empty.expect("a builder started empty builds the mesh's triangles");
    path_problem(painted, from_paint, &empty, from_empty)
}

#[test]
fn a_painted_mesh_builds_its_path_with_no_more_than_a_builder_started_empty_takes() {
    if let Some(problem) = judged(mesh_path) {
        panic!("{problem}");
    }
}

#[test]
fn planted_a_paint_that_copies_the_mesh_triangles_before_building_its_path_fails_naming_the_allocations() {
    let problem = judged(built_after_copying_the_triangles);
    assert!(
        problem
            .as_deref()
            .is_some_and(|p| p.contains("allocations, a builder started empty in")),
        "{ID}: a planted paint that copies the mesh's {TRIANGLES} triangles into a vector before building its path passed the path judge: {problem:?}"
    );
}
