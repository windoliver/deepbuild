use std::sync::{Arc, Mutex};

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_canvas_scene3d::strands::{solid, Asked, Bound};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::seam::{Startup, Verdicts};
use deep_scene3d_render::{draw_offscreen, rays, PassSet, Planted, Renderer};
use serde_json::{json, Value};

static TURN: Mutex<()> = Mutex::new(());
const SIZE: [u32; 2] = [160, 120];
const STRANDS: usize = 40_000;
const KEPT_ONE_IN: usize = 5;
const WIDTH: f64 = 0.1;
const LENGTH: f64 = 0.2;
const BYTES_A_RIBBON_VERTEX: u64 = 60;

fn with_rays(test: impl FnOnce(&Device)) {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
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
        "BLOCKED: this GPU has no hardware rays"
    );
    test(&device);
}

fn look() -> Look3 {
    Look3::read(
        &json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "tone_map": "none", "ao": "none"}),
    )
    .unwrap()
}

fn floor_under_a_sheet_behind_the_camera(size: [u32; 2], rays: &str, effect: &str) -> Scene {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 6],
            "target": [0, 0, 0], "view_width": 20, "near": 0.05, "far": 50}},
        "sun": {"kind": "light.sun@1", "params": {"illuminance": 2, "color": [1, 1, 1], "shadow": true},
            "at": {"rot": [-20, 15, 0]}},
        "matte": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0}},
        "floor": {"kind": "mark.box@1", "params": {"size": [40, 40, 0.2]}, "at": {"pos": [0, 0, -0.1]}, "material": "matte"},
        "sheet": {"kind": "plate@1", "params": {"grid": [1, 1], "size": [40, 40]}, "material": "matte",
            "at": {"pos": [0, 0, 8], "rot": [90, 0, 0]},
            "modifiers": [{"kind": "mod.sway@1", "enabled": true, "params": {"amount": 0.0001,
                "wind": {"direction": 0, "speed": 1, "gust": {"scale": 20}}, "seed": 7}}]},
    });
    for (k, (id, item)) in items.as_object_mut().unwrap().iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
    }
    let doc: Value = json!({
        "format": 1, "profile": "scene", "title": "T", "size": size, "camera": "cam",
        "light_policy": {"rays": rays, "effects": [effect]},
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, size, &Default::default(), &mut labels)
        .unwrap();
    let mut scene = frames.scene().clone();
    let sheet = (scene.layers.iter_mut())
        .flat_map(|l| &mut l.solids)
        .find(|s| s.id == "sheet")
        .expect("the sheet hair grows on");
    sheet.cast_shadow = false;
    scene
}

fn haired(mut scene: Scene, every: usize, points: usize, width: f64) -> Scene {
    let layer = (scene.layers.iter_mut())
        .find(|l| l.solids.iter().any(|s| s.id == "sheet"))
        .expect("the sheet's layer");
    let sheet = (layer.solids.iter())
        .find(|s| s.id == "sheet")
        .expect("the sheet hair grows on")
        .clone();
    let indices = &sheet.mesh.as_ref().expect("a plate's mesh").indices;
    let triangles: Vec<[u32; 3]> = (indices.chunks_exact(3))
        .map(|t| [t[0], t[1], t[2]])
        .collect();
    let (mut tris, mut bary, mut local) = (Vec::new(), Vec::new(), Vec::new());
    let mut offsets = vec![0];
    for k in (0..STRANDS).step_by(every) {
        let [u, v] = [0.754_877_666, 0.569_840_291].map(|step: f64| (step * k as f64).fract());
        let [u, v] = if u + v > 1.0 {
            [1.0 - u, 1.0 - v]
        } else {
            [u, v]
        };
        tris.push(triangles[k % triangles.len()]);
        bary.push([1.0 - u - v, u, v]);
        for i in 0..points {
            local.push([LENGTH * i as f64 / (points - 1) as f64, 0.0, 0.0]);
        }
        offsets.push(local.len() as u32);
    }
    let count = tris.len();
    let bound = Bound {
        root_node: 0,
        root_primitive: 0,
        tris,
        bary,
        offsets,
        sources: (0..count).collect(),
        local,
        material: None,
        reach: LENGTH,
    };
    let asked = Asked {
        from: "hair".into(),
        root: "sheet".into(),
        width,
    };
    let material = (sheet.material.clone(), sheet.color);
    layer
        .solids
        .push(solid("sheet", asked, Arc::new(bound), &sheet, material));
    scene
}

