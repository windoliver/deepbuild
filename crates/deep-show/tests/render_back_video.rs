#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const FLICKS: i64 = 705_600_000;
const DOC: &str = "01JB2133000000000000000001";

fn hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn put(root: &Path, bytes: &[u8]) -> String {
    let sha = hex(bytes);
    let dir = root.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the store's folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the asset");
    sha
}

fn red_green_blue_seconds(dir: &Path) -> Vec<u8> {
    let out = dir.join("rgb.mp4");
    let mut args: Vec<String> = Vec::new();
    for c in ["red", "lime", "blue"] {
        args.extend(["-f", "lavfi", "-i"].map(String::from));
        args.push(format!("color=c={c}:s=64x48:r=30:d=1"));
    }
    args.extend(
        [
            "-filter_complex",
            "concat=n=3:v=1:a=0",
            "-c:v",
            "libx264",
            "-bf",
            "0",
            "-g",
            "30",
            "-pix_fmt",
            "yuv420p",
        ]
        .map(String::from),
    );
    let made = Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error"])
        .args(&args)
        .arg(&out)
        .status();
    assert!(
        made.is_ok_and(|s| s.success()),
        "BLOCKED: ffmpeg could not make the fixture video"
    );
    std::fs::read(out).expect("the fixture video")
}

fn recording(id: &str, sha: &str, x: f64, input: i64) -> Value {
    json!({"id": id, "kind": "image@1", "name": format!("Recording {id}"), "order": format!("b{id}"),
        "params": {"asset": sha, "box": [x, 0, 32, 48], "fit": "fill", "alt": "A red, green and blue recording",
            "frames": {"start": "0s", "in": input, "rate": [1, 1]}}})
}

fn rendered_back(
    name: &str,
    items: impl Fn(&str) -> Vec<Value>,
    t: i64,
) -> (image::RgbaImage, Value) {
    let root: PathBuf =
        std::env::temp_dir().join(format!("deep-2133-video-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("a folder");
    let evidence = root.join("evidence");
    let sha = put(&evidence, &red_green_blue_seconds(&root));
    let mut all = vec![
        json!({"id": "cam", "kind": "camera@1", "name": "Camera cam", "order": "a0cam",
        "params": {"projection": "orthographic", "target": [32, 24, 0], "view_width": 64}}),
    ];
    all.extend(items(&sha));
    let document = json!({"format": 1, "profile": "film", "title": "Recordings",
        "description": "Recordings of one video drawn at a time.", "size": [64, 48], "camera": "cam",
        "transport": {"span": "3s", "frame_rate": [30, 1]},
        "items": all.iter().map(|i| (i["id"].as_str().unwrap_or_default().to_string(), i.clone())).collect::<serde_json::Map<_, _>>(),
        "assets": {"rec": {"sha256": sha, "license": "CC0-1.0"}}});
    let scenario = json!({
        "evidence": evidence,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document,
                "t": "0s", "size": [64, 48], "include": ["issues", "pixels"]},
            {"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": t, "rev": 1, "size": [64, 48]},
        ],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    let back = answer["replies"][1].clone();
    let shot = back["snapshots"][0]["sha256"]
        .as_str()
        .and_then(|s| std::fs::read(evidence.join(&s[..2]).join(&s[2..])).ok());
    let _ = std::fs::remove_dir_all(&root);
    let shot = shot.unwrap_or_else(|| panic!("a render-back snapshot: {answer}"));
    let picture = image::load_from_memory(&shot).expect("a PNG").to_rgba8();
    (picture, back)
}

fn colour_at(picture: &image::RgbaImage, x: u32, y: u32) -> &'static str {
    let [r, g, b, _] = picture.get_pixel(x, y).0;
    match (r > 160, g > 160, b > 160, r < 90, g < 90, b < 90) {
        (true, _, _, _, true, true) => "red",
        (_, true, _, true, _, true) => "green",
        (_, _, true, true, true, _) => "blue",
        _ => "neither",
    }
}

#[test]
fn render_back_draws_a_video_items_frame_at_the_time_asked() {
    let (picture, back) = rendered_back(
        "one",
        |sha| vec![recording("rec", sha, 16.0, 0)],
        3 * FLICKS / 2,
    );
    assert_eq!(
        colour_at(&picture, 32, 24),
        "green",
        "at 1.5 s the recording shows its second second: {back}"
    );
}

#[test]
fn two_items_of_one_video_each_draw_their_own_frame() {
    let (picture, back) = rendered_back(
        "two",
        |sha| {
            vec![
                recording("early", sha, 0.0, 0),
                recording("late", sha, 32.0, FLICKS),
            ]
        },
        FLICKS / 2,
    );
    assert_eq!(
        (colour_at(&picture, 16, 24), colour_at(&picture, 48, 24)),
        ("red", "green"),
        "at 0.5 s one item shows the first second and the other, one second in, the second: {back}"
    );
}
