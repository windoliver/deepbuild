use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use deep_canvas_scene3d::gltf;
use serde_json::{json, Value};

const PRIMITIVES: usize = 30;
const UNREAD_TAIL: usize = 4 << 20;

struct CountingLargeAllocations;

thread_local! {
    static WATCHING: Cell<bool> = const { Cell::new(false) };
    static AT_LEAST: Cell<usize> = const { Cell::new(usize::MAX) };
    static LARGE: Cell<usize> = const { Cell::new(0) };
}

fn note_allocation(size: usize) {
    let watching = WATCHING.try_with(Cell::get).unwrap_or(false);
    if watching && AT_LEAST.try_with(Cell::get).unwrap_or(usize::MAX) <= size {
        let _ = LARGE.try_with(|n| n.set(n.get() + 1));
    }
}

unsafe impl GlobalAlloc for CountingLargeAllocations {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note_allocation(layout.size());
        unsafe { System.alloc(layout) }
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        note_allocation(layout.size());
        unsafe { System.alloc_zeroed(layout) }
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        if new_size > layout.size() {
            note_allocation(new_size);
        }
        unsafe { System.realloc(ptr, layout, new_size) }
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static ALLOCATOR: CountingLargeAllocations = CountingLargeAllocations;

fn allocations_at_least<T>(size: usize, run: impl FnOnce() -> T) -> (T, usize) {
    AT_LEAST.with(|a| a.set(size));
    LARGE.with(|n| n.set(0));
    WATCHING.with(|w| w.set(true));
    let out = run();
    WATCHING.with(|w| w.set(false));
    (out, LARGE.with(Cell::get))
}

struct Quads {
    json: Value,
    data: Vec<u8>,
    positions: Vec<[f64; 3]>,
    uv0: Vec<[f64; 2]>,
}

fn quad_corner(k: usize, c: usize) -> ([f32; 3], [f32; 2]) {
    let (u, v) = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)][c];
    ([2.0 * k as f32 + u, v, 0.25 * k as f32], [u, 1.0 - v])
}

fn thirty_quads() -> Quads {
    let mut data = Vec::new();
    let (mut views, mut accessors, mut primitives) = (Vec::new(), Vec::new(), Vec::new());
    let (mut positions, mut uv0) = (Vec::new(), Vec::new());
    let mut add_view = |data: &mut Vec<u8>, bytes: Vec<u8>| {
        let at = data.len();
        data.extend_from_slice(&bytes);
        while !data.len().is_multiple_of(4) {
            data.push(0);
        }
        views.push(json!({"buffer": 0, "byteOffset": at, "byteLength": bytes.len()}));
        views.len() - 1
    };
    for k in 0..PRIMITIVES {
        let (mut p, mut n, mut t) = (Vec::new(), Vec::new(), Vec::new());
        for c in 0..4 {
            let (pos, uv) = quad_corner(k, c);
            p.extend(pos.iter().flat_map(|x| x.to_le_bytes()));
            n.extend([0f32, 0.0, 1.0].iter().flat_map(|x| x.to_le_bytes()));
            t.extend(uv.iter().flat_map(|x| x.to_le_bytes()));
            positions.push(pos.map(f64::from));
            uv0.push(uv.map(f64::from));
        }
        let i: Vec<u8> = [0u16, 1, 2, 0, 2, 3]
            .iter()
            .flat_map(|x| x.to_le_bytes())
            .collect();
        let first = accessors.len();
        let float = |view: usize, ty: &str| json!({"bufferView": view, "componentType": 5126, "count": 4, "type": ty});
        accessors.push(float(add_view(&mut data, p), "VEC3"));
        accessors.push(float(add_view(&mut data, n), "VEC3"));
        accessors.push(float(add_view(&mut data, t), "VEC2"));
        accessors.push(json!({"bufferView": add_view(&mut data, i), "componentType": 5123, "count": 6, "type": "SCALAR"}));
        primitives.push(json!({"attributes": {"POSITION": first, "NORMAL": first + 1, "TEXCOORD_0": first + 2}, "indices": first + 3}));
    }
    Quads {
        json: json!({
            "asset": {"version": "2.0"},
            "buffers": [{"byteLength": data.len()}],
            "bufferViews": views,
            "accessors": accessors,
            "meshes": [{"primitives": primitives}],
            "nodes": [{"mesh": 0}],
            "scenes": [{"nodes": [0]}],
            "scene": 0
        }),
        data,
        positions,
        uv0,
    }
}

fn glb(json: &Value, bin: &[u8]) -> Vec<u8> {
    let mut text = serde_json::to_vec(json).expect("the JSON writes");
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let total = 12 + 8 + text.len() + 8 + bin.len();
    let mut out = Vec::with_capacity(total);
    out.extend_from_slice(b"glTF");
    out.extend_from_slice(&2u32.to_le_bytes());
    out.extend_from_slice(&(total as u32).to_le_bytes());
    out.extend_from_slice(&(text.len() as u32).to_le_bytes());
    out.extend_from_slice(&0x4E4F_534Au32.to_le_bytes());
    out.extend_from_slice(&text);
    out.extend_from_slice(&(bin.len() as u32).to_le_bytes());
    out.extend_from_slice(&0x004E_4942u32.to_le_bytes());
    out.extend_from_slice(bin);
    out
}

fn data_uri_twin(quads: &Quads) -> Vec<u8> {
    let mut json = quads.json.clone();
    json["buffers"][0]["uri"] = json!(format!(
        "data:application/octet-stream;base64,{}",
        deep_canvas::base64::encode(&quads.data)
    ));
    serde_json::to_vec(&json).expect("the JSON writes")
}

#[test]
fn ac6_reading_a_binary_files_thirty_primitives_copies_its_binary_chunk_zero_times() {
    let quads = thirty_quads();
    let mut bin = quads.data.clone();
    bin.resize(quads.data.len() + UNREAD_TAIL, 0);
    let file = glb(&quads.json, &bin);
    let twin = gltf::mesh(&data_uri_twin(&quads), &json!(0)).expect("the data URI twin reads");

    let (read, copies) = allocations_at_least(bin.len(), || gltf::mesh(&file, &json!(0)));
    let mesh = read.expect("the binary file reads");

    assert_eq!(
        mesh.positions.len(),
        4 * PRIMITIVES,
        "the mesh has {} vertices",
        mesh.positions.len()
    );
    assert_eq!(
        mesh.positions, quads.positions,
        "the mesh's positions differ from the file's"
    );
    assert_eq!(mesh.uv0, quads.uv0, "the mesh's uv0 differs from the file's");
    let indices: Vec<u32> = (0..PRIMITIVES as u32)
        .flat_map(|k| [0, 1, 2, 0, 2, 3].map(|i| 4 * k + i))
        .collect();
    assert_eq!(mesh.indices, indices, "the mesh's indices differ from the file's");
    assert!(
        mesh == twin,
        "the binary file's mesh differs from the same data read through a data URI"
    );
    assert_eq!(
        copies, 0,
        "reading the mesh of {PRIMITIVES} primitives ({} accessors) made {copies} allocations of at least the binary chunk's {} bytes: the chunk was copied {copies} times",
        4 * PRIMITIVES,
        bin.len()
    );
}
