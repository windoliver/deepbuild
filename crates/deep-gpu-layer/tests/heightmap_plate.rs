#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use image::codecs::png::PngEncoder;
use image::{ExtendedColorType, ImageEncoder};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const SIZE: [u32; 2] = [320, 240];
const SAMPLES: usize = 6;
const RAMP_CODE_STEP: u16 = 13_107;
const RANGE: [f64; 2] = [0.0, 10.0];
const RAMP_EXPRESSION: &str = "(position.x + 10) / 2";
const STRONG_DIFFERENCE: u8 = 64;

fn folder(call: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-5328-{call}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn ramp_heightmap(dir: &Path) -> (String, PathBuf) {
    let codes: Vec<u8> = (0..SAMPLES * SAMPLES)
        .flat_map(|i| ((i % SAMPLES) as u16 * RAMP_CODE_STEP).to_ne_bytes())
        .collect();
    let mut bytes = Vec::new();
    PngEncoder::new(&mut bytes)
        .write_image(
            &codes,
            SAMPLES as u32,
            SAMPLES as u32,
            ExtendedColorType::L16,
        )
        .expect("the heightmap is encoded");
    let sha = hex(&bytes);
    let file = dir.join(format!("{sha}.png"));
    std::fs::write(&file, &bytes).expect("the heightmap is written");
    (sha, file)
}

fn scene(height: Value, assets: Value) -> Value {
    let item = |order: &str, kind: &str, params: Value| json!({"order": order, "layer": "main", "kind": kind, "params": params});
    let mut items = json!({
        "cam": item("a0", "camera@1", json!({"projection": "orthographic", "position": [0, 30, 30],
                                             "target": [0, 5, 0], "view_width": 30, "near": 1, "far": 200})),
        "sky": item("a1", "sky@1", json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
                                          "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]})),
        "white": item("a2", "material@1", json!({"base_color": [1, 1, 1, 1], "unlit": true})),
        "ground": item("a3", "plate@1", json!({"terrain": {"height": height, "size": [20, 20], "spacing": 4}})),
    });
    items["ground"]["material"] = json!("white");
    for (id, item) in items.as_object_mut().expect("items") {
        item["id"] = json!(id);
        item["name"] = json!(id);
    }
    json!({
        "format": 1, "id": "terrain-5328", "profile": "scene", "title": "A terrain plate",
        "description": "A #5328 fixture: one terrain plate under an angled orthographic camera.",
        "size": SIZE, "camera": "cam", "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}}, "assets": assets,
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn view3d(dir: &Path, name: &str, doc: &Value, assets: Value) -> Value {
    let path = dir.join(format!("{name}.json"));
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(doc);
    json!({"call": "view3d", "doc": path, "look": look, "size": SIZE, "frames": 1,
           "capture": [0], "targets": ["final"], "assets": assets})
}

fn host(dir: &Path, name: &str, doc: &Value, assets: Value) -> Value {
    let path = dir.join(format!("{name}.json"));
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look: Value =
        serde_json::from_str(include_str!("../../deep-canvas-marks/looks/clean.json"))
            .expect("the clean look");
    let doc_look = deep_canvas_effects::particles::neutral_look(doc);
    json!({"call": "host", "kind": "return_card", "doc": path, "look": look, "doc_look": doc_look,
           "size": SIZE, "frames": 1, "capture": [0], "targets": ["final"], "assets": assets})
}

fn run(dir: &Path, calls: Value) -> Vec<Value> {
    let line = json!({"out": dir, "calls": calls}).to_string();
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
    assert_eq!(
        answer["ok"], true,
        "deep-gpu accepted the scenario: {answer}"
    );
    answer["replies"].as_array().expect("replies").clone()
}

fn reds(dir: &Path, reply: &Value) -> Vec<u8> {
    assert!(
        reply.get("code").is_none(),
        "the view is drawn, not refused: {reply}"
    );
    let name = reply["frames"][0]["final"]
        .as_str()
        .unwrap_or_else(|| panic!("frame 0's final picture: {reply}"));
    let rgba = image::open(dir.join(format!("{name}.png")))
        .expect("the frame's PNG")
        .to_rgba8()
        .into_raw();
    rgba.as_chunks::<4>().0.iter().map(|px| px[0]).collect()
}

fn strongly_different(a: &[u8], b: &[u8]) -> usize {
    assert_eq!(a.len(), b.len(), "both frames are {SIZE:?}");
    a.iter()
        .zip(b)
        .filter(|(x, y)| x.abs_diff(**y) > STRONG_DIFFERENCE)
        .count()
}

type Call = fn(&Path, &str, &Value, Value) -> Value;

fn ramp_frames(name: &str, call: Call) -> [Vec<u8>; 3] {
    let dir = folder(name);
    let (sha, file) = ramp_heightmap(&dir);
    let license = json!({"id": "CC0-1.0", "terms": "Public domain dedication.", "shareable": true,
                         "credit": "Made by the #5328 test."});
    let mapped = scene(
        json!({"heightmap": {"sha256": sha, "range": RANGE}}),
        json!({"heightmap": {"sha256": sha, "license": license}}),
    );
    let written = scene(json!(RAMP_EXPRESSION), json!({}));
    let flat = scene(json!(0), json!({}));
    let mut held = serde_json::Map::new();
    held.insert(sha, json!(file));
    let calls = json!([
        call(&dir, "mapped", &mapped, Value::Object(held)),
        call(&dir, "written", &written, json!({})),
        call(&dir, "flat", &flat, json!({})),
    ]);
    let replies = run(&dir, calls);
    let frames = [0, 1, 2].map(|k| reds(&dir, &replies[k]));
    let _ = std::fs::remove_dir_all(&dir);
    frames
}

fn assert_the_heightmap_draws_the_ramp([mapped, written, flat]: [Vec<u8>; 3]) {
    assert!(
        strongly_different(&written, &flat) > 100,
        "the ramp's silhouette is not the flat plate's"
    );
    assert_eq!(
        strongly_different(&mapped, &written),
        0,
        "the heightmap draws the ramp its samples give"
    );
}

#[test]
fn a_heightmap_plate_in_view3d_reads_its_png_from_the_calls_assets_and_draws_its_heights() {
    assert_the_heightmap_draws_the_ramp(ramp_frames("view3d", view3d));
}

#[test]
fn a_heightmap_plate_in_a_host_reads_its_png_from_the_calls_assets_and_draws_its_heights() {
    assert_the_heightmap_draws_the_ramp(ramp_frames("host", host));
}
