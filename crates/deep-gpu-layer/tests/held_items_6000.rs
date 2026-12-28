#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const SIZE: [u32; 2] = [320, 240];

fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-6000-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn far_tile_past_a_near_tool(blurred: bool) -> Value {
    let block = |id: &str, order: &str, side: f64, at: [f64; 3]| {
        json!({"id": id, "kind": "mark.box@1", "name": id, "order": order, "at": {"pos": at},
            "params": {"size": [side, side, side], "paint": {"fill": {"role": "accent"}}}})
    };
    let mut doc = json!({
        "format": 1, "profile": "scene", "title": "A tile far past a tool in hand",
        "description": "A lens focused near, a tile far behind it and a tool the camera holds.",
        "size": SIZE, "camera": "cam", "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
        "budget": {"class": "showpiece"}, "transport": {"span": "1s"},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0", "params": {
                "projection": "perspective", "position": [0, 1, 0], "target": [0, 1, -1],
                "near": 0.05, "far": 100, "aperture": {"f_stop": 1.4, "blades": 0},
                "lens": {"focal_length": 50, "sensor": [36, 24], "fit": "horizontal"}}},
            "tile": block("tile", "b0", 1.0, [0.8, 1.2, -8.0]),
            "tool": block("tool", "b1", 0.04, [-0.08, 0.0, -0.4]),
        },
    });
    doc["items"]["tool"]["held"] = json!({"camera": "cam", "fov": 40});
    if blurred {
        doc["items"]["fx"] = json!({"id": "fx", "kind": "effect@1", "name": "fx", "order": "c0",
            "params": {"kind": "dof", "dof": {"focus": 1, "max_coc": 24}}});
    }
    doc
}

fn look() -> Value {
    json!({"roles": {"ground": "#101114", "accent": "#d08030"}, "bloom": "none", "ao": "none",
        "ground_3d": {"kind": "grid", "height": 0, "spacing": 1, "major_every": 5, "width": 1}})
}

fn in_store(dir: &Path, key: &str) -> PathBuf {
    dir.join(&key[..2]).join(&key[2..])
}

fn stored(dir: &Path, bytes: &[u8]) -> String {
    let key = format!("{:x}", Sha256::digest(bytes));
    std::fs::create_dir_all(dir.join(&key[..2])).expect("the store's folder");
    std::fs::write(in_store(dir, &key), bytes).expect("the bytes are stored");
    key
}

fn drawn(dir: &Path, name: &str, doc: &Value) -> image::RgbaImage {
    last_of(dir, name, doc, look(), [0, 1])
}

fn last_of(
    dir: &Path,
    name: &str,
    doc: &Value,
    look: Value,
    [from, frames]: [u32; 2],
) -> image::RgbaImage {
    let written = dir.join(format!("{name}.json"));
    std::fs::write(&written, doc.to_string()).expect("the document is written");
    let print = doc.pointer("/items/print/params/maps/base_color");
    let textures: serde_json::Map<String, Value> = (print.and_then(Value::as_str).into_iter())
        .map(|key| (key.to_string(), json!(in_store(dir, key))))
        .collect();
    let call = json!({"call": "view3d", "doc": written, "look": look, "size": SIZE, "fps": 60,
        "from": from, "frames": frames, "capture": "every", "targets": ["final"], "store": dir,
        "assets": textures});
    let line = json!({"out": dir, "calls": [call]}).to_string();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    let picture = answer["replies"][0]["frames"]
        .as_array()
        .and_then(|f| f.last()?["final"].as_str());
    let picture = picture.unwrap_or_else(|| panic!("no picture: {answer}"));
    let file = dir.join(format!("{picture}.png"));
    image::open(&file).expect("the frame's PNG").to_rgba8()
}

fn changed(a: &image::RgbaImage, b: &image::RgbaImage, columns: std::ops::Range<u32>) -> usize {
    let differs = |p: &(u32, u32, &image::Rgba<u8>)| b.get_pixel(p.0, p.1) != p.2;
    let within = a.enumerate_pixels().filter(|p| columns.contains(&p.0));
    within.filter(differs).count()
}

