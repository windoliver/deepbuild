use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JC1471D00000000000000001";

fn run(name: &str, packs: Value, calls: Vec<Value>) -> Vec<Value> {
    let root = std::env::temp_dir().join(format!("deep-show-1471-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the store");
    let scenario = json!({
        "packs": packs,
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 400, 300]}},
        "docs": {DOC: {"panel": "main"}},
        "clock": {"refresh_hz": 120, "lead": 1_411_200, "check": 352_800},
        "calls": calls,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    std::fs::remove_dir_all(&root).ok();
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    answer["replies"].as_array().expect("replies").clone()
}

fn key(key: &str, phase: &str, at: u64) -> Value {
    json!({"call": "input", "panel": "main", "at": at,
        "event": {"type": "key", "key": key, "code": format!("Digit{key}"), "phase": phase}})
}

#[test]
fn a_choice_key_picks_its_option_once_on_its_press() {
    let document = json!({"format": 1, "profile": "board", "title": "Wheel", "description": "A choice its digit keys pick.",
        "size": [400, 300], "requires": {"modules": {"input": "^1"}}, "items": {},
        "controls": {"weapon": {"kind": "choice", "class": "document", "label": "Weapon", "role": "radiogroup",
            "options": ["Blade", "Bow", "Bomb"], "keys": {"1": 0, "2": 1, "3": 2}}}});
    let replies = run(
        "keys",
        json!([]),
        vec![
            json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"], "at": 1}),
            key("2", "down", 10_000_000),
            key("2", "up", 15_000_000),
            key("3", "down", 20_000_000),
            key("3", "up", 25_000_000),
            json!({"call": "track", "doc": DOC, "at": 30_000_000}),
        ],
    );
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    let picked: Vec<Value> = replies[5]["track"]
        .as_array()
        .unwrap_or_else(|| panic!("the track: {}", replies[5]))
        .iter()
        .filter(|e| e["control"] == "weapon")
        .map(|e| e["value"].clone())
        .collect();
    assert_eq!(
        picked,
        vec![json!(1), json!(2)],
        "the keys 2 and 3, each pressed and released, pick Bow and Bomb once each: {}",
        replies[5]
    );
}

fn ui_pack(name: &str, recipe: &str) -> std::path::PathBuf {
    let dir =
        std::env::temp_dir().join(format!("deep-show-1471-pack-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the pack folder");
    let file = format!("ui.{recipe}@1.json");
    let manifest = json!({"name": "ui", "version": "1.0.0", "license": "MIT", "description": "A pack in the ui family.",
        "requires": {"core": ">=0.0.0", "modules": {"marks2d": ">=0.0.0"}}, "recipes": {format!("ui.{recipe}@1"): file}});
    let steps =
        json!({"dot": {"op": "mark", "kind": "circle@1", "params": {"center": [0, 0], "r": 4}}});
    let recipe = json!({"id": format!("ui.{recipe}"), "version": "1.0", "title": "Dot", "license": "MIT", "author": "deep-show tests",
        "description": "A dot.", "inputs": {}, "steps": steps, "outputs": {"parts": ["dot"]}});
    std::fs::write(dir.join("pack.json"), manifest.to_string()).expect("pack.json");
    std::fs::write(dir.join(&file), recipe.to_string()).expect("the recipe");
    dir
}

fn state_of(name: &str, recipe: &str) -> Value {
    let dir = ui_pack(name, recipe);
    let replies = run(
        name,
        json!([{"id": "deepbuild/ui", "dir": dir}]),
        vec![json!({"call": "packs", "at": 1})],
    );
    std::fs::remove_dir_all(&dir).ok();
    replies[0]["packs"]
        .as_array()
        .and_then(|rows| rows.iter().find(|r| r["pack"] == "deepbuild/ui"))
        .unwrap_or_else(|| panic!("the ui pack's row: {}", replies[0]))
        .clone()
}

#[test]
fn a_pack_named_for_a_shared_family_installs_unless_it_names_a_modules_kind() {
    let radial = state_of("radial", "radial");
    assert_eq!(
        radial["state"], "installed",
        "a ui pack whose one recipe is ui.radial@1: {radial}"
    );
    let scroll = state_of("scroll", "scroll");
    assert_eq!(
        scroll["state"], "refused",
        "a ui pack whose recipe names the input module's ui.scroll@1: {scroll}"
    );
    assert!(
        scroll["issues"]
            .as_array()
            .is_some_and(|i| i.iter().any(|x| x["path"] == "name")),
        "refused at its name: {scroll}"
    );
}

#[test]
fn a_wheel_asked_for_at_a_corner_moves_in_and_picks_around_where_it_stands() {
    let pack = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packs/ui-1.0.0");
    let options: Vec<Value> = ["W", "E", "S", "N"]
        .iter()
        .map(|l| json!({"label": l}))
        .collect();
    let document = json!({"format": 1, "profile": "figure", "title": "Wheel", "description": "A wheel asked for at a corner.",
        "size": [400, 300], "seed": 1471, "budget": {"class": "figure"}, "transport": {"span": "4s", "frame_rate": [60, 1]},
        "requires": {"modules": {"input": "^1", "logic": "^1"}}, "packs": ["deepbuild/ui@1.0.0"],
        "items": {"wheel": {"id": "wheel", "kind": "ui.radial@1", "name": "Wheel", "order": "a1",
            "params": {"options": options, "fit": true, "centre": [10, 290, 0]}}},
        "controls": {}});
    let pointer = |kind: &str, at: u64| {
        json!({"call": "input", "panel": "main", "at": at,
            "event": {"type": kind, "pos": [28, 192], "button": "primary"}})
    };
    let replies = run(
        "corner",
        json!([{"id": "deepbuild/ui", "dir": pack}]),
        vec![
            json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"], "at": 1}),
            pointer("down", 352_800_000),
            pointer("up", 358_680_000),
            json!({"call": "logic", "doc": DOC, "steps": 60, "at": 400_000_000}),
        ],
    );
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    let last = replies[3]["steps"]
        .as_array()
        .and_then(|s| s.last())
        .unwrap_or_else(|| panic!("the steps: {}", replies[3]));
    assert_eq!(
        last["arrays"]["wheel.brain.picked"],
        json!([0]),
        "the wheel stands at (108, 192), so a click 80 px to its left picks W: {last}"
    );
}
