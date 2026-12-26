#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const SIZE: [usize; 2] = [192, 96];
const VIEW_WIDTH: f64 = 1.2;
const RADIUS: f64 = 0.25;
const PLAIN_X: f64 = -0.3;
const SKIN_X: f64 = 0.3;
const COLOR: [f64; 3] = [0.8, 0.55, 0.45];
const TOLERANCE: f64 = 0.05;

fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-178-skin-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn uniform_environment(dir: &Path) -> (String, PathBuf) {
    let mut bytes = b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 8\n".to_vec();
    bytes.extend([128, 128, 128, 129].repeat(32));
    let sha: String = Sha256::digest(&bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let file = dir.join(format!("{sha}.hdr"));
    std::fs::write(&file, &bytes).expect("the environment is written");
    (sha, file)
}

fn scene(sky: Value, lights: Value) -> Value {
    let matte = |extra: Value| {
        let mut params = json!({"base_color": [COLOR[0], COLOR[1], COLOR[2], 1], "metallic": 0,
                                "roughness": 1, "specular_level": 0, "diffuse_roughness": 0});
        params
            .as_object_mut()
            .expect("params")
            .extend(extra.as_object().expect("extra").clone());
        json!({"kind": "material@1", "params": params})
    };
    let ball = |x: f64, material: &str| json!({"kind": "ball@1", "params": {"radius": RADIUS, "segments": 256}, "at": {"pos": [x, 0, 0]}, "material": material});
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
                                               "view_width": VIEW_WIDTH, "near": 0.05, "far": 100}},
        "sky": {"kind": "sky@1", "params": sky},
        "plain": matte(json!({})),
        "skin": matte(json!({"subsurface": {"weight": 1}})),
        "plain_ball": ball(PLAIN_X, "plain"),
        "skin_ball": ball(SKIN_X, "skin"),
    });
    let held = items.as_object_mut().expect("items");
    held.extend(lights.as_object().expect("lights").clone());
    for (k, (id, item)) in held.iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "skin-178", "profile": "scene", "title": "Skin beside plain",
        "description": "A #178 fixture: a skin ball beside a plain ball of the same color.",
        "size": SIZE, "camera": "cam", "seed": 178, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn traced(dir: &Path, doc: &Value, assets: Value) -> Vec<f32> {
    let path = dir.join("doc.json");
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(doc);
    let call = json!({"call": "view3d", "class": "export", "doc": path, "look": look, "size": SIZE, "fps": 30,
                      "from": 0, "frames": 1, "capture": "every", "targets": ["linear"], "assets": assets,
                      "export": {"frames": "path_traced", "path": {"samples": 1024}, "match": {"iou": 0, "exposure": 100}}});
    let line = json!({"out": dir, "calls": [call]}).to_string();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let reply = &answer["replies"][0];
    let name = reply["frames"][0]["linear"]
        .as_str()
        .unwrap_or_else(|| panic!("the final's linear frame: {answer}"));
    std::fs::read(dir.join(format!("{name}.f32")))
        .expect("the linear frame")
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| f32::from_le_bytes(*b))
        .collect()
}

fn mean_on(frame: &[f32], x: f64) -> [f64; 3] {
    let scale = SIZE[0] as f64 / VIEW_WIDTH;
    let center = [SIZE[0] as f64 / 2.0 + x * scale, SIZE[1] as f64 / 2.0];
    let reach = 0.8 * RADIUS * scale;
    let mut sum = [0.0; 3];
    let mut count = 0.0;
    for (i, px) in frame.as_chunks::<4>().0.iter().enumerate() {
        let at = [(i % SIZE[0]) as f64 + 0.5, (i / SIZE[0]) as f64 + 0.5];
        if (at[0] - center[0]).hypot(at[1] - center[1]) < reach {
            count += 1.0;
            for (s, v) in sum.iter_mut().zip(px) {
                *s += f64::from(*v);
            }
        }
    }
    sum.map(|s| s / count)
}

fn assert_skin_returns_what_plain_does(frame: &[f32]) {
    let plain = mean_on(frame, PLAIN_X);
    let skin = mean_on(frame, SKIN_X);
    for c in 0..3 {
        assert!(
            plain[c] > 0.05 && (skin[c] / plain[c] - 1.0).abs() < TOLERANCE,
            "skin returns the light its color says: skin {skin:?} beside plain {plain:?}"
        );
    }
}

#[test]
fn skin_under_an_even_sky_returns_as_much_light_as_a_plain_ball_of_its_color() {
    let dir = folder("sky");
    let (sha, file) = uniform_environment(&dir);
    let sky = json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0],
                     "environment": {"from": sha, "intensity": 1}});
    let mut assets = serde_json::Map::new();
    assets.insert(sha, json!(file));
    let frame = traced(&dir, &scene(sky, json!({})), Value::Object(assets));
    let _ = std::fs::remove_dir_all(&dir);
    assert_skin_returns_what_plain_does(&frame);
}

#[test]
fn skin_under_a_sun_alone_returns_as_much_light_as_a_plain_ball_of_its_color() {
    let dir = folder("sun");
    let sky = json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]});
    let sun = json!({"sun": {"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1]}, "at": {"rot": [-20, 15, 0]}}});
    let frame = traced(&dir, &scene(sky, sun), json!({}));
    let _ = std::fs::remove_dir_all(&dir);
    assert_skin_returns_what_plain_does(&frame);
}
