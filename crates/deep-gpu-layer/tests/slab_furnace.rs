#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const KINDS: [&str; 6] = [
    "base",
    "conductor",
    "subsurface",
    "flake",
    "dielectric",
    "sheen",
];
const CLEAR: [&str; 2] = ["dielectric", "sheen"];
const ACROSS: usize = 15;
const CELL: usize = 32;
const SIDE: usize = ACROSS * CELL;
const RADIUS: f64 = 0.46;
const RINGS: usize = 4;
const WITHIN: f64 = 0.01;
const WHAT_A_CUT_WALK_KEEPS: f64 = 0.85;
const CELLS_APART: usize = 52;
const BALLS_APART_A_SHEET: usize = 5;
const PLATE_LENGTH: f64 = 80.0;
const PLATE_CELLS_HIGH: f64 = 1.5;

type Stack = Vec<&'static str>;

fn every_stack() -> Vec<Stack> {
    let mut stacks: Vec<Stack> = Vec::new();
    let mut tops: Vec<Stack> = vec![Vec::new()];
    for _ in 0..4 {
        tops = tops
            .iter()
            .flat_map(|below| KINDS.map(|kind| [below.as_slice(), &[kind]].concat()))
            .collect();
        stacks.extend(tops.iter().cloned());
    }
    stacks.sort_by(|a, b| least(b, "final").total_cmp(&least(a, "final")));
    stacks
}

fn least(stack: &[&str], renderer: &str) -> f64 {
    match stack.iter().rev().find(|kind| !CLEAR.contains(kind)) {
        None => 0.0,
        Some(&"subsurface") if renderer == "final" => WHAT_A_CUT_WALK_KEEPS,
        Some(_) => 1.0 - WITHIN,
    }
}

fn center(cell: usize) -> [f64; 2] {
    let middle = (ACROSS - 1) as f64 / 2.0;
    [
        (cell % ACROSS) as f64 - middle,
        middle - (cell / ACROSS) as f64,
    ]
}

fn white(stack: &Stack) -> Vec<Value> {
    stack.iter().map(|kind| json!({"kind": kind})).collect()
}

fn camera(position: [f64; 3], view_width: f64) -> Value {
    json!({"kind": "camera@1", "params": {"projection": "orthographic", "position": position,
        "target": [0, 0, 0], "view_width": view_width, "near": 0.05, "far": 400}})
}

fn furnace(stacks: &[Vec<Value>], cells_apart: usize) -> Value {
    let balls = stacks.iter().enumerate().map(|(k, slabs)| {
        let [x, y] = center(k * cells_apart);
        let ball = json!({"kind": "ball@1", "params": {"radius": RADIUS, "segments": 96}, "at": {"pos": [x, y, 0]}});
        (slabs, ball)
    });
    in_even_light(camera([0.0, 0.0, 5.0], ACROSS as f64), balls)
}

fn plates_seen_from(degrees: f64, stacks: &[Vec<Value>]) -> Value {
    let (rise, run) = degrees.to_radians().sin_cos();
    let cell = PLATE_LENGTH * rise / PLATE_CELLS_HIGH;
    let plates = stacks.iter().enumerate().map(|(k, slabs)| {
        let plate = json!({"kind": "mark.box@1", "params": {"size": [cell, 0.01, PLATE_LENGTH]},
            "at": {"pos": [center(k)[0] * cell, -0.005, 0]}});
        (slabs, plate)
    });
    let far = 2.0 * PLATE_LENGTH;
    in_even_light(
        camera([0.0, far * rise, far * run], cell * ACROSS as f64),
        plates,
    )
}

