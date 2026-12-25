#![cfg(target_os = "macos")]

use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

fn four_samples(planted: &[&str]) -> Value {
    let dir = std::env::temp_dir().join(format!(
        "deep-4014-lost-{}-{}",
        planted.len(),
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).expect("the folder makes");
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": id, "layer": "main", "kind": kind, "params": params});
    let doc = json!({
        "format": 1, "id": "ground", "profile": "scene", "title": "A white ground",
        "description": "Nothing but a white ground.", "size": [32, 32], "camera": "cam",
        "transport": {"span": "1s"}, "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": {"cam": item("cam", "camera@1", json!({"projection": "orthographic", "view_width": 8,
            "position": [0, 0, 20], "target": [0, 0, 0], "near": 0.1, "far": 60}))},
    });
    let path = dir.join("doc.json");
    std::fs::write(&path, doc.to_string()).expect("the document writes");
    let call = json!({"call": "view3d", "class": "export", "doc": path, "size": [32, 32], "frames": 1,
        "look": {"roles": {"ground": "#ffffff"}, "samples": {"live": 1, "export": 4}}});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .args(planted)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": dir, "calls": [call]}).to_string();
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the call writes");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let _ = std::fs::remove_dir_all(&dir);
    let reply: Value = serde_json::from_slice(&out.stdout).expect("deep-gpu answers");
    reply["replies"][0].clone()
}

#[test]
fn a_frame_that_lost_one_of_its_samples_on_the_gpu_is_refused_and_not_drawn_darker() {
    let whole = four_samples(&[]);
    assert!(whole["frames"][0]["pixel_hash"].is_string(), "{whole}");
    let lost = four_samples(&["--planted", "sample_fails_on_the_gpu"]);
    assert_eq!(lost["code"], "render_failed", "{lost}");
    assert!(
        lost["message"]
            .as_str()
            .is_some_and(|m| m.contains("failed")),
        "the refusal names the buffer that failed: {lost}"
    );
}
