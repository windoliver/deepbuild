use std::sync::{Arc, Mutex};

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_canvas_scene3d::strands::{by_root, solid, Asked, Bound};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::seam::{Startup, Verdicts};
use deep_scene3d_render::skins::strands::strands_a_ribbon_stands_for;
use deep_scene3d_render::{draw_offscreen, rays, PassSet, Planted, Renderer};
use serde_json::{json, Value};

static TURN: Mutex<()> = Mutex::new(());
const SIZE: [u32; 2] = [160, 120];
const STRANDS: usize = 40_000;
const KEPT_ONE_IN: usize = 5;
const WIDTH: f64 = 0.1;
const LENGTH: f64 = 0.2;
const BYTES_A_RIBBON_VERTEX: u64 = 60;
const VIEW_WIDTH: f64 = 20.0;
const A_TENTH_OF_A_PIXEL: f64 = 0.1 * VIEW_WIDTH / SIZE[0] as f64;
const FEWER_BELOW_A_PIXEL: usize = 8;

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
    floor_seen(size, rays, effect, VIEW_WIDTH, json!({}))
}

fn floor_seen(size: [u32; 2], rays: &str, effect: &str, view_width: f64, beside: Value) -> Scene {
    seen_with(&mut Labels::new(), size, rays, effect, view_width, beside)
}

fn seen_with(
    labels: &mut Labels,
    size: [u32; 2],
    rays: &str,
    effect: &str,
    view_width: f64,
    beside: Value,
) -> Scene {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 6],
            "target": [0, 0, 0], "view_width": view_width, "near": 0.05, "far": 50}},
        "sun": {"kind": "light.sun@1", "params": {"illuminance": 2, "color": [1, 1, 1], "shadow": true},
            "at": {"rot": [-20, 15, 0]}},
        "matte": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0}},
        "floor": {"kind": "mark.box@1", "params": {"size": [40, 40, 0.2]}, "at": {"pos": [0, 0, -0.1]}, "material": "matte"},
        "sheet": {"kind": "plate@1", "params": {"grid": [1, 1], "size": [40, 40]}, "material": "matte",
            "at": {"pos": [0, 0, 8], "rot": [90, 0, 0]},
            "modifiers": [{"kind": "mod.sway@1", "enabled": true, "params": {"amount": 0.0001,
                "wind": {"direction": 0, "speed": 1, "gust": {"scale": 20}}, "seed": 7}}]},
    });
    let all = items.as_object_mut().unwrap();
    all.extend(beside.as_object().unwrap().clone());
    for (k, (id, item)) in all.iter_mut().enumerate() {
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
    let mut frames = Frames::new(&doc, &look(), labels).unwrap();
    frames.at(0, size, &Default::default(), labels).unwrap();
    let mut scene = frames.scene().clone();
    let sheet = (scene.layers.iter_mut())
        .flat_map(|l| &mut l.solids)
        .find(|s| s.id == "sheet")
        .expect("the sheet hair grows on");
    sheet.cast_shadow = false;
    scene
}

fn grown(strands: Vec<([u32; 3], [f64; 3])>, points: usize, scalp: &[[f64; 3]]) -> Bound {
    let count = strands.len();
    let (tris, bary): (Vec<_>, Vec<_>) = strands.into_iter().unzip();
    let along = |i: usize| [LENGTH * i as f64 / (points - 1) as f64, 0.0, 0.0];
    let mut bound = Bound {
        root_node: 0,
        root_primitive: 0,
        tris,
        bary,
        offsets: (0..=count).map(|k| (k * points) as u32).collect(),
        sources: (0..count).collect(),
        local: (0..count).flat_map(|_| (0..points).map(along)).collect(),
        by_root: Vec::new(),
        material: None,
        reach: LENGTH,
    };
    let roots: Vec<_> = (0..count).map(|k| bound.root_on(k, scalp)).collect();
    bound.by_root = by_root(&roots);
    bound
}

