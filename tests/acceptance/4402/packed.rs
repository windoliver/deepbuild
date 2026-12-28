#[path = "glb.rs"]
mod glb;

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, OnceLock};

use deep_canvas_scene3d::frames::{Frames, Reader};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::mesh::{packed, FLOATS};
use deep_scene3d_render::{draw_offscreen, vertices_packed, Planted, Renderer};
use serde_json::{json, Map, Value};

const AC2: &str = "#4402.f426aab9";
const SIZE: [u32; 2] = [320, 240];
const CACHE_ENTRIES: u32 = 16;
const FEWER_TRANSFORMS: f64 = 0.9;

static TURN: Mutex<()> = Mutex::new(());

fn mesh_sha(k: usize) -> String {
    format!("a{k:063x}")
}

fn store() -> &'static BTreeMap<String, glb::Grid> {
    static STORE: OnceLock<BTreeMap<String, glb::Grid>> = OnceLock::new();
    STORE.get_or_init(|| (0..glb::MESHES).map(|k| (mesh_sha(k), glb::grid(k, glb::HEAVY))).collect())
}

fn reader() -> Reader {
    Arc::new(|sha: &str| store().get(sha).map(|g| g.glb.clone()))
}

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).expect("the look reads")
}

fn heavy_document() -> Value {
    let mut items: Vec<(String, Value)> = vec![
        ("cam".into(), json!({"kind": "camera@1", "params": {"projection": "perspective", "position": [0, 4, 9], "target": [0, 0.4, 0], "fov": 45, "near": 0.1, "far": 500}})),
        ("sun".into(), json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": false}, "at": {"rot": [-45, 30, 0]}})),
        ("mat".into(), json!({"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "roughness": 0.5}})),
    ];
    for k in 0..glb::MESHES {
        let x = -3.5 + k as f64;
        items.push((format!("mesh{k}"), json!({"kind": "mesh.asset@1", "params": {"sha256": mesh_sha(k), "node": 0}, "at": {"pos": [x, 0.4, 0]}, "material": "mat"})));
    }
    let items: Map<String, Value> = items
        .into_iter()
        .enumerate()
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:04}"));
            item["layer"] = json!("main");
            (id, item)
        })
        .collect();
    json!({
        "format": 1, "profile": "scene", "title": "heavy", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn evaluated(doc: &Value) -> Scene {
    let mut labels = Labels::new();
    let program = Frames::compile(doc).unwrap_or_else(|e| panic!("the document compiles: {e:?}"));
    let mut frames = Frames::with_program(doc, program, &look(), &mut labels, Some(reader()))
        .unwrap_or_else(|e| panic!("the document evaluates: {e:?}"));
    frames
        .at(0, SIZE, &Default::default(), &mut labels)
        .unwrap_or_else(|e| panic!("the document's first frame: {e:?}"));
    frames.scene().clone()
}

struct Opened {
    packed: u64,
    uploaded: u64,
    meshes_built: u32,
}

fn opened_and_drawn(doc: &Value) -> Opened {
    let packed_before = vertices_packed();
    let scene = evaluated(doc);
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend opens");
    let device = gpu.device();
    let before = device.device.counts().read();
    let mut renderer = Renderer::new(&device, Planted::default());
    let _ = draw_offscreen(&device, &mut renderer, &scene, &look(), None);
    Opened {
        packed: vertices_packed() - packed_before,
        uploaded: device.device.counts().read().since(before).uploaded,
        meshes_built: renderer.counts().meshes_built,
    }
}

fn triangles_by_position(indices: &[u32], position: impl Fn(u32) -> [f32; 3]) -> Vec<[u32; 9]> {
    let mut out: Vec<[u32; 9]> = indices
        .as_chunks::<3>()
        .0
        .iter()
        .map(|t| {
            let corners = t.map(|i| position(i).map(f32::to_bits));
            let first = (0..3).min_by_key(|&c| corners[c]).unwrap_or(0);
            let mut key = [0u32; 9];
            for c in 0..3 {
                key[3 * c..3 * c + 3].copy_from_slice(&corners[(first + c) % 3]);
            }
            key
        })
        .collect();
    out.sort_unstable();
    out
}

#[test]
fn ac2_a_second_open_of_the_eight_heavy_meshes_uploads_them_with_no_vertex_packed_on_the_cpu() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let doc = heavy_document();
    let first = opened_and_drawn(&doc);
    let second = opened_and_drawn(&doc);
    let least: u64 = store().values().map(|g| 12 * g.positions.len() as u64 + 4 * g.indices.len() as u64).sum();
    assert!(
        second.meshes_built >= glb::MESHES as u32,
        "{AC2}: the second open's renderer built {} meshes, not the {} heavy ones",
        second.meshes_built,
        glb::MESHES
    );
    assert!(
        second.uploaded >= least,
        "{AC2}: the second open uploaded {} bytes, under the {least} the eight meshes' f32 positions and u32 indices hold",
        second.uploaded
    );
    assert_eq!(
        second.packed, 0,
        "{AC2}: the second open packed {} vertices on the CPU (the first open {}); a cached packed mesh uploads as it is",
        second.packed, first.packed
    );
}

#[test]
fn ac2_the_cached_packed_mesh_holds_the_files_triangles_in_an_order_meshopt_models_with_at_least_10_percent_fewer_vertex_transforms() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let opened = opened_and_drawn(&heavy_document());
    assert!(opened.meshes_built >= glb::MESHES as u32, "{AC2}: the open built {} meshes", opened.meshes_built);
    let grid = &store()[&mesh_sha(0)];
    let key = format!("{}#0", mesh_sha(0));
    let mesh = packed(&key).unwrap_or_else(|| panic!("{AC2}: no cached packed mesh for {key} once a renderer drew it"));
    let vertices = mesh.vertices.len() / FLOATS;
    assert_eq!(mesh.vertices.len(), vertices * FLOATS, "{AC2}: the packed vertices aren't {FLOATS} floats each");
    assert_eq!(mesh.indices.len(), grid.indices.len(), "{AC2}: the packed mesh has {} indices, the file {}", mesh.indices.len(), grid.indices.len());
    assert!(mesh.indices.iter().all(|&i| (i as usize) < vertices), "{AC2}: a packed index is past its {vertices} vertices");
    let at = |i: u32| {
        let o = i as usize * FLOATS;
        [mesh.vertices[o], mesh.vertices[o + 1], mesh.vertices[o + 2]]
    };
    assert!(
        triangles_by_position(&mesh.indices, at) == triangles_by_position(&grid.indices, |i| grid.positions[i as usize]),
        "{AC2}: the packed mesh's triangles, by their corners' positions and winding, differ from the file's"
    );
    let file = meshopt::analyze_vertex_cache(&grid.indices, grid.positions.len(), CACHE_ENTRIES, 0, 0);
    let ours = meshopt::analyze_vertex_cache(&mesh.indices, vertices, CACHE_ENTRIES, 0, 0);
    assert!(
        f64::from(ours.vertices_transformed) <= FEWER_TRANSFORMS * f64::from(file.vertices_transformed),
        "{AC2}: a {CACHE_ENTRIES}-entry vertex cache transforms {} vertices (ACMR {:.3}) for the packed order and {} (ACMR {:.3}) for the file's, not at least 10% fewer",
        ours.vertices_transformed,
        ours.acmr,
        file.vertices_transformed,
        file.acmr
    );
}
