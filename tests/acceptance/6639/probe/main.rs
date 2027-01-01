use deep_canvas::canon::sha256_hex;
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Map, Value};

const SIZE: [u32; 2] = [320, 240];

fn cut_blended_and_transmitting() -> Value {
    let boxed = |size: Value, pos: [f64; 3], material: &str| json!({"kind": "mark.box@1", "at": {"pos": pos}, "params": {"size": size}, "material": material});
    let parts = [
        ("cam", json!({"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0.8, 0], "orbit": {"azimuth": 30, "elevation": 20, "distance": 14}, "fov": 45, "near": 0.1, "far": 500}})),
        ("sun", json!({"kind": "light.sun@1", "at": {"rot": [-40, 30, 0]}, "params": {"angle": 8, "shadow": true, "illuminance": 3, "color": [1, 1, 1]}})),
        ("clay", json!({"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "roughness": 0.8}})),
        ("tint", json!({"kind": "material@1", "params": {"base_color": [1, 0.5, 0.2, 0.5], "alpha_mode": "blend"}})),
        ("glass", json!({"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": 0.2, "transmission": 1, "ior": 1.5}})),
        ("floor", boxed(json!([20, 0.1, 20]), [0.0, 0.0, 0.0], "clay")),
        ("block", boxed(json!(3), [0.0, 1.6, 0.0], "clay")),
        ("tinted", boxed(json!(1.2), [3.0, 0.7, 2.0], "tint")),
        ("clear", boxed(json!(1.2), [-3.0, 0.7, 2.0], "glass")),
        ("cut", json!({"kind": "cutaway@1", "params": {"applies_to": ["block"], "cap": {"role": "accent"}, "class": "document", "planes": [{"normal": [0, 0, 1], "offset": 0}]}})),
    ];
    let mut items = Map::new();
    for (k, (id, mut item)) in parts.into_iter().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
        items.insert(id.into(), item);
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn cold_start() -> Value {
    let gpu = match Gpu::open(Backend::Gpu) {
        Ok(gpu) => gpu,
        Err(reason) => return json!({"no_gpu": reason}),
    };
    let device = gpu.device();
    if let Some(adapter) = &device.adapter {
        if format!("{:?}", adapter.device_type) == "Cpu" {
            return json!({"no_gpu": format!("{} draws on the processor", adapter.name)});
        }
    }
    let look = Look3::read(&json!({"roles": {"accent": "#186493", "ground": "#000000"}})).expect("the look");
    let mut labels = Labels::new();
    let mut frames = Frames::new(&cut_blended_and_transmitting(), &look, &mut labels).expect("the document");
    frames.at(0, SIZE, &Default::default(), &mut labels).expect("its first frame");
    let mut renderer = Renderer::new(&device, Planted::default());
    let bytes = draw_offscreen(&device, &mut renderer, frames.scene(), &look, None).expect("a picture");
    deep_gpu::side::settle();
    let counts = device.device.counts();
    json!({
        "made": counts.compiles(0).into_iter().map(|(name, _)| name).collect::<Vec<_>>(),
        "pipelines": counts.read().pipelines,
        "picture": sha256_hex(&bytes),
        "raised": device.take_raised().iter().map(|r| format!("{}: {}", r.kind, r.error)).collect::<Vec<_>>(),
    })
}

fn main() {
    println!("{}", cold_start());
}