fn haired(mut scene: Scene, every: usize, points: usize, width: f64) -> Scene {
    let layer = (scene.layers.iter_mut())
        .find(|l| l.solids.iter().any(|s| s.id == "sheet"))
        .expect("the sheet's layer");
    let sheet = (layer.solids.iter())
        .find(|s| s.id == "sheet")
        .expect("the sheet hair grows on")
        .clone();
    let mesh = sheet.mesh.as_ref().expect("a plate's mesh");
    let triangles: Vec<[u32; 3]> = (mesh.indices.chunks_exact(3))
        .map(|t| [t[0], t[1], t[2]])
        .collect();
    let all: Vec<([u32; 3], [f64; 3])> = (0..STRANDS)
        .map(|k| {
            let [u, v] = [0.754_877_666, 0.569_840_291].map(|step: f64| (step * k as f64).fract());
            let [u, v] = if u + v > 1.0 {
                [1.0 - u, 1.0 - v]
            } else {
                [u, v]
            };
            (triangles[k % triangles.len()], [1.0 - u - v, u, v])
        })
        .collect();
    let bound = grown(all, points, &mesh.positions);
    let kept = bound.one_in(every);
    let kept = (kept.into_iter())
        .map(|k| (bound.tris[k], bound.bary[k]))
        .collect();
    let bound = grown(kept, points, &mesh.positions);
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
    drawn_by(
        device,
        &mut Renderer::new(device, Planted::default()),
        scene,
    )
}

fn drawn_by(device: &Device, renderer: &mut Renderer, scene: &Scene) -> Vec<u8> {
    draw_offscreen(device, renderer, scene, &look(), None).expect("a frame")
}

fn of_a_view_below_full_size(device: &Device) -> Renderer {
    let mut renderer = Renderer::new(device, Planted::default());
    renderer.recorded = PassSet::DRAWN;
    renderer.surface.scale = 0.5;
    renderer
}

fn held_after_a_frame(device: &Device, scene: &Scene, recorded: PassSet) -> u64 {
    held_after_a_frame_by(device, scene, || {
        let mut renderer = Renderer::new(device, Planted::default());
        renderer.recorded = recorded;
        renderer
    })
}

fn held_after_a_frame_by(device: &Device, scene: &Scene, made: impl FnOnce() -> Renderer) -> u64 {
    let size = || {
        deep_gpu::memory::drain(device);
        deep_gpu::memory::allocated(device).expect("Metal reports what it holds")
    };
    let before = size();
    let mut renderer = made();
    draw_offscreen(device, &mut renderer, scene, &look(), None).expect("a frame");
    size().saturating_sub(before)
}

fn mean(pixels: &[u8]) -> f64 {
    pixels.iter().map(|&x| f64::from(x)).sum::<f64>() / pixels.len() as f64
}