#[test]
fn a_lens_blurs_what_is_out_of_focus_over_a_ground_grid_and_leaves_a_held_tool_sharp() {
    let dir = folder("dof");
    let sharp = drawn(&dir, "sharp", &far_tile_past_a_near_tool(false));
    let blurred = drawn(&dir, "blurred", &far_tile_past_a_near_tool(true));
    let _ = std::fs::remove_dir_all(&dir);
    let tile = changed(&sharp, &blurred, 180..320);
    assert!(tile > 200, "{tile} pixels of the far tile's side changed");
    let mut tool = 0;
    for (x, y, p) in sharp.enumerate_pixels().filter(|p| p.0 < 140) {
        let held = p[0] > 40 && p[0] / 2 > p[2];
        tool += usize::from(held);
        assert!(
            !held || blurred.get_pixel(x, y) == p,
            "the tool's pixel {x}, {y} changed"
        );
    }
    assert!(tool > 200, "the tool draws on {tool} pixels");
}

#[test]
fn a_held_tool_that_moves_before_a_still_scene_leaves_no_trail_in_a_view_that_settles() {
    let dir = folder("rest");
    let mut doc = far_tile_past_a_near_tool(false);
    doc["requires"]["modules"]["motion"] = json!("^1");
    doc["channels"] = json!({"push": {"target": "items/tool/at/pos/0", "type": "f32", "keys": {
        "k0": {"t": "0s", "value": -0.08}, "k1": {"t": "1s", "value": 0.4}}}});
    let mut settles = look();
    settles["samples"] = json!({"live": 1, "export": 8, "at_rest": "settle"});
    let played = last_of(&dir, "played", &doc, settles.clone(), [0, 5]);
    let alone = last_of(&dir, "alone", &doc, settles, [4, 1]);
    let _ = std::fs::remove_dir_all(&dir);
    let trail = changed(&played, &alone, 0..SIZE[0]);
    assert_eq!(trail, 0, "{trail} pixels keep the tool's earlier places");
}

fn in_the_hand(id: &str, kind: &str, at: [f64; 3], params: Value) -> Value {
    json!({"id": id, "kind": kind, "name": id, "order": id, "at": {"pos": at}, "params": params})
}

fn at_arms_length(parts: &[Value], held: bool) -> Value {
    let mut doc = far_tile_past_a_near_tool(false);
    doc["requires"]["modules"]["motion"] = json!("^1");
    doc["requires"]["modules"]["data"] = json!("^1");
    doc["requires"]["modules"]["vector"] = json!("^1");
    let items = doc["items"].as_object_mut().expect("the items");
    items.remove("tool");
    items["cam"]["params"] = json!({"projection": "perspective", "position": [0, 1, 0],
        "target": [0, 1, -1], "near": 0.05, "far": 100, "fov": 60});
    items["tile"]["at"] = json!({"pos": [0, 1, -3], "rot": [0, 45, 0]});
    for part in parts {
        let mut part = part.clone();
        if part["at"].is_null() {
            part.as_object_mut().expect("an item").remove("at");
        } else if held {
            part["held"] = json!({"camera": "cam", "fov": 60, "depth": [0.05, 100]});
        } else {
            let y = part["at"]["pos"][1].as_f64().expect("a height");
            part["at"]["pos"][1] = json!(y + 1.0);
        }
        let id = part["id"].as_str().expect("an ID").to_string();
        items.insert(id, part);
    }
    doc
}

fn rising_block() -> Value {
    let block = json!({"size": [0.3, 0.2, 0.3], "paint": {"fill": {"role": "accent"}}});
    let mut block = in_the_hand("block", "slab@1", [0.0, -0.1, -1.0], block);
    block["at"]["rot"] = json!([0, 45, 0]);
    block
}

fn inked(edges: Value) -> Value {
    let mut look = look();
    look["edges"] = edges;
    look["roles"]["ink"] = json!("#f0f0f0");
    look["roles"]["muted"] = json!("#ff00ff");
    look
}

