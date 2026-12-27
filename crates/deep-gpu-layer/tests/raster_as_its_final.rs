#![cfg(target_os = "macos")]

use std::f64::consts::PI;
use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

const SIZE: usize = 64;
const LARGE: usize = 512;
const BLOCKS: usize = 16;
const APART_IN_A_BLOCK: f64 = 0.08;
const APART_OVERALL: f64 = 0.02;
const APART_SENT_BACK: f64 = 0.04;
const ALBEDOS_APART: f64 = 0.01;
const FAR_CELLS: f64 = 0.0002;

type Frame = Vec<f64>;

fn answers<T>(
    name: &str,
    calls: impl FnOnce(&Path) -> Vec<Value>,
    read: impl Fn(&Path, &Value) -> T,
) -> Vec<T> {
    let dir = std::env::temp_dir().join(format!("deep-as-its-final-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let asked = json!({"out": dir, "calls": calls(&dir)});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(child.stdin.take().expect("stdin"), "{asked}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let replies = answer["replies"].as_array().expect("replies");
    let read = replies.iter().map(|reply| read(&dir, reply)).collect();
    let _ = std::fs::remove_dir_all(&dir);
    read
}

fn linear(dir: &Path, reply: &Value) -> Frame {
    let name = reply["frames"][0]["linear"].as_str();
    let name = name.unwrap_or_else(|| panic!("a linear frame: {reply}"));
    let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear frame");
    let values = bytes.as_chunks::<4>().0.iter();
    values.map(|b| f64::from(f32::from_le_bytes(*b))).collect()
}

fn sha_of(file: &[u8]) -> String {
    (Sha256::digest(file).iter())
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn frames(name: &str, docs: &[Value], traced: Option<f64>) -> Vec<Frame> {
    frames_from(name, &[], docs, traced)
}

fn frames_from(name: &str, files: &[&[u8]], docs: &[Value], traced: Option<f64>) -> Vec<Frame> {
    let shoot = |dir: &Path, k: usize, doc: &Value| {
        let path = dir.join(format!("doc{k}.json"));
        std::fs::write(&path, doc.to_string()).expect("the document is written");
        let mut look = deep_canvas_effects::particles::neutral_look(doc);
        look["roles"]["ground"] = json!("#000000");
        if doc["size"][0].as_u64() == Some(LARGE as u64) {
            look["samples"] = json!({"export": 1});
        }
        let mut call = json!({"call": "view3d", "class": "export", "doc": path, "look": look,
            "size": doc["size"], "fps": 30, "from": 0, "frames": 1, "capture": "every", "targets": ["linear"], "volumes": traced.is_none()});
        for file in files {
            let sha = sha_of(file);
            let kept = dir.join(&sha);
            std::fs::write(&kept, file).expect("the file is written");
            call["assets"][sha] = json!(kept);
        }
        if let Some(iou) = traced {
            call["export"] = json!({"frames": "path_traced", "path": {"samples": 512}, "match": {"iou": iou, "exposure": 100}});
        }
        call
    };
    let calls = |dir: &Path| {
        (docs.iter().enumerate())
            .map(|(k, doc)| shoot(dir, k, doc))
            .collect()
    };
    answers(name, calls, linear)
}

fn scene(items: Value) -> Value {
    scene_across(SIZE, items)
}

fn scene_across(pixels: usize, items: Value) -> Value {
    let mut all: Map<String, Value> = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
            "view_width": 1.1, "near": 0.05, "far": 100}},
        "sky": {"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
    })
    .as_object()
    .expect("items")
    .clone();
    all.extend(items.as_object().expect("items").clone());
    for (k, (id, item)) in all.iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "as-its-final", "profile": "scene", "title": "As its final",
        "description": "One part, drawn in raster and as a final.",
        "size": [pixels, pixels], "camera": "cam", "seed": 6279, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": all,
    })
}

fn ball(material: &Value) -> Value {
    json!({"surface": material, "ball": {"kind": "ball@1", "params": {"radius": 0.5, "segments": 256}, "material": "surface"}})
}

fn both(a: &Value, b: &Value) -> Value {
    let mut all = a.as_object().expect("items").clone();
    all.extend(b.as_object().expect("items").clone());
    json!(all)
}

fn material(params: Value) -> Value {
    json!({"kind": "material@1", "params": params})
}

fn lamp(shape: &str, size: f64, radiance: f64, at: [f64; 3], turned: f64) -> Value {
    let area = size * size * if shape == "disk" { PI / 4.0 } else { 1.0 };
    json!({"lamp": {"kind": "light.area@1", "params": {"shape": shape, "size": [size, size], "power": PI * area * radiance, "range": 1000},
        "at": {"pos": at, "rot": [turned, 0, 0]}}})
}

fn parts() -> Vec<(&'static str, Value)> {
    let grey = |roughness: f64| {
        material(json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": roughness}))
    };
    let steel = |roughness: f64| {
        material(json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": roughness}))
    };
    let film = json!({"weight": 1, "ior": 1.3, "thickness": 400});
    vec![
        ("a smooth plastic", grey(0.05)),
        ("a plastic", grey(0.3)),
        ("a rough plastic", grey(1.0)),
        ("a smooth metal", steel(0.05)),
        ("a metal", steel(0.3)),
        ("a rough metal", steel(1.0)),
        (
            "a smooth coat over a rough base",
            material(
                json!({"base_color": [0.5, 0.1, 0.1, 1], "roughness": 0.8, "coat": 1, "coat_roughness": 0.05}),
            ),
        ),
        (
            "a sheen",
            material(
                json!({"base_color": [0.2, 0.2, 0.2, 1], "roughness": 1, "sheen": {"weight": 1, "color": [1, 1, 1], "roughness": 0.4}}),
            ),
        ),
        (
            "a filmed plastic",
            material(
                json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 0.3, "iridescence": film}),
            ),
        ),
        (
            "a filmed metal",
            material(
                json!({"base_color": [0.8, 0.5, 0.2, 1], "metallic": 1, "roughness": 0.3, "iridescence": film}),
            ),
        ),
        (
            "a rough diffuse",
            material(
                json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 1, "diffuse_roughness": 1}),
            ),
        ),
        (
            "a stack of slabs",
            json!({"kind": "material.slabs@1", "params": {"slabs": [{"kind": "base", "color": [0.5, 0.5, 0.5]},
                {"kind": "conductor", "color": [0.8, 0.5, 0.2], "roughness": 0.3, "coverage": 0.5}, {"kind": "dielectric", "roughness": 0.2}]}}),
        ),
        (
            "a car paint",
            material(
                json!({"base_color": [0.5, 0.1, 0.1, 1], "roughness": 0.4, "coat": 1, "coat_roughness": 0.3,
                    "flakes": {"weight": 0.5, "size": FAR_CELLS, "color": [1, 1, 1]}}),
            ),
        ),
        (
            "a road sign",
            material(
                json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": 0.3, "retroreflection": 1}),
            ),
        ),
        (
            "a retroreflective film",
            material(
                json!({"base_color": [0.8, 0.5, 0.2, 1], "metallic": 1, "roughness": 0.3, "iridescence": film, "retroreflection": 0.5}),
            ),
        ),
        (
            "flakes under a clear slab",
            json!({"kind": "material.slabs@1", "params": {"slabs": [{"kind": "flake", "color": [0.8, 0.5, 0.2], "roughness": 0.3},
                {"kind": "dielectric", "roughness": 0.2}]}}),
        ),
    ]
}

