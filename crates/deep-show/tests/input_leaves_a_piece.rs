mod common;

use serde_json::{json, Value};

const DOC: &str = "01JC0301T00000000000000001";
const BESIDE: &str = "01JC0301T00000000000000002";
const DISPLAY: &str = "37D8832A-2D66-02CA-B9F7-8F30A301B301";
const SECOND: i64 = 705_600_000;
const STEP: i64 = SECOND / 60;

fn piece() -> Value {
    let mut page = common::panel::page([800, 600], [300, 200, 200, 120], "flip");
    page["markers"] = json!({"late": {"kind": "stage", "name": "Late", "t": "9s"}});
    page["controls"]["moves"] = json!({"kind": "actions", "class": "document", "label": "Moves",
        "role": "application", "actions": {"fire": {"keys": ["KeyK"], "release": true}}});
    page
}

fn show(doc: &str, at: i64) -> Value {
    json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": piece(), "at": at})
}

fn input(at: i64, event: Value) -> Value {
    json!({"call": "input", "panel": "main", "event": event, "at": at})
}

fn key(at: i64, key: &str, code: &str) -> Value {
    input(
        at,
        json!({"type": "key", "key": key, "code": code, "phase": "down"}),
    )
}

fn clicked() -> Vec<Value> {
    let at = |kind: &str| json!({"type": kind, "pos": [20, 20], "button": "primary"});
    vec![
        show(DOC, 1),
        input(10 * STEP, at("down")),
        input(10 * STEP + 1, at("up")),
    ]
}

fn played(name: &str, calls: &[Value], card_at: Option<i64>) -> Vec<Value> {
    let store = common::Store::new(name);
    let mut scenario = common::scenario(&store.0, &[DOC, BESIDE], json!(calls));
    scenario["clock"] = json!({"lead": SECOND / 500, "check": SECOND / 2000});
    scenario["window"] = json!([1600, 600]);
    scenario["displays"] = json!([{"uuid": DISPLAY, "bounds": [0, 0, 1600, 600], "scale": 2,
        "refresh_hz": 60, "next_vsync": STEP, "color_space": "p3"}]);
    scenario["panels"]["side"]["rect"] = json!([800, 0, 800, 600]);
    if let Some(at) = card_at {
        scenario["card"] = json!({"ask": "ask:01JC0301A0000000000000001", "question": "Apply it?",
            "options": [{"id": "yes", "label": "Apply"}, {"id": "no", "label": "Not now"}],
            "size": [420, 220], "at": at});
    }
    common::replies(&scenario)
}

fn held_for(name: &str, mut calls: Vec<Value>, card_at: Option<i64>) -> (Option<i64>, Vec<Value>) {
    calls.push(json!({"call": "track", "doc": DOC, "at": 200 * STEP}));
    let replies = played(name, &calls, card_at);
    let track = replies.last().expect("a reply")["track"].clone();
    let track = track.as_array().expect("a track").iter();
    let moves: Vec<&Value> = track.filter(|e| e["control"] == "moves").collect();
    assert_eq!(
        moves[0]["value"],
        json!({"action": 0, "repeat": 0}),
        "{moves:?}"
    );
    let ends: Vec<i64> = (moves[1..].iter())
        .map(|e| {
            assert_eq!(e["value"], json!({"release": 0}), "{moves:?}");
            assert_eq!(e["serial"], moves[0]["serial"], "{moves:?}");
            e["t"].as_i64().unwrap() - moves[0]["t"].as_i64().unwrap()
        })
        .collect();
    assert!(ends.len() < 2, "one release at most: {moves:?}");
    (ends.first().copied(), replies)
}

#[test]
fn a_card_that_opens_while_a_change_is_checked_still_ends_what_is_held_at_its_own_moment() {
    let mut calls = clicked();
    calls.push(key(20 * STEP, "k", "KeyK"));
    calls.push(show(BESIDE, 21 * STEP));
    calls.push(
        json!({"call": "deep_show", "session": "sess-alpha", "doc": BESIDE, "at": 30 * STEP,
        "patch": {"patch": "01JC0301P00000000000000001", "doc": BESIDE, "base": 1,
            "reason": "moves the card", "ops": [{"op": "set", "id": "card", "path": "items/card/params/box", "value": [310, 200, 200, 120]}]}}),
    );
    let opens = 30 * STEP + 1000;
    let (held, replies) = held_for("leaves-checked", calls, Some(opens));
    assert_eq!(replies[5]["outcome"], "applied", "{}", replies[5]);
    assert_eq!(held, Some(opens - 20 * STEP));
}

