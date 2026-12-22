#![cfg(target_os = "macos")]

use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIDE: usize = 64;
const FLOOR: f64 = 0.8;

fn floor_under_a_colored_block() -> Value {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 0.5], "target": [0, 0, 0],
                                               "view_width": 1, "near": 0.05, "far": 10}},
        "sky": {"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
        "sun": {"kind": "light.sun@1", "params": {"illuminance": std::f64::consts::PI, "color": [1, 1, 1], "shadow": true, "angle": 0},
                "at": {"rot": [0, 0, 0]}},
        "white": {"kind": "material@1", "params": {"base_color": [FLOOR, FLOOR, FLOOR, 1], "roughness": 1, "specular_level": 0}},
        "glass": {"kind": "material@1", "params": {"base_color": [1, 0.6, 0.3, 1], "transmission": 1, "roughness": 0, "ior": 1.5,
                                                   "shadow": "colored"}},
        "floor": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.1]}, "at": {"pos": [0, 0, -0.05]}, "material": "white"},
        "block": {"kind": "mark.box@1", "params": {"size": [1, 1, 0.5]}, "at": {"pos": [0, 0, 1]}, "material": "glass"},
    });
    for (k, (id, item)) in items.as_object_mut().expect("items").iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "colored-block", "profile": "scene", "title": "A floor under colored glass",
        "description": "A #2773 fixture: a white floor in the sun under a thick block of colored glass.",
        "size": [SIDE, SIDE], "camera": "cam", "seed": 2773, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn reds_of_a_final(doc: &Value) -> Vec<f32> {
    let dir = std::env::temp_dir().join(format!("deep-2773-block-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let path = dir.join("doc.json");
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(doc);
    let call = json!({"call": "view3d", "class": "export", "doc": path, "look": look, "size": [SIDE, SIDE], "fps": 30,
                      "from": 0, "frames": 1, "capture": "every", "targets": ["linear"],
                      "export": {"frames": "path_traced", "path": {"samples": 64, "denoise": "none"}, "match": {"iou": 0, "exposure": 100}}});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": dir, "calls": [call]});
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let name = answer["replies"][0]["frames"][0]["linear"]
        .as_str()
        .unwrap_or_else(|| panic!("the final's linear frame: {answer}"));
    let frame = std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear frame");
    std::fs::remove_dir_all(&dir).expect("the test's folder is removed");
    frame
        .as_chunks::<16>()
        .0
        .iter()
        .map(|px| f32::from_le_bytes([px[0], px[1], px[2], px[3]]))
        .collect()
}

#[test]
fn light_that_reflects_inside_a_colored_block_is_not_counted_a_second_time_on_the_floor_below() {
    let mut reds = reds_of_a_final(&floor_under_a_colored_block());
    reds.sort_by(f32::total_cmp);
    let (middle, brightest) = (reds[reds.len() / 2], reds[reds.len() - 1]);
    assert!(
        (f64::from(middle) / FLOOR - 1.0).abs() < 0.05,
        "the block lets all red light through to the floor: its middle pixel reads {middle}, not {FLOOR}"
    );
    assert!(
        brightest < 1.25 * middle,
        "the brightest pixel of the floor reads {brightest}, {:.1} times the middle one's {middle}",
        brightest / middle
    );
}
