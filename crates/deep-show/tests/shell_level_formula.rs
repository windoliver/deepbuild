mod common;

use std::path::Path;

use serde_json::{json, Map, Value};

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
    common::put(root, document.to_string().as_bytes())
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
    let store = common::Store::new("5904-formula");
    let out = store.0.join("web");
    let document = game(&store.0);
    let scenario = json!({
        "evidence": store.0,
        "sessions": common::alpha(),
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 1200, 800]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]},
            {"call": "export", "doc": DOC, "out": out, "video": {"codec": "web"}}],
    });
    let answer = common::run(&scenario);
    let page = std::fs::read_to_string(out.join("index.html")).unwrap_or_default();
    let reply = &answer["replies"][1];
    assert_eq!(reply["outcome"], "exported", "{answer}");
    assert!(
        page.contains("\"file\":\"NewCMMath-Regular.otf\""),
        "the bundle lists the math font"
    );
}
