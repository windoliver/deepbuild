use std::sync::Arc;

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::counted::Reading;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen_texture, Planted, Renderer};
use serde_json::{json, Value};

const ID: &str = "#4576.a61eb112";
const SIZE: [u32; 2] = [128, 96];
const WARM_FRAMES: usize = 3;
const STEADY_FRAMES: usize = 8;

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": {}}))
        .expect("the look reads")
}

fn items(azimuth: f64) -> Vec<(&'static str, Value)> {
    vec![
        ("cam", json!({"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0.8, 0], "orbit": {"azimuth": azimuth, "elevation": 20, "distance": 14}, "fov": 45, "near": 0.1, "far": 500}})),
        ("sun", json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true}, "at": {"rot": [-45, 30, 0]}})),
        ("lamp", json!({"kind": "light.point@1", "params": {"power": 40, "radius": 0.05, "color": [1, 0.9, 0.8], "shadow": true}, "at": {"pos": [0.8, 2.6, -1]}})),
        ("floor_mat", json!({"kind": "material@1", "params": {"base_color": [0.05, 0.05, 0.06, 1], "metallic": 0, "roughness": 0.2, "mirror": {"strength": 1, "blur": 0, "plane": "floor"}}})),
        ("box_mat", json!({"kind": "material@1", "params": {"base_color": [0.7, 0.45, 0.3, 1], "roughness": 0.6}})),
        ("glass_mat", json!({"kind": "material@1", "params": {"base_color": [0.2, 0.5, 0.9, 1], "alpha_mode": "blend", "alpha": 0.4}})),
        ("floor", json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [40, 40]}, "at": {"pos": [0, 0, 0]}, "material": "floor_mat"})),
        ("box", json!({"kind": "mark.box@1", "params": {"size": [0.7, 0.7, 0.7]}, "at": {"pos": [3, 0.35, 0]}, "material": "box_mat"})),
        ("glass", json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0, 0.5, 0]}, "material": "glass_mat", "resolve": "per_pixel"})),
        ("glass_behind", json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0.4, 0.6, -0.6]}, "material": "glass_mat", "resolve": "per_pixel"})),
        ("tag", json!({"kind": "mark.text@1", "params": {"text": "Block", "size": 0.3, "size_space": "world", "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [-1, 1.4, 0]}})),
    ]
}

fn scene_seen_from(azimuth: f64) -> Scene {
    let items: serde_json::Map<String, Value> = (items(azimuth).into_iter().enumerate())
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:03}"));
            item["layer"] = json!("main");
            (id.to_string(), item)
        })
        .collect();
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "light_policy": {"shadowed": {"points": 1}},
        "items": items,
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).expect("the scene evaluates");
    frames
        .at(0, SIZE, &Default::default(), &mut labels)
        .expect("a frame");
    frames.scene().clone()
}

fn orbit() -> Vec<Scene> {
    (0..WARM_FRAMES + STEADY_FRAMES)
        .map(|k| scene_seen_from(30.0 + k as f64))
        .collect()
}

fn noop_device() -> Arc<Device> {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    assert_eq!(device.backend, Backend::Noop);
    device
}

fn buffers_made_per_steady_frame(
    device: &Device,
    mut extra: impl FnMut(&Device),
) -> Vec<u64> {
    let mut renderer = Renderer::new(device, Planted::default());
    let look = look();
    let scenes = orbit();
    let mut made = Vec::new();
    for (k, scene) in scenes.iter().enumerate() {
        let before: Reading = device.device.counts().read();
        drop(draw_offscreen_texture(device, &mut renderer, scene, &look, None));
        renderer.check_fragments(device);
        extra(device);
        let frame = device.device.counts().read().since(before);
        if k >= WARM_FRAMES {
            made.push(frame.buffers);
        }
    }
    assert!(
        renderer.compiled_names().contains(&"scene3d.resolve"),
        "{ID}: the frames drew the see-through boxes per pixel; the renderer compiled {:?}",
        renderer.compiled_names()
    );
    made
}

fn steady_state_problem(made: &[u64]) -> Option<String> {
    let total: u64 = made.iter().sum();
    (total > 0).then(|| {
        format!(
            "{ID}: steady-state 3D frames {}..{} created {total} buffers through deep_gpu::counted::Wgpu, per frame {made:?}; the criterion is 0",
            WARM_FRAMES,
            WARM_FRAMES + made.len() - 1
        )
    })
}

fn planted_uniform_buffer_per_frame(device: &Device) {
    drop(device.device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("planted per-frame uniform"),
        size: 256,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    }));
}

#[test]
fn ac4_a61eb112_steady_state_3d_frames_create_no_buffers_on_the_counted_device() {
    let device = noop_device();
    let made = buffers_made_per_steady_frame(&device, |_| {});
    assert_eq!(made.len(), STEADY_FRAMES);
    if let Some(problem) = steady_state_problem(&made) {
        panic!("{problem}");
    }
}

#[test]
fn ac4_a61eb112_planted_frame_making_a_uniform_buffer_each_frame_fails_the_steady_state_check() {
    let device = noop_device();
    let made = buffers_made_per_steady_frame(&device, planted_uniform_buffer_per_frame);
    let problem = steady_state_problem(&made);
    assert!(
        problem.as_deref().is_some_and(|p| p.contains("created")),
        "{ID}: a frame that makes one uniform buffer each frame fails the check; it made {made:?}"
    );
}
