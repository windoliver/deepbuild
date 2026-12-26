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
    asked(root, json!({"panel": "main"}), asks.collect())
}

fn asked(root: &Path, doc: Value, mut calls: Vec<Value>) -> Vec<Value> {
    for call in &mut calls {
        call["doc"] = json!(DOC);
        if call.get("call").is_none() {
            call["call"] = json!("deep_show");
            call["session"] = json!("sess-alpha");
        }
    }
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 640, 640]}},
        "docs": {DOC: doc},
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
    halves(&root.join(&sha[..2]).join(&sha[2..]))
}

fn halves(png: &Path) -> [f64; 2] {
    let png = std::fs::read(png).expect("the stored frame");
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
fn a_mirror_whose_probe_sees_a_wall_shows_the_pattern_and_the_picture_its_lamp_casts() {
    let root = store("mirrored");
    let mirrored = |kind: &str, shape: Value| {
        let mut wall = lit_wall(kind, shape);
        let items = wall["items"].as_object_mut().expect("items");
        items["cam"]["params"] = json!({"projection": "perspective", "position": [0, 0, 1.5],
            "target": [0, 0, 3], "fov": 40, "near": 0.05, "far": 100});
        for (id, kind, params, z) in [
            (
                "steel",
                "material@1",
                json!({"base_color": [1, 1, 1, 1], "metallic": 1, "roughness": 0}),
                0.0,
            ),
            ("mirror", "mark.box@1", json!({"size": [4, 4, 0.02]}), 3.0),
            (
                "seen",
                "light.probe@1",
                json!({"type": "reflection", "size": [8, 8, 8]}),
                1.5,
            ),
        ] {
            items.insert(id.into(), json!({"id": id, "name": id, "order": format!("b{id}"), "kind": kind, "params": params}));
            if z > 0.0 {
                items[id]["at"] = json!({"pos": [0, 0, z]});
            }
        }
        items["mirror"]["material"] = json!("steel");
        wall
    };
    let shapes = [
        ("light.spot@1", json!({})),
        ("light.spot@1", json!({"function": "half"})),
        ("light.area@1", json!({"emission": "screen"})),
    ];
    let walls = shapes.iter().map(|(k, s)| mirrored(k, s.clone()));
    let replies = shown(&root, walls.collect(), &DRAWN);
    let [bare, patterned, pictured] = [0, 1, 2].map(|i| sides(&root, &replies[i]));
    std::fs::remove_dir_all(&root).ok();
    assert!(
        bare[0] > 0.0 && (bare[0] / bare[1] - 1.0).abs() < 0.02,
        "a bare lamp lights both sides of the mirrored wall alike: {bare:?}"
    );
    for (name, [left, right]) in [("pattern", patterned), ("picture", pictured)] {
        assert!(
            right * 1.2 < left,
            "the {name} lights the wall's right side, which the mirror shows on the left: {left} {right}"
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
    let day = include_str!("../../deep-canvas-marks/looks/clean.json");
    let day: Value = serde_json::from_str(day).expect("the shipped look reads");
    let mut night = day.clone();
    night["themes"]["light"] = day["themes"]["dark"].clone();
    let worn = [day, night].map(|look| {
        let mut wall = lit_wall("light.area@1", json!({"emission": "screen"}));
        let sha = put(&root, look.to_string().as_bytes());
        wall["look"] = json!({"asset": "clean@1"});
        wall["assets"] = json!({"clean": {"sha256": sha, "license": "Apache-2.0"}});
        wall["items"]["screen"]["params"]["content"]["right"] = json!({"kind": "rect@1", "order": "a1",
            "params": {"box": [50, 0, 50, 100], "paint": {"fill": {"role": "ink"}}}});
        wall
    });
    let replies = shown(&root, worn.to_vec(), &DRAWN);
    let [day, night] = [0, 1].map(|i| sides(&root, &replies[i]));
    std::fs::remove_dir_all(&root).ok();
    assert!(day[0] * 1.2 < day[1], "white on the left half: {day:?}");
    assert!(
        night[1] * 1.2 < night[0],
        "white on the right half: {night:?}"
    );
}

#[test]
fn a_films_blurred_frame_keeps_the_pattern_and_the_picture_of_a_moving_lamp() {
    let root = store("blurred");
    let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    look["motion_blur"] = json!({"shutter_angle": 180, "samples": 4, "adaptive": false});
    let sha = put(&root, look.to_string().as_bytes());
    let license = json!({"id": "Apache-2.0", "terms": "Apache License, version 2.0.", "shareable": true,
        "credit": "Made by deep-show's tests."});
    for (name, shape) in [
        ("pattern", json!({"function": "half"})),
        ("picture", json!({"emission": "screen"})),
    ] {
        let mut wall = lit_wall("light.area@1", shape);
        wall["look"] = json!({"asset": "clean@1"});
        wall["assets"] = json!({"clean": {"sha256": sha, "license": license}});
        wall["requires"]["modules"]["motion"] = json!("^1");
        wall["channels"] = json!({"rise": {"target": "items/lamp/at/pos/1", "type": "f32", "keys": {
            "k0": {"t": "0s", "value": -0.1, "interp": "linear"},
            "k1": {"t": "2s", "value": 0.1, "interp": "linear"}}}});
        let film = root.join(name);
        let still = json!({"call": "export", "out": film, "range": {"still": {"t": "1s"}},
            "video": {"codec": "png_seq"}});
        let calls = vec![json!({"document": wall}), still];
        let replies = asked(&root, json!({"panel": "main"}), calls);
        assert_eq!(replies[1]["outcome"], "exported", "{replies:?}");
        let files = std::fs::read_dir(&film)
            .expect("the film's folder")
            .flatten();
        let mut frames = files
            .map(|f| f.path())
            .filter(|f| f.extension().is_some_and(|e| e == "png"));
        let [left, right] = halves(&frames.next().expect("the film's one frame"));
        assert!(
            left * 1.2 < right,
            "the {name} lights the right side, not the left: {left} {right}"
        );
    }
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn an_edit_near_a_pattern_is_checked_with_all_its_graphs_read() {
    let root = store("patches");
    let group = |steps: Value| {
        json!({"about": "Passes part of what it is given.", "inputs": {"x": "f32"}, "outputs": {"y": "f32"},
            "steps": steps})
    };
    let mul = |a: &str, b: Value| json!({"op": "mul@1", "args": {"a": a, "b": b}});
    let call = |name: &str, x: Value| json!({"op": "use@1", "args": {"name": name, "x": x}});
    let mut coated = graph(json!({"g": call("inner", json!(0.5)), "c": mul("g.y", json!(1))}));
    coated["outputs"] = json!({"coat": "c"});
    let faded = graph(json!({
        "u": {"op": "split@1", "args": {"x": "uv", "pick": "x"}},
        "g": call("dimmed", json!("u")),
        "out": {"op": "compose@1", "args": {"x": "g.y", "y": "g.y", "z": "g.y"}}
    }));
    let dimmed = group(json!({"g": call("inner", json!("x")), "y": mul("g.y", json!(1))}));
    let added = [
        ("crane", "frame@1", json!({})),
        (
            "inner",
            "op.group@1",
            group(json!({"y": mul("x", json!(0.5))})),
        ),
        ("dimmed", "op.group@1", dimmed),
        ("faded", "gpu.material@1", faded),
        ("coated", "gpu.material@1", coated),
        ("paint", "material@1", json!({"op": "coated"})),
    ];
    let mut wall = lit_wall("light.spot@1", json!({"function": "faded"}));
    for (n, (id, kind, params)) in added.into_iter().enumerate() {
        let order = format!("b{n}");
        wall["items"][id] =
            json!({"id": id, "name": id, "kind": kind, "order": order, "params": params});
    }
    wall["items"]["lamp"]["parent"] = json!("crane");
    for item in wall["items"].as_object_mut().expect("items").values_mut() {
        item["layer"] = json!("mine");
    }
    wall["layers"] =
        json!({"mine": {"writer": "agent:thread-alpha", "title": "Mine", "order": "a0"}});
    let edit = |n: u8, id: &str, at: &str, value: Value| {
        json!({"patch": {"patch": format!("01JB6326P0000000000000000{n}"), "doc": DOC, "base": n, "reason": "test",
            "ops": [{"op": "set", "id": id, "path": format!("items/{id}/{at}"), "value": value}]}})
    };
    let pulsing = json!({
        "s": {"op": "sin@1", "args": {"x": "now"}}, "now": {"op": "t@1", "args": {}},
        "a": {"op": "abs@1", "args": {"x": "s"}}, "y": mul("x", json!("a"))
    });
    let read = || json!({"call": "read"});
    let calls = vec![
        edit(0, "lamp", "at/pos", json!([0.1, 0, 1])),
        edit(1, "crane", "at", json!({"pos": [0.1, 0, 0]})),
        read(),
        edit(2, "paint", "params/coat", json!(0.5)),
        read(),
        edit(3, "inner", "params/steps", pulsing),
    ];
    let given = json!({"panel": "main", "document": wall});
    let replies = asked(&root, given, calls);
    std::fs::remove_dir_all(&root).ok();
    let outcomes = [0, 1, 3, 5].map(|i| replies[i]["outcome"].clone());
    assert_eq!(
        outcomes,
        ["applied", "applied", "applied", "refused"],
        "{replies:?}"
    );
    let codes = |reply: &Value| -> Vec<Value> {
        let issues = reply["issues"].as_array().into_iter().flatten();
        issues.map(|i| i["code"].clone()).collect()
    };
    assert_eq!(codes(&replies[2]), ["operator_kind_rule"]);
    assert_eq!(codes(&replies[4]), Vec::<Value>::new());
    assert_eq!(codes(&replies[5]), ["light_function.unstable"]);
}