fn channels_apart(a: &[u8], b: &[u8]) -> usize {
    a.iter().zip(b).filter(|(a, b)| a.abs_diff(**b) > 2).count()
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
        let apart = channels_apart(&full, &fewer);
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

#[test]
fn hair_a_tenth_of_a_pixel_thin_draws_one_strand_in_eight_until_the_camera_nears() {
    with_rays(|device| {
        let seen = |view_width, every: usize| {
            let floor = floor_seen(SIZE, "auto", "shadows", view_width, json!({}));
            haired(floor, every, 2, A_TENTH_OF_A_PIXEL * every as f64)
        };
        let mut view = of_a_view_below_full_size(device);
        let far = drawn_by(device, &mut view, &seen(VIEW_WIDTH, 1));
        let fewer = drawn(device, &seen(VIEW_WIDTH, FEWER_BELOW_A_PIXEL));
        let apart = channels_apart(&far, &fewer);
        assert!(
            apart * 1000 < far.len(),
            "{apart} of {} channels differ between {STRANDS} strands a tenth of a pixel wide and every {FEWER_BELOW_A_PIXEL}th, as wide together",
            far.len()
        );
        let nearer = seen(VIEW_WIDTH / FEWER_BELOW_A_PIXEL as f64, 1);
        let near = drawn_by(device, &mut view, &nearer);
        let whole = drawn(device, &nearer);
        let apart = channels_apart(&near, &whole);
        assert!(
            apart * 1000 < near.len(),
            "{apart} of {} channels differ between the hair a view drew from afar first and all of it, seen near",
            near.len()
        );
    });
}

#[test]
fn long_hair_on_a_head_is_thinned_by_how_far_the_middle_of_the_groom_is() {
    const FOCAL_PX: f64 = 6479.0;
    const EIGHTY_MICRONS: f64 = 80e-6;
    const EYE: [f64; 3] = [0.42, 1.8, 0.62];
    let floor = floor_seen(SIZE, "off", "shadows", VIEW_WIDTH, json!({}));
    let scene = haired(floor, 1, 2, EIGHTY_MICRONS);
    let mut groom = (scene.layers.iter().flat_map(|l| &l.solids))
        .find(|s| s.strands.is_some())
        .expect("the hair")
        .clone();
    groom.model = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ];
    let mut strands = groom.strands.as_deref().expect("its strands").clone();
    strands.bounds = [[-0.285, 1.348, -0.302], [0.285, 1.972, 0.302]];
    let one_in = |eye: [f64; 3]| {
        let mut camera = scene.camera.clone();
        (camera.perspective, camera.scale, camera.eye) = (true, FOCAL_PX, eye);
        strands_a_ribbon_stands_for(&camera, &groom, &strands, 0.5)
    };
    let twice_as_far = [EYE[0] * 2.0, 1.8 + 0.14, EYE[2] * 2.0];
    let among_the_hair = [0.0, 1.7, 0.2];
    assert_eq!(
        [EYE, twice_as_far, among_the_hair].map(one_in),
        [4, 8, 1],
        "strands a ribbon stands for near, twice as far and among the hair"
    );
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds"
)]
fn the_check_estimates_what_a_view_below_full_size_holds_for_hair_skin_haze_and_rays() {
    with_rays(|device| {
        let beside = json!({
            "skin": {"kind": "material@1", "params": {"base_color": [0.8, 0.6, 0.5, 1], "roughness": 0.5,
                "subsurface": {"weight": 1, "radius": [0.0036, 0.0014, 0.0007]}}},
            "face": {"kind": "ball@1", "params": {"radius": 2}, "at": {"pos": [0, 0, 2]}, "material": "skin"},
            "haze": {"kind": "volume@1", "params": {"kind": "fog", "size": [4, 4, 4]}, "at": {"pos": [0, 0, 2]}},
        });
        const LARGE: [u32; 2] = [1024, 768];
        let [drawn_whole, drawn_as_few_as_may_be] =
            [A_TENTH_OF_A_PIXEL * 10.0, A_TENTH_OF_A_PIXEL / 100.0];
        for width in [drawn_whole, drawn_as_few_as_may_be] {
            let floor = floor_seen(LARGE, "auto", "gi", VIEW_WIDTH, beside.clone());
            let scene = haired(floor, 1, 16, width);
            let held = held_after_a_frame_by(device, &scene, || of_a_view_below_full_size(device));
            let estimate = deep_scene3d_render::held::live(&scene, PassSet::DRAWN, 0.5, true, false);
            let px = f64::from(LARGE[0]) * f64::from(LARGE[1]);
            let estimated = estimate.per_px * px + estimate.fixed as f64;
            assert!(
                (0.92..1.08).contains(&(estimated / held as f64)),
                "with hair {width} wide the check estimates {estimated} B, {} a pixel and {} B, for the {held} B the view holds",
                estimate.per_px,
                estimate.fixed
            );
        }
    });
}

#[test]
fn a_view_whose_labels_fill_more_glyph_pages_draws_them_as_a_new_view_does() {
    with_rays(|device| {
        const LARGE: [u32; 2] = [1024, 768];
        let mut labels = Labels::new();
        let mut written = |text: &str| {
            let title = json!({"kind": "mark.text@1", "at": {"pos": [0, 0, 1]},
                "params": {"text": text, "size": 5, "size_space": "world", "paint": {"fill": {"role": "accent"}}}});
            let beside = json!({ "title": title });
            seen_with(&mut labels, LARGE, "off", "shadows", VIEW_WIDTH, beside)
        };
        let every_letter: String = ('0'..='Z').chain('a'..='z').chain('À'..='ÿ').collect();
        let (short, long) = (written("A"), written(&every_letter));
        assert!(
            long.pages.len() > short.pages.len().max(2),
            "the longer title's glyphs fill {} pages after {}",
            long.pages.len(),
            short.pages.len()
        );
        let mut view = Renderer::new(device, Planted::default());
        drawn_by(device, &mut view, &short);
        assert!(
            drawn_by(device, &mut view, &long) == drawn(device, &long),
            "the view that drew the short title first draws the long one differently"
        );
    });
}

