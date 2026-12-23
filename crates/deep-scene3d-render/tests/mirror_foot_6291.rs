use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

const SIZE: [u32; 2] = [640, 360];
const WIDTH: f64 = 2.0;
const DEPTH: f64 = 1.0;
const TURN: f64 = 12.0;

fn dark_box_on_a_polished_floor_under_a_light_sky(blur: f64) -> Value {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0, 2, 5], "target": [0, 0.3, 0], "fov": 45}},
        "sky": {"kind": "sky@1", "params": {"top": [0.8, 0.8, 0.8, 1], "low": [0.8, 0.8, 0.8, 1]}},
        "iron": {"kind": "material@1", "params": {"base_color": [0.02, 0.02, 0.02, 1], "unlit": true}},
        "gloss": {"kind": "material@1", "params": {"base_color": [0.02, 0.02, 0.02, 1], "roughness": 0,
            "mirror": {"strength": 0.6, "blur": blur, "plane": "floor"}}},
        "floor": {"kind": "mark.box@1", "params": {"size": [14, 0.1, 14]}, "at": {"pos": [0, -0.05, 0]}, "material": "gloss"},
        "box": {"kind": "mark.box@1", "params": {"size": [WIDTH, 1.2, DEPTH]}, "at": {"pos": [0, 0.6, 0], "rot": [0, TURN, 0]}, "material": "iron"},
    });
    for (k, (id, item)) in items.as_object_mut().unwrap().iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items, "channels": {},
    })
}

#[test]
fn a_polished_floor_shows_no_sky_at_the_foot_of_a_box_that_stands_on_it() {
    let gpu = Gpu::start(Backend::Gpu, &Default::default())
        .map_err(|r| r.reason)
        .expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let look =
        Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": "none"}))
            .unwrap();
    for blur in [0.0, 6.0] {
        let doc = dark_box_on_a_polished_floor_under_a_light_sky(blur);
        let mut labels = Labels::new();
        let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
        frames
            .at(0, SIZE, &Default::default(), &mut labels)
            .unwrap();
        let mut renderer = Renderer::new(&device, Planted::default());
        let pixels = draw_offscreen(&device, &mut renderer, frames.scene(), &look, None)
            .expect("the GPU reads the frame back");
        let camera = &frames.scene().camera;
        let (sin, cos) = TURN.to_radians().sin_cos();
        let green = |x: f64, y: f64| pixels[(y as usize * SIZE[0] as usize + x as usize) * 4 + 1];
        let sky = green(4.0, 4.0);
        for step in -40..=40 {
            let along = f64::from(step) / 100.0 * WIDTH;
            let out = DEPTH / 2.0;
            let foot = [along * cos + out * sin, 0.0, out * cos - along * sin];
            let [x, y, _] = camera.project(foot).expect("the foot is in view");
            let below = green(x, y + 20.0);
            assert!(
                f64::from(below) < 0.3 * f64::from(sky),
                "the floor shows the box 20 px under its foot: {below} beside the sky's {sky}"
            );
            for down in 1..=4 {
                let at_foot = green(x, y + f64::from(down));
                assert!(
                    at_foot <= below + 4,
                    "blur {blur}: {down} px under the box's foot at x {x:.0}, y {y:.0} the floor reads {at_foot}, and {below} where it mirrors the box"
                );
            }
        }
    }
}
