use std::f64::consts::PI;
use std::sync::Arc;

use deep_canvas_scene3d::bake::{Grid, Ready, CELL};
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::seam::{Startup, Verdicts};
use deep_scene3d_render::{draw_offscreen, rays, Planted, Renderer};
use serde_json::{json, Map, Value};

const ACROSS: usize = 10;
const PIXELS: usize = 32;
const BARELY: f64 = 1e-6;
const RADIUS: f64 = 0.46;
const WITHIN: u8 = 1;
const WIDER_THAN_A_PIXEL: f64 = 0.7;
const EVEN: f32 = 1.0 / 0.282095;
const SHEEN_ALIKE: f64 = 0.1;
const HAIR_ALIKE: f64 = 0.4;
const PLASTER_ALIKE: f64 = 0.03;

struct Light {
    name: &'static str,
    items: Value,
    grid: Option<[f32; 2]>,
}

struct Pair {
    name: String,
    layered: Value,
    plain: Value,
}

fn of(params: &Value, more: &Value) -> Value {
    let mut all = params.as_object().expect("params").clone();
    all.extend(more.as_object().expect("params").clone());
    json!({"kind": "material@1", "params": all})
}

fn sky(params: &Value) -> Value {
    let mut dark = json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]});
    let held = dark.as_object_mut().expect("params");
    held.extend(params.as_object().expect("params").clone());
    json!({"kind": "sky@1", "params": dark})
}

fn lights() -> Vec<Light> {
    let light = |name, items: Value| Light {
        name,
        items,
        grid: None,
    };
    let sun = |x: f64, y: f64| json!({"sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "shadow": false}, "at": {"rot": [x, y, 0]}}});
    let lamp = |shape: &str| {
        let area = if shape == "disk" { PI } else { 4.0 };
        json!({"lamp": {"kind": "light.area@1", "params": {"shape": shape, "size": [2, 2], "power": PI * area, "range": 1000},
            "at": {"pos": [0, 2, 3], "rot": [-34, 0, 0]}}})
    };
    let banded = json!({"top": [1, 1, 1, 1], "low": [0.3, 0.1, 0.05, 1]});
    let environment = |intensity: f64| {
        of(
            &banded,
            &json!({"environment": {"from": "sky", "intensity": intensity}}),
        )["params"]
            .clone()
    };
    let probe = json!({"kind": "light.probe@1", "params": {"size": [40, 40, 40]}, "at": {"pos": [0, 0, 8]}});
    vec![
        light("a sun in front", sun(-35.0, 30.0)),
        light("a sun behind", sun(-125.0, 0.0)),
        light(
            "a point",
            json!({"point": {"kind": "light.point@1", "params": {"power": 4.0 * PI * PI * 13.0, "range": 1000}, "at": {"pos": [0, 2, 3]}}}),
        ),
        light("a square lamp", lamp("rect")),
        light("a round lamp", lamp("disk")),
        light(
            "a sky",
            json!({"sky": sky(&json!({"ambient_top": [1, 1, 1], "ambient_low": [0.3, 0.1, 0.05]}))}),
        ),
        light(
            "an environment at half strength",
            json!({"sky": sky(&environment(0.5))}),
        ),
        light(
            "a reflection probe in an environment at twice its strength",
            json!({"sky": sky(&environment(2.0)), "probe": probe}),
        ),
        Light {
            name: "a probe grid",
            items: json!({}),
            grid: Some([EVEN, 0.5 * EVEN]),
        },
    ]
}

fn grid([even, upward]: [f32; 2]) -> Arc<Ready> {
    let mut cell = [0.0f32; CELL];
    for c in 0..3 {
        cell[c * 4] = even;
        cell[c * 4 + 1] = upward;
    }
    cell[12..18].fill(1e9);
    cell[18] = 1.0;
    Arc::new(Ready {
        id: "grid".into(),
        sha: "a".repeat(64),
        grid: Grid {
            cells: [2, 2, 2],
            lo: [-50.0; 3],
            hi: [50.0; 3],
        },
        bias: 0.0,
        cells: cell.repeat(8),
    })
}

fn scene(size: [usize; 2], view_width: f64, more: &[&Value]) -> Value {
    let mut items: Map<String, Value> = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 20], "target": [0, 0, 0],
            "view_width": view_width, "near": 0.05, "far": 100}},
        "sky": sky(&json!({})),
    })
    .as_object()
    .expect("items")
    .clone();
    for part in more {
        items.extend(part.as_object().expect("items").clone());
    }
    for (k, (id, item)) in items.iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": size, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items, "channels": {},
    })
}

fn balls(materials: &[&Value]) -> (Value, [usize; 2]) {
    let down = materials.len().div_ceil(ACROSS);
    let mut items = json!({});
    for (k, material) in materials.iter().enumerate() {
        let at = |k: usize, of: usize| k as f64 + 0.5 - of as f64 / 2.0;
        let pos = [at(k % ACROSS, ACROSS), -at(k / ACROSS, down), 0.0];
        items[format!("material{k}")] = (*material).clone();
        items[format!("ball{k}")] = json!({"kind": "ball@1", "params": {"radius": RADIUS, "segments": 64},
            "at": {"pos": pos}, "material": format!("material{k}")});
    }
    (items, [ACROSS * PIXELS, down * PIXELS])
}

fn frame(device: &Device, doc: &Value, lit_by: Option<[f32; 2]>) -> Vec<u8> {
    frame_after(0, device, doc, lit_by)
}