#[test]
fn a_thinned_groom_covers_its_scalp_evenly_where_a_file_deals_its_strands_out_patch_by_patch() {
    const ROOTS: usize = 4_800;
    const PATCHES_A_SIDE: usize = 20;
    let roots: Vec<[f64; 3]> = (0..ROOTS)
        .map(|k| {
            let patch = k % (PATCHES_A_SIDE * PATCHES_A_SIDE);
            let within = [0.754_877_666, 0.569_840_291].map(|step: f64| (step * k as f64).fract());
            let [x, z] = [
                (patch % PATCHES_A_SIDE) as f64 + within[0],
                (patch / PATCHES_A_SIDE) as f64 + within[1],
            ]
            .map(|at| at / PATCHES_A_SIDE as f64);
            [x, 0.0, z]
        })
        .collect();
    let strands = (0..ROOTS as u32).map(|k| ([k; 3], [1.0, 0.0, 0.0]));
    let bound = grown(strands.collect(), 2, &roots);
    for one_in in [2, 4, 8] {
        let kept: Vec<[f64; 3]> = (bound.one_in(one_in).into_iter())
            .map(|k| roots[k])
            .collect();
        assert_eq!(kept.len(), ROOTS / one_in);
        let apart = (1.0 / kept.len() as f64).sqrt();
        let to_nearest = |r: &[f64; 3]| {
            (kept.iter())
                .map(|k| (k[0] - r[0]).hypot(k[2] - r[2]))
                .fold(f64::INFINITY, f64::min)
        };
        let widest = roots.iter().map(to_nearest).fold(0.0, f64::max);
        assert!(
            widest < 2.0 * apart,
            "one strand in {one_in}: a root is {:.1} strands' spacing from the nearest one drawn",
            widest / apart
        );
    }
}

#[test]
fn a_view_below_full_size_draws_water_and_a_mirror_as_a_check_does() {
    with_rays(|device| {
        let pane = |material: Value| {
            json!({
                "sheen": {"kind": "material@1", "params": material},
                "pane": {"kind": "plate@1", "params": {"grid": [16, 16], "size": [12, 12]}, "material": "sheen",
                    "at": {"pos": [0, 0, 1], "rot": [90, 0, 0]}},
                "post": {"kind": "mark.box@1", "params": {"size": [3, 5, 1]}, "material": "matte",
                    "at": {"pos": [0, 0, 2], "rot": [0, 0, 28]}},
                "glow": {"kind": "material@1", "params": {"base_color": [0.9, 0.7, 0.3, 1], "unlit": true}},
                "board_behind_the_eye": {"kind": "mark.box@1", "params": {"size": [9, 9, 1]}, "material": "glow",
                    "at": {"pos": [0, 0, 8]}},
            })
        };
        let water = json!({"base_color": [0.1, 0.3, 0.4, 1], "roughness": 0.05, "water": {}});
        let mirror = json!({"base_color": [0, 0, 0, 1], "roughness": 0,
            "mirror": {"strength": 1, "blur": 0, "plane": "pane"}});
        let seen = |beside| floor_seen(SIZE, "off", "shadows", VIEW_WIDTH, beside);
        let plain = seen(pane(json!({"base_color": [0, 0, 0, 1], "roughness": 0})));
        let below = |recorded, scene: &Scene| {
            let mut renderer = of_a_view_below_full_size(device);
            renderer.recorded = recorded;
            drawn_by(device, &mut renderer, scene)
        };
        for (what, material) in [("water", water), ("mirror", mirror)] {
            let scene = seen(pane(material));
            assert!(
                scene.water.is_some() || scene.mirror.is_some(),
                "the scene holds the {what}"
            );
            let live = below(PassSet::DRAWN, &scene);
            assert!(
                channels_apart(&live, &below(PassSet::DRAWN, &plain)) * 10 > live.len(),
                "the {what} shows"
            );
            assert!(
                live == below(PassSet::ALL, &scene),
                "a view below full size draws the {what} differently from a check"
            );
        }
    });
}
