#![cfg(target_os = "macos")]

use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIZE: [u32; 2] = [320, 200];

fn named_places() -> Value {
    let degrees = |values: [f64; 2]| -> Value {
        let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
        json!({"dtype": "f64", "len": 2, "data": deep_canvas::base64::encode(&bytes)})
    };
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 300, 1],
                "target": [0, 0, 0], "view_width": 320, "near": 1, "far": 1000}},
        "sky": {"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
                "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
        "map": {"kind": "projection@1", "at": {"pos": [0, 0, 0]}, "params": {
                "kind": "equirectangular", "center": [0, 0], "scale": 1, "placement": "plane"}},
        "names": {"kind": "marks@1", "params": {"mark": "text", "n": 2, "key": "place",
                "columns": {"place": {"dtype": "str", "len": 2, "data": ["HARBOR", "MARKET"]},
                            "lon": degrees([-0.6, 0.6]), "lat": degrees([0.2, -0.2])},
                "encode": {"x": {"lon": "lon", "lat": "lat", "scale": "geo"},
                           "y": {"lon": "lon", "lat": "lat", "scale": "geo"},
                           "text": {"column": "place"}},
                "size": 24, "paint": {"fill": {"role": "session_line"}}}},
    });
    for (i, (id, item)) in (items.as_object_mut().expect("items"))
        .iter_mut()
        .enumerate()
    {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{i}"));
    }
    json!({
        "format": 1, "id": "named-places", "profile": "scene", "title": "Two named places",
        "description": "Two place names on a map lying on a scene's ground.",
        "size": SIZE, "camera": "cam", "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "marks2d": "^1", "geo": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

#[test]
fn a_text_set_on_a_map_in_a_scene_draws_its_rows_in_its_own_role() {
    let dir = std::env::temp_dir().join(format!("deep-map-text-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let doc = dir.join("doc.json");
    std::fs::write(&doc, named_places().to_string()).expect("the document is written");
    let look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    let call = json!({"call": "view3d", "doc": doc, "look": look, "size": SIZE, "frames": 1,
                      "capture": [0], "targets": ["final"]});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": dir, "calls": [call]}).to_string();
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("the answer is JSON");
    let frame = answer["replies"][0]["frames"][0]["final"].as_str();
    let frame = frame.unwrap_or_else(|| panic!("the names are drawn, not refused: {answer}"));
    let pixels = image::open(dir.join(format!("{frame}.png")))
        .expect("the frame's PNG")
        .to_rgb8();
    let _ = std::fs::remove_dir_all(&dir);
    let indigo_in = |half: std::ops::Range<u32>| {
        let mut half = pixels.enumerate_pixels().filter(|(x, ..)| half.contains(x));
        half.any(|(.., p)| p[2] > 180 && p[2] > p[0] + 80 && p[2] > p[1] + 80)
    };
    assert!(indigo_in(0..SIZE[0] / 2), "HARBOR is drawn in indigo");
    assert!(indigo_in(SIZE[0] / 2..SIZE[0]), "MARKET is drawn in indigo");
}