fn in_even_light<'a>(camera: Value, parts: impl Iterator<Item = (&'a Vec<Value>, Value)>) -> Value {
    let mut items = serde_json::Map::new();
    items.insert("cam".into(), camera);
    items.insert("sky".into(), json!({"kind": "sky@1", "params": {"top": [1, 1, 1, 1], "low": [1, 1, 1, 1],
        "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0], "environment": {"from": "sky", "intensity": 1}}}));
    for (k, (slabs, mut part)) in parts.enumerate() {
        items.insert(
            format!("stack{k}"),
            json!({"kind": "material.slabs@1", "params": {"slabs": slabs}}),
        );
        part["material"] = json!(format!("stack{k}"));
        items.insert(format!("part{k}"), part);
    }
    for (k, (id, item)) in items.iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "slabs-4008", "profile": "scene", "title": "Stacks in a furnace",
        "description": "A #4008 fixture: stacks of slabs, light 1 from everywhere.",
        "size": [SIDE, SIDE], "camera": "cam", "seed": 4008, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn in_both(name: &str, docs: &[Value]) -> [Vec<Vec<f32>>; 2] {
    let dir = std::env::temp_dir().join(format!("deep-4008-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let final_frame = json!({"frames": "path_traced", "path": {"samples": 256}, "match": {"iou": 0, "exposure": 100}});
    let frames = [None, Some(final_frame)].map(|export| drawn(&dir, docs, export));
    let _ = std::fs::remove_dir_all(&dir);
    frames
}

fn drawn(dir: &Path, docs: &[Value], export: Option<Value>) -> Vec<Vec<f32>> {
    let calls: Vec<Value> = docs
        .iter()
        .enumerate()
        .map(|(k, doc)| {
            let path = dir.join(format!("doc{k}.json"));
            std::fs::write(&path, doc.to_string()).expect("the document is written");
            let look = deep_canvas_effects::particles::neutral_look(doc);
            let mut call = json!({"call": "view3d", "class": "export", "doc": path, "look": look,
                "size": [SIDE, SIDE], "fps": 30, "from": 0, "frames": 1, "capture": "every", "targets": ["linear"]});
            if let Some(export) = &export {
                call["export"] = export.clone();
            }
            call
        })
        .collect();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(
        child.stdin.take().expect("stdin"),
        "{}",
        json!({"out": dir, "calls": calls})
    )
    .expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    (0..docs.len())
        .map(|k| {
            let name = answer["replies"][k]["frames"][0]["linear"]
                .as_str()
                .unwrap_or_else(|| panic!("frame {k}'s linear target: {}", answer["replies"][k]));
            std::fs::read(dir.join(format!("{name}.f32")))
                .expect("the linear frame")
                .as_chunks::<4>()
                .0
                .iter()
                .map(|b| f32::from_le_bytes(*b))
                .collect()
        })
        .collect()
}

fn ring_means(frame: &[f32], cell: usize) -> [f64; RINGS] {
    let inside = RADIUS * CELL as f64 - 1.0;
    let (x0, y0) = (cell % ACROSS * CELL, cell / ACROSS * CELL);
    let mut sums = [[0.0; 2]; RINGS];
    for y in 0..CELL {
        for x in 0..CELL {
            let from_center = |k: usize| k as f64 + 0.5 - CELL as f64 / 2.0;
            let share = (from_center(x).powi(2) + from_center(y).powi(2)) / (inside * inside);
            if share < 1.0 {
                let at = ((y0 + y) * SIDE + x0 + x) * 4;
                let ring = &mut sums[(share * RINGS as f64) as usize];
                ring[0] += frame[at..at + 3].iter().map(|v| f64::from(*v)).sum::<f64>() / 3.0;
                ring[1] += 1.0;
            }
        }
    }
    sums.map(|[light, pixels]| light / pixels)
}

fn unbalanced(renderer: &str, stacks: &[Stack], frame: &[f32]) -> Vec<String> {
    stacks
        .iter()
        .enumerate()
        .filter_map(|(cell, stack)| {
            let rings = ring_means(frame, cell);
            let kept = least(stack, renderer)..=1.0 + WITHIN;
            (!rings.iter().all(|r| kept.contains(r))).then(|| {
                format!(
                    "{renderer}: {} from the middle to the rim sends back {rings:.4?}",
                    stack.join(" under ")
                )
            })
        })
        .collect()
}

#[test]
fn every_stack_of_one_to_four_white_slabs_sends_back_no_more_than_it_receives() {
    let stacks = every_stack();
    assert_eq!(stacks.len(), 6 + 36 + 216 + 1296);
    let sheets: Vec<&[Stack]> = stacks
        .chunk_by(|a, b| least(a, "final") == least(b, "final"))
        .flat_map(|alike| alike.chunks(ACROSS * ACROSS))
        .collect();
    let docs: Vec<Value> = (sheets.iter())
        .map(|s| furnace(&s.iter().map(white).collect::<Vec<_>>(), 1))
        .collect();
    let [raster, traced] = in_both("every-stack", &docs);
    let wrong: Vec<String> = sheets
        .iter()
        .zip(raster.iter().zip(&traced))
        .flat_map(|(s, (r, t))| [unbalanced("raster", s, r), unbalanced("final", s, t)].concat())
        .collect();
    assert!(
        wrong.is_empty(),
        "{} balls:\n{}",
        wrong.len(),
        wrong[..wrong.len().min(20)].join("\n")
    );
}

#[test]
fn a_slab_over_black_sends_back_the_same_light_in_both_renderers() {
    let clear = CLEAR.map(|kind| (kind, 1.0));
    let gray = ["conductor", "flake"].map(|kind| (kind, 0.5));
    let stacks: Vec<Vec<Value>> = (clear.iter().chain(&gray))
        .flat_map(|(kind, color)| {
            [0.2, 0.35, 0.5, 0.75, 1.0].map(|roughness| {
                vec![
                    json!({"kind": "base", "color": [0, 0, 0]}),
                    json!({"kind": kind, "roughness": roughness, "color": [color, color, color]}),
                ]
            })
        })
        .collect();
    let sheets: Vec<Value> = (stacks.chunks(BALLS_APART_A_SHEET))
        .map(|sheet| furnace(sheet, CELLS_APART))
        .collect();
    let [raster, traced] = in_both("over-black", &sheets);
    for (k, stack) in stacks.iter().enumerate() {
        let (sheet, cell) = (
            k / BALLS_APART_A_SHEET,
            k % BALLS_APART_A_SHEET * CELLS_APART,
        );
        let raster = ring_means(&raster[sheet], cell);
        let traced = ring_means(&traced[sheet], cell);
        let mut rings = raster.iter().zip(&traced);
        let same = rings.all(|(r, t)| (r - t).abs() < WITHIN);
        let seen = raster[RINGS - 1] > WITHIN;
        assert!(
            same && seen,
            "{} from the middle to the rim: raster {raster:.4?}, final {traced:.4?}",
            stack[1]
        );
    }
}

#[test]
fn a_conductor_slab_sends_back_what_a_plain_metal_of_its_color_does() {
    let roughness = [0.2, 0.35, 0.5, 0.75, 1.0];
    let slab = |r| vec![json!({"kind": "conductor", "roughness": r, "color": [0.8, 0.5, 0.2]})];
    let slabs = furnace(&roughness.map(slab), CELLS_APART);
    let mut plain = slabs.clone();
    for (k, r) in roughness.iter().enumerate() {
        let metal = &mut plain["items"][format!("stack{k}")];
        metal["kind"] = json!("material@1");
        metal["params"] = json!({"base_color": [0.8, 0.5, 0.2, 1], "metallic": 1, "roughness": r});
    }
    let frames = in_both("plain-metal", &[slabs, plain]);
    for (renderer, frames) in ["raster", "final"].iter().zip(&frames) {
        for (k, r) in roughness.iter().enumerate() {
            let [slab, plain] = [0, 1].map(|doc| ring_means(&frames[doc], k * CELLS_APART));
            let same = slab.iter().zip(&plain).all(|(s, p)| (s - p).abs() < WITHIN);
            assert!(
                same && plain[0] > WITHIN,
                "{renderer} at roughness {r}, from the middle to the rim: a conductor slab {slab:.4?}, a plain metal {plain:.4?}"
            );
        }
    }
}

#[test]
fn no_smooth_slab_seen_near_edge_on_sends_back_more_than_it_receives() {
    let black = vec![json!({"kind": "base", "color": [0, 0, 0]})];
    let mut stacks: Vec<Vec<Value>> = (["conductor", "flake", "dielectric"].iter())
        .flat_map(|kind| {
            [0.032, 0.036, 0.05, 0.1].map(|roughness| {
                vec![
                    json!({"kind": "base"}),
                    json!({"kind": kind, "roughness": roughness}),
                ]
            })
        })
        .collect();
    stacks.push(black);
    let from = [0.05, 0.1, 0.5];
    let docs = from.map(|degrees| plates_seen_from(degrees, &stacks));
    let middle_row = ACROSS / 2 * ACROSS;
    for (renderer, frames) in ["raster", "final"].iter().zip(in_both("edge-on", &docs)) {
        for (degrees, frame) in from.iter().zip(&frames) {
            let light = |k: usize| ring_means(frame, middle_row + k);
            for (k, stack) in stacks[..stacks.len() - 1].iter().enumerate() {
                assert!(
                    light(k).iter().all(|ring| *ring <= 1.0 + WITHIN),
                    "{renderer}, {degrees} degrees from edge-on: {} sends back {:.4?}",
                    stack[1],
                    light(k)
                );
            }
            assert!(light(stacks.len() - 1).iter().all(|ring| *ring < WITHIN));
        }
    }
}

#[test]
fn a_lamp_low_behind_the_eye_lights_a_sharp_sheen_slab_alike_in_both_renderers() {
    let stacks: Vec<Vec<Value>> = [0.05, 0.1, 0.15]
        .map(|roughness| {
            vec![
                json!({"kind": "base", "color": [0, 0, 0]}),
                json!({"kind": "sheen", "roughness": roughness}),
            ]
        })
        .to_vec();
    let from = [1.0, 3.0];
    let docs = from.map(|degrees| {
        let mut doc = plates_seen_from(degrees, &stacks);
        let items = &mut doc["items"];
        items["sky"]["params"] = json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1]});
        items["lamp"] = json!({"id": "lamp", "name": "lamp", "layer": "main", "order": "b0", "kind": "light.sun@1",
            "params": {"illuminance": 1, "shadow": false}, "at": {"rot": [-2, 0, 0]}});
        doc
    });
    let [raster, traced] = in_both("lamp", &docs);
    let middle_row = ACROSS / 2 * ACROSS;
    for (degrees, (raster, traced)) in from.iter().zip(raster.iter().zip(&traced)) {
        for (k, stack) in stacks.iter().enumerate() {
            let [raster, traced] = [raster, traced].map(|f| ring_means(f, middle_row + k)[0]);
            assert!(
                traced > WITHIN && (raster / traced - 1.0).abs() < 0.04,
                "{degrees} degrees from edge-on: {} reads {raster:.4} in raster, {traced:.4} in a final",
                stack[1]
            );
        }
    }
}
