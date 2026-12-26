#![cfg(target_os = "macos")]

use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIZE: [usize; 2] = [240, 80];
const VIEW_WIDTH: f64 = 1.2;
const TURNED: f64 = 75.0;
const PANES: [(&str, f64); 3] = [("clear", -0.4), ("coated", 0.0), ("sheened", 0.4)];
const WITHIN: f64 = 0.01;

fn three_clear_panes_under_an_even_sky() -> Value {
    let clear = |layer: Value| {
        let mut params = json!({"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": 0.05, "transmission": 1});
        params
            .as_object_mut()
            .expect("params")
            .extend(layer.as_object().expect("layer").clone());
        json!({"kind": "material@1", "params": params})
    };
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
                                               "view_width": VIEW_WIDTH, "near": 0.05, "far": 100}},
        "sky": {"kind": "sky@1", "params": {"top": [1, 1, 1, 1], "low": [1, 1, 1, 1],
                                            "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}},
        "clear": clear(json!({})),
        "coated": clear(json!({"coat": 1, "coat_roughness": 0.05})),
        "sheened": clear(json!({"sheen": {"weight": 1, "color": [1, 1, 1], "roughness": 0.5}})),
    });
    let held = items.as_object_mut().expect("items");
    for (layer, x) in PANES {
        held.insert(
            format!("{layer}-pane"),
            json!({"kind": "mark.box@1", "params": {"size": [1, 0.3, 0.002]}, "material": layer,
                   "at": {"pos": [x, 0, 0], "rot": [0, TURNED, 0]}}),
        );
    }
    for (k, (id, item)) in held.iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "layers-over-glass", "profile": "scene", "title": "Layers over glass",
        "description": "Three clear panes: bare, under a coat and under a sheen.",
        "size": SIZE, "camera": "cam", "seed": 6279, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn drawn(doc: &Value) -> Vec<[f32; 4]> {
    let dir = std::env::temp_dir().join(format!("deep-layers-over-glass-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let path = dir.join("doc.json");
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(doc);
    let call = json!({"call": "view3d", "class": "export", "doc": path, "look": look, "size": SIZE, "fps": 30,
                      "from": 0, "frames": 1, "capture": "every", "targets": ["linear"]});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let asked = json!({"out": dir, "calls": [call]});
    writeln!(child.stdin.take().expect("stdin"), "{asked}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let name = answer["replies"][0]["frames"][0]["linear"]
        .as_str()
        .unwrap_or_else(|| panic!("the linear frame: {answer}"));
    let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear frame");
    let _ = std::fs::remove_dir_all(&dir);
    bytes
        .as_chunks::<16>()
        .0
        .iter()
        .map(|px| bytemuck::pod_read_unaligned(px))
        .collect()
}

#[test]
fn a_clear_pane_under_a_coat_or_a_sheen_sends_on_what_an_even_sky_sends_it() {
    let frame = drawn(&three_clear_panes_under_an_even_sky());
    let sky = f64::from(frame[0][1]);
    let middle = |x: f64| {
        let column = SIZE[0] as f64 / 2.0 + x * SIZE[0] as f64 / VIEW_WIDTH;
        f64::from(frame[SIZE[1] / 2 * SIZE[0] + column as usize][1])
    };
    let off: Vec<String> = (PANES.iter())
        .map(|(name, x)| (name, middle(*x) / sky))
        .filter(|(_, share)| (share - 1.0).abs() > WITHIN)
        .map(|(name, share)| format!("the {name} pane sends on {share:.4} of the sky"))
        .collect();
    assert!(off.is_empty(), "{}", off.join("; "));
}
