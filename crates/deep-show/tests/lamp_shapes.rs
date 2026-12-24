use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB6326000000000000000001";
const DRAWN: [&str; 2] = ["pixels", "issues"];

fn store(test: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("deep-show-6326-{test}-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the store");
    root
}

fn put(root: &Path, bytes: &[u8]) -> String {
    let sha = format!("{:x}", Sha256::digest(bytes));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the file's folder");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), bytes).expect("the file is kept");
    sha
}

fn left_half_white(root: &Path) -> String {
    let white_left = |x, _| image::Rgb([if x < 32 { 255 } else { 0 }; 3]);
    let mut png = Vec::new();
    image::RgbImage::from_fn(64, 64, white_left)
        .write_to(&mut png, image::ImageFormat::Png)
        .expect("a PNG");
    put(root, &png)
}

fn graph(steps: Value) -> Value {
    json!({"origin": "composed", "about": "What a lamp shines through.", "inputs": {}, "steps": steps,
        "outputs": {"filter": "out"}, "cost": {"ns_per_px": 50}})
}

fn lit_wall(kind: &str, shape: Value) -> Value {
    let (mut lamp, at) = match kind {
        "light.spot@1" => (json!({"power": 20, "outer": 30}), [0.0, 0.0, 1.0]),
        _ => (json!({"power": 2, "size": [0.6, 0.6]}), [0.0, 0.0, 0.4]),
    };
    let fields = lamp.as_object_mut().expect("params");
    fields.extend(shape.as_object().expect("fields").clone());
    let half = json!({
        "u": {"op": "split@1", "args": {"x": "uv", "pick": "x"}},
        "past": {"op": "gt@1", "args": {"a": "u", "b": 0.5}},
        "on": {"op": "select@1", "args": {"cond": "past", "t": 1, "f": 0}},
        "out": {"op": "compose@1", "args": {"x": "on", "y": "on", "z": "on"}}
    });
    let pulse = json!({
        "s": {"op": "sin@1", "args": {"x": "t"}},
        "v": {"op": "abs@1", "args": {"x": "s"}},
        "out": {"op": "compose@1", "args": {"x": "v", "y": "v", "z": "v"}}
    });
    let drawing = json!({"left": {"kind": "rect@1", "order": "a0",
        "params": {"box": [0, 0, 50, 100], "paint": {"fill": {"role": "ground"}}}}});
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5],
            "target": [0, 0, 0], "view_width": 1.1, "near": 0.05, "far": 100}},
        "night": {"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
            "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
        "chalk": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1}},
        "wall": {"kind": "mark.box@1", "params": {"size": [2, 2, 0.02]}, "at": {"pos": [0, 0, -0.01]},
            "material": "chalk"},
        "monitor": {"kind": "display@1", "params": {"size": [0.6, 0.6], "paint": {"fill": {"role": "ink"}}},
            "at": {"pos": [3, 0, 0]}},
        "screen": {"kind": "inset@1", "params": {"face": "monitor#screen", "size": [0.5, 0.5],
            "px_per_unit": 200, "content": drawing}},
        "half": {"kind": "gpu.material@1", "params": graph(half)},
        "pulse": {"kind": "gpu.material@1", "params": graph(pulse)},
        "lamp": {"kind": kind, "params": lamp, "at": {"pos": at}}
    });
    let named = items.as_object_mut().expect("items").iter_mut();
    for (order, (id, item)) in named.enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{order}"));
    }
    json!({"format": 1, "profile": "scene", "title": "A lamp", "description": "A lamp lights a wall.",
        "size": [64, 64], "camera": "cam", "transport": {"span": "2s"},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}, "items": items})
}

fn shown(root: &Path, documents: Vec<Value>, include: &[&str]) -> Vec<Value> {
    let documents = documents.into_iter();
    let asks = documents.map(
        |document| json!({"document": document, "t": "0s", "size": [64, 64], "include": include}),
    );
    asked(root, asks.collect())
}

