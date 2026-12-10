use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const FLAT: &str = "01JB0687R0000000000000000A";
const DEEP: &str = "01JB0687R0000000000000000B";

fn put(root: &Path, bytes: &[u8]) -> String {
    let sha: String = Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let dir = root.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the store's folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the file is kept");
    sha
}

fn card(sha: &str, three: bool) -> Value {
    let item = |kind: &str, order: &str, params: Value| json!({"id": order, "name": order, "kind": kind, "order": order, "params": params});
    let rect = item(
        "rect@1",
        "a2",
        json!({"box": [8, 8, 48, 48], "paint": {"fill": {"role": "card"}}}),
    );
    let mut doc = json!({
        "format": 1, "profile": "board", "title": "Card", "description": "A card in a role at an alpha.",
        "size": [64, 64], "requires": {"modules": {"marks2d": "^1"}},
        "look": {"asset": "glass@1"}, "assets": {"glass": {"sha256": sha, "license": "Apache-2.0"}},
        "items": {"a2": rect},
    });
    if three {
        doc["profile"] = json!("scene");
        doc["camera"] = json!("a0");
        doc["requires"]["modules"]["scene3d"] = json!("^1");
        doc["items"]["a0"] = item(
            "camera@1",
            "a0",
            json!({"projection": "perspective", "position": [0, 2, 6], "target": [0, 0, 0], "fov": 40}),
        );
        doc["items"]["a1"] = item(
            "mark.box@1",
            "a1",
            json!({"size": [1, 1, 1], "paint": {"fill": {"role": "ink"}}}),
        );
    }
    doc
}

#[test]
fn render_back_draws_a_look_s_role_at_an_alpha_as_deep_show_does() {
    let root = std::env::temp_dir().join(format!("deep-show-alpha-role-{}", std::process::id()));
    let mut look: Value =
        serde_json::from_str(include_str!("../../deep-canvas-marks/looks/clean.json"))
            .expect("the shipped look reads");
    look["id"] = json!("glass");
    look["palette"]["frost"] = json!("#1b1d2280");
    look["roles"]["card"] = json!("frost");
    let sha = put(&root, look.to_string().as_bytes());
    let show = |doc: &str, three: bool| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": card(&sha, three),
               "size": [64, 64], "include": ["issues", "pixels"]})
    };
    let back = |doc: &str| json!({"call": "render_back", "session": "sess-alpha", "doc": doc, "t": 0, "rev": 1, "size": [64, 64]});
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}, "side": {"rect": [0, 0, 800, 600]}},
        "docs": {FLAT: {"panel": "main"}, DEEP: {"panel": "side"}},
        "calls": [show(FLAT, false), back(FLAT), show(DEEP, true), back(DEEP)],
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
    let replies = &answer["replies"];
    let sha_of = |i: usize| -> String {
        replies[i]["snapshots"][0]["sha256"]
            .as_str()
            .unwrap_or_else(|| panic!("reply {i} draws a frame: {}", replies[i]))
            .to_string()
    };
    let pixel = |sha: &str| {
        let png = std::fs::read(root.join(&sha[..2]).join(&sha[2..])).expect("the snapshot");
        let rgb = image::load_from_memory(&png).expect("a PNG").to_rgb8();
        rgb.get_pixel(32, 32).0
    };
    let (shown, flat_back) = (sha_of(0), sha_of(1));
    assert_eq!(
        flat_back, shown,
        "render-back draws the 2D frame deep_show draws"
    );
    let deep_back = sha_of(3);
    let card_px = pixel(&shown);
    let _ = std::fs::remove_dir_all(&root);
    let over = |g: u8, i: u8| ((f64::from(i) * 128.0 + f64::from(g) * 127.0) / 255.0).round();
    let expected = [over(0xff, 0x1b), over(0xff, 0x1d), over(0xff, 0x22)];
    for (c, e) in card_px.iter().zip(expected) {
        assert!(
            (f64::from(*c) - e).abs() <= 3.0,
            "the card is its role over the ground: {card_px:?} against {expected:?}"
        );
    }
    assert!(!deep_back.is_empty());
    assert_eq!(replies[3]["outcome"], "presented", "{}", replies[3]);
}