fn frame_after(earlier: usize, device: &Device, doc: &Value, lit_by: Option<[f32; 2]>) -> Vec<u8> {
    let look = json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": "none"});
    let look = Look3::read(&look).expect("the look");
    let size = [0, 1].map(|k| doc["size"][k].as_u64().expect("the size") as u32);
    let mut labels = Labels::new();
    let mut frames = Frames::new(doc, &look, &mut labels).expect("the document");
    frames
        .at(0, size, &Default::default(), &mut labels)
        .expect("the scene");
    let mut scene = frames.scene().clone();
    scene.grids = lit_by.map(|even| (grid(even), 1.0)).into_iter().collect();
    let mut renderer = Renderer::new(device, Planted::default());
    let mut draw = || draw_offscreen(device, &mut renderer, &scene, &look, None).expect("a frame");
    for _ in 0..earlier {
        draw();
    }
    draw()
}

fn sheet(device: &Device, materials: &[&Value], light: &Light) -> Vec<u8> {
    let (balls, size) = balls(materials);
    let doc = scene(size, ACROSS as f64, &[&light.items, &balls]);
    frame(device, &doc, light.grid)
}

fn cell(sheet: &[u8], k: usize) -> impl Iterator<Item = [u8; 3]> + '_ {
    let (left, top) = (k % ACROSS * PIXELS, k / ACROSS * PIXELS);
    (0..PIXELS * PIXELS).map(move |i| {
        let at = ((top + i / PIXELS) * ACROSS * PIXELS + left + i % PIXELS) * 4;
        [sheet[at + 2], sheet[at + 1], sheet[at]]
    })
}

fn unlike(light: &str, names: &[String], [a, b]: [&[u8]; 2]) -> Vec<String> {
    let apart = |(x, y): &([u8; 3], [u8; 3])| (0..3).map(|c| x[c].abs_diff(y[c])).max();
    let centered_on_the_ball = |i: usize| {
        let [x, y] = [i % PIXELS, i / PIXELS].map(|p| p as f64 + 0.5 - PIXELS as f64 / 2.0);
        x.hypot(y) < RADIUS * PIXELS as f64
    };
    names
        .iter()
        .enumerate()
        .filter_map(|(k, name)| {
            let (_, (x, y)) = (cell(a, k).zip(cell(b, k)).enumerate())
                .filter(|(i, _)| centered_on_the_ball(*i))
                .max_by_key(|(_, pair)| apart(pair))
                .expect("pixels");
            (apart(&(x, y)) > Some(WITHIN))
                .then(|| format!("under {light}, {name}: {x:?} and {y:?}"))
        })
        .collect()
}

fn pairs() -> Vec<Pair> {
    let nothing = json!({});
    let parts = [
        (
            "a plastic",
            json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 0.3, "coat_roughness": 0.2}),
        ),
        (
            "a plastic at specular level 1",
            json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 0.3, "coat_roughness": 0.2, "specular_level": 1}),
        ),
        (
            "a metal",
            json!({"base_color": [0.8, 0.5, 0.2, 1], "metallic": 1, "roughness": 0.5, "coat_roughness": 0.2}),
        ),
        (
            "a coated plastic",
            json!({"base_color": [0.5, 0.2, 0.1, 1], "roughness": 0.6, "coat": 1, "coat_roughness": 0.2}),
        ),
    ];
    let barely = [
        (
            "a sheen",
            json!({"sheen": {"weight": BARELY, "color": [1, 1, 1]}}),
        ),
        ("a stretch", json!({"anisotropy": {"strength": BARELY}})),
        (
            "thin translucency",
            json!({"translucency": {"kind": "thin", "amount": BARELY, "color": [1, 1, 1]}}),
        ),
        (
            "a wrap",
            json!({"translucency": {"kind": "wrap", "amount": BARELY}}),
        ),
        ("a film", json!({"iridescence": {"weight": BARELY}})),
        ("a rough diffuse", json!({"diffuse_roughness": BARELY})),
        ("retroreflection", json!({"retroreflection": BARELY})),
        ("flakes", json!({"flakes": {"weight": BARELY}})),
        (
            "a tinted reflection",
            json!({"specular_color": [1, 1, 1.0 - BARELY]}),
        ),
    ];
    let mut all = Vec::new();
    for (part, params) in &parts {
        all.extend(barely.iter().map(|(lobe, more)| Pair {
            name: format!("{part} with {lobe} all but off, and without"),
            layered: of(params, more),
            plain: of(params, &nothing),
        }));
    }
    let matte = |color: Value| json!({"base_color": color, "roughness": 1, "specular_level": 0});
    let gold = |roughness: f64| {
        of(
            &json!({"base_color": [0.8, 0.5, 0.2, 1], "metallic": 1, "roughness": roughness}),
            &nothing,
        )
    };
    let strands = json!({"base_color": [0, 0, 0, 1], "hair": {}});
    let same = |name: &str, layered: Value, plain: Value| Pair {
        name: name.into(),
        layered,
        plain,
    };
    all.extend([
        same(
            "a wrap of no width, and none",
            of(&matte(json!([0.5, 0.25, 0.1, 1])), &json!({"translucency": {"kind": "wrap", "amount": 1, "wrap": 0}})),
            of(&matte(json!([0.5, 0.25, 0.1, 1])), &nothing),
        ),
        same(
            "a white part under a colored wrap of no width, and a part of that color",
            of(&matte(json!([1, 1, 1, 1])), &json!({"translucency": {"kind": "wrap", "amount": 1, "wrap": 0, "color": [0.8, 0.4, 0.2]}})),
            of(&matte(json!([0.8, 0.4, 0.2, 1])), &nothing),
        ),
        same(
            "untilted flakes over the whole part, and a metal of their color",
            of(
                &json!({"base_color": [0, 0, 0, 1], "coat_roughness": WIDER_THAN_A_PIXEL, "flakes": {"weight": 1, "tilt": 0, "color": [0.8, 0.5, 0.2]}}),
                &nothing,
            ),
            gold(WIDER_THAN_A_PIXEL),
        ),
        same(
            "a conductor slab, and a metal of its color",
            json!({"kind": "material.slabs@1", "params": {"slabs": [{"kind": "conductor", "roughness": 0.5, "color": [0.8, 0.5, 0.2]}]}}),
            gold(0.5),
        ),
        same(
            "hair with a coat, and without",
            of(&strands, &json!({"coat": 1})),
            of(&strands, &nothing),
        ),
    ]);
    all
}