fn asked(root: &Path, mut calls: Vec<Value>) -> Vec<Value> {
    for call in &mut calls {
        call["call"] = json!("deep_show");
        call["session"] = json!("sess-alpha");
        call["doc"] = json!(DOC);
    }
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 640, 640]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": calls,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    answer["replies"].as_array().expect("replies").clone()
}

fn sides(root: &Path, reply: &Value) -> [f64; 2] {
    let sha = reply["snapshots"][0]["sha256"].as_str();
    let sha = sha.unwrap_or_else(|| panic!("the lamp's frame is drawn: {reply}"));
    let png = std::fs::read(root.join(&sha[..2]).join(&sha[2..])).expect("the stored frame");
    let frame = image::load_from_memory(&png).expect("a PNG").to_luma8();
    let middle = frame.width() / 2;
    let mut sum = [0.0; 2];
    for (x, _, p) in frame.enumerate_pixels() {
        sum[usize::from(x >= middle)] += f64::from(p.0[0]);
    }
    sum
}

#[test]
fn a_lamp_shines_through_its_pattern_and_its_picture_in_the_app_s_own_frames() {
    let root = store("shapes");
    let picture = left_half_white(&root);
    let bare = shown(
        &root,
        ["light.spot@1", "light.area@1"]
            .map(|k| lit_wall(k, json!({})))
            .to_vec(),
        &DRAWN,
    );
    let shapes = [
        ("light.spot@1", json!({"function": "half"})),
        ("light.area@1", json!({"function": "half"})),
        ("light.area@1", json!({"emission": picture})),
        (
            "light.area@1",
            json!({"emission": "screen", "emission_size": 32}),
        ),
    ];
    let shaped = shown(
        &root,
        shapes.iter().map(|(k, s)| lit_wall(k, s.clone())).collect(),
        &DRAWN,
    );
    let read = |replies: &[Value]| replies.iter().map(|r| sides(&root, r)).collect::<Vec<_>>();
    let (bare, shaped) = (read(&bare), read(&shaped));
    std::fs::remove_dir_all(&root).ok();
    for [left, right] in bare {
        assert!(
            (left / right - 1.0).abs() < 0.02,
            "a bare lamp lights both sides alike: {left} {right}"
        );
    }
    for ([left, right], (kind, shape)) in shaped.iter().zip(&shapes) {
        assert!(
            left * 1.2 < *right,
            "{kind} {shape}: the right side is lit, not the left: {left} {right}"
        );
    }
}

#[test]
fn a_lamp_whose_pattern_or_picture_cannot_shape_it_is_refused_by_name() {
    let root = store("refusals");
    let shapes = [
        (
            json!({"function": "nobody"}),
            "light_function.invalid",
            "function",
        ),
        (
            json!({"function": "chalk"}),
            "light_function.invalid",
            "function",
        ),
        (
            json!({"function": "pulse"}),
            "light_function.unstable",
            "function",
        ),
        (json!({"emission": "monitor"}), "out_of_range", "emission"),
        (
            json!({"emission": "screen", "shape": "disk"}),
            "out_of_range",
            "shape",
        ),
        (
            json!({"emission": "0".repeat(64)}),
            "asset_missing",
            "emission",
        ),
    ];
    let wall = |shape: &Value| lit_wall("light.area@1", shape.clone());
    let (missing, wrong) = shapes.split_last().expect("shapes");
    let mut replies = shown(
        &root,
        wrong.iter().map(|(s, ..)| wall(s)).collect(),
        &["issues"],
    );
    replies.extend(shown(&root, vec![wall(&missing.0)], &DRAWN));
    std::fs::remove_dir_all(&root).ok();
    for (reply, (shape, code, field)) in replies.iter().zip(shapes) {
        let path = json!(format!("items/lamp/params/{field}"));
        let issues = reply["issues"].as_array().into_iter().flatten();
        let named: Vec<_> = issues
            .filter(|i| i["path"] == path)
            .map(|i| i["code"].clone())
            .collect();
        assert_eq!(named, [code], "{shape}: {reply}");
    }
}

