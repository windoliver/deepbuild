use std::sync::Arc;

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen_texture, Planted, Renderer};
use serde_json::{json, Value};

const ID: &str = "#4576.cdadd630";
const SIZE: [u32; 2] = [128, 96];
const FRAMES: usize = 12;

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}}))
        .expect("the look reads")
}

fn see_through_scene_seen_from(azimuth: f64) -> Scene {
    let items: Vec<(&str, Value)> = vec![
        ("cam", json!({"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0.5, 0], "orbit": {"azimuth": azimuth, "elevation": 20, "distance": 6}, "fov": 45, "near": 0.1, "far": 100}})),
        ("sun", json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1]}, "at": {"rot": [-45, 30, 0]}})),
        ("floor_mat", json!({"kind": "material@1", "params": {"base_color": [0.3, 0.3, 0.3, 1], "roughness": 0.8}})),
        ("glass_mat", json!({"kind": "material@1", "params": {"base_color": [0.2, 0.5, 0.9, 1], "alpha_mode": "blend", "alpha": 0.4}})),
        ("floor", json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [20, 20]}, "at": {"pos": [0, 0, 0]}, "material": "floor_mat"})),
        ("glass_front", json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0, 0.5, 0]}, "material": "glass_mat", "resolve": "per_pixel"})),
        ("glass_back", json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0.4, 0.6, -0.6]}, "material": "glass_mat", "resolve": "per_pixel"})),
    ];
    let items: serde_json::Map<String, Value> = (items.into_iter().enumerate())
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
        "items": items,
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).expect("the scene evaluates");
    frames
        .at(0, SIZE, &Default::default(), &mut labels)
        .expect("a frame");
    frames.scene().clone()
}

fn noop_device() -> Arc<Device> {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    assert_eq!(device.backend, Backend::Noop);
    device
}

fn blocking_polls_per_live_frame(
    device: &Device,
    mut after_frame: impl FnMut(&Device, &mut Renderer),
) -> Vec<u64> {
    let mut renderer = Renderer::new(device, Planted::default());
    let look = look();
    let mut per_frame = Vec::new();
    for k in 0..FRAMES {
        let scene = see_through_scene_seen_from(30.0 + k as f64);
        assert!(
            scene.layers.iter().flat_map(|l| &l.solids).any(|s| s.per_pixel),
            "{ID}: frame {k}'s scene holds see-through items drawn per pixel"
        );
        let before = device.device.counts().read();
        drop(draw_offscreen_texture(device, &mut renderer, &scene, &look, None));
        after_frame(device, &mut renderer);
        per_frame.push(device.device.counts().read().since(before).blocking_polls);
    }
    assert!(
        renderer.compiled_names().contains(&"scene3d.resolve"),
        "{ID}: the frames drew through the per-pixel (OIT) path; the renderer compiled {:?}",
        renderer.compiled_names()
    );
    per_frame
}

fn live_frame_problem(per_frame: &[u64]) -> Option<String> {
    let total: u64 = per_frame.iter().sum();
    (total > 0).then(|| {
        format!(
            "{ID}: {} live frames drawing see-through items per pixel made {total} blocking device polls (PollType::Wait, wait_indefinitely included), per frame {per_frame:?}; the criterion is 0",
            per_frame.len()
        )
    })
}

fn the_renderers_own_fragment_check(device: &Device, renderer: &mut Renderer) {
    renderer.check_fragments(device);
}

struct PlantedOitWaitingCheck {
    staging: wgpu::Buffer,
}

impl PlantedOitWaitingCheck {
    fn new(device: &Device) -> Self {
        let staging = device.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("planted oit count"),
            size: 16,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        PlantedOitWaitingCheck { staging }
    }

    fn check(&self, device: &Device) {
        let (tx, rx) = std::sync::mpsc::channel();
        self.staging
            .slice(..)
            .map_async(wgpu::MapMode::Read, move |r| {
                let _ = tx.send(r);
            });
        let _ = device.device.poll(wgpu::PollType::wait_indefinitely());
        if matches!(rx.try_recv(), Ok(Ok(()))) {
            self.staging.unmap();
        }
    }
}

#[test]
fn ac2_cdadd630_live_frames_drawing_see_through_items_per_pixel_make_no_blocking_device_poll() {
    let device = noop_device();
    let per_frame = blocking_polls_per_live_frame(&device, the_renderers_own_fragment_check);
    assert_eq!(per_frame.len(), FRAMES);
    if let Some(problem) = live_frame_problem(&per_frame) {
        panic!("{problem}");
    }
}

#[test]
fn ac2_cdadd630_planted_oit_check_calling_wait_indefinitely_fails_the_frame_poll_counter_check() {
    let device = noop_device();
    let planted = PlantedOitWaitingCheck::new(&device);
    let per_frame = blocking_polls_per_live_frame(&device, |d, _| planted.check(d));
    let problem = live_frame_problem(&per_frame);
    assert!(
        problem.as_deref().is_some_and(|p| p.contains("blocking device polls")),
        "{ID}: a fragment check that maps its count and calls wait_indefinitely each frame fails the frame-poll counter check; the counter read {per_frame:?}"
    );
}
