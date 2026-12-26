use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::light::SHADED;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::seam::{Startup, Verdicts};
use deep_scene3d_render::{draw_offscreen, rays, Planted, Renderer};
use serde_json::{json, Value};

const SIZE: [u32; 2] = [480, 240];

fn street_of_eight(rays: &str) -> Value {
    let mut items = serde_json::Map::new();
    let mut put = |id: String, mut item: Value| {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{:03}", items.len()));
        item["layer"] = json!("main");
        items.insert(id, item);
    };
    put(
        "cam".into(),
        json!({"kind": "camera@1", "params": {"projection": "orthographic",
            "position": [0, 0, 20], "target": [0, 0, 0], "view_width": 30, "near": 0.05, "far": 50}}),
    );
    put(
        "matte".into(),
        json!({"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1],
            "roughness": 1, "specular_level": 0}}),
    );
    put(
        "road".into(),
        json!({"kind": "mark.box@1", "params": {"size": [120, 20, 0.2]},
            "at": {"pos": [0, 0, -0.1]}, "material": "matte"}),
    );
    let out_of_reach = (0..SHADED as i32).map(|k| 10_000 + 10 * k);
    for (k, x) in (0..8).map(|k| 10 * k - 35).chain(out_of_reach).enumerate() {
        put(
            format!("lamp_{k}"),
            json!({"kind": "light.point@1",
                "params": {"power": if k == 4 { 1600 } else { 400 }, "color": [1, 1, 1], "range": 12, "shadow": false},
                "at": {"pos": [x, 0, 3]}}),
        );
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "light_policy": {"rays": rays},
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items, "channels": {},
    })
}

fn frame(device: &Device, rays: &str) -> Vec<u8> {
    let look = Look3::read(
        &json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": "none", "exposure": 2.5}),
    )
    .unwrap();
    let mut labels = Labels::new();
    let mut frames = Frames::new(&street_of_eight(rays), &look, &mut labels).unwrap();
    frames
        .at(0, SIZE, &Default::default(), &mut labels)
        .unwrap();
    let mut renderer = Renderer::new(device, Planted::default());
    draw_offscreen(device, &mut renderer, frames.scene(), &look, None)
        .expect("the GPU reads the frame back")
}

#[test]
fn where_lamps_overlap_one_pick_a_pixel_shades_a_matte_road_as_every_lamp_summed_does() {
    let rays_allowed = Startup {
        verdicts: Verdicts {
            hardware: true,
            emulated: false,
        },
        ..Default::default()
    };
    let gpu = Gpu::start(Backend::Gpu, &rays_allowed)
        .map_err(|r| r.reason)
        .expect("this test runs on the machine's GPU");
    let device = gpu.device();
    assert!(
        rays::allowed(&device),
        "BLOCKED: this GPU has no hardware rays, so no light is picked from a tree"
    );
    let (picked, summed) = (frame(&device, "auto"), frame(&device, "off"));
    let brightest = summed.iter().step_by(4).max().copied().unwrap_or(0);
    assert!(
        (100..255).contains(&brightest),
        "the summed street's brightest pixel reads {brightest}, so it neither clips nor stays dark"
    );
    let off = (picked
        .as_chunks::<4>()
        .0
        .iter()
        .zip(summed.as_chunks::<4>().0)
        .enumerate())
    .filter(|(_, (a, b))| (0..3).any(|c| a[c].abs_diff(b[c]) > 3))
    .map(|(i, (a, b))| (i as u32 % SIZE[0], i as u32 / SIZE[0], a[1], b[1]))
    .collect::<Vec<_>>();
    assert!(
        off.len() * 100 <= picked.len() / 4,
        "{} of {} pixels are over 3 codes off, as (x, y, picked, summed): {:?}",
        off.len(),
        picked.len() / 4,
        &off[..off.len().min(5)]
    );
}
