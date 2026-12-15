use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB5748D00000000000000001";
const VERDICT: &str = "verdict:01JB5748V00000000000000001";
const KEEPS_LAST_LOOK: &str = "keeps_last_look";

struct Store(PathBuf);

impl Store {
    fn new(name: &str) -> Store {
        let root = std::env::temp_dir().join(format!("deep-5748-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&root).expect("the evidence store");
        Store(root)
    }

    fn keep(&self, look: &Value) -> String {
        let bytes = look.to_string();
        let sha: String = Sha256::digest(&bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        let dir = self.0.join(&sha[..2]);
        std::fs::create_dir_all(&dir).expect("the store's folder");
        std::fs::write(dir.join(&sha[2..]), bytes).expect("the look is kept");
        sha
    }
}

impl Drop for Store {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn resolving_look() -> Value {
    let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    look["palette"]["moss"] = json!("#e0c060");
    look["roles"]["moss"] = json!("moss");
    look["fills"]["plain"] = json!({"kind": "flat"});
    look["fills"]["banded"] = json!({"kind": "hatch", "angle": 30, "gap": 5, "width": 1,
                                     "by_tone": [{"below": 0.4, "passes": 2, "cross": true},
                                                 {"below": 0.8, "passes": 1, "cross": false}]});
    look
}

fn without_ground() -> Value {
    let mut look = resolving_look();
    for roles in ["/roles", "/themes/dark/roles"] {
        let roles = look.pointer_mut(roles).and_then(Value::as_object_mut);
        roles.expect("the look's roles").remove("ground");
    }
    look
}

fn with_an_unshipped_font() -> Value {
    let mut look = resolving_look();
    look["fonts"]["marginalia"] = json!({"family": "Marginalia", "file": "Marginalia-Regular.ttf",
                                         "license": "OFL-1.1", "embed": true, "single_line": false});
    look
}

fn with_a_faint_stale_color() -> Value {
    let mut look = resolving_look();
    look["status"]["stale"] = json!("#40c8b0");
    look
}

fn with_a_fill_of_an_unknown_kind() -> Value {
    let mut look = resolving_look();
    look["fills"]["plain"]["kind"] = json!("glitter");
    look
}

fn with_a_fill_of_an_unknown_field() -> Value {
    let mut look = resolving_look();
    look["fills"]["banded"]["sheen"] = json!(0.5);
    look
}

fn with_a_fill_field_of_the_wrong_type() -> Value {
    let mut look = resolving_look();
    look["fills"]["banded"]["angle"] = json!("steep");
    look
}

fn license() -> Value {
    json!({"id": "Apache-2.0", "terms": "Apache License, version 2.0.", "shareable": true,
           "credit": "Made by deep-show's tests."})
}

fn scene(look: &str) -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "A block in the sun", "description": "One box, a sun and a camera.",
        "size": [160, 90], "look": {"asset": "porch@1"}, "assets": {"porch": {"sha256": look, "license": license()}},
        "requires": {"modules": {"scene3d": "^1"}}, "camera": "cam",
        "items": {
            "block": {"id": "block", "kind": "mark.box@1", "name": "block", "order": "a0",
                      "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "moss"}}}},
            "sun": {"id": "sun", "kind": "light.sun@1", "name": "sun", "order": "a1", "params": {"illuminance": 3}},
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a2",
                    "params": {"projection": "perspective", "position": [0, 0, 6], "target": [0, 0, 0], "fov": 40}},
        },
    })
}

fn board(look: &str) -> Value {
    let rect = |id: &str, at: [i64; 4], role: &str, order: &str| {
        json!({"id": id, "kind": "rect@1", "name": id, "order": order,
               "params": {"box": at, "radius": 4, "paint": {"fill": {"role": role}}}})
    };
    json!({
        "format": 1, "profile": "board", "title": "A checked block", "description": "A block beside a check bound to its verdict.",
        "size": [480, 240], "look": {"asset": "porch@1"}, "assets": {"porch": {"sha256": look, "license": license()}},
        "items": {"block": rect("block", [16, 16, 168, 40], "moss", "a0"), "check": rect("check", [200, 16, 168, 40], "muted", "a1")},
        "status_bindings": {"check-state": {"target": "items/check/params/paint/fill", "source": VERDICT}},
    })
}

fn shown(store: &Store, document: Value, planted: Option<&str>) -> Value {
    let call = json!({"call": "deep_show", "session": "s", "doc": DOC, "document": document,
                      "t": "0s", "size": [160, 90], "include": ["issues", "pixels"]});
    let mut scenario = json!({
        "evidence": store.0,
        "sessions": {"s": {"thread": "t", "name": "Agent", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"one": {"rect": [0, 0, 480, 240]}},
        "docs": {DOC: {"panel": "one"}},
        "record": {VERDICT: {"session": null, "state": "pass"}},
        "calls": [call],
    });
    if let Some(planted) = planted {
        scenario["planted"] = json!(planted);
    }
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-show exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let reply = answer["replies"].as_array().and_then(|r| r.first());
    reply
        .unwrap_or_else(|| panic!("the scenario is answered: {answer}"))
        .clone()
}

struct Refused {
    name: &'static str,
    look: fn() -> Value,
    document: fn(&str) -> Value,
    code: &'static str,
    named: &'static [&'static str],
}

const NO_GROUND: Refused = Refused {
    name: "ground",
    look: without_ground,
    document: scene,
    code: "bad_look",
    named: &["ground"],
};
const UNSHIPPED_FONT: Refused = Refused {
    name: "font",
    look: with_an_unshipped_font,
    document: board,
    code: "font_unshippable",
    named: &["marginalia"],
};
const FAINT_STATE: Refused = Refused {
    name: "contrast",
    look: with_a_faint_stale_color,
    document: board,
    code: "status_contrast",
    named: &["stale"],
};
const UNKNOWN_FILL_KIND: Refused = Refused {
    name: "kind",
    look: with_a_fill_of_an_unknown_kind,
    document: scene,
    code: "bad_look",
    named: &["plain", "kind"],
};
const UNKNOWN_FILL_FIELD: Refused = Refused {
    name: "field",
    look: with_a_fill_of_an_unknown_field,
    document: scene,
    code: "bad_look",
    named: &["banded", "sheen"],
};
const MISTYPED_FILL_FIELD: Refused = Refused {
    name: "type",
    look: with_a_fill_field_of_the_wrong_type,
    document: scene,
    code: "bad_look",
    named: &["banded", "angle"],
};

fn words_in(facts: &Value) -> Vec<String> {
    match facts {
        Value::String(s) => s
            .split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
            .filter(|w| !w.is_empty())
            .map(str::to_string)
            .collect(),
        Value::Array(a) => a.iter().flat_map(words_in).collect(),
        Value::Object(m) => m.values().flat_map(words_in).collect(),
        _ => Vec::new(),
    }
}

fn faults_of_the_answer(refused: &Refused, planted: Option<&str>) -> (Vec<String>, Value) {
    let store = Store::new(&format!("{}-{}", refused.name, planted.unwrap_or("base")));
    let reply = shown(
        &store,
        (refused.document)(&store.keep(&(refused.look)())),
        planted,
    );
    let mut faults = Vec::new();
    if reply["outcome"] != "refused" {
        faults.push(format!("the outcome is {}, not refused", reply["outcome"]));
    }
    if reply["snapshots"].as_array().is_some_and(|s| !s.is_empty()) {
        faults.push("a snapshot is drawn".into());
    }
    let issues = reply["issues"].as_array().cloned().unwrap_or_default();
    if issues.len() != 1 {
        faults.push(format!("{} issues, not one", issues.len()));
    }
    if let Some(issue) = issues.first() {
        if issue["path"] != "look/asset" {
            faults.push(format!("the issue is at {}, not look/asset", issue["path"]));
        }
        if issue["code"] != refused.code {
            faults.push(format!(
                "its code is {}, not {}",
                issue["code"], refused.code
            ));
        }
        let words = words_in(&issue["actual"]);
        for word in refused.named {
            if !words.iter().any(|w| w == word) {
                faults.push(format!("its facts don't name {word}"));
            }
        }
    }
    (faults, reply)
}

fn assert_answered_for_its_look(refused: Refused) {
    let (faults, reply) = faults_of_the_answer(&refused, None);
    assert!(faults.is_empty(), "{faults:?}: {reply}");
}

#[test]
fn a_scene_and_a_board_in_a_look_that_resolves_with_valid_drawn_fills_are_presented_with_no_issue()
{
    let store = Store::new("resolves");
    let sha = store.keep(&resolving_look());
    for document in [scene(&sha), board(&sha)] {
        let reply = shown(&store, document, None);
        assert_eq!(reply["outcome"], "presented", "{reply}");
        assert_eq!(reply["issues"], json!([]), "{reply}");
        let snapshots = reply["snapshots"].as_array();
        assert!(snapshots.is_some_and(|s| !s.is_empty()), "{reply}");
    }
}

#[test]
fn a_scene_whose_look_lacks_the_ground_role_is_refused_at_its_look_naming_ground() {
    assert_answered_for_its_look(NO_GROUND);
}

#[test]
fn a_board_whose_look_names_a_font_the_build_doesnt_ship_is_refused_at_its_look_naming_the_font() {
    assert_answered_for_its_look(UNSHIPPED_FONT);
}

#[test]
fn a_board_whose_look_leaves_a_status_color_under_its_contrast_is_refused_at_its_look_naming_the_state(
) {
    assert_answered_for_its_look(FAINT_STATE);
}

#[test]
fn a_scene_whose_look_has_a_fill_of_an_unknown_kind_is_refused_at_its_look_naming_the_fill_and_kind(
) {
    assert_answered_for_its_look(UNKNOWN_FILL_KIND);
}

#[test]
fn a_scene_whose_look_has_a_fill_with_an_unknown_field_is_refused_at_its_look_naming_the_fill_and_field(
) {
    assert_answered_for_its_look(UNKNOWN_FILL_FIELD);
}

#[test]
fn a_scene_whose_look_has_a_fill_field_of_the_wrong_type_is_refused_at_its_look_naming_the_fill_and_field(
) {
    assert_answered_for_its_look(MISTYPED_FILL_FIELD);
}

#[test]
fn a_hub_that_keeps_the_last_look_answers_neither_a_missing_role_a_font_nor_a_faint_state_at_the_look(
) {
    for refused in [NO_GROUND, UNSHIPPED_FONT, FAINT_STATE] {
        let (faults, reply) = faults_of_the_answer(&refused, Some(KEEPS_LAST_LOOK));
        assert!(!faults.is_empty(), "{reply}");
    }
}