fn gpu() -> Arc<Gpu> {
    Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU")
}

fn tracing_gpu() -> Arc<Gpu> {
    let verdicts = Verdicts {
        hardware: true,
        emulated: false,
    };
    let startup = Startup {
        verdicts,
        ..Default::default()
    };
    let gpu = Gpu::start(Backend::Gpu, &startup)
        .map_err(|r| r.reason)
        .expect("this test runs on the machine's GPU");
    assert!(
        rays::allowed(&gpu.device()),
        "BLOCKED: this GPU has no hardware rays, so no reflection is traced"
    );
    gpu
}

#[test]
fn every_light_draws_a_lobe_that_changes_nothing_as_the_part_without_it() {
    let gpu = gpu();
    let device = gpu.device();
    let pairs = pairs();
    let names: Vec<String> = pairs.iter().map(|p| p.name.clone()).collect();
    let layered: Vec<&Value> = pairs.iter().map(|p| &p.layered).collect();
    let plain: Vec<&Value> = pairs.iter().map(|p| &p.plain).collect();
    let mut wrong = Vec::new();
    for light in lights() {
        let [a, b] = [&layered, &plain].map(|materials| sheet(&device, materials, &light));
        let brightest = (0..names.len()).flat_map(|k| cell(&b, k)).flatten().max();
        assert!(brightest > Some(60), "{} lights nothing", light.name);
        wrong.extend(unlike(light.name, &names, [&a, &b]));
    }
    assert!(
        wrong.is_empty(),
        "{} differ:\n{}",
        wrong.len(),
        wrong.join("\n")
    );
}

