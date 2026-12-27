use std::sync::Arc;
use std::time::{Duration, Instant};

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::ies::{Distribution, HEIGHT, WIDTH};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

fn look() -> Look3 {
    Look3::read(
        &json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "tone_map": "none", "ao": "none"}),
    )
    .unwrap()
}

fn scene(size: [u32; 2], camera: Value, items: Vec<(String, Value)>) -> Scene {
    let mut placed = serde_json::Map::new();
    let camera = json!({"kind": "camera@1", "params": camera});
    let night = json!({"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
        "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}});
    for (id, mut item) in [("cam".to_string(), camera), ("night".to_string(), night)]
        .into_iter()
        .chain(items)
    {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{:03}", placed.len()));
        item["layer"] = json!("main");
        placed.insert(id, item);
    }
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": size, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": placed, "channels": {},
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, size, &Default::default(), &mut labels)
        .unwrap();
    frames.scene().clone()
}

fn sun(name: &str, illuminance: f64, down: f64) -> (String, Value) {
    (
        name.to_string(),
        json!({"kind": "light.sun@1", "at": {"rot": [down, 0, 0]},
            "params": {"illuminance": illuminance, "color": [1, 1, 1], "shadow": false}}),
    )
}

fn card(name: &str, x: f64, width: f64, material: Value) -> [(String, Value); 2] {
    let of = format!("{name}_of");
    [
        (
            of.clone(),
            json!({"kind": "material@1", "params": material}),
        ),
        (
            name.to_string(),
            json!({"kind": "mark.box@1", "params": {"size": [width, 8, 0.001]},
                "at": {"pos": [x, 0, 0]}, "material": of}),
        ),
    ]
}

fn drawn_by(device: &Device, renderer: &mut Renderer, scene: &Scene) -> Vec<u8> {
    draw_offscreen(device, renderer, scene, &look(), None).expect("a frame")
}

fn drawn(device: &Device, scene: &Scene) -> Vec<u8> {
    drawn_by(
        device,
        &mut Renderer::new(device, Planted::default()),
        scene,
    )
}

fn ribs(light: &[i32], deeper_than: i32) -> usize {
    let (mut count, mut low, mut high) = (0, light[0], light[0]);
    let mut climbing = false;
    for &v in light {
        if climbing {
            high = high.max(v);
            if high - v > deeper_than {
                (climbing, low) = (false, v);
            }
        } else {
            low = low.min(v);
            if v - low > deeper_than {
                (climbing, high) = (true, v);
                count += 1;
            }
        }
    }
    count
}

#[test]
fn glossy_hair_shades_smoothly_around_its_strands_with_no_ribs() {
    const SIZE: [u32; 2] = [16, 512];
    let gpu = Gpu::open(Backend::Gpu).expect("a GPU");
    let hair = json!({"hair": {"melanin": 1, "azimuthal_roughness": 0.07}});
    let around = json!({"projection": "perspective", "position": [0, 0, 1], "target": [0, 0, 0],
        "fov": 100, "near": 0.05, "far": 50});
    let items = card("lock", 0.0, 8.0, hair).into_iter();
    let picture = drawn(
        &gpu.device(),
        &scene(
            SIZE,
            around,
            items.chain([sun("sun", 12.0, -20.0)]).collect(),
        ),
    );
    let middle: Vec<i32> = (0..SIZE[1])
        .map(|y| i32::from(picture[((y * SIZE[0] + SIZE[0] / 2) * 4 + 1) as usize]))
        .collect();
    let [least, most] = [middle.iter().min(), middle.iter().max()].map(|v| *v.unwrap());
    assert!(most > 40, "the sun lights the hair: at most {most} of 255");
    let ribs = ribs(&middle, 4);
    assert!(
        ribs <= 1,
        "{ribs} ribs between {least} and {most} of 255 across 100° around the strands"
    );
}

#[test]
fn each_hair_keeps_its_own_color_as_other_hairs_and_lamp_patterns_come_and_go() {
    const SIZE: [u32; 2] = [64, 32];
    let gpu = Gpu::open(Backend::Gpu).expect("a GPU");
    let device = &gpu.device();
    let flat = json!({"projection": "orthographic", "position": [0, 2, 10], "target": [0, 0, 0],
        "view_width": 4, "near": 0.05, "far": 50});
    let blond = || card("blond", -1.0, 1.9, json!({"hair": {"melanin": 0.1}}));
    let red = || {
        let hair = json!({"hair": {"melanin": 0.6, "redness": 1, "roughness": 0.5}});
        card("red", 1.0, 1.9, hair)
    };
    let of = |cards: Vec<(String, Value)>| {
        let lit = cards.into_iter().chain([sun("sun", 20.0, -30.0)]).collect();
        scene(SIZE, flat.clone(), lit)
    };
    let patterned = |mut scene: Scene| {
        scene.distributions.push(Arc::new(Distribution {
            sha: "a lamp's pattern".into(),
            lumens: 1.0,
            table: vec![1.0; WIDTH * HEIGHT],
            rgb: Vec::new(),
        }));
        scene
    };
    let alone = [of(blond().into()), of(red().into())];
    let both = of(blond().into_iter().chain(red()).collect());
    let [blond_alone, red_alone] = alone.each_ref().map(|s| drawn(device, s));
    let half = |picture: &[u8], from: usize| -> Vec<u8> {
        (picture.as_chunks::<{ 4 * SIZE[0] as usize }>().0.iter())
            .flat_map(|row| row[4 * from..][..2 * SIZE[0] as usize].to_vec())
            .collect()
    };
    let (left, right) = (
        half(&blond_alone, 0),
        half(&red_alone, SIZE[0] as usize / 2),
    );
    assert_ne!(left, right, "the two hairs look different");
    let mut kept = Renderer::new(device, Planted::default());
    for (step, scene) in [
        ("the blond hair alone", alone[0].clone()),
        ("both hairs", both.clone()),
        ("both hairs under a patterned lamp", patterned(both.clone())),
        ("the red hair alone", alone[1].clone()),
        ("both hairs again", both),
        (
            "the blond hair under a patterned lamp",
            patterned(alone[0].clone()),
        ),
    ] {
        let picture = drawn_by(device, &mut kept, &scene);
        let has = |name: &str| step.contains(name) || step.contains("both");
        if has("blond") {
            assert_eq!(half(&picture, 0), left, "the blond hair in {step}");
        }
        if has("red") {
            let seen = half(&picture, SIZE[0] as usize / 2);
            assert_eq!(seen, right, "the red hair in {step}");
        }
    }
}

#[test]
fn hair_under_eight_lamps_takes_less_than_four_times_as_long_as_brushed_metal() {
    const SIZE: [u32; 2] = [1600, 1600];
    let gpu = Gpu::open(Backend::Gpu).expect("a GPU");
    let device = &gpu.device();
    let close = json!({"projection": "orthographic", "position": [0, 0, 10], "target": [0, 0, 0],
        "view_width": 4, "near": 0.05, "far": 50});
    let mut timed = [
        json!({"hair": {}}),
        json!({"metallic": 1, "roughness": 0.4, "anisotropy": 0.8}),
    ]
    .map(|material| {
        let lamps = (0..8).map(|k| sun(&format!("sun_{k}"), 2.0, -10.0 * f64::from(k)));
        let items = card("card", 0.0, 8.0, material).into_iter().chain(lamps);
        let scene = scene(SIZE, close.clone(), items.collect());
        let mut renderer = Renderer::new(device, Planted::default());
        drawn_by(device, &mut renderer, &scene);
        (scene, renderer, Duration::MAX)
    });
    for _ in 0..12 {
        for (scene, renderer, least) in &mut timed {
            let from = Instant::now();
            drawn_by(device, renderer, scene);
            *least = from.elapsed().min(*least);
        }
    }
    let [hair, metal] = timed.map(|(_, _, least)| least);
    assert!(
        hair < 4 * metal,
        "a frame of hair takes {hair:?} at best, one of brushed metal {metal:?}"
    );
}
