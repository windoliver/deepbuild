#![allow(dead_code)]

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Camera, Labels, Scene};
use serde_json::{json, Map, Value};

pub const SIZE: [u32; 2] = [320, 240];
pub const SOLIDS: usize = 10_000;
pub const SIDE: usize = 100;

pub fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).expect("the look reads")
}

pub fn camera_item(position: [f64; 3], target: [f64; 3]) -> Value {
    json!({"kind": "camera@1", "params": {"projection": "perspective", "position": position, "target": target, "fov": 45, "near": 0.1, "far": 500}})
}

fn sun_item() -> Value {
    json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true, "angle": 0.53}, "at": {"rot": [-55, -40, 0]}})
}

fn painted_box(k: usize) -> Value {
    let (col, row) = ((k % SIDE) as f64, (k / SIDE) as f64);
    let size = [0.3 + 0.05 * (k % 5) as f64, 0.2 + 0.11 * (k % 7) as f64, 0.3 + 0.04 * (k % 3) as f64];
    json!({
        "kind": "mark.box@1",
        "params": {"size": size, "paint": {"fill": {"role": "accent"}}},
        "at": {"pos": [col * 0.8 - 40.0, size[1] / 2.0 + 0.03 * (k % 11) as f64, row * 0.8 - 40.0], "rot": [0, (k * 37 % 360) as f64, 0]}
    })
}

fn doc(items: Vec<(String, Value)>) -> Value {
    let items: Map<String, Value> = items
        .into_iter()
        .enumerate()
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:05}"));
            item["layer"] = json!("main");
            (id, item)
        })
        .collect();
    json!({
        "format": 1, "profile": "scene", "title": "A #4429 acceptance scene", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

pub fn evaluated(doc: &Value) -> Scene {
    let look = look();
    let mut labels = Labels::new();
    let mut frames = Frames::new(doc, &look, &mut labels).unwrap_or_else(|e| panic!("the fixture evaluates: {e:?}"));
    frames.at(0, SIZE, &Default::default(), &mut labels).unwrap_or_else(|e| panic!("the fixture's frame: {e:?}")).clone()
}

pub fn ten_thousand_solids() -> Scene {
    let mut items = vec![
        ("cam".to_string(), camera_item(orbit_eye(0), [0.0, 0.0, 0.0])),
        ("sun".to_string(), sun_item()),
    ];
    items.extend((0..SOLIDS).map(|k| (format!("b{k:05}"), painted_box(k))));
    let scene = evaluated(&doc(items));
    let solids = scene.layers.iter().map(|l| l.solids.len()).sum::<usize>();
    assert_eq!(solids, SOLIDS, "the fixture scene holds 10,000 solids");
    assert!(scene.sun.as_ref().is_some_and(|s| s.shadow), "the fixture's sun casts the key light's shadow");
    scene
}

pub fn orbit_eye(step: usize) -> [f64; 3] {
    let a = step as f64 * std::f64::consts::TAU / 12.0;
    [60.0 * a.cos(), 35.0, 60.0 * a.sin()]
}

pub fn orbit_camera(step: usize) -> Camera {
    let items = vec![
        ("cam".to_string(), camera_item(orbit_eye(step), [0.0, 0.0, 0.0])),
        ("b".to_string(), painted_box(0)),
    ];
    evaluated(&doc(items)).camera.clone()
}
