#![cfg(target_os = "macos")]
use std::{
    io::{BufRead, BufReader, Write},
    process::{Command, Stdio},
};

use serde_json::{json, Map, Value};

fn board(items: Map<String, Value>) -> Value {
    json!({"format": 1, "profile": "board", "title": "screen", "description": "a shell screen", "seed": 1,
           "size": [1280, 720], "items": items})
}

fn screen(controls: &[(&str, Value)]) -> Value {
    let mut items = Map::new();
    let mut listed = Map::new();
    for (i, (id, does)) in controls.iter().enumerate() {
        items.insert((*id).into(), json!({"id": id, "kind": "rect@1", "name": id, "order": format!("a{i}"),
            "params": {"box": [490, 100 + 100 * i, 300, 64], "radius": 12, "paint": {"fill": {"role": "raised"}}}}));
        listed.insert(
            (*id).into(),
            json!({"kind": "press", "item": id, "does": does}),
        );
    }
    json!({"doc": board(items), "controls": listed})
}

fn written(pairs: Vec<(&str, Value)>, reversed: bool) -> Value {
    let mut pairs: Vec<(String, Value)> = pairs.into_iter().map(|(k, v)| (k.into(), v)).collect();
    if reversed {
        pairs.reverse();
    }
    Value::Object(pairs.into_iter().collect())
}

fn shell_written(reversed: bool) -> Value {
    let plain = || screen(&[]);
    let screens = written(
        vec![
            (
                "title",
                screen(&[
                    ("about_button", json!({"go": "about"})),
                    ("options_button", json!({"go": "options"})),
                ]),
            ),
            ("settings", plain()),
            ("levels", plain()),
            ("pause", plain()),
            ("game_over", plain()),
            ("credits", plain()),
            ("options", plain()),
            ("about", plain()),
        ],
        reversed,
    );
    let settings = json!({
        "volume": written(vec![("master", json!(0)), ("music", json!(-6)), ("sfx", json!(-12))], reversed),
        "bindings": written(vec![("jump", json!(["Space", "south"])), ("fire", json!(["KeyJ"]))], reversed),
        "custom": written(vec![
            ("speed", json!({"kind": "slider", "range": [1, 5], "default": 2})),
            ("difficulty", json!({"kind": "choice", "options": [1, 2, 3], "default": 3})),
        ], reversed),
    });
    let ground = json!({"id": "ground", "kind": "rect@1", "name": "ground", "order": "a0",
        "params": {"box": [0, 0, 1280, 720], "paint": {"fill": {"role": "raised"}}}});
    let level = board(Map::from_iter([("ground".to_string(), ground)]));
    let shell = json!({"id": "game", "kind": "shell@1", "name": "game", "order": "a0",
        "params": {"screens": screens, "settings": settings, "unlocked": [0],
                   "levels": [{"doc": level, "name": "level 1", "done": "ground.done"}]}});
    board(Map::from_iter([("game".to_string(), shell)]))
}

fn steps_played(document: Value, moves: &Value) -> Vec<Value> {
    let out =
        std::env::temp_dir().join(format!("deep-drive-shell-key-order-{}", std::process::id()));
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-drive"))
        .arg("--out")
        .arg(&out)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-drive starts");
    let mut stdin = child.stdin.take().unwrap();
    let mut stdout = BufReader::new(child.stdout.take().unwrap());
    let mut read = || {
        let mut line = String::new();
        stdout.read_line(&mut line).unwrap();
        serde_json::from_str::<Value>(&line).unwrap()
    };
    assert_eq!(read()["ready"], true);
    let call = json!({"call": "play", "document": document, "assets": {},
        "shell": {"journey": "moves", "device": "keys", "size": [1512, 982], "budget": 30, "moves": moves}});
    writeln!(stdin, "{call}").unwrap();
    let reply = read();
    let _ = child.kill();
    let _ = child.wait();
    let _ = std::fs::remove_dir_all(&out);
    let steps = reply["shell"]["steps"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    assert_eq!(
        steps.last().map(|r| r["screen"].clone()),
        Some(json!("options")),
        "the journey ends on the options screen: {reply:.2000}"
    );
    steps
}

#[test]
fn screens_and_settings_written_in_another_key_order_play_to_the_same_hash_at_every_step() {
    let moves =
        json!([{"activate": "about_button"}, {"back": true}, {"activate": "options_button"}]);
    let (as_written, reordered) = (
        steps_played(shell_written(false), &moves),
        steps_played(shell_written(true), &moves),
    );
    assert_eq!(as_written.len(), reordered.len());
    let first = as_written
        .iter()
        .zip(&reordered)
        .find(|(a, b)| a["hash"] != b["hash"]);
    assert!(
        first.is_none(),
        "the extra screens, volume, bindings and custom settings written in another key order differ first at step {} on the {} screen",
        first.map_or(json!(null), |(a, _)| a["step"].clone()),
        first.map_or(json!(null), |(a, _)| a["screen"].clone()),
    );
}
