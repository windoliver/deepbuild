#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIZE: [u32; 2] = [320, 240];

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
    let call = json!({"call": "view3d", "doc": written, "look": look, "size": SIZE, "fps": 60,
        "from": from, "frames": frames, "capture": "every", "targets": ["final"]});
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
    let dir: PathBuf = std::env::temp_dir().join(format!("deep-6000-dof-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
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
    let dir: PathBuf = std::env::temp_dir().join(format!("deep-6000-rest-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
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
