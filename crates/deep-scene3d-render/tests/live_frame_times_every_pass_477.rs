use std::collections::BTreeSet;

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{Clock, Planted, Renderer};
use serde_json::{json, Value};

const SIZE: [u32; 2] = [160, 120];

#[derive(Default)]
struct NamesOfTimedPasses(BTreeSet<String>);

impl Clock for NamesOfTimedPasses {
    fn timed(
        &mut self,
        label: &str,
        encoder: &mut wgpu::CommandEncoder,
        record: &mut dyn FnMut(
            &mut wgpu::CommandEncoder,
            Option<wgpu::RenderPassTimestampWrites<'_>>,
        ),
    ) {
        self.0.insert(label.to_string());
        record(encoder, None);
    }
}

fn crowd_under_a_sun_and_a_lamp_behind_red_glass() -> Value {
    let places: Vec<[f64; 3]> = (0..400)
        .map(|k| [f64::from(k % 20) - 10.0, 0.2, -f64::from(k / 20)])
        .collect();
    let ids: Vec<u32> = (0..400).collect();
    let mut items = serde_json::Map::new();
    for (id, mut item) in [
        (
            "cam",
            json!({"kind": "camera@1", "params": {"projection": "perspective",
            "position": [0, 4, 12], "target": [0, 0, -4], "fov": 50, "near": 0.1, "far": 100}}),
        ),
        (
            "sun",
            json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true},
            "at": {"rot": [-45, 25, 0]}}),
        ),
        (
            "lamp",
            json!({"kind": "light.point@1", "params": {"power": 800, "color": [1, 1, 1], "shadow": true},
            "at": {"pos": [2, 3, 2]}}),
        ),
        (
            "stone",
            json!({"kind": "material@1", "params": {"base_color": [0.6, 0.6, 0.6, 1], "roughness": 1}}),
        ),
        (
            "glass",
            json!({"kind": "material@1", "params": {"base_color": [0.9, 0.1, 0.1, 1],
            "roughness": 0.05, "transmission": 1, "ior": 1.5, "shadow": "colored"}}),
        ),
        (
            "pane",
            json!({"kind": "mark.box@1", "params": {"size": [2, 0.02, 2]}, "material": "glass",
            "at": {"pos": [0, 2, 0]}}),
        ),
        (
            "ground",
            json!({"kind": "mark.box@1", "params": {"size": [40, 0.2, 40]}, "material": "stone"}),
        ),
        (
            "brick",
            json!({"kind": "mark.box@1", "params": {"size": [0.4, 0.4, 0.4]}, "material": "stone",
            "visible": false}),
        ),
        (
            "bricks",
            json!({"kind": "instance@1", "params": {"of": ["brick"], "ids": ids,
            "proto": vec![0; 400], "pos": places}}),
        ),
    ] {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{:03}", items.len()));
        item["layer"] = json!("main");
        items.insert(id.to_string(), item);
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

#[test]
fn a_live_frame_times_its_culling_its_shadow_maps_and_its_occlusion() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let look = Look3::read(
        &json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": {"radius": 0.5}}),
    )
    .unwrap();
    let doc = crowd_under_a_sun_and_a_lamp_behind_red_glass();
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, SIZE, &Default::default(), &mut labels)
        .unwrap();
    let mut renderer = Renderer::new(&device, Planted::default());
    renderer.prepare(&device, frames.scene(), &look);
    let mut encoder = device.device.create_command_encoder(&Default::default());
    let mut clock = NamesOfTimedPasses::default();
    renderer.record_geometry(&device, &mut encoder, Some(&mut clock));
    device.queue.submit([encoder.finish()]);
    let timed = |name: &str| clock.0.iter().any(|label| label.starts_with(name));
    let left_out: Vec<&str> = [
        "scene3d.cull",
        "scene3d.occluders",
        "scene3d.depth_pyramid",
        "scene3d.cascade",
        "scene3d.shadow_local",
        "scene3d.colored",
        "scene3d.ao",
        "scene3d.geometry",
    ]
    .into_iter()
    .filter(|name| !timed(name))
    .collect();
    assert!(
        left_out.is_empty(),
        "the frame's time leaves out {left_out:?}; it times {:?}",
        clock.0
    );
}
