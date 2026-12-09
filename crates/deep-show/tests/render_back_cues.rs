use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JB4867H0000000000000000F";

#[test]
fn render_back_draws_a_card_hidden_before_its_fade_in_cue_as_deep_show_does() {
    let verbs = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packs/verbs-1.0.0");
    let root =
        std::env::temp_dir().join(format!("deep-show-render-back-cues-{}", std::process::id()));
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": id, "params": params});
    let document = json!({
        "format": 1, "profile": "figure", "title": "Card", "description": "A card that fades in late.",
        "size": [200, 160], "transport": {"span": "8s", "frame_rate": [30, 1]},
        "requires": {"modules": {"marks2d": "^1", "motion": "^1"}}, "packs": ["deepbuild/verbs@1.0.0"],
        "items": {
            "card": item("rect@1", "card", json!({"box": [40, 40, 120, 80], "paint": {"fill": {"role": "accent"}}})),
            "story": item("cues@1", "story", json!({"cues": [
                {"id": "wait", "span": "2s"},
                {"id": "in", "targets": ["card"], "kind": "fade_in", "span": "1s"},
            ]})),
        },
    });
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "packs": [{"id": "deepbuild/verbs", "dir": verbs}],
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "t": "0.5s", "include": ["issues", "pixels"]},
            {"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": "0.5s", "rev": 1},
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
    let replies = &answer["replies"];
    let pixel = |i: usize| {
        let sha = replies[i]["snapshots"][0]["sha256"]
            .as_str()
            .unwrap_or_else(|| panic!("reply {i} draws a frame: {}", replies[i]));
        let png = std::fs::read(root.join(&sha[..2]).join(&sha[2..])).expect("the snapshot");
        let rgb = image::load_from_memory(&png).expect("a PNG").to_rgb8();
        let [w, h] = [rgb.width(), rgb.height()];
        rgb.get_pixel(w / 2, h / 2).0
    };
    let (shown, back) = (pixel(0), pixel(1));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(
        back, shown,
        "render-back at 0.5 s draws the card as deep_show does, hidden before its cue"
    );
}