fn pixels_that_differ_in_the_hand(dir: &Path, parts: &[Value]) -> usize {
    let look = inked(json!("none"));
    let rising = parts[0]["id"].as_str().expect("an ID");
    let [held, plain] = [true, false].map(|held| {
        let mut doc = at_arms_length(parts, held);
        let height = doc["items"][rising]["at"]["pos"][1].as_f64().expect("a height");
        doc["channels"] = json!({"lift": {"target": format!("items/{rising}/at/pos/1"), "type": "f32", "keys": {
            "k0": {"t": "0s", "value": height}, "k1": {"t": "1s", "value": height + 0.3}}}});
        last_of(dir, "rising", &doc, look.clone(), [30, 1])
    });
    let empty = last_of(dir, "empty", &at_arms_length(&[], true), look, [30, 1]);
    let _ = std::fs::remove_dir_all(dir);
    let shown = changed(&held, &empty, 0..SIZE[0]);
    assert!(shown > 200, "what the camera holds draws on {shown} pixels");
    changed(&held, &plain, 0..SIZE[0])
}

#[test]
fn a_held_drawing_with_hidden_edges_draws_as_it_does_in_the_scene() {
    let edges = json!({"width": 3, "paint": {"fill": {"role": "ink"}}, "edges": {"of": "block", "kind": "all"},
        "hidden": {"dash": [4, 4], "paint": {"fill": {"role": "muted"}}}});
    let parts = [
        rising_block(),
        in_the_hand("outline", "mark.line@1", [0.0; 3], edges),
    ];
    assert_eq!(pixels_that_differ_in_the_hand(&folder("hidden"), &parts), 0);
}

#[test]
fn a_held_trail_fades_as_it_does_in_the_scene() {
    let wake = json!({"width": 12, "paint": {"fill": {"role": "ink"}},
        "trail": {"of": "block", "span": 0.5, "segments": 8, "fade": 1}});
    let parts = [
        rising_block(),
        in_the_hand("wake", "mark.line@1", [0.0; 3], wake),
    ];
    assert_eq!(pixels_that_differ_in_the_hand(&folder("trail"), &parts), 0);
}

#[test]
fn a_held_block_drawn_in_ink_shows_its_own_lines_and_none_from_behind_it() {
    const WIDTH: u32 = 2;
    const REACH: u32 = 2 * WIDTH;
    let dir = folder("ink");
    let look = inked(json!({"width": WIDTH, "role": "ink"}));
    let frame = |parts: &[Value], held: bool, tile: bool| {
        let mut doc = at_arms_length(parts, held);
        if !tile {
            doc["items"]
                .as_object_mut()
                .expect("the items")
                .remove("tile");
        }
        last_of(&dir, "ink", &doc, look.clone(), [0, 1])
    };
    let mut block = rising_block();
    block["at"]["pos"] = json!([0.1, 0.05, -1.0]);
    let block = [block];
    let [held, plain] = [true, false].map(|held| frame(&block, held, false));
    let before_the_tile = frame(&block, true, true);
    let empty = frame(&[], true, false);
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(changed(&held, &plain, 0..SIZE[0]), 0, "its own lines");
    let covers = |x: u32, y: u32| held.get_pixel(x, y) != empty.get_pixel(x, y);
    let past_the_reach_of_what_is_behind = |x: u32, y: u32| {
        let near = |at: u32, of: u32| at.saturating_sub(REACH)..(at + REACH + 1).min(of);
        near(y, SIZE[1]).all(|v| near(x, SIZE[0]).all(|u| covers(u, v)))
    };
    let inside: Vec<_> = held
        .enumerate_pixels()
        .filter(|(x, y, _)| past_the_reach_of_what_is_behind(*x, *y))
        .collect();
    assert!(inside.len() > 2000, "{} pixels inside", inside.len());
    let from_behind = (inside.iter()).filter(|(x, y, p)| before_the_tile.get_pixel(*x, *y) != *p);
    assert_eq!(from_behind.count(), 0, "lines from behind it");
}

