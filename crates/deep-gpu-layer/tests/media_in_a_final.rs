#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIDE: usize = 64;
const WITHIN: f64 = 0.02;

fn lit_wall_behind(media: [&str; 2]) -> Value {
    let mut items = vec![
        (
            "cam",
            json!({"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5],
                "target": [0, 0, 0], "view_width": 1, "near": 0.05, "far": 40}}),
        ),
        (
            "sky",
            json!({"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
                "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}}),
        ),
        (
            "sun",
            json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true},
                "at": {"rot": [-35, 0, 0]}}),
        ),
        (
            "gray",
            json!({"kind": "material@1", "params": {"base_color": [0.5, 0.5, 0.5, 1], "metallic": 0, "roughness": 1}}),
        ),
        (
            "wall",
            json!({"kind": "mark.box@1", "params": {"size": [8, 8, 0.2]}, "at": {"pos": [0, 0, -1.2]},
                "material": "gray"}),
        ),
    ];
    for id in media {
        let medium = match id {
            "tint" => json!({"sigma_a": [0.9, 0.5, 0.1], "sigma_s": [0, 0, 0]}),
            _ => json!({"sigma_a": [0, 0, 0], "sigma_s": [0.4, 0.6, 0.8]}),
        };
        let params = json!({"kind": "fog", "shape": "box", "size": [2, 2, 2], "edge": 0, "density": 1, "medium": medium});
        items.push((id, json!({"kind": "volume@1", "params": params})));
    }
    let items: serde_json::Map<String, Value> = items
        .into_iter()
        .enumerate()
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["layer"] = json!("main");
            item["order"] = json!(format!("a{k:04}"));
            (id.to_string(), item)
        })
        .collect();
    json!({
        "format": 1, "id": "media-1394", "profile": "scene", "title": "Two media in one place",
        "description": "A #1394 fixture: a tint and a haze fill the same box before a wall.",
        "size": [SIDE, SIDE], "camera": "cam", "seed": 1394, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn mean_of(dir: &Path, reply: &Value) -> [f64; 3] {
    let name = reply["frames"][0]["linear"]
        .as_str()
        .unwrap_or_else(|| panic!("a linear frame: {reply}"));
    let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear frame");
    let mut sums = [0.0; 3];
    for pixel in bytes.as_chunks::<16>().0 {
        for (sum, channel) in sums.iter_mut().zip(pixel.as_chunks::<4>().0) {
            *sum += f64::from(f32::from_le_bytes(*channel));
        }
    }
    sums.map(|s| s / (SIDE * SIDE) as f64)
}

fn answers(dir: &Path, calls: &[Value]) -> Vec<Value> {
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
    answer["replies"].as_array().expect("replies").clone()
}

#[test]
fn two_colored_media_in_one_place_look_in_a_final_as_in_the_reference_whichever_comes_first() {
    let dir = std::env::temp_dir().join(format!("deep-1394-media-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let orders = [["tint", "haze"], ["haze", "tint"]];
    let calls: Vec<Value> = orders
        .iter()
        .flat_map(|order| {
            let doc = lit_wall_behind(*order);
            let path = dir.join(format!("{}-first.json", order[0]));
            std::fs::write(&path, doc.to_string()).expect("the document is written");
            let look = deep_canvas_effects::particles::neutral_look(&doc);
            let size = [SIDE, SIDE];
            [
                json!({"call": "medium_reference", "doc": path, "look": look, "size": size, "samples": 256, "seed": 5}),
                json!({"call": "view3d", "class": "export", "doc": path, "look": look, "size": size, "fps": 30,
                    "from": 0, "frames": 1, "capture": "every", "targets": ["linear"],
                    "export": {"frames": "path_traced", "path": {"samples": 1024}, "match": {"iou": 0, "exposure": 100}}}),
            ]
        })
        .collect();
    let means: Vec<[f64; 3]> = answers(&dir, &calls)
        .iter()
        .map(|reply| mean_of(&dir, reply))
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    for (order, pair) in orders.iter().zip(means.chunks(2)) {
        for (reference, traced) in pair[0].iter().zip(pair[1]) {
            assert!(
                (traced / reference - 1.0).abs() <= WITHIN,
                "{} first: the final gives {:.5?}, the reference {:.5?}",
                order[0],
                pair[1],
                pair[0]
            );
        }
    }
}
