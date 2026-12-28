use std::io::Read;

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

fn scene_of(doc: &Value, look: &Look3, size: [u32; 2]) -> Result<Scene, String> {
    let mut labels = Labels::new();
    let mut frames = Frames::new(doc, look, &mut labels).map_err(|r| format!("{r:?}"))?;
    frames
        .at(0, size, &Default::default(), &mut labels)
        .map_err(|r| format!("{r:?}"))?;
    Ok(frames.scene().clone())
}

fn allocated(device: &Device) -> Option<u64> {
    deep_gpu::memory::drain(device);
    deep_gpu::memory::allocated(device)
}

fn reading(device: &Device, look: &Look3, scene: &Scene) -> Value {
    let Some(before) = allocated(device) else {
        return json!({"held": null});
    };
    let mut renderer = Renderer::new(device, Planted::default());
    let drawn = draw_offscreen(device, &mut renderer, scene, look, None).is_some();
    let after = allocated(device);
    let local_maps = renderer.counts().local_maps.len();
    drop(renderer);
    let estimate = deep_scene3d_render::held::of(scene);
    let px = f64::from(scene.size[0]) * f64::from(scene.size[1]);
    let mirror_cascaded = scene.mirror.as_ref().is_some_and(|m| {
        deep_canvas_scene3d::mirror::view(scene, m, scene.size).cascaded()
    });
    json!({
        "drawn": drawn,
        "held": after.map(|a| a.saturating_sub(before)),
        "cascaded": scene.cascaded(),
        "mirror_cascaded": mirror_cascaded,
        "local_maps": local_maps,
        "estimate_fixed": estimate.fixed,
        "estimate": (estimate.per_px * px) as u64 + estimate.fixed,
        "raised": device.take_raised().iter().map(|r| format!("{}: {}", r.kind, r.error)).collect::<Vec<_>>(),
    })
}

fn main() {
    let mut input = String::new();
    std::io::stdin()
        .read_to_string(&mut input)
        .expect("a request on stdin");
    let request: Value = serde_json::from_str(&input).expect("the request is JSON");
    let look = match Look3::read(&request["look"]) {
        Ok(look) => look,
        Err(e) => {
            println!("{}", json!({"ok": false, "code": "bad_look", "reason": e}));
            std::process::exit(2);
        }
    };
    let gpu = match Gpu::open(Backend::Gpu) {
        Ok(gpu) => gpu,
        Err(reason) => {
            println!("{}", json!({"ok": false, "code": "no_device", "reason": reason}));
            std::process::exit(1);
        }
    };
    let device = gpu.device();
    let mut readings = Vec::new();
    for entry in request["docs"].as_array().expect("docs is a list") {
        let size = [
            entry["size"][0].as_u64().expect("a width") as u32,
            entry["size"][1].as_u64().expect("a height") as u32,
        ];
        let mut row = match scene_of(&entry["doc"], &look, size) {
            Ok(scene) => reading(&device, &look, &scene),
            Err(refused) => json!({"refused": refused}),
        };
        row["name"] = entry["name"].clone();
        readings.push(row);
    }
    println!("{}", json!({"ok": true, "readings": readings}));
}