#[test]
fn a_held_axis_title_drawn_from_a_vector_shows_its_shape() {
    let dir = folder("title");
    let wedge = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10" width="20" height="10"><path d="M 1 1 L 19 1 L 19 9 Z" fill="#000000"/></svg>"##;
    let key = stored(&dir, wedge.as_bytes());
    let nowhere = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "name": id, "order": id, "params": params});
    let scale = |id: &str, range: &str| {
        nowhere(
            id,
            "scale@1",
            json!({"type": "linear", "domain": [-1, 1], "range": range, "nice": false}),
        )
    };
    let axes = json!({"x": "xs", "y": "ys", "z": "zs", "lengths": [0.6, 0.6, 0.6], "up": "z",
        "ticks": {"size": 0.02}, "titles": {"x": "wedge"}});
    let parts = [
        in_the_hand("axes", "axes3d@1", [0.0, 0.0, -1.0], axes),
        nowhere(
            "wedge",
            "vector@1",
            json!({"src": key, "size": [20, 10], "colors": {"#000000": "ink"}, "alt": "a wedge"}),
        ),
        scale("xs", "x"),
        scale("ys", "y"),
        scale("zs", "z"),
    ];
    assert_eq!(pixels_that_differ_in_the_hand(&dir, &parts), 0);
}

#[test]
fn a_window_on_a_second_camera_shows_the_texture_of_what_that_camera_holds() {
    let dir = folder("window");
    let print = dir.join("print.png");
    let checks = image::RgbaImage::from_fn(16, 16, |x, y| {
        image::Rgba(if (x / 4 + y / 4) % 2 == 0 {
            [220, 40, 40, 255]
        } else {
            [40, 90, 220, 255]
        })
    });
    checks.save(&print).expect("the print is written");
    let key = stored(&dir, &std::fs::read(&print).expect("the print is read"));
    let mut doc = at_arms_length(&[], true);
    let items = doc["items"].as_object_mut().expect("the items");
    let mut guard = items["cam"].clone();
    guard["id"] = json!("guard");
    guard["params"]["position"] = json!([20, 1, 0]);
    guard["params"]["target"] = json!([20, 1, -1]);
    items.insert("guard".into(), guard);
    items["tile"]["at"] = json!({"pos": [0, 1, -1.5]});
    items["tile"]["anchors"] = json!({"side": {"pos": [0, 0, 0.5]}});
    let window = json!({"face": "tile#side", "size": [0.8, 0.8], "view": {"camera": "guard"}});
    let window = json!({"id": "window", "kind": "inset@1", "name": "window", "order": "c0", "params": window});
    items.insert("window".into(), window);
    let paint = json!({"base_color": [1, 1, 1, 1], "unlit": true, "maps": {"base_color": key}});
    let paint = json!({"id": "print", "kind": "material@1", "name": "print", "order": "c1", "params": paint});
    items.insert("print".into(), paint);
    let size = json!({"size": [0.5, 0.5, 0.1], "uv0": "natural"});
    let mut poster = in_the_hand("poster", "slab@1", [20.0, 1.0, -1.0], size);
    poster["material"] = json!("print");
    let empty = last_of(&dir, "window", &doc, look(), [0, 1]);
    doc["items"]["poster"] = poster;
    let plain = last_of(&dir, "window", &doc, look(), [0, 1]);
    doc["items"]["poster"]["at"]["pos"] = json!([0, 0, -1]);
    doc["items"]["poster"]["held"] = json!({"camera": "guard", "fov": 60, "depth": [0.05, 100]});
    let held = last_of(&dir, "window", &doc, look(), [0, 1]);
    let _ = std::fs::remove_dir_all(&dir);
    let shown = changed(&plain, &empty, 0..SIZE[0]);
    assert!(shown > 200, "the window shows the poster on {shown} pixels");
    assert_eq!(changed(&held, &plain, 0..SIZE[0]), 0);
}
