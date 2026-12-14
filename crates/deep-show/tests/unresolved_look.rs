use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const BEFORE: &str = "01JB5715D00000000000000001";
const DOC: &str = "01JB5715D00000000000000002";

struct Store(PathBuf);

impl Store {
    fn new(name: &str) -> Store {
        let root = std::env::temp_dir().join(format!("deep-5715-{name}-{}", std::process::id()));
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

fn look_with_moss() -> Value {
    let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    look["palette"]["moss"] = json!("#e0c060");
    look["roles"]["moss"] = json!("moss");
    look
}

fn without_a_status_map() -> Value {
    let mut look = look_with_moss();
    for field in ["status", "status_treatment"] {
        look.as_object_mut().expect("a look").remove(field);
    }
    look
}

fn with_an_unbundled_font() -> Value {
    let mut look = look_with_moss();
    look["fonts"]["body"]["file"] = json!("Nowhere-Regular.ttf");
    look
}

fn document(look: &str, item: Value) -> Value {
    let license = json!({"id": "Apache-2.0", "terms": "Apache License, version 2.0.", "shareable": true,
                         "credit": "Made by deep-show's tests."});
    json!({
        "format": 1, "profile": "figure", "title": "A block of moss", "description": "One item in the look's own role.",
        "size": [160, 90], "look": {"asset": "mossy@1"},
        "assets": {"mossy": {"sha256": look, "license": license}}, "items": {"block": item},
    })
}

fn flat(look: &str) -> Value {
    document(
        look,
        json!({"id": "block", "kind": "rect@1", "name": "block", "order": "a0",
               "params": {"box": [20, 20, 60, 40], "paint": {"fill": {"role": "moss"}}}}),
    )
}

fn solid(look: &str) -> Value {
    let mut doc = document(
        look,
        json!({"id": "block", "kind": "mark.box@1", "name": "block", "order": "a0",
               "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "moss"}}}}),
    );
    doc["requires"] = json!({"modules": {"scene3d": "^1"}});
    doc["items"]["sun"] = json!({"id": "sun", "kind": "light.sun@1", "name": "sun", "order": "a1",
                                 "params": {"illuminance": 3}});
    doc["camera"] = json!("cam");
    doc["items"]["cam"] = json!({"id": "cam", "kind": "camera@1", "name": "cam", "order": "a2",
                                 "params": {"projection": "perspective", "position": [0, 0, 6], "target": [0, 0, 0], "fov": 40}});
    doc
}

fn show(doc: &str, document: &Value) -> Value {
    json!({"call": "deep_show", "session": "s", "doc": doc, "document": document, "t": "0s", "include": ["issues"]})
}

fn last_reply(evidence: &Path, docs: Value, calls: &[Value]) -> Value {
    let scenario = json!({
        "evidence": evidence,
        "sessions": {"s": {"thread": "t", "name": "Agent", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"one": {"rect": [0, 0, 160, 90]}, "two": {"rect": [0, 0, 160, 90]}},
        "docs": docs, "calls": calls,
    });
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
    let replies = answer["replies"].as_array();
    replies
        .and_then(|r| r.last())
        .unwrap_or_else(|| panic!("the scenario is answered: {answer}"))
        .clone()
}

fn first_and_after(store: &Store, document: &Value) -> [Value; 2] {
    let docs = json!({BEFORE: {"panel": "one"}, DOC: {"panel": "two"}});
    let before = flat(&store.keep(&look_with_moss()));
    let calls = [show(BEFORE, &before), show(DOC, document)];
    [&calls[1..], &calls[..]].map(|calls| last_reply(&store.0, docs.clone(), calls))
}

#[test]
fn a_3d_document_that_binds_no_status_is_evaluated_in_its_own_look_without_a_status_map() {
    let store = Store::new("palette");
    let document = solid(&store.keep(&without_a_status_map()));
    for reply in first_and_after(&store, &document) {
        assert_eq!(reply["outcome"], "presented", "{reply}");
        assert_eq!(reply["issues"], json!([]), "{reply}");
    }
}

#[test]
fn a_2d_document_whose_look_is_refused_is_answered_at_its_look_whatever_was_shown_before() {
    let store = Store::new("flat");
    let document = flat(&store.keep(&with_an_unbundled_font()));
    for reply in first_and_after(&store, &document) {
        assert_eq!(reply["outcome"], "refused", "{reply}");
        assert_eq!(reply["issues"][0]["code"], "font_unshippable", "{reply}");
        assert_eq!(reply["issues"][0]["path"], "look/asset", "{reply}");
        assert_eq!(reply["issues"][0]["actual"]["font"], "body", "{reply}");
        assert_eq!(reply["issues"].as_array().map(Vec::len), Some(1), "{reply}");
    }
}

#[test]
fn a_stored_document_whose_look_is_refused_renders_back_the_refusals_own_facts() {
    let store = Store::new("stored");
    let mut stored = solid(&store.keep(&with_an_unbundled_font()));
    stored["id"] = json!(DOC.to_ascii_lowercase());
    stored["layers"] = json!({"main": {"writer": "agent:t", "title": "Main", "order": "a0"}});
    for id in ["block", "sun", "cam"] {
        stored["items"][id]["layer"] = json!("main");
    }
    let docs = json!({DOC: {"panel": "one", "document": stored}});
    let call = json!({"call": "render_back", "session": "s", "doc": DOC, "t": 0, "rev": 0, "size": [160, 90]});
    let reply = last_reply(&store.0, docs, &[call]);
    assert_eq!(reply["outcome"], "not_presented", "{reply}");
    assert_eq!(reply["issues"][0]["path"], "look/asset", "{reply}");
    assert_eq!(reply["issues"][0]["actual"]["font"], "body", "{reply}");
}