#[test]
fn seventeen_lamps_shine_through_one_pattern() {
    let root = store("many");
    let mut wall = lit_wall("light.spot@1", json!({"function": "half"}));
    for i in 0..16 {
        let mut lamp = wall["items"]["lamp"].clone();
        let id = format!("lamp{i}");
        lamp["id"] = json!(id);
        lamp["order"] = json!(format!("b{i}"));
        wall["items"][&id] = lamp;
    }
    let replies = shown(&root, vec![wall], &DRAWN);
    let [left, right] = sides(&root, &replies[0]);
    std::fs::remove_dir_all(&root).ok();
    assert!(left * 1.2 < right, "the right side is lit: {left} {right}");
}

#[test]
fn a_screen_shines_in_the_colors_of_the_look_it_is_drawn_in() {
    let root = store("looks");
    let clean = include_str!("../../deep-canvas-marks/looks/clean.json");
    let clean = put(&root, clean.as_bytes());
    let themed = |theme: &str| {
        let mut wall = lit_wall("light.area@1", json!({"emission": "screen"}));
        wall["look"] = json!({"asset": "clean@1", "theme": theme});
        wall["assets"] = json!({"clean": {"sha256": clean, "license": "Apache-2.0"}});
        wall["items"]["screen"]["params"]["content"]["right"] = json!({"kind": "rect@1", "order": "a1",
            "params": {"box": [50, 0, 50, 100], "paint": {"fill": {"role": "ink"}}}});
        wall
    };
    let replies = shown(&root, vec![themed("light"), themed("dark")], &DRAWN);
    let [light, dark] = [0, 1].map(|i| sides(&root, &replies[i]));
    std::fs::remove_dir_all(&root).ok();
    assert!(
        light[0] * 1.2 < light[1],
        "white on the left half: {light:?}"
    );
    assert!(dark[1] * 1.2 < dark[0], "white on the right half: {dark:?}");
}

#[test]
fn a_patch_reads_a_lamp_with_every_graph_its_pattern_calls() {
    let root = store("patches");
    let mut wall = lit_wall("light.spot@1", json!({"function": "faded"}));
    let mut faded = wall["items"]["half"].clone();
    faded["id"] = json!("faded");
    faded["params"] = graph(json!({
        "u": {"op": "split@1", "args": {"x": "uv", "pick": "x"}},
        "g": {"op": "use@1", "args": {"name": "dimmed", "x": "u"}},
        "out": {"op": "compose@1", "args": {"x": "g.y", "y": "g.y", "z": "g.y"}}
    }));
    let mut dimmed = faded.clone();
    dimmed["id"] = json!("dimmed");
    dimmed["kind"] = json!("op.group@1");
    dimmed["params"] = json!({"about": "Half of what it is given.", "inputs": {"x": "f32"}, "outputs": {"y": "f32"},
        "steps": {"y": {"op": "mul@1", "args": {"a": "x", "b": 0.5}}}});
    wall["items"]["faded"] = faded;
    wall["items"]["dimmed"] = dimmed;
    let pulsing = json!({
        "s": {"op": "sin@1", "args": {"x": "now"}}, "now": {"op": "t@1", "args": {}},
        "a": {"op": "abs@1", "args": {"x": "s"}}, "y": {"op": "mul@1", "args": {"a": "x", "b": "a"}}
    });
    let patch = |n: u8, id: &str, at: &str, value: Value| {
        json!({"patch": {"patch": format!("01JB6326P0000000000000000{n}"), "doc": DOC, "base": n, "reason": "test",
            "ops": [{"op": "set", "id": id, "path": format!("items/{id}/{at}"), "value": value}]}})
    };
    let asks = vec![
        json!({"document": wall}),
        patch(1, "lamp", "at/pos", json!([0.1, 0, 1])),
        patch(2, "dimmed", "params/steps", pulsing),
    ];
    let replies = asked(&root, asks);
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(
        replies[1]["outcome"], "applied",
        "the lamp moves: {}",
        replies[1]
    );
    assert_eq!(replies[2]["outcome"], "refused", "{}", replies[2]);
    let mut codes = replies[2]["issues"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|i| &i["code"]);
    assert!(
        codes.any(|c| c == "light_function.unstable"),
        "{}",
        replies[2]
    );
}
