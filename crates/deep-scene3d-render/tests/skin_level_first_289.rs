use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::mesh::MESHES;
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};
use std::sync::Mutex;

fn floats(rows: &[[f32; 4]], wide: usize) -> Vec<u8> {
    let lanes = rows.iter().flat_map(|r| &r[..wide]);
    lanes.flat_map(|x| x.to_le_bytes()).collect()
}

fn skinned_quad_whose_level_leaves_a_corner_out() -> Vec<u8> {
    let corners = [[-1f32, -1.0], [1.0, -1.0], [1.0, 1.0], [-1.0, 1.0]];
    let parts = [
        (
            floats(&corners.map(|[x, y]| [x, y, 0.0, 0.0]), 3),
            5126,
            4,
            "VEC3",
        ),
        (floats(&[[0.0, 0.0, 1.0, 0.0]; 4], 3), 5126, 4, "VEC3"),
        (
            floats(&corners.map(|[x, y]| [x, y, 0.0, 0.0]), 2),
            5126,
            4,
            "VEC2",
        ),
        (vec![0u8; 16], 5121, 4, "VEC4"),
        (floats(&[[1.0, 0.0, 0.0, 0.0]; 4], 4), 5126, 4, "VEC4"),
        (vec![0, 1, 2, 0, 2, 3], 5121, 6, "SCALAR"),
        (vec![0, 1, 2], 5121, 3, "SCALAR"),
    ];
    let (mut bin, mut views, mut accessors) = (Vec::new(), Vec::new(), Vec::new());
    for (bytes, component, count, kind) in parts {
        views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": bytes.len()}));
        accessors.push(json!({"bufferView": accessors.len(), "componentType": component, "count": count, "type": kind}));
        bin.extend(bytes);
        bin.resize(bin.len().next_multiple_of(4), 0);
    }
    (accessors[0]["min"], accessors[0]["max"]) = (json!([-1, -1, 0]), json!([1, 1, 0]));
    let uri = format!(
        "data:application/octet-stream;base64,{}",
        deep_canvas::base64::encode(&bin)
    );
    json!({
        "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0, 1]}],
        "nodes": [{"mesh": 0, "skin": 0}, {"name": "bone"}],
        "skins": [{"joints": [1]}],
        "meshes": [{"primitives": [{
            "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2, "JOINTS_0": 3, "WEIGHTS_0": 4},
            "indices": 5, "extras": {"lod": {"extent": 2, "levels": [{"indices": 6, "error": 0.05}]}},
        }]}],
        "buffers": [{"byteLength": bin.len(), "uri": uri}], "bufferViews": views, "accessors": accessors,
    })
    .to_string()
    .into_bytes()
}

fn drawn(device: &Device, renderer: &mut Renderer, away: f64, beside: usize) -> Vec<u8> {
    let file = skinned_quad_whose_level_leaves_a_corner_out();
    let read = |_: &str| Some(file.clone());
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0, 0, away], "target": [0, 0, 0], "fov": 40, "near": 0.1, "far": 500}},
        "sun": {"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1]}, "at": {"rot": [-30, 0, 0]}},
        "brushed": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": 0.4, "anisotropy": {"strength": 0.9}}},
        "quad": {"kind": "mesh.asset@1", "params": {"sha256": "2".repeat(64), "node": 0}, "material": "brushed"},
    });
    for k in 0..beside {
        items[format!("ball{k:02}")] = json!({"kind": "ball@1", "params": {"radius": 0.1, "segments": 8 + k}, "material": "brushed"});
    }
    for (k, (id, item)) in (items.as_object_mut().unwrap().iter_mut()).enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:03}"));
    }
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": [256, 256], "camera": "cam",
        "transport": {"span": "1s"}, "items": items,
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
    });
    let look: Value = json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": "none"});
    let look = Look3::read(&look).unwrap();
    let scene = evaluate_with(&doc, 0, &look, &mut Labels::new(), &read).unwrap();
    draw_offscreen(device, renderer, &scene, &look, None).expect("the GPU reads the frame back")
}

static ALONE: Mutex<()> = Mutex::new(());

#[test]
fn a_skinned_mesh_shades_alike_whether_its_far_level_or_the_whole_mesh_was_drawn_first() {
    let _alone = ALONE.lock();
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let near_after = |away: f64| {
        let mut renderer = Renderer::new(&device, Planted::default());
        drawn(&device, &mut renderer, away, 0);
        drawn(&device, &mut renderer, 3.0, 0)
    };
    let (near_first, far_first) = (near_after(3.0), near_after(200.0));
    let lit = near_first.chunks(4).filter(|p| p[0] > 8).count();
    assert!(lit > 10_000, "the quad covers only {lit} pixels");
    let pairs = near_first.chunks(4).zip(far_first.chunks(4));
    let moved = pairs.filter(|(a, b)| a != b).count();
    assert_eq!(moved, 0, "{moved} pixels shade by who was drawn first");
}

#[test]
fn a_far_level_keeps_the_vertices_it_shares_counted_after_the_whole_mesh_is_left_behind() {
    let _alone = ALONE.lock();
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let counted = |away: f64| {
        let before = MESHES.read().1;
        let mut renderer = Renderer::new(&device, Planted::default());
        drawn(&device, &mut renderer, away, 0);
        drawn(&device, &mut renderer, 200.0, MESHES.bound.entries as usize);
        MESHES.read().1 - before
    };
    let (far_only, near_first) = (counted(200.0), counted(3.0));
    assert!(
        near_first >= far_only,
        "{near_first} bytes are counted where the far level alone holds {far_only}"
    );
}