#[test]
fn an_even_probe_grid_lights_a_part_as_an_even_sky_does() {
    let matte = json!({"base_color": [0.8, 0.5, 0.2, 1], "roughness": 1, "specular_level": 0});
    let lobes = [
        ("nothing more", json!({})),
        (
            "a sheen",
            json!({"sheen": {"weight": 1, "color": [1, 1, 1], "roughness": 0.5}}),
        ),
        ("a rough diffuse", json!({"diffuse_roughness": 1})),
        (
            "thin translucency",
            json!({"translucency": {"kind": "thin", "amount": 0.5, "color": [0.9, 0.3, 0.1]}}),
        ),
        (
            "a wrap",
            json!({"translucency": {"kind": "wrap", "amount": 0.5, "color": [0.9, 0.3, 0.1]}}),
        ),
        ("hair", json!({"hair": {}, "base_color": [0, 0, 0, 1]})),
    ];
    let names = lobes
        .each_ref()
        .map(|(lobe, _)| format!("a part with {lobe}"));
    let materials = lobes.each_ref().map(|(_, more)| of(&matte, more));
    let gpu = gpu();
    let device = gpu.device();
    let even = json!({"sky": sky(&json!({"ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}))});
    let lit = |items: Value, grid| {
        let name = "an even light";
        sheet(&device, &materials.each_ref(), &Light { name, items, grid })
    };
    let [by_sky, by_grid] = [lit(even, None), lit(json!({}), Some([EVEN, 0.0]))];
    let wrong = unlike("an even sky and an even grid", &names, [&by_sky, &by_grid]);
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_coat_and_flakes_keep_their_share_of_a_probe_grids_light() {
    let matte = |c: f64, more: &Value| {
        of(
            &json!({"base_color": [c, c, c, 1], "roughness": 1, "specular_level": 0}),
            more,
        )
    };
    let nothing = json!({});
    let parts = [
        matte(0.8, &json!({"coat": 1, "coat_roughness": 0.2})),
        matte(0.8 * 0.96, &nothing),
        matte(0.8, &json!({"flakes": {"weight": 0.5, "color": [0, 0, 0]}})),
        matte(0.8 * 0.5, &nothing),
    ];
    let grid = Light {
        name: "a probe grid",
        items: json!({}),
        grid: Some([EVEN, 0.0]),
    };
    let sheet = sheet(&gpu().device(), &parts.each_ref(), &grid);
    let [coated, below, flaked, half] = [0, 1, 2, 3].map(|k| {
        cell(&sheet, k)
            .nth(PIXELS * PIXELS / 2 + PIXELS / 2)
            .expect("a pixel")[0]
    });
    assert!(
        coated.abs_diff(below) <= WITHIN && below > 100,
        "facing the camera a coat passes 0.96 of the light below it: {coated} beside {below}"
    );
    assert!(
        flaked.abs_diff(half) <= WITHIN && half > 100,
        "flakes over half of a part leave half of its light: {flaked} beside {half}"
    );
}

#[test]
fn no_outline_flashes_on_the_side_away_from_a_sun_behind_the_part() {
    let gpu = gpu();
    let device = gpu.device();
    let size = 256;
    let ball = |level: f64, sun: &Value| {
        let part = of(
            &json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 0.5, "specular_level": level}),
            &json!({}),
        );
        let items = json!({
            "part": part,
            "ball": {"kind": "ball@1", "params": {"radius": 1, "segments": 16}, "material": "part"},
        });
        frame(&device, &scene([size, size], 2.2, &[&items, sun]), None)
    };
    let mut flashes = Vec::new();
    for turn in 0..8 {
        let around = f64::from(turn) * PI / 4.0;
        for lean in [0.5, 1.0, 2.0, 4.0] {
            let sun = json!({"sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "shadow": false},
                "at": {"rot": [180.0 + lean * around.sin(), lean * around.cos(), 0]}}});
            let [shiny, matte] = [0.5, 0.0].map(|level| ball(level, &sun));
            let from_center =
                |i: usize| [i % size, i / size].map(|p| p as f64 + 0.5 - size as f64 / 2.0);
            let toward = (0..size * size).fold([0.0; 2], |sum, i| {
                let [x, y] = from_center(i);
                let lit = f64::from(shiny[i * 4 + 1]);
                [sum[0] + x * lit, sum[1] + y * lit]
            });
            let away = |i: &usize| {
                let [x, y] = from_center(*i);
                x * toward[0] + y * toward[1] < -0.5 * x.hypot(y) * toward[0].hypot(toward[1])
            };
            let more = |i: usize| shiny[i * 4 + 1].saturating_sub(matte[i * 4 + 1]);
            let most = (0..size * size).filter(away).map(more).max();
            if most > Some(WITHIN) {
                flashes.push(format!(
                    "under a sun {lean} degrees off straight behind, turned {turn}/8, a shiny part shows up to {} levels more than a matte one on its far side",
                    most.unwrap_or(0)
                ));
            }
        }
    }
    assert!(flashes.is_empty(), "{}", flashes.join("\n"));
}

#[test]
fn a_lamp_behind_a_part_lights_the_outline_pixels_that_lean_away_from_the_eye() {
    let gpu = gpu();
    let device = gpu.device();
    let mut wrong = Vec::new();
    for (view, eye, perspective) in [
        ("straight along an axis", [0.0, 0.0, 8.0], false),
        ("from one side and above", [4.4, 3.2, 5.8], false),
        ("in perspective", [4.4, 3.2, 5.8], true),
    ] {
        let [x, y, z] = eye.map(|c: f64| c / eye.iter().map(|c| c * c).sum::<f64>().sqrt());
        let toward_the_eye = json!([y.asin().to_degrees(), (-x).atan2(-z).to_degrees(), 0]);
        let from_the_eye = json!([-y.asin().to_degrees(), x.atan2(z).to_degrees(), 0]);
        let camera = if perspective {
            json!({"cam": {"kind": "camera@1", "params": {"position": eye, "target": [0, 0, 0], "fov": 20, "near": 0.05}}})
        } else {
            viewed_from(eye, [0.0, 0.0, 0.0], 2.2)
        };
        let drawn = |params: Value, around: Value| -> Vec<u8> {
            let items = json!({
                "part": of(&params, &json!({})),
                "ball": {"kind": "ball@1", "params": {"radius": 1, "segments": 16}, "at": {"rot": [20, 35, 10]}, "material": "part"},
            });
            let doc = scene([512, 512], 2.2, &[&items, &around, &camera]);
            let shown = frame(&device, &doc, None);
            shown.iter().skip(1).step_by(4).copied().collect()
        };
        let blinding = if perspective {
            json!({"kind": "light.point@1", "params": {"power": 1e8, "range": 1000}, "at": {"pos": eye}})
        } else {
            json!({"kind": "light.sun@1", "params": {"illuminance": 1e5, "shadow": false}, "at": {"rot": from_the_eye}})
        };
        let black_where_it_leans = drawn(
            json!({"base_color": [1, 1, 1, 1], "roughness": 1, "specular_level": 0}),
            json!({"light": blinding, "sky": sky(&json!({"top": [1, 1, 1, 1], "low": [1, 1, 1, 1]}))}),
        );
        let lit = drawn(
            json!({"base_color": [1, 1, 1, 1], "metallic": 1, "roughness": 0.1}),
            json!({"lamp": {"kind": "light.area@1", "at": {"pos": [-4.0 * x, -4.0 * y, -4.0 * z], "rot": toward_the_eye},
                "params": {"shape": "rect", "size": [4, 4], "power": PI * 16.0, "range": 1000}}}),
        );
        let outline: Vec<u8> = (lit.iter().zip(&black_where_it_leans))
            .filter(|(_, seen)| **seen <= WITHIN)
            .map(|(green, _)| *green)
            .collect();
        let dark = outline.iter().filter(|green| **green < 60).count();
        println!("{view}: {dark} of {} are dark", outline.len());
        if outline.len() < 100 || dark * 50 > outline.len() {
            wrong.push(format!(
                "seen {view}, {dark} of the {} pixels that lean away from the eye are dark",
                outline.len()
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_velvet_part_shows_no_bright_line_where_a_lamp_sets() {
    let gpu = gpu();
    let device = gpu.device();
    let size = 1024;
    let velvet = of(
        &json!({"base_color": [0, 0, 0, 1], "roughness": 1, "specular_level": 0}),
        &json!({"sheen": {"weight": 1, "color": [1, 1, 1], "roughness": 0.5}}),
    );
    let lamps = [
        ("a panel", [3.0, 1.2], [-2.0, 2.6, 2.4], -41, 14.4),
        ("a strip light", [2.0, 0.01], [0.0, 1.6, 0.9], -70, 4.0),
    ];
    let mut wrong = Vec::new();
    for (name, wide, at, turn, power) in lamps {
        let items = json!({
            "velvet": velvet,
            "ball": {"kind": "ball@1", "params": {"radius": 1, "segments": 192}, "material": "velvet"},
            "lamp": {"kind": "light.area@1", "params": {"shape": "rect", "size": wide, "power": PI * power, "range": 1000},
                "at": {"pos": at, "rot": [turn, 0, 0]}},
        });
        let drawn = frame(&device, &scene([size, size], 2.2, &[&items]), None);
        let green = |x: usize, y: usize| drawn[(y * size + x) * 4 + 1];
        let on_the_ball = |k: usize| k as f64 + 0.5 - size as f64 / 2.0;
        let mut on_a_line = 0;
        for (x, y) in (0..size * size).map(|i| (i % size, i / size)) {
            if on_the_ball(x).hypot(on_the_ball(y)) > 0.43 * size as f64 {
                continue;
            }
            let beside = green(x - 3, y).max(green(x + 3, y));
            let above = green(x, y - 3).max(green(x, y + 3));
            on_a_line += usize::from(green(x, y) > beside.min(above).saturating_add(3));
        }
        let brightest = drawn.iter().skip(1).step_by(4).max();
        if on_a_line > 0 || brightest <= Some(&100) {
            wrong.push(format!(
                "under {name} {on_a_line} pixels of a velvet ball stand out from what lies on both sides of them"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_velvet_part_facing_the_eye_keeps_its_sheen_in_every_pixel() {
    let gpu = gpu();
    let velvet = of(
        &json!({"base_color": [0, 0, 0, 1], "roughness": 1, "specular_level": 0}),
        &json!({"sheen": {"weight": 1, "color": [1, 1, 1], "roughness": 1}}),
    );
    let items = json!({
        "velvet": velvet,
        "ball": {"kind": "ball@1", "params": {"radius": 1, "segments": 64}, "material": "velvet"},
        "sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "shadow": false}, "at": {"rot": [-60, 0, 0]}},
    });
    let camera = viewed_from([4.4, 3.2, 5.8], [0.0, 0.0, 0.0], 0.001);
    let doc = scene([256, 256], 0.001, &[&items, &camera]);
    let drawn = frame(&gpu.device(), &doc, None);
    let greens = || drawn.iter().skip(1).step_by(4).copied();
    let [least, most] = [greens().min(), greens().max()].map(|g| g.unwrap_or(0));
    let lost = greens().filter(|g| g.abs_diff(most) > WITHIN).count();
    assert!(
        most > 60 && lost == 0,
        "over a millimetre that faces the eye the sheen reads {least} to {most}, and {lost} pixels lose it"
    );
}

#[test]
fn a_lamp_lights_a_sheen_hair_and_a_rough_diffuse_as_the_small_lamps_that_fill_it_do() {
    let gpu = gpu();
    let device = gpu.device();
    let size = 128;
    let lamps = |cuts: usize| {
        let mut items = json!({});
        let side = 2.0 / cuts as f64;
        let turn: f64 = -34.0;
        let (sin, cos) = turn.to_radians().sin_cos();
        for k in 0..cuts * cuts {
            let [across, up] = [k % cuts, k / cuts].map(|i| (i as f64 + 0.5) * side - 1.0);
            items[format!("lamp{k}")] = json!({"kind": "light.area@1", "at": {"pos": [across, 1.0 + up * cos, 1.5 + up * sin], "rot": [turn, 0, 0]},
                "params": {"shape": "rect", "size": [side, side], "power": PI * side * side, "range": 1000}});
        }
        items
    };
    let black = |more: Value| {
        of(
            &json!({"base_color": [0, 0, 0, 1], "roughness": 1, "specular_level": 0}),
            &more,
        )
    };
    let sheen = |roughness: f64| {
        black(json!({"sheen": {"weight": 1, "color": [1, 1, 1], "roughness": roughness}}))
    };
    let hair = |roughness: f64| black(json!({"hair": {"melanin": 0, "roughness": roughness}}));
    let plaster = of(
        &json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0}),
        &json!({"diffuse_roughness": 1}),
    );
    let slab = json!({"kind": "material.slabs@1", "params": {"slabs": [{"kind": "base", "color": [0.8, 0.8, 0.8], "roughness": 1}]}});
    let mut wrong = Vec::new();
    for (name, part, within) in [
        ("a sheen", sheen(0.5), SHEEN_ALIKE),
        ("a rough sheen", sheen(1.0), SHEEN_ALIKE),
        ("smooth hair", hair(0.1), HAIR_ALIKE),
        ("hair", hair(0.3), HAIR_ALIKE),
        ("a rough diffuse", plaster, PLASTER_ALIKE),
        ("a slab's rough base", slab, PLASTER_ALIKE),
    ] {
        let items = json!({
            "part": part,
            "ball": {"kind": "ball@1", "params": {"radius": 1, "segments": 64}, "material": "part"},
        });
        let [one, many] = [1, 5].map(|cuts| {
            let doc = scene([size, size], 2.2, &[&items, &lamps(cuts)]);
            let shown = frame(&device, &doc, None);
            let block = |k: usize| {
                let at = |i: usize| ((k / 16 * 8 + i / 8) * size + k % 16 * 8 + i % 8) * 4 + 1;
                (0..64).map(|i| f64::from(shown[at(i)])).sum::<f64>() / 64.0
            };
            (0..256).map(block).collect::<Vec<f64>>()
        });
        let brightest = many.iter().copied().fold(0.0, f64::max);
        let apart = (one.iter().zip(&many))
            .map(|(a, b)| (a - b).abs())
            .fold(0.0, f64::max);
        println!("{name}: {apart:.1} of {brightest:.1} levels apart");
        if brightest < 60.0 || apart > within * brightest {
            wrong.push(format!(
                "{name} is up to {apart:.1} levels apart where the small lamps' brightest is {brightest:.1}"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

fn viewed_from(position: [f64; 3], target: [f64; 3], view_width: f64) -> Value {
    json!({"cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": position, "target": target,
        "view_width": view_width, "near": 0.05, "far": 100}}})
}

fn with_rays(mut doc: Value, effects: &[&str], rays: &str) -> Value {
    doc["light_policy"] = json!({"rays": rays, "effects": effects});
    doc
}

fn in_a_white_room() -> Value {
    json!({"sky": sky(&json!({"top": [1, 1, 1, 1], "low": [1, 1, 1, 1], "environment": {"from": "sky", "intensity": 1}}))})
}

#[test]
fn a_mirror_shows_a_coated_part_as_bright_as_it_is() {
    let gpu = tracing_gpu();
    let device = gpu.device();
    let items = json!({
        "coated": of(&json!({"base_color": [0.18, 0.18, 0.18, 1], "roughness": 1, "specular_level": 0}),
            &json!({"coat": 1, "coat_roughness": 0.2})),
        "polished": of(&json!({"base_color": [1, 1, 1, 1], "metallic": 1, "roughness": 0}), &json!({})),
        "mirror": {"kind": "mark.box@1", "params": {"size": [3, 3, 0.01]}, "at": {"rot": [0, 45, 0]}, "material": "polished"},
        "plate": {"kind": "mark.box@1", "params": {"size": [0.01, 3, 3]}, "at": {"pos": [3, 0, 0]}, "material": "coated"},
    });
    let straight = viewed_from([2.0, 0.0, 0.0], [3.0, 0.0, 0.0], 1.0);
    let in_the_mirror = viewed_from([0.0, 0.0, 10.0], [0.0, 0.0, 0.0], 1.0);
    let [seen, mirrored] = [straight, in_the_mirror].map(|camera| {
        let doc = scene([32, 32], 1.0, &[&in_a_white_room(), &items, &camera]);
        frame(&device, &with_rays(doc, &["reflections"], "auto"), None)[(16 * 32 + 16) * 4]
    });
    assert!(
        seen.abs_diff(mirrored) <= WITHIN && seen > 60,
        "the coated plate reads {seen}, and {mirrored} in a mirror"
    );
}

#[test]
fn a_coat_mirrors_what_was_traced_for_its_own_roughness_only() {
    let gpu = tracing_gpu();
    let device = gpu.device();
    let coated = |rough: f64| {
        of(
            &json!({"base_color": [0, 0, 0, 1], "roughness": 0.5, "specular_level": 0}),
            &json!({"coat": 1, "coat_roughness": rough}),
        )
    };
    let plate = |material: &str, x: f64| {
        json!({"kind": "mark.box@1", "params": {"size": [1, 0.01, 1]},
        "at": {"pos": [x, 0, 0]}, "material": material})
    };
    let items = json!({
        "smoother": coated(0.05),
        "alike": coated(0.5),
        "red": of(&json!({"base_color": [1, 0, 0, 1], "unlit": true}), &json!({})),
        "left": plate("smoother", -0.5),
        "right": plate("alike", 0.5),
        "wall": {"kind": "mark.box@1", "params": {"size": [6, 6, 0.01]}, "at": {"pos": [0, 3, -1.5]}, "material": "red"},
    });
    let camera = viewed_from([0.0, 5.0, 8.66], [0.0, 0.0, 0.0], 2.0);
    let doc = scene([64, 32], 2.0, &[&in_a_white_room(), &items, &camera]);
    let [plain, traced] = ["off", "auto"].map(|rays| {
        let drawn = frame(
            &device,
            &with_rays(doc.clone(), &["reflections"], rays),
            None,
        );
        [16, 48].map(|middle| {
            let over = (12..20).flat_map(|y| (middle - 12..middle + 12).map(move |x| [x, y]));
            let greens = over.map(|[x, y]| f64::from(drawn[(y * 64 + x) * 4 + 1]));
            greens.sum::<f64>() / f64::from(8 * 24)
        })
    });
    assert!(
        (plain[0] - traced[0]).abs() <= f64::from(WITHIN) && plain[0] > 40.0,
        "a coat smoother than its base mirrors the room it mirrors without rays: green {:.1} and {:.1}",
        plain[0],
        traced[0]
    );
    assert!(
        traced[1] < plain[1] / 2.0,
        "a coat as rough as its base mirrors the red wall its rays met: green {:.1} and {:.1}",
        plain[1],
        traced[1]
    );
}

#[test]
fn a_floor_with_parts_on_it_takes_no_traced_shadow_from_itself() {
    let gpu = tracing_gpu();
    let device = gpu.device();
    let light = json!({
        "sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "shadow": true}, "at": {"rot": [-60, 0, 0]}},
    });
    let views = [
        (
            "orthographic",
            viewed_from([0.0, 5.0, 8.66], [0.0, 0.0, 0.0], 4.0),
        ),
        (
            "perspective",
            json!({"cam": {"kind": "camera@1", "params": {"position": [0, 5, 8.66], "target": [0, 0, 0], "fov": 22, "near": 0.05}}}),
        ),
        (
            "level",
            json!({"cam": {"kind": "camera@1", "params": {"position": [0, 1.6, 10], "target": [0, 1.6, 0], "fov": 60, "near": 0.05}}}),
        ),
    ];
    let on_a_floor = |floor: &str, parts: usize, camera: &Value| {
        let mut items = json!({
            "grey": of(&json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 0.5}), &json!({})),
        });
        for k in 0..parts {
            items[format!("part{k:02}")] = json!({"kind": "ball@1", "params": {"radius": 0.4 - 0.005 * k as f64}, "at": {"pos": [0, 0.4, 0]}, "material": "grey"});
        }
        items[floor] = json!({"kind": "mark.box@1", "params": {"size": [8, 0.2, 8]}, "at": {"pos": [0, -0.1, 0]}, "material": "grey"});
        let doc = scene(
            [320, 160],
            4.0,
            &[&in_a_white_room(), &light, &items, camera],
        );
        let drawn = frame(
            &device,
            &with_rays(doc, &["shadows", "ao", "reflections"], "auto"),
            None,
        );
        let greens = drawn.iter().skip(1).step_by(4).map(|g| f64::from(*g));
        greens.sum::<f64>() / f64::from(320 * 160)
    };
    let mut wrong = Vec::new();
    for (view, camera) in &views {
        for parts in [1, 40] {
            let [before, after] =
                ["a-floor", "the-floor"].map(|floor| on_a_floor(floor, parts, camera));
            if (before - after).abs() >= 1.0 || before <= 100.0 {
                wrong.push(format!(
                    "in a {view} view a floor under {parts} parts reads {before:.1} where its ID comes before theirs, and {after:.1} after them"
                ));
            }
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_lone_floor_takes_no_traced_shadow_from_itself_however_wide_the_view() {
    let gpu = tracing_gpu();
    let device = gpu.device();
    let mut wrong = Vec::new();
    for (width, far, up, specks) in [
        (4.0, 100.0, 45f64, 1000),
        (250.0, 2500.0, 4.0, 0),
        (1000.0, 5000.0, 45.0, 0),
        (4000.0, 50_000.0, 45.0, 40),
    ] {
        let (rise, away) = up.to_radians().sin_cos();
        let mut items = json!({
            "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0.5 * far * rise, 0.5 * far * away], "target": [0, 0, 0],
                "view_width": width, "near": 0.05, "far": far}},
            "grey": of(&json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 0.5}), &json!({})),
            "the-floor": {"kind": "mark.box@1", "params": {"size": [4.0 * width, 0.1 * width, 4.0 * width]}, "at": {"pos": [0, -0.05 * width, 0]}, "material": "grey"},
        });
        for k in 0..specks {
            items[format!("speck{k:03}")] = json!({"kind": "mark.box@1", "params": {"size": [0.001 * width, 0.001 * width, 0.001 * width]},
                "at": {"pos": [1.9 * width, 0.0005 * width, -1.9 * width]}, "material": "grey"});
        }
        let [plain, traced] = ["off", "auto"].map(|rays| {
            let sun = json!({"sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "shadow": rays == "auto"}, "at": {"rot": [-15, 25, 0]}}});
            let doc = scene([320, 160], width, &[&in_a_white_room(), &sun, &items]);
            frame(&device, &with_rays(doc, &["shadows", "ao", "reflections"], rays), None)
        });
        let greens = || plain.iter().zip(&traced).skip(1).step_by(4);
        let off = greens()
            .filter(|(lit, drawn)| lit.abs_diff(**drawn) > 1)
            .count();
        let darkest = greens().map(|(_, drawn)| drawn).min();
        if off > 0 || plain[1] < 100 {
            wrong.push(format!(
                "in a view {width} m wide from {up} degrees up, with {specks} parts pushing the floor back, {off} of 51200 pixels are off, and the darkest reads {} where {} is right",
                darkest.expect("a pixel"),
                plain[1]
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_floor_under_flaked_glass_is_as_bright_in_a_traced_shadow_as_in_a_mapped_one() {
    let gpu = tracing_gpu();
    let device = gpu.device();
    let under = |weight: f64, rays: &str| {
        let items = json!({
            "chalk": of(&json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 1, "specular_level": 0}), &json!({})),
            "glass": of(&json!({"base_color": [1, 1, 1, 1], "transmission": 1, "roughness": 0, "double_sided": true, "shadow": "colored"}),
                &json!({"flakes": {"weight": weight, "color": [0, 0, 0]}})),
            "sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "shadow": true}, "at": {"rot": [0, 0, 0]}},
            "floor": {"kind": "mark.box@1", "params": {"size": [9, 9, 0.1]}, "at": {"pos": [0, 0, -0.05]}, "material": "chalk"},
            "pane": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.02]}, "at": {"pos": [0, 0, 1]}, "material": "glass"},
        });
        let below = viewed_from([0.0, 0.0, 0.5], [0.0; 3], 0.1);
        let doc = scene([32, 32], 0.1, &[&items, &below]);
        frame(&device, &with_rays(doc, &["shadows"], rays), None)[(16 * 32 + 16) * 4]
    };
    let [mapped, traced] = ["off", "auto"].map(|rays| [0.0, 0.5, 1.0].map(|w| under(w, rays)));
    assert!(
        mapped[0] > mapped[1] + 20 && mapped[1] > mapped[2] + 20,
        "the more flakes, the less light: {mapped:?}"
    );
    assert!(
        mapped.iter().zip(traced).all(|(m, t)| m.abs_diff(t) <= 2),
        "glass whose flakes cover none, half and all of it leaves the floor at {traced:?} in traced shadows, {mapped:?} in mapped ones"
    );
}

#[test]
fn a_card_that_another_hides_on_its_spot_lights_no_floor_and_shows_in_no_mirror() {
    let gpu = tracing_gpu();
    let device = gpu.device();
    let drawn = |floor: &str, effect: &str, hidden: bool| {
        let card = |paint: &str| {
            json!({"kind": "mark.box@1", "params": {"size": [2, 1, 0.02]},
                "at": {"pos": [0, 0.5, 0], "rot": [20, 0, 0]}, "material": paint})
        };
        let mut items = json!({
            "chalk": of(&json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0}), &json!({})),
            "polished": of(&json!({"base_color": [1, 1, 1, 1], "metallic": 1, "roughness": 0}), &json!({})),
            "red": of(&json!({"base_color": [1, 0, 0, 1], "unlit": true}), &json!({})),
            "blue": of(&json!({"base_color": [0, 0, 1, 1], "unlit": true}), &json!({})),
            "floor": {"kind": "mark.box@1", "params": {"size": [6, 0.2, 6]}, "at": {"pos": [0, -0.1, 0]}, "material": floor},
            "front": card("red"),
        });
        if hidden {
            items["later"] = card("blue");
        }
        let camera = viewed_from([0.0, 5.0, 8.66], [0.0, 0.0, 1.0], 2.0);
        let doc = scene([64, 64], 2.0, &[&items, &camera]);
        frame(&device, &with_rays(doc, &[effect], "auto"), None)
    };
    let mut wrong = Vec::new();
    for (floor, effect) in [("chalk", "gi"), ("polished", "reflections")] {
        let [alone, hiding] = [false, true].map(|hidden| {
            let picture = drawn(floor, effect, hidden);
            let before_the_card = picture[32 * 64 * 4..].as_chunks::<4>().0.iter();
            before_the_card.fold([0, 0], |[red, blue], p| {
                [red + u32::from(p[2]), blue + u32::from(p[0])]
            })
        });
        let [red, blue] = [0, 1].map(|c| hiding[c].abs_diff(alone[c]));
        if alone[0] < 10_000 || (red + blue) * 100 > alone[0] {
            wrong.push(format!(
                "a {floor} floor before a red card sends back red and blue {alone:?}, and {hiding:?} once a blue card lies on the red one's spot"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_crowd_of_touching_parts_leaves_a_thin_one_its_traced_shadow() {
    let gpu = tracing_gpu();
    let device = gpu.device();
    let in_shadow = |parts: usize| {
        let mut items = json!({
            "grey": of(&json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 1, "specular_level": 0}), &json!({})),
            "sun": {"kind": "light.sun@1", "params": {"illuminance": 2.0 * PI, "shadow": true}, "at": {"rot": [-30, -90, 0]}},
            "a-floor": {"kind": "mark.box@1", "params": {"size": [2, 0.2, 2]}, "at": {"pos": [0, -0.1, 0]}, "material": "grey"},
            "b-coaster": {"kind": "mark.box@1", "params": {"size": [0.1, 0.01, 0.1]}, "at": {"pos": [0.2, 0.005, 0]}, "material": "grey"},
        });
        for k in 0..parts {
            items[format!("part{k:02}")] = json!({"kind": "ball@1", "params": {"radius": 0.05 - 0.0005 * k as f64}, "at": {"pos": [-0.3, 0.05, 0]}, "material": "grey"});
        }
        let mut camera = viewed_from([0.0, 20.0, 0.2], [0.0, 0.0, 0.0], 1.0);
        camera["cam"]["params"]["far"] = json!(1000);
        let doc = scene([640, 320], 1.0, &[&items, &camera]);
        let drawn = frame_after(1, &device, &with_rays(doc, &["shadows"], "auto"), None);
        (0..640 * 320)
            .filter(|i| i % 640 > 320 && drawn[i * 4 + 1] < 30)
            .count()
    };
    let [alone, crowded] = [1, 60].map(in_shadow);
    println!("a 1 cm coaster shades {alone} pixels beside one part and {crowded} beside 60");
    assert!(
        alone > 500 && crowded * 10 > alone * 9,
        "a 1 cm coaster shades {alone} pixels beside one part and {crowded} beside 60 that touch"
    );
}
