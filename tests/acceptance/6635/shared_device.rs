use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::json;

const PICTURES: usize = 200;
const INSIDE_EACH_CALLBACK: Duration = Duration::from_micros(200);
const SIZE: [u32; 2] = [640, 360];

struct StopsOnDrop<'a>(&'a AtomicBool);

impl Drop for StopsOnDrop<'_> {
    fn drop(&mut self) {
        self.0.store(true, Ordering::Relaxed);
    }
}

fn box_on_a_floor_under_a_sun(look: &Look3) -> Scene {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective",
            "position": [0, 1.2, 6], "target": [0, 1, 0], "fov": 40, "near": 0.1, "far": 100}},
        "sun": {"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": false},
            "at": {"rot": [-35, 25, 0]}},
        "stone": {"kind": "material@1", "params": {"base_color": [0.5, 0.5, 0.5, 1], "roughness": 1}},
        "clay": {"kind": "material@1", "params": {"base_color": [0.7, 0.45, 0.3, 1], "roughness": 0.6}},
        "floor": {"kind": "mark.box@1", "params": {"size": [8, 0.2, 8]},
            "at": {"pos": [0, -0.1, 0]}, "material": "stone"},
        "box": {"kind": "mark.box@1", "params": {"size": [1.4, 1.4, 1.4]},
            "at": {"pos": [0, 0.7, 0], "rot": [0, 30, 0]}, "material": "clay"},
    });
    for (k, (id, item)) in items
        .as_object_mut()
        .expect("the items are an object")
        .iter_mut()
        .enumerate()
    {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
    }
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items, "channels": {},
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, look, &mut labels).expect("the document reads");
    frames
        .at(0, SIZE, &Default::default(), &mut labels)
        .expect("the scene evaluates");
    frames.scene().clone()
}

fn ask_for_a_small_buffer_and_wait(device: &Device) {
    let small = device.device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("acceptance 6635 small buffer"),
        size: 16,
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    small
        .slice(..)
        .map_async(wgpu::MapMode::Read, |_| thread::sleep(INSIDE_EACH_CALLBACK));
    deep_gpu::wait::poll(&device.device, "acceptance 6635 second thread")
        .expect("the second thread's wait ends within its limit");
}

fn keep_asking(device: &Device, asked_once: mpsc::Sender<()>, stopped: &AtomicBool) {
    ask_for_a_small_buffer_and_wait(device);
    asked_once.send(()).expect("the drawing thread listens");
    while !stopped.load(Ordering::Relaxed) {
        ask_for_a_small_buffer_and_wait(device);
    }
}

#[test]
fn ac1_6885d61b_pictures_drawn_beside_a_second_thread_equal_the_one_drawn_before_it() {
    let gpu =
        Gpu::open(Backend::Gpu).unwrap_or_else(|why| panic!("BLOCKED: no GPU to draw on: {why}"));
    let shared = gpu.device();
    let device: &Device = &shared;
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}}))
        .expect("the look reads");
    let scene = box_on_a_floor_under_a_sun(&look);
    let mut renderer = Renderer::new(device, Planted::default());
    let mut draw = || draw_offscreen(device, &mut renderer, &scene, &look, None);
    let before = draw().expect("the picture drawn before the second thread started comes back");

    let stopped = &AtomicBool::new(false);
    let (asked_once, first_ask) = mpsc::channel();
    let (none, changed) = thread::scope(|threads| {
        let _stops = StopsOnDrop(stopped);
        threads.spawn(move || keep_asking(device, asked_once, stopped));
        first_ask
            .recv()
            .expect("the second thread asked and waited once");
        let (mut none, mut changed) = (Vec::new(), Vec::new());
        for picture in 1..=PICTURES {
            match draw() {
                None => none.push(picture),
                Some(bytes) if bytes != before => changed.push(picture),
                Some(_) => {}
            }
        }
        (none, changed)
    });
    assert!(
        none.is_empty() && changed.is_empty(),
        "of {PICTURES} pictures drawn beside the second thread, {} came back as none: {none:?}, and {} with other bytes than the one drawn before it: {changed:?}",
        none.len(),
        changed.len()
    );
}
