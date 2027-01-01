#![cfg(target_os = "macos")]

mod common;

use common::Drive;
use serde_json::{json, Value};

const SESSION: &str = "6519a11e-0000-4000-8000-000000000001";
const OTHER: &str = "6519a11e-0000-4000-8000-000000000002";
const FLICKS: f64 = 705_600_000.0;

fn record() -> String {
    let started = |n: u64, session: &str| {
        let start = json!({"agent": "claude-code", "worktree": format!("~/src/w{n}"), "branch": format!("feat/w{n}"), "thread": session});
        json!({"session_id": session, "event": {"v": 1, "id": format!("01KB6519KR000000000000000{n}"), "kind": "session.start",
            "writer": "hook", "actor": "you", "scope": "you", "data": start, "ts": 1_799_999_100_000u64 + n * 1000, "log_pos": n}})
    };
    format!("{}\n{}\n", started(1, SESSION), started(2, OTHER))
}

fn still_figure(title: &str, controls: Value) -> Value {
    json!({
        "format": 1, "profile": "figure", "title": title, "description": "A figure on which nothing moves.",
        "size": [640, 360], "seed": 6519, "camera": "cam", "transport": {"span": "12s", "frame_rate": [60, 1]},
        "requires": {"modules": {"input": "^1", "marks2d": "^1"}},
        "controls": controls,
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                "params": {"projection": "orthographic", "target": [320, 180, 0], "view_width": 640}},
            "field": {"id": "field", "kind": "rect@1", "name": "Field", "order": "a1",
                "params": {"box": [0, 0, 640, 360], "paint": {"fill": {"role": "muted"}}}},
        },
    })
}

fn moves() -> Value {
    json!({"moves": {"kind": "actions", "class": "document", "label": "Moves", "role": "application",
        "actions": {"jump": {"keys": ["Space"]}}}})
}

fn must(drive: &mut Drive, what: &str, call: Value) -> Value {
    let reply = drive.call(call);
    assert_eq!(reply["ok"], true, "{what}: {reply}");
    reply
}

fn opened(name: &str, document: Value) -> (Drive, std::path::PathBuf) {
    let mut drive = Drive::start(name);
    let fixture = std::env::temp_dir().join(format!(
        "deep-6519-{name}-{}.events.jsonl",
        std::process::id()
    ));
    std::fs::write(&fixture, record()).expect("the record is written");
    must(
        &mut drive,
        "launching",
        json!({"call": "launch", "launch": {"from": "fixture", "fixture": fixture, "clock": "real"}}),
    );
    must(
        &mut drive,
        "showing the figure",
        json!({"call": "show", "show": {"session": SESSION, "document": document}}),
    );
    must(
        &mut drive,
        "opening its page",
        json!({"call": "open", "open": {"address": format!("session/{SESSION}")}}),
    );
    must(
        &mut drive,
        "waiting for the field",
        json!({"call": "wait_for", "locator": {"item": "field"}, "wait_for": {"state": "visible"}, "timeout": 10_000}),
    );
    must(
        &mut drive,
        "clicking the field",
        json!({"call": "act", "locator": {"item": "field"}, "act": {"kind": "click"}}),
    );
    (drive, fixture)
}

fn press(drive: &mut Drive) -> u64 {
    let pressed = must(
        drive,
        "pressing space",
        json!({"call": "act", "act": {"kind": "press", "keys": "space"}}),
    );
    pressed["t"].as_u64().expect("the replica says when")
}

fn until_400_ms_after(drive: &mut Drive, t: u64) {
    must(
        drive,
        "waiting 400 ms on the replica's real clock",
        json!({"call": "wait_for", "wait_for": {"t": t + 400 * 705_600}, "timeout": 10_000}),
    );
}

fn user_events(mut drive: Drive, fixture: std::path::PathBuf) -> Vec<Value> {
    let closed = must(&mut drive, "closing", json!({"call": "close"}));
    let _ = std::fs::remove_file(fixture);
    let path = closed["trace"]["path"]
        .as_str()
        .expect("close names the trace")
        .to_owned();
    let trace: Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("the trace")).expect("JSON");
    let hub = trace["hub"].as_array().cloned().unwrap_or_default();
    let user = hub.into_iter().filter(|c| c["method"] == "canvas.user");
    let timed = |c: Value| {
        let mut event = c["params"]["call"]["event"].clone();
        event["at"] = c["params"]["call"]["at"].clone();
        event
    };
    user.map(timed).collect()
}

fn keys_sent(drive: Drive, fixture: std::path::PathBuf) -> Vec<Value> {
    let events = user_events(drive, fixture).into_iter();
    events.filter(|e| e["type"] == "key").collect()
}

#[test]
fn a_still_page_whose_control_takes_keys_gets_each_key_at_a_time_that_runs_on_and_never_back() {
    let (mut drive, fixture) = opened("still-keys", still_figure("A still ledge", moves()));
    let first = press(&mut drive);
    until_400_ms_after(&mut drive, first);
    press(&mut drive);
    must(
        &mut drive,
        "showing a new revision",
        json!({"call": "show", "show": {"session": SESSION, "document": still_figure("The ledge again", moves())}}),
    );
    press(&mut drive);
    let sent = keys_sent(drive, fixture);
    let phases: Vec<&str> = sent.iter().filter_map(|e| e["phase"].as_str()).collect();
    assert_eq!(
        phases,
        ["down", "up", "down", "up", "down", "up"],
        "each press reaches the hub, though nothing on the page moves: {sent:?}"
    );
    assert!(sent.iter().all(|e| e["code"] == "Space"), "{sent:?}");
    let at: Vec<i64> = sent
        .iter()
        .map(|e| e["at"].as_i64().expect("each key names its time"))
        .collect();
    assert!(
        at.windows(2).all(|w| w[0] <= w[1]),
        "a key's time never goes back, a new revision or not: {at:?}"
    );
    let between = (at[2] - at[0]) as f64 / FLICKS;
    assert!(
        between >= 0.35,
        "two presses 400 ms apart are that far apart on the page's clock: {at:?}"
    );
}

#[test]
fn a_still_page_with_no_control_that_takes_keys_gets_no_key() {
    let (mut drive, fixture) = opened("still-no-keys", still_figure("A still field", json!({})));
    press(&mut drive);
    let sent = keys_sent(drive, fixture);
    assert!(
        sent.is_empty(),
        "a page no control of which takes keys is sent none: {sent:?}"
    );
}

#[test]
fn a_still_page_left_after_a_key_goes_behind_at_its_own_time() {
    let (mut drive, fixture) = opened("still-keys-left", still_figure("A still ledge", moves()));
    let key_sent = press(&mut drive);
    until_400_ms_after(&mut drive, key_sent);
    must(
        &mut drive,
        "opening another page",
        json!({"call": "open", "open": {"address": format!("session/{OTHER}")}}),
    );
    let events = user_events(drive, fixture);
    let pressed = events
        .iter()
        .find(|e| e["type"] == "key")
        .expect("the key reaches the hub");
    let behind = events
        .iter()
        .find(|e| e["type"] == "behind")
        .expect("the page left goes behind");
    let (pressed, behind) = (
        pressed["at"].as_i64().expect("the key's time"),
        behind["at"].as_i64(),
    );
    let behind =
        behind.unwrap_or_else(|| panic!("the page goes behind at a time of its own: {events:?}"));
    let after = (behind - pressed) as f64 / FLICKS;
    assert!(
        after >= 0.35,
        "a page left 400 ms after a key goes behind that much later on its clock: {after} s"
    );
}
