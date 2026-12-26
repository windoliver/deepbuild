use std::sync::Arc;

use deep_canvas::color::srgb_decode;
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::ies::{Distribution, HEIGHT, WIDTH};
use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::light_fn::LightFunction;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::probe::in_captured;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_canvas_scene3d::sky::Background;
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
}

fn room(density: f64, lamp: f64) -> Scene {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": id, "layer": "main", "kind": kind, "params": params});
    let mut ball = item(
        "ball",
        "mark.sphere@1",
        json!({"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}),
    );
    ball["at"] = json!({"pos": [0, 1, 0]});
    let mut mirror = item(
        "mirror",
        "light.probe@1",
        json!({"type": "reflection", "size": [6, 6, 6], "reflection": {"resolution": 64}}),
    );
    mirror["at"] = json!({"pos": [0, 2, 0]});
    let mut light = item("lamp", "light.point@1", json!({"power": lamp, "range": 2}));
    light["at"] = json!({"pos": [0, 4, -4]});
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": [96, 96], "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": {
            "air": item("air", "sky@1", json!({"top": [0.01, 0.02, 0.06, 1], "low": [0.06, 0.08, 0.14, 1], "froxels": {}})),
            "ball": ball,
            "bank": item("bank", "volume@1", json!({"kind": "fog", "shape": "box", "size": [20, 20, 20],
                "density": density, "emission": [2, 0, 0], "edge": 0})),
            "cam": item("cam", "camera@1", json!({"projection": "perspective",
                "position": [0, 1, 5], "target": [0, 1, 0], "fov": 40, "near": 0.1, "far": 100})),
            "lamp": light,
            "mirror": mirror,
        },
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, [96, 96], &Default::default(), &mut labels)
        .unwrap();
    frames.scene().clone()
}

fn lit_through([now, captured]: [f32; 2]) -> Scene {
    let lit = |scene: &mut Scene, through: f32| {
        scene.distributions = vec![Arc::new(Distribution {
            sha: format!("lets {through} through"),
            lumens: 1.0,
            table: vec![through; WIDTH * HEIGHT],
            rgb: Vec::new(),
        })];
        let lamp = scene.lights.iter_mut().find(|l| l.id == "lamp");
        lamp.expect("the room's lamp").function = Some(LightFunction {
            op: "pattern".into(),
            flux: false,
            layer: Some(0),
        });
    };
    let mut scene = room(0.2, 4000.0);
    lit(&mut scene, now);
    in_captured(&mut scene.probes, |seen, _| {
        lit(seen, captured);
        Ok::<_, ()>(())
    })
    .expect("each captured scene is lit");
    scene
}

fn captures_again([before, after]: [Scene; 2]) {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let captured = |renderer: &mut Renderer, scene: &Scene| {
        draw_offscreen(&device, renderer, scene, &look(), None).expect("a frame");
        let [row] = renderer.reflection_rows() else {
            panic!("one probe, one row")
        };
        row.pixel_hash.clone().expect("the probe is captured")
    };
    let mut kept = Renderer::new(&device, Planted::default());
    let first = captured(&mut kept, &before);
    let second = captured(&mut kept, &after);
    let clean = captured(&mut Renderer::new(&device, Planted::default()), &after);
    assert_ne!(first, clean, "the probe sees the change");
    assert_eq!(second, clean, "a kept capture equals a clean one");
}

#[test]
fn a_probe_captures_again_when_the_fog_it_sees_changes() {
    captures_again([room(0.02, 0.0), room(0.2, 0.0)]);
}

#[test]
fn a_probe_captures_again_when_a_lamp_that_reaches_only_the_fog_changes() {
    captures_again([room(0.2, 100.0), room(0.2, 4000.0)]);
}

#[test]
fn a_probe_captures_again_when_the_pattern_of_a_lamp_it_sees_changes() {
    captures_again([lit_through([1.0; 2]), lit_through([0.1; 2])]);
}

#[test]
fn a_frame_that_captures_a_probe_keeps_its_own_lamps_pattern() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let mut renderer = Renderer::new(&device, Planted::default());
    let bright = lit_through([1.0, 0.0]);
    let mut draw = |scene: &Scene| {
        draw_offscreen(&device, &mut renderer, scene, &look(), None).expect("a frame")
    };
    let [capturing, after] = [(); 2].map(|()| draw(&bright));
    let dark = draw(&lit_through([0.0, 0.0]));
    let apart = |a: &[u8], b: &[u8]| a.iter().zip(b).map(|(a, b)| a.abs_diff(*b)).max();
    assert!(
        apart(&after, &dark) > Some(20),
        "the lamp's light shows in the fog"
    );
    assert!(
        apart(&capturing, &after) <= Some(1),
        "the frame that captures the probe is {:?} off the next one",
        apart(&capturing, &after)
    );
}

#[test]
fn fog_covers_a_video_background_as_it_covers_a_sky_of_the_same_color() {
    const CODE: u8 = 188;
    let light = srgb_decode(f64::from(CODE) / 255.0);
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let draw = |density: f64, video: bool| {
        let mut scene = room(density, 0.0);
        let sky = scene.sky.as_mut().expect("the room has a sky");
        [sky.top, sky.low] = [[light; 3]; 2];
        if video {
            sky.background = Background::Video {
                asset: "a".repeat(64),
                frames: json!({"start": 0}),
            };
            let frame = Texels {
                format: "rgba8".into(),
                size: [4, 2],
                mips: 1,
                data: Arc::new([CODE, CODE, CODE, 255].repeat(8)),
            };
            scene.texels.insert("video:air".into(), Arc::new(frame));
        }
        let mut renderer = Renderer::new(&device, Planted::default());
        let pixels =
            draw_offscreen(&device, &mut renderer, &scene, &look(), None).expect("a frame");
        [pixels[0], pixels[1], pixels[2]]
    };
    let [fogged, bare] = [draw(0.2, true), draw(0.0, true)];
    let sky = draw(0.2, false);
    let near = |a: [u8; 3], b: [u8; 3]| a.iter().zip(b).all(|(a, b)| a.abs_diff(b) <= 1);
    assert!(
        near(fogged, sky),
        "{fogged:?} over a video, {sky:?} over a sky"
    );
    assert!(
        !near(fogged, bare),
        "the fog leaves the video as it was: {bare:?}"
    );
}
