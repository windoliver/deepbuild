#![cfg(target_os = "linux")]

use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB5255V00000000000000001";

fn export_of_a_camera_under(sha: &str, root: &std::path::Path) -> Value {
    let doc = json!({"format": 1, "profile": "scene", "title": "Sky", "description": "A camera under an HLG sky video.",
        "requires": {"modules": {"scene3d": "^1"}}, "size": [64, 64], "camera": "cam",
        "transport": {"frame_rate": [30, 1], "span": "1s"},
        "assets": {"hlg.mp4": {"sha256": sha, "license": "CC0-1.0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                "params": {"projection": "perspective", "position": [0, 0, 0], "target": [0, 0, -1], "fov": 60, "near": 0.1, "far": 100}},
            "hlg.sky": {"id": "hlg.sky", "kind": "sky@1", "name": "Sky", "order": "a1",
                "params": {"background": {"video": {"asset": sha, "frames": {"start": "0s", "in": 0, "rate": [1, 1]}}}}}}});
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 64, 64]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": doc, "include": ["issues"]},
            {"call": "export", "doc": DOC, "out": root.join("still"), "range": {"still": {"t": "0s"}},
            "video": {"codec": "png_seq"}}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    assert_eq!(answer["replies"][0]["outcome"], "presented", "{answer}");
    answer["replies"][1].clone()
}

#[test]
fn an_hlg_sky_on_a_host_with_no_hevc_decoder_is_refused_naming_its_video_not_drawn_without_it() {
    let root = std::env::temp_dir().join(format!("deep-show-5255-sky-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let bytes = include_bytes!("fixtures/hlg.mp4");
    let sha: String = Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let dir = root.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the evidence folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the recording");
    let reply = export_of_a_camera_under(&sha, &root);
    std::fs::remove_dir_all(&root).ok();
    assert_ne!(reply["outcome"], "exported", "{reply}");
    assert!(
        reply
            .to_string()
            .contains("items/hlg.sky/params/background/video/asset"),
        "{reply}"
    );
}
