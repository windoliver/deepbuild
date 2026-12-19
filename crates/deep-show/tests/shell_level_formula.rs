use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB5904M00000000000000001";
const SCREENS: [&str; 6] = [
    "title",
    "settings",
    "levels",
    "pause",
    "game_over",
    "credits",
];

fn board(title: &str, item: Value) -> Value {
    let id = item["id"].as_str().expect("an id").to_string();
    json!({"format": 1, "profile": "board", "title": title, "description": title, "size": [640, 360],
        "items": {id: item}})
}

fn stored(root: &Path, document: &Value) -> String {
    let bytes = document.to_string();
    let sha = format!("{:x}", Sha256::digest(&bytes));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the store");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), bytes).expect("the document");
    sha
}

fn game(root: &Path) -> Value {
    let screens: Map<String, Value> = SCREENS
        .iter()
        .map(|name| {
            let plate = json!({"id": "plate", "kind": "rect@1", "name": "Plate", "order": "a0",
                "params": {"box": [40, 40, 560, 280], "paint": {"fill": {"role": "raised"}}}});
            (
                name.to_string(),
                json!({"doc": stored(root, &board(name, plate))}),
            )
        })
        .collect();
    let formula = json!({"id": "eq", "kind": "vector@1", "name": "Formula", "order": "a0",
        "params": {"formula": {"syntax": "latex_math", "parts": [{"source": "x^2"}], "display": true,
                "font": "new_computer_modern_math", "macros": []},
            "size": [200, 80], "alt": "x squared", "colors": {"currentColor": "ink"}}});
    let level = json!({"doc": stored(root, &board("First cave", formula)), "done": "eq.done"});
    let shell = json!({"id": "game", "kind": "shell@1", "name": "Game", "order": "a0",
        "params": {"screens": screens, "levels": [level], "unlocked": [0]}});
    board("Cave game", shell)
}

#[test]
fn a_games_web_export_carries_the_math_font_a_levels_formula_is_set_in() {
    let root = std::env::temp_dir().join(format!("deep-show-5904-formula-{}", std::process::id()));
    let out = root.join("web");
    let document = game(&root);
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 1200, 800]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]},
            {"call": "export", "doc": DOC, "out": out, "video": {"codec": "web"}}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let answer = child.wait_with_output().expect("deep-show exits");
    let page = std::fs::read_to_string(out.join("index.html")).unwrap_or_default();
    std::fs::remove_dir_all(&root).ok();
    let answer: Value = serde_json::from_slice(&answer.stdout).expect("one JSON line");
    let reply = &answer["replies"][1];
    assert_eq!(reply["outcome"], "exported", "{answer}");
    assert!(
        page.contains("\"file\":\"NewCMMath-Regular.otf\""),
        "the bundle lists the math font"
    );
}
