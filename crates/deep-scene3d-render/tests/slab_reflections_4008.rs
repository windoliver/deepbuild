use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::seam::{Startup, Verdicts};
use deep_scene3d_render::{draw_offscreen, rays, Planted, Renderer};
use serde_json::{json, Value};

const FLAKE: f64 = 0.001;
const FLAKES_ACROSS: usize = 8;
const FLAKE_PIXELS: usize = 16;
const PLATE: usize = FLAKES_ACROSS * FLAKE_PIXELS;
const BLOCK: usize = FLAKE_PIXELS / 2;

fn plates_under_a_black_board(stacks: &[Value], rays: &str) -> Value {
    let side = FLAKE * FLAKES_ACROSS as f64;
    let across = side * stacks.len() as f64;
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, -0.5, 1],
            "target": [0, 0, 0], "view_width": across, "near": 0.01, "far": 10}},
        "sky": {"kind": "sky@1", "params": {"top": [1, 1, 1, 1], "low": [0, 0, 0, 1],
            "environment": {"from": "sky", "intensity": 1}}},
        "black": {"kind": "material@1", "params": {"base_color": [0, 0, 0, 1], "unlit": true}},
        "board": {"kind": "mark.box@1", "params": {"size": [0.3, 0.3, 0.001]},
            "at": {"pos": [0, 0.25, 0.5]}, "material": "black"},
    });
    for (k, slabs) in stacks.iter().enumerate() {
        items[format!("stack{k}")] =
            json!({"kind": "material.slabs@1", "params": {"slabs": slabs}});
        items[format!("plate{k}")] = json!({"kind": "mark.box@1", "params": {"size": [side, 2.0 * side, FLAKE]},
            "at": {"pos": [(k as f64 + 0.5) * side - across / 2.0, 0, -FLAKE / 2.0]}, "material": format!("stack{k}")});
    }
    for (k, (id, item)) in (items.as_object_mut().unwrap().iter_mut()).enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": [PLATE * stacks.len(), PLATE], "camera": "cam",
        "light_policy": {"rays": rays},
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items, "channels": {},
    })
}

fn mean_and_glitter(pixels: &[u8], across: usize, plate: usize) -> [f64; 2] {
    let blocks: Vec<f64> = (0..PLATE)
        .step_by(BLOCK)
        .flat_map(|y| (0..PLATE).step_by(BLOCK).map(move |x| (x, y)))
        .map(|(x, y)| {
            let light = |i: usize| {
                let (x, y) = (plate * PLATE + x + i % BLOCK, y + i / BLOCK);
                f64::from(pixels[(y * across + x) * 4 + 1])
            };
            (0..BLOCK * BLOCK).map(light).sum::<f64>() / (BLOCK * BLOCK) as f64
        })
        .collect();
    let mean = |of: &[f64]| of.iter().sum::<f64>() / of.len() as f64;
    let middle = mean(&blocks);
    let apart: Vec<f64> = blocks.iter().map(|b| (b - middle).powi(2)).collect();
    [middle, mean(&apart).sqrt()]
}

fn plates_seen(device: &Device, stacks: &[Value], rays: &str) -> Vec<[f64; 2]> {
    let look =
        Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": "none"}))
            .unwrap();
    let across = PLATE * stacks.len();
    let mut labels = Labels::new();
    let doc = plates_under_a_black_board(stacks, rays);
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(
            0,
            [across as u32, PLATE as u32],
            &Default::default(),
            &mut labels,
        )
        .unwrap();
    let mut renderer = Renderer::new(device, Planted::default());
    let pixels = draw_offscreen(device, &mut renderer, frames.scene(), &look, None)
        .expect("the GPU reads the frame back");
    (0..stacks.len())
        .map(|plate| mean_and_glitter(&pixels, across, plate))
        .collect()
}

#[test]
fn where_the_view_traces_flakes_keep_their_glitter_and_the_metal_lowest_down_mirrors_the_board() {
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
        "BLOCKED: this GPU has no hardware rays, so no reflection is traced"
    );
    let flake = json!({"kind": "flake", "roughness": 0.3});
    let few_flakes = json!({"kind": "flake", "roughness": 0.3, "coverage": 0.3});
    let stacks = [
        json!([flake]),
        json!([flake, {"kind": "dielectric", "roughness": 0.3}]),
        json!([{"kind": "conductor", "roughness": 0.05}, few_flakes]),
        json!([{"kind": "conductor", "roughness": 0.05}, {"kind": "dielectric", "roughness": 0.3}]),
    ];
    let [plain, traced] = ["off", "auto"].map(|rays| plates_seen(&device, &stacks, rays));
    for (stack, ([_, plain], [_, traced])) in stacks.iter().zip(plain.iter().zip(&traced)).take(2) {
        assert!(
            *plain > 10.0 && *traced > 0.8 * plain,
            "{stack} glitters by {plain:.1} codes, and by {traced:.1} where the view traces"
        );
    }
    for (stack, ([without, _], [with, _])) in stacks.iter().zip(plain.iter().zip(&traced)).skip(2) {
        assert!(
            *with < 0.7 * without,
            "{stack} reads {with:.1} codes where the view traces the board and {without:.1} where it doesn't"
        );
    }
}
