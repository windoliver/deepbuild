use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB6326000000000000000001";

fn store(test: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("deep-show-6326-{test}-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the store");
    root
}

fn left_half_white(root: &Path) -> String {
    let white_left = |x, _| image::Rgb([if x < 32 { 255 } else { 0 }; 3]);
    let mut png = Vec::new();
    image::RgbImage::from_fn(64, 64, white_left)
        .write_to(&mut png, image::ImageFormat::Png)
        .expect("a PNG");
    let sha = format!("{:x}", Sha256::digest(&png));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the picture's folder");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), &png).expect("the picture");
    sha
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

fn shown(root: &Path, documents: Vec<Value>) -> Vec<Value> {
    let calls = documents.into_iter().map(|document| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "t": "0s",
            "size": [64, 64], "include": ["pixels", "issues"]})
    });
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 640, 640]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": calls.collect::<Vec<_>>(),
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
        (
            json!({"emission": "0".repeat(64)}),
            "asset_missing",
            "emission",
        ),
        (json!({"emission": "monitor"}), "out_of_range", "emission"),
    ];
    let documents = shapes
        .iter()
        .map(|(s, ..)| lit_wall("light.area@1", s.clone()));
    let replies = shown(&root, documents.collect());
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
