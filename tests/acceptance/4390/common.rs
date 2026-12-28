#![allow(dead_code)]

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::targets::Want;
use deep_scene3d_render::{Planted, Renderer};
use serde_json::{json, Map, Value};

pub const PIXELS: [u32; 2] = [320, 160];

pub fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#8a8a8a", "ground": "#000000"}})).expect("the look reads")
}

pub fn doc(items: Vec<(&str, Value)>) -> Value {
    let mut map = Map::new();
    for (k, (id, mut item)) in items.into_iter().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:06}"));
        item["layer"] = json!("main");
        map.insert(id.to_string(), item);
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": PIXELS, "camera": "cam",
        "transport": {"span": "1s"}, "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": map, "channels": {},
    })
}

pub fn camera(azimuth: f64, elevation: f64, distance: f64) -> Value {
    json!({"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0, 0], "orbit": {"azimuth": azimuth, "elevation": elevation, "distance": distance}, "fov": 45, "near": 0.1, "far": 200}})
}

pub fn sun(rot: [f64; 3]) -> Value {
    json!({"kind": "light.sun@1", "params": {"illuminance": 1, "color": [1, 1, 1], "shadow": false}, "at": {"rot": rot}})
}

pub fn scene(doc: &Value) -> Scene {
    evaluate(doc, 0, &look(), &mut Labels::new()).expect("the scene evaluates")
}

pub fn painted(mut item: Value) -> Value {
    item["params"]["paint"] = json!({"fill": {"role": "accent"}});
    item
}

pub struct Drawn {
    pub color: Vec<u8>,
    pub normals: Vec<[f32; 4]>,
}

pub fn gpu(id: &str) -> std::sync::Arc<Device> {
    let gpu = Gpu::open(Backend::Gpu).unwrap_or_else(|e| panic!("INCONCLUSIVE: {id}: no GPU to draw on: {e}"));
    gpu.device()
}

pub fn draw(id: &str, device: &Device, scene: &Scene) -> Drawn {
    let mut r = Renderer::new(device, Planted::default());
    r.core.want = Want { velocity: false, emission: false, normal: true };
    let color = deep_scene3d_render::draw_offscreen(device, &mut r, scene, &look(), None)
        .unwrap_or_else(|| panic!("INCONCLUSIVE: {id}: the device gave no pixels"));
    let raw = r
        .read_geometry_normal(device)
        .unwrap_or_else(|| panic!("INCONCLUSIVE: {id}: the device gave no normal target"));
    let normals = raw
        .as_chunks::<16>()
        .0
        .iter()
        .map(|p| std::array::from_fn(|k| f32::from_le_bytes([p[4 * k], p[4 * k + 1], p[4 * k + 2], p[4 * k + 3]])))
        .collect();
    let raised = device.take_raised();
    assert!(raised.is_empty(), "{id}: the device raised: {raised:?}");
    Drawn { color, normals }
}

pub fn covered(n: &[f32; 4]) -> bool {
    n[3] > 0.5
}

pub fn interior_of_both(a: &Drawn, b: &Drawn) -> Vec<usize> {
    let [w, h] = PIXELS.map(|v| v as usize);
    let both = |k: usize| covered(&a.normals[k]) && covered(&b.normals[k]);
    (0..w * h)
        .filter(|&k| {
            let (x, y) = (k % w, k / w);
            x > 0 && y > 0 && x + 1 < w && y + 1 < h && [k, k - 1, k + 1, k - w, k + w].into_iter().all(both)
        })
        .collect()
}

pub fn unit3(n: &[f32; 4]) -> [f64; 3] {
    let v = [f64::from(n[0]), f64::from(n[1]), f64::from(n[2])];
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt().max(1e-12);
    v.map(|c| c / l)
}

pub fn degrees_between(a: [f64; 3], b: [f64; 3]) -> f64 {
    (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]).clamp(-1.0, 1.0).acos().to_degrees()
}

pub fn mean_normal_degrees(a: &Drawn, b: &Drawn, pixels: &[usize]) -> f64 {
    pixels.iter().map(|&k| degrees_between(unit3(&a.normals[k]), unit3(&b.normals[k]))).sum::<f64>() / pixels.len().max(1) as f64
}

pub fn mean_channel_levels(a: &Drawn, b: &Drawn, pixels: &[usize]) -> f64 {
    let sum: u64 = pixels
        .iter()
        .flat_map(|&k| (0..3).map(move |c| 4 * k + c))
        .map(|i| u64::from(a.color[i].abs_diff(b.color[i])))
        .sum();
    sum as f64 / (3 * pixels.len().max(1)) as f64
}

pub fn brightness(d: &Drawn, k: usize) -> f64 {
    (0..3).map(|c| f64::from(d.color[4 * k + c])).sum::<f64>() / 3.0
}

pub fn eye_direction(scene: &Scene) -> [f64; 3] {
    scene.camera.forward.map(|c| -c)
}