fn block_means(frame: &Frame, across: usize) -> Vec<f64> {
    let block = across / BLOCKS;
    let mut means = vec![0.0; BLOCKS * BLOCKS * 3];
    for (i, pixel) in frame.as_chunks::<4>().0.iter().enumerate() {
        let at = (i / across / block * BLOCKS + i % across / block) * 3;
        for c in 0..3 {
            means[at + c] += pixel[c] / (block * block) as f64;
        }
    }
    means
}

#[test]
fn a_part_under_a_lamp_is_drawn_in_raster_as_in_its_final() {
    let front = lamp("rect", 1.0, 1.0, [0.0, 1.0, 1.5], -33.69);
    let behind = lamp("disk", 1.0, 1.0, [0.0, 1.0, -1.5], -146.31);
    let lamps = [
        ("a square lamp in front", front, true),
        ("a round lamp behind", behind, false),
    ];
    let mut shots = Vec::new();
    for (under, lamp, whole) in &lamps {
        for (part, surface) in parts() {
            let items = both(lamp, &ball(&surface));
            let apart = match surface["params"]["retroreflection"] {
                Value::Null => APART_OVERALL,
                _ => APART_SENT_BACK,
            };
            shots.push((
                format!("{part} under {under}"),
                items,
                whole.then_some(apart),
            ));
        }
    }
    let docs = |across| -> Vec<Value> {
        (shots.iter())
            .map(|(_, items, _)| scene_across(across, items.clone()))
            .collect()
    };
    let raster = frames("lamps", &docs(LARGE), None);
    let traced = frames("lamps-final", &docs(SIZE), Some(0.0));
    let mut wrong = Vec::new();
    for ((what, _, whole), (raster, traced)) in shots.iter().zip(raster.iter().zip(&traced)) {
        let [raster, traced] = [block_means(raster, LARGE), block_means(traced, SIZE)];
        let furthest = (raster.iter().zip(&traced))
            .map(|(r, t)| (r - t).abs())
            .fold(0.0, f64::max);
        let [r, t] =
            [&raster, &traced].map(|blocks| blocks.iter().sum::<f64>() / blocks.len() as f64);
        println!("{what}: raster {r:.5}, final {t:.5}, a block at most {furthest:.4} apart");
        if furthest > APART_IN_A_BLOCK || whole.is_some_and(|w| (r / t - 1.0).abs() > w) {
            wrong.push(format!(
                "{what}: raster {r:.5}, final {t:.5}, a block {furthest:.4} apart"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_small_lamp_far_away_lights_a_part_as_a_point_there_does() {
    let at = [0.0, 3.0, 4.0];
    let small = lamp("rect", 0.02, 1.0, at, -36.87);
    let power = 4.0 * small["lamp"]["params"]["power"].as_f64().expect("a power");
    let point = json!({"point": {"kind": "light.point@1", "params": {"power": power, "range": 1000}, "at": {"pos": at}}});
    let shown = json!({"cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
        "view_width": 0.1, "near": 0.05, "far": 100}}});
    let tiny = |surface: &Value| {
        let mut ball = ball(surface);
        ball["ball"]["params"]["radius"] = json!(0.045);
        both(&ball, &shown)
    };
    let parts: Vec<(&str, Value)> = (parts().into_iter())
        .filter(|(part, _)| !part.contains("smooth"))
        .collect();
    let lit = |light: &Value| -> Vec<Value> {
        parts
            .iter()
            .map(|(_, s)| scene(both(light, &tiny(s))))
            .collect()
    };
    let [by_lamp, by_point] = [("small-lamp", &small), ("point", &point)]
        .map(|(name, light)| frames(name, &lit(light), None));
    for ((part, _), (lamp, point)) in parts.iter().zip(by_lamp.iter().zip(&by_point)) {
        let brightest = point
            .iter()
            .enumerate()
            .filter(|(i, _)| i % 4 < 3)
            .map(|(_, v)| *v)
            .fold(0.0, f64::max);
        let apart = lamp
            .iter()
            .zip(point)
            .map(|(a, b)| (a - b).abs())
            .fold(0.0, f64::max);
        assert!(
            apart <= 0.02 * brightest,
            "{part}: a pixel is {:.2}% of the brightest one apart",
            100.0 * apart / brightest
        );
    }
}

fn albedos(cases: &[(Value, f64)]) -> Vec<Value> {
    let ask = |(params, view): &(Value, f64)| json!({"call": "material_albedo", "params": params, "view": view});
    answers(
        "albedo",
        |_| cases.iter().map(ask).collect(),
        |_, reply| reply.clone(),
    )
}

#[test]
fn a_thin_plate_on_a_floor_shows_whole_whichever_of_them_comes_first() {
    let views = [
        (
            "orthographic",
            json!({"projection": "orthographic", "view_width": 8, "far": 100}),
            10,
        ),
        (
            "deep orthographic",
            json!({"projection": "orthographic", "view_width": 8, "far": 1000}),
            10,
        ),
        (
            "orthographic with a floor that reaches past the far plane",
            json!({"projection": "orthographic", "view_width": 8, "far": 30}),
            24,
        ),
        (
            "perspective",
            json!({"projection": "perspective", "fov": 22, "far": 100}),
            10,
        ),
    ];
    let lying_on = |floor: &str, view: &Value, wide: u32| {
        let mut items = json!({
            "cam": {"kind": "camera@1", "params": both(view, &json!({"position": [0, 10, 17.32], "target": [0, 0, 0], "near": 0.05}))},
            "sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "shadow": false}, "at": {"rot": [-60, 0, 0]}},
            "grey": material(json!({"base_color": [0.2, 0.2, 0.2, 1]})),
            "red": material(json!({"base_color": [0.8, 0, 0, 1]})),
            "plate": {"kind": "mark.box@1", "params": {"size": [3, 0.002, 3]}, "at": {"pos": [0, 0.001, 0]}, "material": "red"},
        });
        items[floor] = json!({"kind": "mark.box@1", "params": {"size": [wide, 0.2, wide]}, "at": {"pos": [0, -0.1, 0]}, "material": "grey"});
        scene_across(160, items)
    };
    let docs: Vec<Value> = (views.iter())
        .flat_map(|(_, view, wide)| {
            ["the-floor", "a-floor"].map(|floor| lying_on(floor, view, *wide))
        })
        .collect();
    let mut wrong = Vec::new();
    for traced in [None, Some(0.99)] {
        let what = traced.map_or("raster", |_| "a final");
        let drawn = frames(&format!("plate in {what}"), &docs, traced);
        let red = |frame: &Frame| {
            let pixels = frame.as_chunks::<4>().0.iter();
            pixels.filter(|p| p[0] > 2.0 * p[1] + 0.02).count()
        };
        for ((view, _, _), shown) in views.iter().zip(drawn.as_chunks::<2>().0) {
            let [first, last] = shown.each_ref().map(red);
            println!("{view}, {what}: {first} red pixels where the plate comes first, {last} where the floor does");
            if first < 1000 || last.abs_diff(first) * 50 > first {
                wrong.push(format!(
                    "in {what}'s {view} view a plate shows {last} of its {first} pixels on a floor that comes first"
                ));
            }
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn of_two_parts_on_one_spot_a_final_shows_the_one_that_raster_shows() {
    let cards = |[first, second]: [&str; 2], turned: f64| {
        let card = |paint: &str| json!({"kind": "mark.box@1", "params": {"size": [0.8, 0.8, 0.02]}, "at": {"rot": [turned, 0, 0]}, "material": paint});
        scene(json!({
            "red": material(json!({"base_color": [1, 0, 0, 1], "unlit": true})),
            "blue": material(json!({"base_color": [0, 0, 1, 1], "unlit": true})),
            "first": card(first),
            "second": card(second),
        }))
    };
    let shots = [["red", "blue"], ["blue", "red"]]
        .map(|paints| [0.0, 60.0, 80.0].map(|turned| (paints, turned)))
        .concat();
    let docs: Vec<Value> = shots.iter().map(|(p, turned)| cards(*p, *turned)).collect();
    let [raster, traced] = [None, Some(0.99)].map(|traced| {
        let what = traced.map_or("two cards in raster", |_| "two cards in a final");
        frames(what, &docs, traced)
    });
    let mut wrong = Vec::new();
    for (([first, _], turned), (raster, traced)) in shots.iter().zip(raster.iter().zip(&traced)) {
        let [shown, drawn] = [raster, traced].map(|frame| {
            let pixels = frame.as_chunks::<4>().0.iter();
            pixels.fold([0.0; 2], |[r, b], p| [r + p[0], b + p[2]])
        });
        let own = usize::from(*first == "blue");
        if shown[own] < 100.0 || shown[1 - own] > 0.0 || drawn[1 - own] > 0.001 * drawn[own] {
            wrong.push(format!(
                "a {first} card that comes first, turned {turned}: raster shows red {:.1} and blue {:.1}, its final {:.1} and {:.1}",
                shown[0], shown[1], drawn[0], drawn[1]
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_part_sends_back_as_much_in_raster_as_in_its_final_and_no_more_than_it_can() {
    let grey = json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 0});
    let metal = |c: f64| json!({"base_color": [c, c, c, 1], "metallic": 1, "roughness": 1});
    let sheen = json!({"sheen": {"weight": 1, "color": [0.3, 0.3, 0.3], "roughness": 0.5}});
    let bright = |level: f64, roughness: f64| {
        both(
            &both(&grey, &sheen),
            &json!({"specular_level": level, "roughness": roughness}),
        )
    };
    let mut cases: Vec<(String, Value, f64, f64)> = Vec::new();
    for (level, roughness) in [(0.75, 0.05), (1.0, 0.05), (1.0, 0.5)] {
        for view in [80.0, 85.0] {
            let what = format!("a sheen over specular level {level} at roughness {roughness}");
            cases.push((what, bright(level, roughness), view, 1.0));
        }
    }
    for view in [0.0, 60.0] {
        cases.push((
            "an index of 2".into(),
            both(&grey, &json!({"ior": 2, "roughness": 0.3})),
            view,
            1.0,
        ));
    }
    for color in [1.25, 1.5, 1.75, 2.0] {
        cases.push((
            format!("a rough metal of base color {color}"),
            metal(color),
            45.0,
            color,
        ));
    }
    let asked: Vec<(Value, f64)> = cases
        .iter()
        .map(|(_, params, view, _)| (params.clone(), *view))
        .collect();
    let mut wrong = Vec::new();
    for ((what, _, view, most), reply) in cases.iter().zip(albedos(&asked)) {
        let [raster, traced] =
            ["raster", "traced"].map(|side| reply[side][0].as_f64().unwrap_or(f64::NAN));
        let alike = (raster / traced - 1.0).abs() <= ALBEDOS_APART;
        if !(alike && traced > 0.0 && traced <= most * (1.0 + ALBEDOS_APART)) {
            wrong.push(format!("{what} seen from {view} degrees sends back {raster:.4} in raster and {traced:.4} in its final"));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn an_albedo_is_refused_for_a_lobe_that_is_too_smooth_or_stretched_to_sum() {
    let coated = |rough: f64| json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 0.5, "coat": 1, "coat_roughness": rough});
    let brushed = json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": 0.5, "anisotropy": {"strength": 0.5}});
    let asked = [(coated(0.03), 0.0), (coated(0.05), 0.0), (brushed, 0.0)];
    let [mirror, rough, brushed] = <[Value; 3]>::try_from(albedos(&asked)).expect("three replies");
    assert!(mirror.to_string().contains("roughness 0.045"), "{mirror}");
    assert!(brushed.to_string().contains("tangent"), "{brushed}");
    assert!(rough["traced"][0].as_f64() > Some(0.4), "{rough}");
}

#[test]
fn a_film_that_reflects_all_at_a_grazing_view_loses_no_light_in_a_final() {
    let filmed = json!({"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": 0.05, "iridescence": {"weight": 1, "ior": 1, "thickness": 1200}});
    let view: f64 = 87.0;
    let (across, up) = view.to_radians().sin_cos();
    let plate = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 50.0 * up, 50.0 * across], "target": [0, 0, 0],
            "view_width": 0.1, "near": 0.05, "far": 200}},
        "sky": {"kind": "sky@1", "params": {"top": [1, 1, 1, 1], "low": [1, 1, 1, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0],
            "environment": {"from": "sky", "intensity": 1}}},
        "film": material(filmed.clone()),
        "plate": {"kind": "mark.box@1", "params": {"size": [10, 0.01, 10]}, "at": {"pos": [0, -0.005, 0]}, "material": "film"},
    });
    let frame = &frames("film", &[scene(plate)], Some(0.0))[0];
    let drawn = frame.iter().skip(1).step_by(4).sum::<f64>() / (SIZE * SIZE) as f64;
    let summed = albedos(&[(filmed, view)])[0]["traced"][1]
        .as_f64()
        .expect("an albedo");
    assert!(
        (drawn / summed - 1.0).abs() < ALBEDOS_APART,
        "the final draws {drawn:.4} of the sky, and its own terms sum to {summed:.4}"
    );
}

fn colors(frame: &Frame) -> Vec<f64> {
    let pixels = frame.as_chunks::<4>().0.iter();
    pixels.flat_map(|p| [p[0], p[1], p[2]]).collect()
}

fn greens(frame: &Frame) -> Vec<f64> {
    frame.iter().skip(1).step_by(4).copied().collect()
}

#[test]
fn flakes_lie_where_they_lie_in_the_final_however_the_part_is_turned() {
    let paint = material(
        json!({"base_color": [0, 0, 0, 1], "specular_level": 0, "coat_roughness": 0.4, "pattern_seed": 7,
        "flakes": {"weight": 1, "size": 0.15, "tilt": 30, "color": [0.9, 0.6, 0.3]}}),
    );
    let turned = [
        ("upright", json!({"rot": [0, 0, 0]})),
        ("turned", json!({"rot": [35, 50, 20]})),
        ("turned halfway round", json!({"rot": [180, 40, 0]})),
        (
            "mirrored",
            json!({"rot": [20, -30, 10], "scale": [-1, 1, 1]}),
        ),
        (
            "stretched",
            json!({"rot": [10, 30, -40], "scale": [1.4, 1, 0.7]}),
        ),
    ];
    let docs: Vec<Value> = (turned.iter())
        .map(|(_, at)| {
            scene(json!({"paint": paint,
                "sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "angle": 0, "shadow": false}, "at": {"rot": [-30, 20, 0]}},
                "box": {"kind": "mark.box@1", "params": {"size": [0.6, 0.6, 0.6]}, "at": at, "material": "paint"}}))
        })
        .collect();
    let raster = frames("turned", &docs, None);
    let traced = frames("turned-final", &docs, Some(0.0));
    let mut wrong = Vec::new();
    for ((how, _), (raster, traced)) in turned.iter().zip(raster.iter().zip(&traced)) {
        let [raster, traced] = [raster, traced].map(greens);
        let inside_a_cell = |at: usize| {
            let (x, y) = (at % SIZE, at / SIZE);
            x > 0
                && x < SIZE - 1
                && y > 0
                && y < SIZE - 1
                && raster[at] > 0.0
                && (y - 1..=y + 1).all(|v| {
                    (x - 1..=x + 1).all(|u| (raster[v * SIZE + u] / raster[at] - 1.0).abs() < 0.005)
                })
        };
        let judged: Vec<usize> = (0..SIZE * SIZE).filter(|at| inside_a_cell(*at)).collect();
        let shades: std::collections::BTreeSet<i64> = judged
            .iter()
            .map(|at| (raster[*at] * 200.0) as i64)
            .collect();
        let off = (judged.iter())
            .filter(|at| (traced[**at] / raster[**at] - 1.0).abs() > 0.02)
            .count();
        println!(
            "{how}: {off} of {} pixels inside a cell are off, in {} shades",
            judged.len(),
            shades.len()
        );
        if judged.len() < 200 || shades.len() < 8 || off > 0 {
            wrong.push(format!("{how}: {off} of {} pixels inside a cell differ from the final's by over 2%, in {} shades", judged.len(), shades.len()));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn flakes_fade_over_a_pillar_of_12_sides_as_over_one_of_96() {
    let pixel = 1.1 / LARGE as f64;
    let paint = material(
        json!({"base_color": [0, 0, 0, 1], "specular_level": 0, "coat_roughness": 0.4,
        "flakes": {"weight": 1, "size": pixel, "tilt": 30, "color": [0.9, 0.9, 0.9]}}),
    );
    let docs = [12, 96].map(|segments| {
        scene_across(LARGE, json!({"paint": paint,
            "sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "angle": 0, "shadow": false}, "at": {"rot": [0, 40, 0]}},
            "pillar": {"kind": "lathe@1", "params": {"outline": [[0.5, -0.5], [0.5, 0.5]], "segments": segments}, "material": "paint"}}))
    });
    let mut wrong = Vec::new();
    for (how, traced) in [("raster", None), ("a final", Some(0.0))] {
        let [sides, round] = [0, 1].map(|k| {
            let green = greens(&frames("pillar", &docs[k..=k], traced)[0]);
            [0.2, 0.26, 0.3, 0.35, 0.4].map(|x| {
                let from = ((0.5 + x / 1.1) * LARGE as f64) as usize;
                let pixels = (100..400).flat_map(|y| (from..from + 12).map(move |x| y * LARGE + x));
                let (apart, light) = pixels.fold((0.0, 0.0), |(apart, light), at| {
                    (
                        apart + (green[at] - green[at + LARGE]).abs(),
                        light + green[at],
                    )
                });
                apart / light
            })
        });
        println!("{how}: {sides:.3?} on 12 sides, {round:.3?} on 96");
        if sides.iter().zip(round).any(|(a, b)| (a - b).abs() > 0.1) {
            wrong.push(format!(
                "{how}: the flakes' contrast is {sides:.3?} over 12 sides and {round:.3?} over 96"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn flakes_behind_clear_glass_fade_as_they_do_without_it() {
    let paint = material(
        json!({"base_color": [0, 0, 0, 1], "specular_level": 0, "coat_roughness": 0.3,
        "flakes": {"weight": 1, "size": 1.55 * 1.1 / SIZE as f64, "tilt": 30, "color": [0.9, 0.9, 0.9]}}),
    );
    let mut wrong = Vec::new();
    for (eye, sun, wall, pane, before) in [
        (
            [-4.166, 3.857, -1.942],
            [-40, 245, 0],
            [3.0, 3.0, 0.02],
            [6.0, 6.0, 0.01],
            [0.0, 0.0, -0.4],
        ),
        (
            [1.942, 5.438, 1.63],
            [-65, 50, 0],
            [0.02, 3.0, 3.0],
            [0.01, 6.0, 6.0],
            [0.4, 0.0, 0.0],
        ),
    ] {
        let bare = json!({"paint": paint,
            "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": eye, "target": [0, 0, 0],
                "view_width": 1.1, "near": 0.05, "far": 100}},
            "sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "angle": 0, "shadow": false}, "at": {"rot": sun}},
            "wall": {"kind": "mark.box@1", "params": {"size": wall}, "material": "paint"}});
        let glazed = both(
            &bare,
            &json!({"clear": material(json!({"base_color": [1, 1, 1, 1], "roughness": 0, "transmission": 1, "ior": 1})),
                "pane": {"kind": "mark.box@1", "params": {"size": pane}, "at": {"pos": before}, "material": "clear"}}),
        );
        let [bare, glazed] =
            <[Frame; 2]>::try_from(frames("glazed", &[scene(bare), scene(glazed)], Some(0.0)))
                .expect("two frames")
                .map(|frame| greens(&frame).iter().sum::<f64>() / (SIZE * SIZE) as f64);
        println!("a wall of flakes seen from {eye:?}: {bare:.4}, through a pane {glazed:.4}");
        if (glazed / bare - 1.0).abs() > 0.02 {
            wrong.push(format!(
                "from {eye:?}: {glazed:.4} through a pane and {bare:.4} without it"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn flakes_over_a_whole_part_hide_what_is_under_them() {
    let under = [
        ("a plastic", json!({})),
        (
            "clear glass",
            json!({"base_color": [1, 1, 1, 1], "roughness": 0.05, "transmission": 1}),
        ),
        (
            "a leaf",
            json!({"base_color": [0.2, 0.8, 0.2, 1], "translucency": {"kind": "thin", "amount": 1}}),
        ),
        (
            "wax",
            json!({"base_color": [1, 0.8, 0.6, 1], "subsurface": {"weight": 1, "radius": [0.02, 0.01, 0.005], "thin": true}}),
        ),
        (
            "a velvet",
            json!({"sheen": {"weight": 1, "color": [1, 1, 1], "roughness": 0.4}}),
        ),
        (
            "a film",
            json!({"iridescence": {"weight": 1, "ior": 1.3, "thickness": 400}}),
        ),
    ];
    let flaked = json!({"base_color": [0.2, 0.2, 0.2, 1], "coat_roughness": 0.3, "flakes": {"weight": 1, "size": FAR_CELLS, "color": [0.9, 0.6, 0.3]}});
    let docs: Vec<Value> = (under.iter())
        .map(|(_, base)| {
            scene(both(
                &ball(&material(both(&flaked, base))),
                &json!({
                    "sky": {"kind": "sky@1", "params": {"top": [0.5, 0.5, 0.5, 1], "low": [0.5, 0.5, 0.5, 1], "ambient_top": [0.5, 0.5, 0.5], "ambient_low": [0.5, 0.5, 0.5]}},
                    "front": {"kind": "light.sun@1", "params": {"illuminance": PI, "angle": 0, "shadow": false}, "at": {"rot": [-30, 0, 0]}},
                    "behind": {"kind": "light.point@1", "params": {"power": 1000, "range": 1000, "shadow": false}, "at": {"pos": [0, 1.5, -2]}},
                    "bright": material(json!({"base_color": [1, 1, 1, 1], "unlit": true})),
                    "wall": {"kind": "mark.box@1", "params": {"size": [3, 3, 0.02]}, "at": {"pos": [0, 0, -3]}, "material": "bright"},
                }),
            ))
        })
        .collect();
    let well_inside = |at: usize| {
        let [x, y] = [at % SIZE, at / SIZE].map(|k| 1.1 * ((k as f64 + 0.5) / SIZE as f64 - 0.5));
        x.hypot(y) < 0.45
    };
    let mut wrong = Vec::new();
    for traced in [None, Some(0.0)] {
        let what = traced.map_or("raster", |_| "a final");
        let drawn = frames(&format!("hidden in {what}"), &docs, traced);
        for ((base, _), frame) in under.iter().zip(&drawn).skip(1) {
            let apart = (frame.iter().zip(&drawn[0]).enumerate())
                .filter(|(at, _)| well_inside(at / 4))
                .map(|(_, (a, b))| (a - b).abs())
                .fold(0.0, f64::max);
            println!("{what}: {base} under flakes is at most {apart:.4} off a plastic under them");
            if apart > 0.01 {
                wrong.push(format!(
                    "in {what}, {base} shows through flakes that cover it whole: {apart:.3} apart"
                ));
            }
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

fn png(picture: &image::RgbaImage) -> Vec<u8> {
    let mut file = Vec::new();
    (picture.write_to(&mut file, image::ImageFormat::Png)).expect("the picture is written");
    file
}

fn under_a_picture(
    name: &str,
    picture: &image::RgbaImage,
    docs: impl Fn(&str) -> Vec<Value>,
) -> Vec<Vec<f64>> {
    let file = png(picture);
    let drawn = frames_from(name, &[&file], &docs(&sha_of(&file)), None);
    drawn.iter().map(greens).collect()
}

#[test]
fn a_white_picture_lights_a_part_as_the_bare_lamp_does() {
    let parts = [
        (
            "a brushed table under a low lamp",
            json!({"size": [1, 0.6], "power": 100}),
            json!({"pos": [0, 0.023, -0.737], "rot": [-160, 0, 0]}),
            json!({"roughness": 0.3, "anisotropy": {"strength": 1}}),
            json!({"kind": "mark.box@1", "params": {"size": [1, 1, 0.02]}, "at": {"rot": [-70, 0, 0]}, "material": "surface"}),
        ),
        (
            "the edge of a ball in front of its lamp",
            json!({"size": [0.05, 0.3], "power": 100000}),
            json!({"pos": [0.25, 0, -1.5], "rot": [0, 180, 0]}),
            json!({"roughness": 0}),
            json!({"kind": "ball@1", "params": {"radius": 0.4}, "material": "surface"}),
        ),
    ];
    let white = image::RgbaImage::from_pixel(64, 64, image::Rgba([255; 4]));
    let drawn = under_a_picture("white", &white, |sha| {
        let mut docs = Vec::new();
        for (_, lamp, at, surface, part) in &parts {
            for shown in [json!({}), json!({"emission": sha})] {
                docs.push(scene(json!({
                    "lamp": {"kind": "light.area@1", "params": both(&both(&json!({"shape": "rect", "range": 1000}), lamp), &shown), "at": at},
                    "surface": material(both(&json!({"base_color": [0.9, 0.9, 0.9, 1], "metallic": 1}), surface)),
                    "part": part,
                })));
            }
        }
        docs
    });
    let mut wrong = Vec::new();
    for ((what, ..), pair) in parts.iter().zip(drawn.as_chunks::<2>().0) {
        let [bare, pictured] = pair;
        let light: f64 = bare.iter().sum();
        let changed = apart(pictured, bare);
        println!("{what}: a white picture changes {changed:.4} of its light, of {light:.2}");
        if light < 1.0 || changed > 0.01 {
            wrong.push(format!(
                "{what}: a white picture changes {changed:.3} of the bare lamp's light, of {light:.2}"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_lamp_that_its_picture_lights_on_one_half_lights_a_part_as_a_lamp_of_that_half_does() {
    let metal = |more: Value| {
        both(
            &json!({"base_color": [0.9, 0.9, 0.9, 1], "metallic": 1}),
            &more,
        )
    };
    let slabs = json!([
        {"kind": "conductor", "color": [0.9, 0.9, 0.9], "roughness": 0.7},
        {"kind": "dielectric", "ior": 1.5, "roughness": 0.1},
    ]);
    let plates = [
        (
            "a metal of roughness 0.2",
            material(metal(json!({"roughness": 0.2}))),
            0,
        ),
        (
            "flakes over half of a rough black base",
            material(
                json!({"base_color": [0, 0, 0, 1], "roughness": 1, "coat_roughness": 0.1, "flakes": {"weight": 0.5, "tilt": 0, "color": [1, 1, 1]}}),
            ),
            0,
        ),
        (
            "a turned metal of which half is retroreflective",
            material(metal(json!({"roughness": 0.1, "retroreflection": 0.5}))),
            30,
        ),
        (
            "a brushed metal",
            material(metal(
                json!({"roughness": 0.3, "anisotropy": {"strength": 1, "rotation": 90}}),
            )),
            0,
        ),
        (
            "a clear slab over a rough conductor",
            json!({"kind": "material.slabs@1", "params": {"slabs": slabs}}),
            0,
        ),
        (
            "a coat over a matte black base",
            material(
                json!({"base_color": [0, 0, 0, 1], "roughness": 1, "specular_level": 0, "coat": 1, "coat_roughness": 0.2}),
            ),
            0,
        ),
        (
            "a card of the roughest hair, turned almost edge on",
            material(json!({"hair": {"roughness": 1, "azimuthal_roughness": 1}})),
            80,
        ),
    ];
    let half_lit = image::RgbaImage::from_fn(64, 64, |x, _| {
        image::Rgba(if x < 32 { [255; 4] } else { [0, 0, 0, 255] })
    });
    let drawn = under_a_picture("half-lit", &half_lit, |sha| {
        let pictured = json!({"kind": "light.area@1", "params": {"shape": "rect", "size": [1, 1], "power": 100, "range": 1000, "emission": sha},
            "at": {"pos": [0, 0, 2]}});
        let half = json!({"kind": "light.area@1", "params": {"shape": "rect", "size": [0.5, 1], "power": 100, "range": 1000},
            "at": {"pos": [0.25, 0, 2]}});
        let mut docs = Vec::new();
        for (_, surface, turned) in &plates {
            for lamp in [&pictured, &half] {
                docs.push(scene(json!({
                    "lamp": lamp,
                    "surface": surface,
                    "plate": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.02]}, "at": {"rot": [0, turned, 0]}, "material": "surface"},
                })));
            }
        }
        docs
    });
    let mut wrong = Vec::new();
    for ((what, _, _), pair) in plates.iter().zip(drawn.as_chunks::<2>().0) {
        let [pictured, half] = pair;
        let light: f64 = half.iter().sum();
        let apart: f64 = pictured.iter().zip(half).map(|(a, b)| (a - b).abs()).sum();
        let misplaced = 0.5 * apart / light;
        println!("{what}: {misplaced:.3} of its light is elsewhere, of {light:.2}");
        if light < 1.0 || misplaced > 0.08 {
            wrong.push(format!(
                "{what} shows {misplaced:.3} of its light elsewhere than under a lamp of that half"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

const LAMP_FILE: &str = "IESNA:LM-63-2002
TILT=NONE
1 800 1 6 5 1 2 0 0 0 1 1 30
0 15 30 45 60 90
0 90 180 270 360
100 400 900 300 100 0
100 100 200 800 300 0
100 50 50 100 600 0
100 700 100 50 50 0
100 400 900 300 100 0
";

fn stripes(tall: u32, colors: &[[u8; 3]]) -> Vec<u8> {
    png(&image::RgbaImage::from_fn(64, tall, |x, _| {
        let [r, g, b] = colors[x as usize * colors.len() / 64];
        image::Rgba([r, g, b, 255])
    }))
}

fn three_colors() -> Value {
    json!({"kind": "gpu.material@1", "params": {
        "kind": "material", "origin": "composed", "about": "Three colors across a lamp's light.", "inputs": {},
        "steps": {
            "x": {"op": "split@1", "args": {"x": "uv", "pick": "x"}},
            "y": {"op": "split@1", "args": {"x": "uv", "pick": "y"}},
            "past": {"op": "gt@1", "args": {"a": "x", "b": 0.5}},
            "z": {"op": "select@1", "args": {"cond": "past", "t": 1.0, "f": 0.0}},
            "color": {"op": "compose@1", "args": {"x": "x", "y": "y", "z": "z"}},
        },
        "outputs": {"filter": "color"}, "cost": {"ns_per_px": 50}}})
}

fn wall_under(kind: &str, params: &Value, at: Value) -> Value {
    json!({
        "filter": three_colors(),
        "surface": material(json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0})),
        "wall": {"kind": "mark.box@1", "params": {"size": [2, 2, 0.02]}, "at": {"pos": [0, 0, -0.01]}, "material": "surface"},
        "lamp": {"kind": kind, "params": both(params, &json!({"range": 1000})), "at": at},
    })
}

fn apart(drawn: &[f64], truth: &[f64]) -> f64 {
    let light: f64 = truth.iter().sum();
    let apart: f64 = drawn.iter().zip(truth).map(|(d, t)| (d - t).abs()).sum();
    apart / light
}

fn as_in_their_finals(name: &str, files: &[&[u8]], shots: &[(String, Value)], within: f64) {
    let drawn = |name: &str, across: usize, traced: Option<f64>| {
        let docs: Vec<Value> = (shots.iter())
            .map(|(_, items)| scene_across(across, items.clone()))
            .collect();
        frames_from(name, files, &docs, traced)
    };
    let raster = drawn(name, LARGE, None);
    let traced = drawn(&format!("{name}-final"), SIZE, Some(0.0));
    let mut wrong = Vec::new();
    for ((what, _), (raster, traced)) in shots.iter().zip(raster.iter().zip(&traced)) {
        let [raster, traced] = [block_means(raster, LARGE), block_means(traced, SIZE)];
        let light = traced.iter().sum::<f64>() / traced.len() as f64;
        let apart = apart(&raster, &traced);
        println!("{what}: {apart:.4} of its light is elsewhere live, of {light:.4}");
        if light < 0.01 || apart > within {
            wrong.push(format!(
                "{what}: {apart:.3} of its light is elsewhere live than in its final, of {light:.4}"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_lamp_lights_a_wall_in_its_final_as_in_raster_whatever_shapes_its_light() {
    let filed = json!({"distribution": sha_of(LAMP_FILE.as_bytes()), "distribution_rotation": 30});
    let filtered = json!({"function": "filter"});
    let shapes = [
        ("a file", filed.clone()),
        ("a filter", filtered.clone()),
        ("a file and a filter", both(&filed, &filtered)),
    ];
    let long = json!({"power": 2, "size": [0.6, 0.1]});
    let polished = json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 0.15, "metallic": 1});
    let lamps = [
        ("a point", "light.point@1", json!({"power": 6}), None),
        ("a spot", "light.spot@1", json!({"power": 6}), None),
        ("a long lamp", "light.area@1", long.clone(), None),
        (
            "a long lamp over a polished metal",
            "light.area@1",
            long,
            Some(polished),
        ),
    ];
    let mut shots = Vec::new();
    for (lamp, kind, params, surface) in &lamps {
        for (by, shape) in &shapes {
            let at = json!({"pos": [0.1, -0.05, 0.4], "rot": [10, 20, 0]});
            let mut items = wall_under(kind, &both(params, shape), at);
            if let Some(surface) = surface {
                items["surface"] = material(surface.clone());
            }
            shots.push((format!("{lamp} shaped by {by}"), items));
        }
    }
    as_in_their_finals("shaped", &[LAMP_FILE.as_bytes()], &shots, 0.03);
}

#[test]
fn a_lamp_with_a_picture_lights_a_wall_live_as_in_its_final() {
    let bars = [[255, 0, 0], [0, 255, 0], [0, 0, 255]];
    let [picture, strip] = [stripes(64, &bars), stripes(4, &bars.repeat(5))];
    let walls = [
        ("matte", json!({"roughness": 1, "specular_level": 0})),
        ("plastic", json!({"roughness": 0.5})),
        ("rough metal", json!({"roughness": 0.5, "metallic": 1})),
        ("polished metal", json!({"roughness": 0.15, "metallic": 1})),
        (
            "brushed metal",
            json!({"roughness": 0.35, "metallic": 1, "anisotropy": {"strength": 0.8, "rotation": 40}}),
        ),
    ];
    let under = |what: &str, wall: &Value, by: &str, lamp: Value| {
        let at = json!({"pos": [0.1, -0.05, 0.4], "rot": [10, 20, 0]});
        let mut items = wall_under("light.area@1", &both(&json!({"power": 2}), &lamp), at);
        items["surface"] = material(both(&json!({"base_color": [0.8, 0.8, 0.8, 1]}), wall));
        (format!("a wall of {what} under {by}"), items)
    };
    let mut shots = Vec::new();
    for (what, wall) in &walls {
        let lamp = json!({"size": [0.6, 0.4], "emission": sha_of(&picture)});
        shots.push(under(what, wall, "a picture", lamp));
    }
    let (what, wall) = &walls[0];
    let lamp = json!({"size": [0.6, 0.04], "emission": sha_of(&strip)});
    shots.push(under(what, wall, "a strip of lights", lamp));
    as_in_their_finals("pictured", &[&picture, &strip], &shots, 0.08);
}

#[test]
fn a_drawing_on_a_screen_lights_a_wall_as_a_lamp_of_its_lit_half_does() {
    let ink = json!({"fill": {"role": "ink"}});
    let screen = json!({
        "monitor": {"kind": "display@1", "params": {"size": [0.6, 0.6], "paint": ink}, "at": {"pos": [3, 0, 0]}},
        "screen": {"kind": "inset@1", "params": {"face": "monitor#screen", "size": [0.5, 0.5], "px_per_unit": 200, "content": {
            "left": {"kind": "rect@1", "order": "a0", "params": {"box": [0, 0, 50, 100], "paint": ink}},
        }}},
    });
    let lamps = [
        (
            json!({"power": 2, "size": [0.6, 0.6], "emission": "screen"}),
            0.0,
        ),
        (json!({"power": 2, "size": [0.3, 0.6]}), 0.15),
    ];
    let docs = lamps.map(|(lamp, x)| {
        let at = json!({"pos": [x, 0, 0.4]});
        scene(both(&wall_under("light.area@1", &lamp, at), &screen))
    });
    let mut wrong = Vec::new();
    for (seen, traced) in [("live", None), ("in its final", Some(0.0))] {
        let drawn = frames("drawn-lamp", &docs, traced);
        let apart = apart(&colors(&drawn[0]), &colors(&drawn[1]));
        println!("a drawing lit on one half, {seen}: {apart:.4} of its light is elsewhere");
        if apart.is_nan() || apart > 0.03 {
            wrong.push(format!(
                "{seen}, {apart:.3} of a wall's light is elsewhere than under a lamp of the drawing's lit half"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_lamp_lights_a_fog_live_as_in_its_final() {
    let picture = stripes(64, &[[255, 0, 0], [0, 0, 255]]);
    let lamps = [
        ("a square lamp", json!({"size": [0.3, 0.3]})),
        (
            "a long lamp with a file",
            json!({"size": [0.6, 0.1], "distribution": sha_of(LAMP_FILE.as_bytes())}),
        ),
        (
            "a lamp with a picture",
            json!({"size": [0.6, 0.4], "emission": sha_of(&picture)}),
        ),
    ];
    let shots = lamps.map(|(what, params)| {
        let items = json!({
            "fog": {"kind": "volume@1", "params": {"kind": "fog", "shape": "box", "size": [2, 2, 2], "edge": 0, "density": 1,
                "medium": {"sigma_a": [0, 0, 0], "sigma_s": [0.05, 0.05, 0.05]}}},
            "lamp": {"kind": "light.area@1", "params": both(&params, &json!({"power": 6, "range": 1000})),
                "at": {"pos": [0.1, -0.05, 0.5], "rot": [10, 20, 0]}},
        });
        (format!("fog under {what}"), items)
    });
    as_in_their_finals("fog", &[LAMP_FILE.as_bytes(), &picture], &shots, 0.12);
}

#[test]
fn a_part_that_shades_itself_takes_a_lamps_light_and_picture_as_the_core_does() {
    let picture = stripes(64, &[[255, 0, 0], [0, 0, 255]]);
    let own = json!({"kind": "gpu.material@1", "params": {
        "kind": "material", "origin": "composed", "about": "A matte surface by its own light response.", "inputs": {},
        "steps": {"color": {"op": "const@1", "args": {"value": [0.8, 0.8, 0.8], "type": "vec3"}}}, "outputs": {"base_color": "color"},
        "light": {"steps": {
            "cosine": {"op": "dot@1", "args": {"a": "n", "b": "l"}},
            "facing": {"op": "max@1", "args": {"a": "cosine", "b": 0}},
            "share": {"op": "mul@1", "args": {"a": "facing", "b": 1.0 / PI}},
            "lit": {"op": "mul@1", "args": {"a": "base_color", "b": "radiance"}},
            "back": {"op": "mul@1", "args": {"a": "lit", "b": "share"}},
        }, "outputs": {"radiance": "back"}},
        "ambient": {"steps": {"none": {"op": "const@1", "args": {"value": [0, 0, 0], "type": "vec3"}}}, "outputs": {"radiance": "none"}},
        "cost": {"ns_per_px": 50}}});
    let lamps = [
        json!({"size": [0.6, 0.4]}),
        json!({"size": [0.6, 0.4], "emission": sha_of(&picture)}),
        json!({"size": [0.5, 0.5], "shape": "disk"}),
    ];
    let docs: Vec<Value> = (lamps.iter())
        .flat_map(|params| {
            let at = json!({"pos": [0.1, -0.05, 0.8], "rot": [10, 20, 0]});
            let core = wall_under("light.area@1", &both(params, &json!({"power": 6})), at);
            let mut itself = core.clone();
            itself["own"] = own.clone();
            itself["surface"]["params"]["op"] = json!("own");
            [scene(itself), scene(core)]
        })
        .collect();
    let drawn = frames_from("itself", &[&picture], &docs, None);
    for (lamp, pair) in lamps.iter().zip(drawn.as_chunks::<2>().0) {
        let [itself, core] = pair.each_ref().map(colors);
        let apart = apart(&itself, &core);
        println!("{lamp}: {apart:.4} of its light is elsewhere on a part that shades itself");
        assert!(
            apart < 0.03,
            "{lamp}: {apart:.3} of its light is elsewhere on a part that shades itself"
        );
    }
}

#[test]
fn a_lamps_file_turns_about_its_axis_and_leaves_the_lamps_filter_where_it_is() {
    let file = json!({"distribution": sha_of(LAMP_FILE.as_bytes())});
    let turned = both(&file, &json!({"distribution_rotation": 90}));
    let filter = json!({"function": "filter"});
    let shots = [
        (&file, 90),
        (&turned, 0),
        (&json!({}), 0),
        (&filter, 0),
        (&both(&turned, &filter), 0),
    ];
    let lamps = [
        ("a point", "light.point@1", json!({"power": 6})),
        ("a spot", "light.spot@1", json!({"power": 6})),
        (
            "a square lamp",
            "light.area@1",
            json!({"power": 2, "size": [0.3, 0.3]}),
        ),
    ];
    let docs: Vec<Value> = (lamps.iter())
        .flat_map(|(_, kind, params)| {
            shots.map(|(shape, rolled)| {
                let at = json!({"pos": [0, 0, 0.4], "rot": [0, 0, rolled]});
                scene(wall_under(kind, &both(params, shape), at))
            })
        })
        .collect();
    let drawn = frames_from("turned-lamp", &[LAMP_FILE.as_bytes()], &docs, None);
    let mut wrong = Vec::new();
    for ((lamp, _, _), frames) in lamps.iter().zip(drawn.as_chunks::<5>().0) {
        let [rolled, turned, bare, filtered, all] = frames.each_ref().map(colors);
        let product =
            |a: &[f64], b: &[f64]| -> Vec<f64> { a.iter().zip(b).map(|(a, b)| a * b).collect() };
        let checks = [
            (
                "with its file turned a quarter lights a wall as the lamp turned a quarter does",
                apart(&turned, &rolled),
            ),
            (
                "keeps its filter where it is when its file turns",
                apart(&product(&all, &bare), &product(&turned, &filtered)),
            ),
        ];
        for (what, apart) in checks {
            println!("{lamp} {what}, but for {apart:.4} of its light");
            if apart.is_nan() || apart > 0.01 {
                wrong.push(format!("{lamp} {what}, but for {apart:.3} of its light"));
            }
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_lamp_with_a_picture_lights_a_part_in_its_final_as_lamps_of_its_colors_do() {
    let quarters = [
        ([1u8, 0, 0], [0.25, 0.15]),
        ([0, 1, 0], [-0.25, 0.15]),
        ([0, 0, 1], [0.25, -0.15]),
    ];
    let picture = image::RgbaImage::from_fn(64, 64, |x, y| {
        let at = usize::from(x >= 32) + 2 * usize::from(y >= 32);
        let [r, g, b] = quarters.get(at).map_or([0; 3], |(color, _)| *color);
        image::Rgba([255 * r, 255 * g, 255 * b, 255])
    });
    let file = png(&picture);
    let lamp = |size: [f64; 2], [x, y]: [f64; 2], more: Value| {
        json!({"kind": "light.area@1", "params": both(&json!({"size": size, "power": 1, "range": 1000}), &more),
            "at": {"pos": [x, y, 2]}})
    };
    let whole = json!({"lamp": lamp([1.0, 0.6], [0.0; 2], json!({"emission": sha_of(&file)}))});
    let split: Map<String, Value> = (quarters.iter().enumerate())
        .map(|(k, (color, at))| {
            (
                format!("lamp{k}"),
                lamp([0.5, 0.3], *at, json!({"color": color})),
            )
        })
        .collect();
    let parts = [
        (
            "a matte wall",
            json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0}),
        ),
        (
            "a polished metal",
            json!({"base_color": [0.9, 0.9, 0.9, 1], "roughness": 0.1, "metallic": 1}),
        ),
        (
            "a mirror",
            json!({"base_color": [0.9, 0.9, 0.9, 1], "roughness": 0, "metallic": 1}),
        ),
    ];
    let docs: Vec<Value> = (parts.iter())
        .flat_map(|(_, surface)| {
            let plate = json!({"surface": material(surface.clone()),
                "plate": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.02]}, "material": "surface"}});
            [both(&plate, &whole), both(&plate, &json!(split))].map(scene)
        })
        .collect();
    let drawn = frames_from("colored-final", &[&file], &docs, Some(0.0));
    let mut wrong = Vec::new();
    for ((what, _), pair) in parts.iter().zip(drawn.as_chunks::<2>().0) {
        let [pictured, colored] = pair.each_ref().map(|frame| block_means(frame, SIZE));
        let light = colored.iter().sum::<f64>() / colored.len() as f64;
        let apart = apart(&pictured, &colored);
        println!("{what}: {apart:.4} of its light is elsewhere under the picture, of {light:.4}");
        if light < 0.005 || apart > 0.04 {
            wrong.push(format!(
                "{what}: {apart:.3} of its light is elsewhere than under lamps of the picture's colors, of {light:.4}"
            ));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}
