#![cfg(target_os = "macos")]

mod common;

use std::path::Path;

use serde_json::{json, Value};

const SIZE: [usize; 2] = [192, 64];
const VIEW_WIDTH: f64 = 3.0;
const RADIUS: f64 = 0.45;
const TOLERANCE: f64 = 0.01;
const TRAINED: u32 = 16;
const DRAWN: u32 = 1024;

fn skins() -> [(&'static str, Value); 3] {
    [
        (
            "paint under a smooth coat",
            json!({"base_color": [0.5, 0.5, 0.5, 1], "roughness": 1, "specular_level": 0, "coat": 1, "coat_roughness": 0}),
        ),
        (
            "smooth metal under a rough coat",
            json!({"base_color": [0.9, 0.9, 0.9, 1], "metallic": 1, "roughness": 0, "coat": 1, "coat_roughness": 0.4}),
        ),
        (
            "skin",
            json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0, "subsurface": {"weight": 1}}),
        ),
    ]
}

fn scene() -> Value {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
                                               "view_width": VIEW_WIDTH, "near": 0.05, "far": 100}},
        "sky": {"kind": "sky@1", "params": {"top": [1, 1, 1, 1], "low": [1, 1, 1, 1], "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}},
    });
    for (k, (_, params)) in skins().into_iter().enumerate() {
        items[format!("skin{k}")] = json!({"kind": "material@1", "params": params});
        items[format!("ball{k}")] = json!({"kind": "ball@1", "params": {"radius": RADIUS, "segments": 128},
                                           "at": {"pos": [k as f64 - 1.0, 0, 0]}, "material": format!("skin{k}")});
    }
    for (k, (id, item)) in (items.as_object_mut().expect("items"))
        .iter_mut()
        .enumerate()
    {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "guided-4003", "profile": "scene", "title": "Three skins under an even sky",
        "description": "A #4003 fixture: lobes the guide never picks, beside ones it does.",
        "size": SIZE, "camera": "cam", "seed": 4003, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn traced(dir: &Path, doc: &Value, path: Value) -> Vec<f32> {
    let file = dir.join("doc.json");
    std::fs::write(&file, doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(doc);
    let call = json!({"call": "view3d", "class": "export", "doc": file, "look": look, "size": SIZE, "fps": 30,
                      "from": 0, "frames": 1, "capture": "every", "targets": ["linear"],
                      "export": {"frames": "path_traced", "path": path, "match": {"iou": 0, "exposure": 100}}});
    let reply = common::run(dir, &[], json!([call])).remove(0);
    let name = (reply["frames"][0]["linear"].as_str())
        .unwrap_or_else(|| panic!("the final's linear frame: {reply}"));
    (std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear frame"))
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| f32::from_le_bytes(*b))
        .collect()
}

fn mean_on(frame: &[f32], ball: usize) -> f64 {
    let scale = SIZE[0] as f64 / VIEW_WIDTH;
    let center = [
        SIZE[0] as f64 / 2.0 + (ball as f64 - 1.0) * scale,
        SIZE[1] as f64 / 2.0,
    ];
    let inside: Vec<f64> = (frame.as_chunks::<4>().0.iter().enumerate())
        .filter(|(i, _)| {
            let at = [(i % SIZE[0]) as f64 + 0.5, (i / SIZE[0]) as f64 + 0.5];
            (at[0] - center[0]).hypot(at[1] - center[1]) < 0.9 * RADIUS * scale
        })
        .map(|(_, px)| f64::from(px[0]))
        .collect();
    inside.iter().sum::<f64>() / inside.len() as f64
}

#[test]
fn a_guided_final_keeps_the_light_of_mirrors_and_skin_the_guide_cannot_aim() {
    let dir = std::env::temp_dir().join(format!("deep-4003-guided-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let doc = scene();
    let plain = traced(&dir, &doc, json!({"samples": DRAWN}));
    let guided = traced(
        &dir,
        &doc,
        json!({"samples": TRAINED + DRAWN, "guiding": {"train_samples": TRAINED}}),
    );
    let _ = std::fs::remove_dir_all(&dir);
    assert_ne!(plain, guided, "the guided final draws samples of its own");
    for (k, (name, _)) in skins().iter().enumerate() {
        let [plain, guided] = [&plain, &guided].map(|frame| mean_on(frame, k));
        assert!(
            plain > 0.1 && (guided / plain - 1.0).abs() < TOLERANCE,
            "{name} sends back {guided:.4} in a guided final and {plain:.4} in an unguided one"
        );
    }
}
