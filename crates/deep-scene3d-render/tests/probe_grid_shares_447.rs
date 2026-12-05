use std::sync::Arc;

use deep_canvas_scene3d::bake::{Grid, Ready, CELL};
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::json;

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
}

fn empty_room() -> Scene {
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": [64, 48], "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": {"cam": {"id": "cam", "name": "cam", "order": "a000", "layer": "main",
            "kind": "camera@1", "params": {"projection": "perspective",
            "position": [0, 1, 6], "target": [0, 1, 0], "fov": 40, "near": 0.1, "far": 100}}},
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, [64, 48], &Default::default(), &mut labels)
        .unwrap();
    frames.scene().clone()
}

fn even_grid(sha: &str, l0: f32) -> Arc<Ready> {
    let mut cell = [0.0f32; CELL];
    for c in 0..3 {
        cell[c * 4] = l0;
    }
    for d in 12..18 {
        cell[d] = 1e9;
    }
    cell[18] = 1.0;
    Arc::new(Ready {
        id: "grid".into(),
        sha: sha.into(),
        grid: Grid {
            cells: [2, 2, 2],
            lo: [-2.0, 0.0, -2.0],
            hi: [2.0, 2.0, 2.0],
        },
        bias: 0.0,
        cells: cell.repeat(8),
    })
}

#[test]
fn two_baked_times_mix_by_their_shares() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let irradiance = |grids: Vec<(Arc<Ready>, f32)>| {
        let mut scene = empty_room();
        scene.grids = grids;
        let mut renderer = Renderer::new(&device, Planted::default());
        draw_offscreen(&device, &mut renderer, &scene, &look(), None).expect("a frame");
        renderer
            .probe_irradiance(&device, &[([0.0, 1.0, 0.0], [0.0, 1.0, 0.0])])
            .expect("the probe points")[0][0]
    };
    let dusk = even_grid(&"a".repeat(64), 1.0);
    let night = even_grid(&"b".repeat(64), 3.0);
    let alone = irradiance(vec![(dusk.clone(), 1.0)]);
    let mixed = irradiance(vec![(dusk, 0.25), (night, 0.75)]);
    let unit = std::f64::consts::PI * 0.282095;
    assert!(
        (alone - unit).abs() < 1e-3 * unit,
        "one grid at its whole share: {alone}"
    );
    assert!(
        (mixed - 2.5 * unit).abs() < 1e-3 * unit,
        "a quarter of 1 and three quarters of 3 is 2.5 units, not their sum of 4: {}",
        mixed / unit
    );
}
