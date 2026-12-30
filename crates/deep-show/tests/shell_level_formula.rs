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

fn game(root: &Path, item: Value, done: &str) -> Value {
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
    let level = json!({"doc": stored(root, &board("First cave", item)), "done": done});
    let shell = json!({"id": "game", "kind": "shell@1", "name": "Game", "order": "a0",
        "params": {"screens": screens, "levels": [level], "unlocked": [0]}});
    board("Cave game", shell)
}

fn export(root: &Path, document: &Value) -> Value {
    let out = root.join("web");
    let scenario = json!({
        "evidence": root,
        "sessions": common::alpha(),
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 1200, 800]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]},
            {"call": "export", "doc": DOC, "out": out, "video": {"codec": "web"}}],
    });
    common::run(&scenario)
}

#[test]
fn a_game_with_a_daily_level_and_a_control_that_starts_it_passes_the_document_check() {
    let store = common::Store::new("6009-daily");
    let counter = json!({"id": "counter", "kind": "logic@1", "name": "Counter", "order": "a0", "params": {
        "program": common::put(&store.0, &common::unhex(common::COUNTER)), "step_rate": 60,
        "writes": {"steps": {"type": "i32"}, "presses": {"type": "i32"}}}});
    let mut document = game(&store.0, counter, "counter.presses");
    let title = board(
        "title",
        json!({"id": "plate", "kind": "rect@1", "name": "Plate", "order": "a0",
        "params": {"box": [40, 40, 560, 280], "paint": {"fill": {"role": "raised"}}}}),
    );
    let params = &mut document["items"]["game"]["params"];
    params["daily"] = json!({"level": 0, "score": "counter.steps"});
    params["screens"]["title"] = json!({"doc": stored(&store.0, &title),
        "controls": {"today": {"kind": "press", "item": "plate", "does": {"start": "daily"}}}});
    let answer = export(&store.0, &document);
    assert_eq!(answer["replies"][1]["outcome"], "exported", "{answer}");
}

#[test]
fn a_games_web_export_carries_the_math_font_a_levels_formula_is_set_in() {
    let store = common::Store::new("5904-formula");
    let formula = json!({"id": "eq", "kind": "vector@1", "name": "Formula", "order": "a0",
        "params": {"formula": {"syntax": "latex_math", "parts": [{"source": "x^2"}], "display": true,
                "font": "new_computer_modern_math", "macros": []},
            "size": [200, 80], "alt": "x squared", "colors": {"currentColor": "ink"}}});
    let answer = export(&store.0, &game(&store.0, formula, "eq.done"));
    let page = std::fs::read_to_string(store.0.join("web/index.html")).unwrap_or_default();
    let reply = &answer["replies"][1];
    assert_eq!(reply["outcome"], "exported", "{answer}");
    assert!(
        page.contains("\"file\":\"NewCMMath-Regular.otf\""),
        "the bundle lists the math font"
    );
}
