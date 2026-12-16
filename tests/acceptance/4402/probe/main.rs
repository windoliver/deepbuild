#[path = "glb.rs"]
mod glb;

use std::alloc::{GlobalAlloc, Layout, System};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed};
use std::time::Instant;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::gltf;
use serde_json::{json, Value};

const WHOLE_BUFFER_SLACK: usize = 64;

struct CountingAllocations;

static WATCHING: AtomicBool = AtomicBool::new(false);
static FRESH: AtomicUsize = AtomicUsize::new(0);
static WHOLE_BUFFER_SIZED: AtomicUsize = AtomicUsize::new(0);
static FILE_BYTES: AtomicUsize = AtomicUsize::new(usize::MAX);
static CHUNK_BYTES: AtomicUsize = AtomicUsize::new(usize::MAX);

fn sized_as_the_file_or_its_chunk(size: usize) -> bool {
    [FILE_BYTES.load(Relaxed), CHUNK_BYTES.load(Relaxed)]
        .into_iter()
        .any(|whole| size >= whole && size - whole < WHOLE_BUFFER_SLACK)
}

fn note(size: usize, fresh: bool) {
    if WATCHING.load(Relaxed) {
        if fresh {
            FRESH.fetch_add(1, Relaxed);
        }
        if sized_as_the_file_or_its_chunk(size) {
            WHOLE_BUFFER_SIZED.fetch_add(1, Relaxed);
        }
    }
}

unsafe impl GlobalAlloc for CountingAllocations {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note(layout.size(), true);
        unsafe { System.alloc(layout) }
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        note(layout.size(), true);
        unsafe { System.alloc_zeroed(layout) }
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        if new_size > layout.size() {
            note(new_size, false);
        }
        unsafe { System.realloc(ptr, layout, new_size) }
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static ALLOCATOR: CountingAllocations = CountingAllocations;

fn counted<T>(file: usize, chunk: usize, read: impl FnOnce() -> T) -> (T, usize, usize) {
    FILE_BYTES.store(file, Relaxed);
    CHUNK_BYTES.store(chunk, Relaxed);
    FRESH.store(0, Relaxed);
    WHOLE_BUFFER_SIZED.store(0, Relaxed);
    WATCHING.store(true, Relaxed);
    let out = read();
    WATCHING.store(false, Relaxed);
    (out, FRESH.load(Relaxed), WHOLE_BUFFER_SIZED.load(Relaxed))
}

fn shape_of(read: &Result<Mesh, gltf::Fault>) -> Value {
    match read {
        Ok(m) => json!({"vertices": m.positions.len(), "triangles": m.indices.len() / 3}),
        Err(fault) => json!({"fault": fault}),
    }
}

fn allocations() -> Value {
    let node = json!(0);
    let meshes: Vec<Value> = (0..glb::MESHES)
        .map(|k| {
            let light = glb::grid(k, glb::LIGHT);
            let heavy = glb::grid(k, glb::HEAVY);
            let (light_read, light_fresh, _) =
                counted(light.glb.len(), light.chunk, || gltf::mesh(&light.glb, &node));
            let (heavy_read, heavy_fresh, whole) =
                counted(heavy.glb.len(), heavy.chunk, || gltf::mesh(&heavy.glb, &node));
            json!({
                "k": k,
                "light": shape_of(&light_read),
                "heavy": shape_of(&heavy_read),
                "light_fresh": light_fresh,
                "heavy_fresh": heavy_fresh,
                "whole_buffer_sized": whole,
                "file_bytes": heavy.glb.len(),
                "chunk_bytes": heavy.chunk,
            })
        })
        .collect();
    json!({"meshes": meshes})
}

fn written(dir: &Path) -> Value {
    let files: Vec<String> = (0..glb::MESHES)
        .map(|k| {
            let path = dir.join(format!("heavy-{k}.glb"));
            std::fs::write(&path, glb::grid(k, glb::HEAVY).glb).expect("the GLB writes");
            path.display().to_string()
        })
        .collect();
    json!({"written": files})
}

fn peak_resident_bytes() -> u64 {
    let mut usage: libc::rusage = unsafe { std::mem::zeroed() };
    unsafe { libc::getrusage(libc::RUSAGE_SELF, &mut usage) };
    let peak = usage.ru_maxrss as u64;
    if cfg!(target_os = "macos") {
        peak
    } else {
        peak * 1024
    }
}

fn cold_load(dir: &Path) -> Value {
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir)
        .expect("the GLB folder reads")
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| path.extension().is_some_and(|x| x == "glb"))
        .collect();
    files.sort();
    let node = json!(0);
    let before = peak_resident_bytes();
    let started = Instant::now();
    let mut held = Vec::with_capacity(files.len());
    for path in &files {
        let bytes = std::fs::read(path).expect("the GLB reads");
        held.push(gltf::mesh(&bytes, &node).expect("the GLB loads"));
    }
    let ms = started.elapsed().as_secs_f64() * 1000.0;
    let peak = peak_resident_bytes();
    json!({
        "files": files.len(),
        "ms": ms,
        "loader_peak_bytes": peak.saturating_sub(before),
        "vertices": held.iter().map(|m| m.positions.len()).sum::<usize>(),
        "triangles": held.iter().map(|m| m.indices.len() / 3).sum::<usize>(),
    })
}

fn apart(a: &[f64], b: &[f64]) -> bool {
    a.len() != b.len() || a.iter().zip(b).any(|(x, y)| (x - y).abs() > 1e-6)
}

fn loader_check(planted: Option<&str>) -> Value {
    if let Some(name) = planted {
        gltf::plant(name);
    }
    let quad = glb::quad_with_normalized_uv_and_signed_tangents();
    let mut faults = Vec::new();
    match gltf::mesh(&quad.glb, &json!(0)) {
        Err(fault) => faults.push(format!("the quad doesn't read: {fault}")),
        Ok(m) => {
            let read_uv: Vec<f64> = m.uv0.iter().flatten().copied().collect();
            let file_uv: Vec<f64> = quad.uv0.iter().flatten().copied().collect();
            if apart(&read_uv, &file_uv) {
                faults.push(format!(
                    "uv0 reads {:?}, the normalized unsigned-short TEXCOORD_0 holds {:?}",
                    m.uv0, quad.uv0
                ));
            }
            let read_t: Vec<f64> = m.tangents.iter().flatten().copied().collect();
            let file_t: Vec<f64> = quad.tangents.iter().flatten().copied().collect();
            if apart(&read_t, &file_t) {
                faults.push(format!(
                    "tangents read {:?} (bitangent signs {:?}), the file's TANGENT holds {:?} (signs {:?})",
                    m.tangents,
                    m.tangents.iter().map(|t| t[3]).collect::<Vec<_>>(),
                    quad.tangents,
                    quad.tangents.iter().map(|t| t[3]).collect::<Vec<_>>()
                ));
            }
        }
    }
    json!({
        "planted": planted,
        "listed": planted.map(|p| gltf::PLANTED.contains(&p)),
        "faults": faults,
    })
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let out = match args.as_slice() {
        ["count"] => allocations(),
        ["write", dir] => written(Path::new(dir)),
        ["load", dir] => cold_load(Path::new(dir)),
        ["check"] => loader_check(None),
        ["check", planted] => loader_check(Some(planted)),
        _ => {
            eprintln!("usage: probe-4402 count | write <dir> | load <dir> | check [planted]");
            std::process::exit(2);
        }
    };
    println!("{out}");
}
