use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene, Shape};
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};
use std::sync::Arc;

const SIZE: [u32; 2] = [960, 640];

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"cap": "#101010", "ground": "#404040"}})).unwrap()
}

fn glass_jar_beside_a_clear_pane() -> Scene {
    let items = [
        json!({"id": "cam", "kind": "camera@1", "params": {"projection": "perspective",
            "position": [0, 0.6, 3], "target": [0, 0.5, 0], "fov": 35, "near": 0.1, "far": 100}}),
        json!({"id": "sun", "kind": "light.sun@1", "at": {"rot": [-20, 25, 0]},
            "params": {"illuminance": 6, "color": [1, 1, 1], "shadow": false}}),
        json!({"id": "glass", "kind": "material@1", "params": {"base_color": [0.95, 0.97, 1],
            "alpha": 0.28, "alpha_mode": "blend", "roughness": 0.2}}),
        json!({"id": "clear", "kind": "material@1",
            "params": {"base_color": [1, 1, 1], "transmission": 1, "roughness": 0}}),
        json!({"id": "pane", "kind": "mark.box@1", "material": "clear",
            "params": {"size": [0.1, 0.1, 0.01]}, "at": {"pos": [1.1, 0.1, 0]}}),
        json!({"id": "jar", "kind": "lathe@1", "material": "glass",
            "params": {"outline": [[0.3, 0], [0.42, 0.12], [0.5, 0.5], [0.45, 0.8], [0.3, 1]],
                "caps": "none", "segments": 24}}),
    ];
    let items: serde_json::Map<String, Value> = (items.into_iter().enumerate())
        .map(|(k, mut item)| {
            item["name"] = item["id"].clone();
            item["order"] = json!(format!("a{k:03}"));
            item["layer"] = json!("main");
            (item["id"].as_str().unwrap().to_string(), item)
        })
        .collect();
    let doc = json!({
        "format": 1, "profile": "scene", "title": "Jar", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, SIZE, &Default::default(), &mut labels)
        .unwrap();
    frames.scene().clone()
}

fn unshared(mesh: &Mesh) -> Mesh {
    fn each<T: Copy>(of: &[T], at: &[u32]) -> Vec<T> {
        match of.is_empty() {
            true => Vec::new(),
            false => at.iter().map(|i| of[*i as usize]).collect(),
        }
    }
    let at = &mesh.indices;
    Mesh {
        positions: each(&mesh.positions, at),
        normals: each(&mesh.normals, at),
        uv0: each(&mesh.uv0, at),
        uv1: each(&mesh.uv1, at),
        tangents: each(&mesh.tangents, at),
        indices: (0..at.len() as u32).collect(),
        ..mesh.clone()
    }
}

#[test]
fn a_glass_jar_draws_the_same_bytes_whether_or_not_its_triangles_share_vertices() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let draw = |scene: &Scene| {
        let mut renderer = Renderer::new(&device, Planted::default());
        draw_offscreen(&device, &mut renderer, scene, &look(), None).expect("a frame")
    };
    let scene = glass_jar_beside_a_clear_pane();
    let mut apart = scene.clone();
    let jar = (apart.layers.iter_mut().flat_map(|l| &mut l.solids))
        .find(|s| s.id == "jar")
        .expect("the jar");
    let (Some(mesh), Shape::Built(key)) = (&jar.mesh, jar.shape) else {
        panic!("the jar draws a built mesh");
    };
    let mesh_apart = unshared(mesh);
    assert!(mesh_apart.positions.len() > mesh.positions.len());
    (jar.mesh, jar.shape) = (Some(Arc::new(mesh_apart)), Shape::Built(!key));
    let (shared, apart) = (draw(&scene), draw(&apart));
    let drawn = shared.chunks(4).filter(|p| **p != shared[..4]).count();
    assert!(drawn > 50_000, "the jar covers {drawn} pixels");
    let differ: Vec<[usize; 2]> = (shared.chunks(4).zip(apart.chunks(4)).enumerate())
        .filter(|(_, (a, b))| a != b)
        .map(|(i, _)| [i % SIZE[0] as usize, i / SIZE[0] as usize])
        .collect();
    assert!(
        differ.is_empty(),
        "{} of the jar's {drawn} pixels differ, the first at {:?}",
        differ.len(),
        differ[0]
    );
}