fn drawn(device: &Device, scene: &Scene) -> Vec<u8> {
    let mut renderer = Renderer::new(device, Planted::default());
    draw_offscreen(device, &mut renderer, scene, &look(), None).expect("a frame")
}

fn held_after_a_frame(device: &Device, scene: &Scene, recorded: PassSet) -> u64 {
    let size = || {
        deep_gpu::memory::drain(device);
        deep_gpu::memory::allocated(device).expect("Metal reports what it holds")
    };
    let before = size();
    let mut renderer = Renderer::new(device, Planted::default());
    renderer.recorded = recorded;
    draw_offscreen(device, &mut renderer, scene, &look(), None).expect("a frame");
    size().saturating_sub(before)
}

fn mean(pixels: &[u8]) -> f64 {
    pixels.iter().map(|&x| f64::from(x)).sum::<f64>() / pixels.len() as f64
}

#[test]
fn a_full_head_of_hair_traces_the_shade_of_one_strand_in_five_five_times_as_wide() {
    with_rays(|device| {
        let floor = || floor_under_a_sheet_behind_the_camera(SIZE, "auto", "shadows");
        let bare = drawn(device, &floor());
        let full = drawn(device, &haired(floor(), 1, 2, WIDTH));
        let fewer = drawn(
            device,
            &haired(floor(), KEPT_ONE_IN, 2, WIDTH * KEPT_ONE_IN as f64),
        );
        assert!(
            mean(&full) < 0.9 * mean(&bare),
            "the hair shades the floor: {:.1} under it, {:.1} without it",
            mean(&full),
            mean(&bare)
        );
        let apart = (full.iter().zip(&fewer))
            .filter(|(a, b)| a.abs_diff(**b) > 2)
            .count();
        assert!(
            apart * 1000 < full.len(),
            "{apart} of {} channels differ between the shade of {STRANDS} strands and of every {KEPT_ONE_IN}th, as wide together",
            full.len()
        );
    });
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds"
)]
fn tracing_a_full_head_of_hair_holds_less_than_the_hair_it_draws() {
    with_rays(|device| {
        const POINTS: usize = 16;
        let [plain, traced] = ["off", "auto"].map(|rays| {
            let scene = haired(
                floor_under_a_sheet_behind_the_camera(SIZE, rays, "shadows"),
                1,
                POINTS,
                WIDTH,
            );
            held_after_a_frame(device, &scene, PassSet::ALL)
        });
        let ribbons = (STRANDS * POINTS * 2) as u64 * BYTES_A_RIBBON_VERTEX;
        assert!(
            plain > ribbons,
            "the hair drawn holds {plain} B, less than its {ribbons} B of ribbons"
        );
        assert!(
            traced < plain + ribbons,
            "tracing the hair adds {} B to the {plain} B it holds untraced, over its {ribbons} B of ribbons",
            traced.saturating_sub(plain)
        );
    });
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds"
)]
fn a_live_view_holds_no_running_sum_of_the_bounce_light_only_a_check_reads() {
    with_rays(|device| {
        const LARGE: [u32; 2] = [2048, 1536];
        const BYTES_A_SUMMED_PIXEL: u64 = 16;
        let scene = floor_under_a_sheet_behind_the_camera(LARGE, "auto", "gi");
        let [checked, live] = [PassSet::ALL, Renderer::RECORDED_WITH_GEOMETRY]
            .map(|recorded| held_after_a_frame(device, &scene, recorded));
        let sum = u64::from(LARGE[0]) * u64::from(LARGE[1]) * BYTES_A_SUMMED_PIXEL;
        assert!(
            live + sum * 9 / 10 < checked,
            "a live view holds {live} B, a check's renderer {checked} B with its {sum} B sum"
        );
    });
}
