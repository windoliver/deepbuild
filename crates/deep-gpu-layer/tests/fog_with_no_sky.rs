#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIZE: [usize; 2] = [64, 64];
const DENSITY: f64 = 0.25;
const DEPTH: f64 = 4.0;

fn bank(density: f64, sky: bool) -> Value {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": id, "layer": "main", "kind": kind, "params": params});
    let mut bank = item(
        "bank",
        "volume@1",
        json!({"kind": "fog", "shape": "box", "size": [DEPTH, DEPTH, DEPTH],
            "density": density, "albedo": [0, 0, 0], "edge": 0}),
    );
    bank["at"] = json!({"pos": [0, 0, 0]});
    let mut ball = item("ball", "mark.sphere@1", json!({"size": [2, 2, 2]}));
    ball["at"] = json!({"pos": [0, 0, 5]});
    ball["material"] = json!("coal");
    let mut doc = json!({
        "format": 1, "id": "bank", "profile": "scene", "title": "A bank of fog with no sky",
        "description": "Dark fog before a white ground.", "size": SIZE, "camera": "cam",
        "transport": {"span": "1s"}, "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": {
            "ball": ball,
            "bank": bank,
            "cam": item("cam", "camera@1", json!({"projection": "orthographic", "view_width": 8,
                "position": [0, 0, 20], "target": [0, 0, 0], "near": 0.1, "far": 60})),
            "coal": item("coal", "material@1", json!({"base_color": [0, 0, 0, 1]})),
        },
    });
    if sky {
        let unpainted = json!({"ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]});
        doc["items"]["air"] = item("air", "sky@1", unpainted);
    }
    doc
}

fn view(dir: &Path, name: &str, doc: &Value) -> Vec<f32> {
    let path = dir.join(format!("{name}.json"));
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let call = json!({"call": "view3d", "doc": path, "look": {"roles": {"ground": "#ffffff"}},
        "size": SIZE, "frames": 1, "capture": [0], "targets": ["linear"]});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": dir, "calls": [call]}).to_string();
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("an answer");
    let linear = answer["replies"][0]["frames"][0]["linear"].as_str();
    let hash = linear.unwrap_or_else(|| panic!("the view reads its linear pixels: {answer}"));
    let bytes = std::fs::read(dir.join(format!("{hash}.f32"))).expect("the linear pixels");
    let (floats, _) = bytes.as_chunks::<4>();
    floats.iter().map(|b| f32::from_le_bytes(*b)).collect()
}

fn covers_the_ground(name: &str, sky: bool) {
    let dir = std::env::temp_dir().join(format!("deep-fog-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let [thick, clear] =
        [("thick", DENSITY), ("clear", 0.0)].map(|(n, d)| view(&dir, n, &bank(d, sky)));
    let _ = std::fs::remove_dir_all(&dir);
    let kept = |x: usize, y: usize| {
        let at = (y * SIZE[0] + x) * 4;
        (clear[at] > 0.05).then(|| f64::from(thick[at] / clear[at]))
    };
    let through = (-DENSITY * DEPTH).exp();
    let in_the_bank = (18..46).flat_map(|y| (18..46).map(move |x| (x, y)));
    let read: Vec<_> = in_the_bank
        .filter_map(|(x, y)| Some((x, y, kept(x, y)?)))
        .collect();
    assert!(read.len() > 300, "the ground shows around the ball");
    let wrong: Vec<_> = (read.iter())
        .filter(|(_, _, k)| (k - through).abs() > 0.01)
        .collect();
    assert!(
        wrong.is_empty(),
        "the bank keeps {through} of the ground behind it, up to the ball's outline: {wrong:?}"
    );
    let beside = kept(3, 3).expect("the ground beside the bank is white");
    assert!((beside - 1.0).abs() < 1e-4, "{beside} of the ground beside");
}

#[test]
fn fog_covers_the_ground_behind_a_scene_that_has_no_sky() {
    covers_the_ground("no-sky", false);
}

#[test]
fn fog_covers_the_ground_behind_a_scene_whose_sky_draws_no_background() {
    covers_the_ground("unpainted", true);
}
