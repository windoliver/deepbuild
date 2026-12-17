use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const KEYED: &str = "01JB0687E0000000000000000A";
const PLAIN: &str = "01JB0687E0000000000000000B";

fn caption(text: Value) -> Value {
    json!({
        "format": 1, "profile": "board", "title": "Caption", "description": "A caption that changes its words.",
        "size": [200, 40], "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "transport": {"span": "4s", "frame_rate": [30, 1]},
        "data": {"caption": {"source": "story", "value": "first"}},
        "items": {"ta": {"id": "ta", "name": "ta", "kind": "text@1", "order": "a0",
            "params": text, "at": {"pos": [8, 8, 0]}}},
        "channels": {"caption": {"target": "data/caption", "type": "enum", "keys": {
            "k0": {"t": "0s", "value": "first"}, "k1": {"t": "1s", "value": "second"}}}},
    })
}

#[test]
fn a_text_templating_an_enum_data_value_draws_its_words_not_its_index() {
    let root = std::env::temp_dir().join(format!("deep-show-enum-caption-{}", std::process::id()));
    let text = |words: &str| json!({"font": "body", "size": 16, "box": {"w": 180, "h": 24}, "text": words});
    let mut keyed = text("{data/caption}");
    keyed["template"] = json!("{data/caption}");
    let show = |doc: &str, params: Value| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": caption(params),
               "t": "2s", "size": [200, 40], "include": ["issues", "pixels"]})
    };
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}, "side": {"rect": [0, 0, 800, 600]}},
        "docs": {KEYED: {"panel": "main"}, PLAIN: {"panel": "side"}},
        "calls": [show(KEYED, keyed), show(PLAIN, text("second"))],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let _ = std::fs::remove_dir_all(&root);
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    let sha_of = |i: usize| {
        let reply = &answer["replies"][i];
        reply["snapshots"][0]["sha256"]
            .as_str()
            .unwrap_or_else(|| panic!("reply {i} draws a frame: {reply}"))
            .to_string()
    };
    assert_eq!(
        sha_of(0),
        sha_of(1),
        "the caption at 2s draws as the words `second`"
    );
}

#[test]
fn a_render_back_of_a_text_templating_an_enum_data_value_draws_its_words_at_t() {
    let root = std::env::temp_dir().join(format!(
        "deep-show-enum-caption-back-{}",
        std::process::id()
    ));
    let text = |words: &str| json!({"font": "body", "size": 16, "box": {"w": 180, "h": 24}, "text": words});
    let mut keyed = text("{data/caption}");
    keyed["template"] = json!("{data/caption}");
    let show = |doc: &str, params: Value| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": caption(params),
               "include": ["issues"]})
    };
    let back = |doc: &str| {
        json!({"call": "render_back", "session": "sess-alpha", "doc": doc, "t": 2 * 705_600_000_i64,
               "rev": 1, "size": [200, 40]})
    };
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}, "side": {"rect": [0, 0, 800, 600]}},
        "docs": {KEYED: {"panel": "main"}, PLAIN: {"panel": "side"}},
        "calls": [show(KEYED, keyed), show(PLAIN, text("second")), back(KEYED), back(PLAIN)],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let _ = std::fs::remove_dir_all(&root);
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    let sha_of = |i: usize| {
        let reply = &answer["replies"][i];
        reply["snapshots"][0]["sha256"]
            .as_str()
            .unwrap_or_else(|| panic!("reply {i} draws a frame: {reply}"))
            .to_string()
    };
    assert_eq!(
        sha_of(2),
        sha_of(3),
        "the render-back at 2s draws the caption as the words `second`"
    );
}
