use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::json;

const PICTURES: usize = 200;
const SIZE: [u32; 2] = [1280, 720];

static HELD: std::sync::Mutex<Vec<u128>> = std::sync::Mutex::new(Vec::new());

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

fn waits(device: &Device) -> u64 {
    device.device.counts().read().waits
}

fn hold_until_waits_pass(seen: u64, device: &Device, stopped: &AtomicBool) {
    while waits(device) == seen && !stopped.load(Ordering::Relaxed) {
        thread::yield_now();
    }
}

fn ask_for_a_small_buffer_and_wait(device: &Arc<Device>, stopped: &Arc<AtomicBool>) {
    let small = device.device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("acceptance 6635 small buffer"),
        size: 16,
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let asking = thread::current().id();
    let (held, until) = (device.clone(), stopped.clone());
    small.slice(..).map_async(wgpu::MapMode::Read, move |_| {
        if thread::current().id() == asking {
            let began = std::time::Instant::now();
            hold_until_waits_pass(waits(&held), &held, &until);
            HELD.lock().unwrap().push(began.elapsed().as_micros());
        }
    });
    deep_gpu::wait::poll(&device.device, "acceptance 6635 second thread")
        .expect("the second thread's wait ends within its limit");
}

fn keep_asking(device: &Arc<Device>, stopped: &Arc<AtomicBool>) {
    let _stops = StopsOnDrop(stopped);
    while !stopped.load(Ordering::Relaxed) {
        ask_for_a_small_buffer_and_wait(device, stopped);
    }
}

#[test]
fn ac1_6885d61b_pictures_drawn_beside_a_second_thread_equal_the_one_drawn_before_it() {
    let gpu =
        Gpu::open(Backend::Gpu).unwrap_or_else(|why| panic!("BLOCKED: no GPU to draw on: {why}"));
    let device = gpu.device();
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}}))
        .expect("the look reads");
    let scene = box_on_a_floor_under_a_sun(&look);
    let mut renderer = Renderer::new(&device, Planted::default());
    let mut draw = || draw_offscreen(&device, &mut renderer, &scene, &look, None);
    let before = draw().expect("the picture drawn before the second thread started comes back");

    let stopped = Arc::new(AtomicBool::new(false));
    let waits_before = waits(&device);
    let (none, changed) = thread::scope(|threads| {
        let _stops = StopsOnDrop(&stopped);
        threads.spawn(|| keep_asking(&device, &stopped));
        hold_until_waits_pass(waits_before, &device, &stopped);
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
    let mut held = HELD.lock().unwrap().clone();
    held.sort_unstable();
    let n = held.len();
    println!(
        "DIAG {n} callbacks on the second thread, microseconds: least {}, 5th percentile {}, middle {}, most {}; under 200: {}; pictures none {}, changed {}",
        held[0], held[n / 20], held[n / 2], held[n - 1],
        held.iter().filter(|h| **h < 200).count(), none.len(), changed.len()
    );
    assert!(
        none.is_empty() && changed.is_empty(),
        "of {PICTURES} pictures drawn beside the second thread, {} came back as none: {none:?}, and {} with other bytes than the one drawn before it: {changed:?}",
        none.len(),
        changed.len()
    );
}
