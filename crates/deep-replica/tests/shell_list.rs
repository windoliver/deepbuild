#![cfg(target_os = "macos")]
use std::{
    io::{BufRead, BufReader, Write},
    process::{Command, Stdio},
};

use serde_json::{json, Map, Value};

fn text(id: &str, words: &str, b: [f64; 4]) -> (String, Value) {
    let item = json!({"id": id, "kind": "text@1", "name": id, "order": format!("a{id}"),
        "params": {"text": words, "font": "body", "size": 24, "box": {"w": b[2], "h": b[3]}, "autosize": "none",
                   "align": "center", "valign": "middle", "paint": {"fill": {"role": "ink"}}},
        "at": {"pos": [b[0], b[1], 0]}});
    (id.into(), item)
}

fn button(id: &str, b: [f64; 4]) -> Vec<(String, Value)> {
    let rect = json!({"id": id, "kind": "rect@1", "name": id, "order": format!("a{id}"),
        "params": {"box": b, "radius": 12, "paint": {"fill": {"role": "raised"}}}});
    vec![
        (id.into(), rect),
        text(
            &format!("{id}_label"),
            id,
            [b[0] + 20.0, b[1] + 16.0, b[2] - 40.0, 32.0],
        ),
    ]
}

fn board(items: Vec<(String, Value)>) -> Value {
    json!({"format": 1, "profile": "board", "title": "screen", "description": "a shell screen", "seed": 1,
           "size": [1280, 720], "items": items.into_iter().collect::<Map<_, _>>()})
}

fn screen(items: Vec<(String, Value)>, controls: Value, modal: bool) -> Value {
    let mut s = json!({"doc": board(items), "controls": controls});
    if modal {
        s["modal"] = json!(true);
    }
    s
}

fn press(id: &str, does: Value) -> (String, Value) {
    (
        id.into(),
        json!({"kind": "press", "item": id, "text": format!("{id}_label"), "does": does}),
    )
}

fn list_shell() -> Value {
    let plain = || {
        screen(
            vec![text("heading", "Screen", [240.0, 70.0, 800.0, 50.0])],
            json!({}),
            false,
        )
    };
    let mut rows: Map<String, Value> = (0..100)
        .map(|r| {
            (
                format!("slot_{r}"),
                json!({"kind": "press", "item": "list", "row": r, "does": {"go": "inspect"}}),
            )
        })
        .collect();
    rows.extend([press("close", json!("back"))]);
    let list = json!({"id": "list", "kind": "ui.scroll@1", "name": "list", "order": "alist",
        "params": {"box": [340, 140, 600, 432], "rows": {"count": 100, "height": 48}}});
    let screens = json!({
        "title": screen(button("bag", [490.0, 300.0, 300.0, 64.0]), json!(Map::from_iter([press("bag", json!({"go": "inventory"}))])), false),
        "settings": plain(), "levels": plain(), "pause": plain(), "game_over": plain(), "credits": plain(),
        "inventory": screen([vec![("list".into(), list)], button("close", [490.0, 600.0, 300.0, 64.0])].concat(), Value::Object(rows), true),
        "inspect": screen(button("shut", [490.0, 300.0, 300.0, 64.0]), json!(Map::from_iter([press("shut", json!("back"))])), true),
    });
    let level = board(vec![(
        "ground".into(),
        json!({"id": "ground", "kind": "rect@1", "name": "ground", "order": "a0",
        "params": {"box": [0, 0, 1280, 720], "paint": {"fill": {"role": "raised"}}}}),
    )]);
    board(vec![(
        "game".into(),
        json!({"id": "game", "kind": "shell@1", "name": "game", "order": "a0",
        "params": {"screens": screens, "levels": [{"doc": level, "name": "level 1", "done": "ground.done"}], "unlocked": [0]}}),
    )])
}

fn mean(png: &image::RgbaImage, xs: std::ops::Range<u32>, ys: std::ops::Range<u32>) -> [f64; 3] {
    let mut sum = [0.0; 3];
    let mut n = 0.0;
    for y in ys {
        for x in xs.clone() {
            let p = png.get_pixel(x, y).0;
            for c in 0..3 {
                sum[c] += f64::from(p[c]);
            }
            n += 1.0;
        }
    }
    sum.map(|s| s / n)
}

#[test]
fn a_shell_list_frame_draws_a_ring_on_the_focused_row_at_the_lists_offset() {
    let out = std::env::temp_dir().join(format!("deep-drive-shell-list-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&out);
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
    let moves = json!([{"activate": "bag"}, {"activate": "slot_37"}, {"back": true}]);
    let call = json!({"call": "play", "document": list_shell(), "assets": {},
        "shell": {"journey": "moves", "device": "keys", "size": [1512, 982], "budget": 30, "moves": moves}});
    writeln!(stdin, "{call}").unwrap();
    let reply = read();
    let _ = child.kill();
    let _ = child.wait();
    let inventory = &reply["shell"]["screens"]["inventory"];
    let last = reply["shell"]["steps"]
        .as_array()
        .and_then(|s| s.last())
        .cloned()
        .unwrap_or_default();
    assert_eq!(
        (last["screen"].as_str(), last["focus"].as_str()),
        (Some("inventory"), Some("slot_37")),
        "{reply:.2000}"
    );
    let frame = inventory["frame"]
        .as_str()
        .expect("the inventory screen has a frame");
    let png = image::open(out.join("frames").join(format!("{frame}.png")))
        .unwrap()
        .to_rgba8();
    let edge = |slot: &str| {
        let b: Vec<f64> = inventory["controls"][slot]["box"]
            .as_array()
            .unwrap_or_else(|| panic!("{slot} has a box"))
            .iter()
            .map(|v| v.as_f64().unwrap())
            .collect();
        let (x, y) = ((b[0] + b[2] * 0.5) as u32, b[1].round() as u32);
        mean(
            &png,
            x..(b[0] + b[2] - 8.0) as u32,
            y.saturating_sub(1)..y + 2,
        )
    };
    let (focused, other) = (edge("slot_37"), edge("slot_35"));
    let apart = (0..3)
        .map(|c| (focused[c] - other[c]).abs())
        .fold(0.0, f64::max);
    let _ = std::fs::remove_dir_all(&out);
    assert!(apart > 24.0, "the top edge of focused slot_37 reads {focused:?} and of slot_35 {other:?}: no ring on the focused row");
}