#[test]
fn only_an_ask_that_opens_ends_what_is_held() {
    let ask = |at: i64, pointer: Value| {
        let mut ask = json!({"call": "ask", "panel": "main", "session": "sess-alpha",
            "words": "Which one?", "at": at});
        if !pointer.is_null() {
            ask["pointer"] = pointer;
        }
        ask
    };
    let mut calls = clicked();
    calls.push(key(20 * STEP, "k", "KeyK"));
    calls.push(ask(30 * STEP, Value::Null));
    let (held, replies) = held_for("leaves-refused", calls.clone(), None);
    assert_eq!(replies[4]["code"], "nothing_selected", "{}", replies[4]);
    assert_eq!(held, None);
    calls.push(ask(40 * STEP, json!([400, 260])));
    let (held, replies) = held_for("leaves-asked", calls, None);
    assert!(replies[5]["message"].is_object(), "{}", replies[5]);
    assert_eq!(held, Some(20 * STEP));
}

#[test]
fn a_card_behind_present_mode_ends_what_is_held_when_present_mode_ends() {
    let serial = played("leaves-click", &clicked(), None)[1]["serial"].clone();
    for asked in [12 * STEP, 30 * STEP] {
        let mut calls = clicked();
        calls.push(
            json!({"call": "pop_out", "panel": "main", "display": DISPLAY,
            "serial": serial, "full_screen": true, "at": 15 * STEP}),
        );
        calls.push(key(20 * STEP, "k", "KeyK"));
        calls.push(key(40 * STEP, "Escape", "Escape"));
        let (held, replies) = held_for("leaves-presented", calls, Some(asked));
        assert_eq!(
            replies[3]["window"]["kind"], "full_screen",
            "{}",
            replies[3]
        );
        assert_eq!(replies[5]["present"], true, "{}", replies[5]);
        assert_eq!(held, Some(20 * STEP), "asked at {asked}");
    }
}

#[test]
fn an_answered_card_ends_nothing_when_present_mode_ends() {
    let serial = played("leaves-serial", &clicked(), None)[1]["serial"].clone();
    let press = |phase: &str, at: i64| {
        json!({"call": "press", "phase": phase, "option": "yes",
        "source": "hid", "t": at, "at": at})
    };
    let mut calls = clicked();
    calls.push(press("down", 112 * STEP));
    calls.push(press("up", 113 * STEP));
    calls.push(
        json!({"call": "pop_out", "panel": "main", "display": DISPLAY,
        "serial": serial, "full_screen": true, "at": 120 * STEP}),
    );
    calls.push(key(130 * STEP, "k", "KeyK"));
    calls.push(key(140 * STEP, "Escape", "Escape"));
    let (held, replies) = held_for("leaves-answered", calls, Some(12 * STEP));
    assert_eq!(replies[4]["outcome"], "answered", "{}", replies[4]);
    assert_eq!(replies[7]["present"], true, "{}", replies[7]);
    assert_eq!(held, None);
}

#[test]
fn a_key_let_go_in_another_panel_is_pressed_afresh_when_you_come_back() {
    let beside =
        |at: i64, event: Value| json!({"call": "input", "panel": "side", "event": event, "at": at});
    let mut calls = clicked();
    calls.push(show(BESIDE, 11 * STEP));
    calls.push(key(20 * STEP, "k", "KeyK"));
    for (at, kind) in [(30 * STEP, "down"), (30 * STEP + 1, "up")] {
        let click = json!({"type": kind, "pos": [20, 20], "button": "primary"});
        calls.push(beside(at, click));
    }
    let up = json!({"type": "key", "key": "k", "code": "KeyK", "phase": "up"});
    calls.push(beside(40 * STEP, up));
    calls.extend(clicked().split_off(1).into_iter().map(|mut click| {
        click["at"] = json!(click["at"].as_i64().unwrap() + 40 * STEP);
        click
    }));
    calls.push(key(60 * STEP, "k", "KeyK"));
    calls.push(json!({"call": "track", "doc": DOC, "at": 70 * STEP}));
    let replies = played("leaves-again", &calls, None);
    let track = replies.last().expect("a reply")["track"].clone();
    let track = track.as_array().expect("a track").iter();
    let moves = track.filter(|e| e["control"] == "moves");
    let values: Vec<&Value> = moves.map(|e| &e["value"]).collect();
    let press = json!({"action": 0, "repeat": 0});
    assert_eq!(values, [&press, &json!({"release": 0}), &press]);
}
