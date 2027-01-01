mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const NAMED: &str = "01JC5868N00000000000000001";
const PLAIN: &str = "01JC5868P00000000000000001";

fn box_scene(title: &str, look: Option<&str>) -> Value {
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": id, "params": params});
    let mut doc = json!({"format": 1, "profile": "scene", "title": title,
    "description": format!("{title}, a box a test shows."), "size": [320, 240], "camera": "cam",
    "requires": {"modules": {"scene3d": "^1"}},
    "items": {
        "cam": item("camera@1", "cam", json!({"position": [0, 2, 9], "target": [0, 0, 0], "fov": 40})),
        "box": item("mark.box@1", "box", json!({"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}})),
    }});
    if let Some(sha) = look {
        let license = json!({"id": "Apache-2.0", "terms": "Apache License, version 2.0.",
            "shareable": true, "credit": "Made by deep-show's tests."});
        doc["look"] = json!({"asset": "chalky@1"});
        doc["assets"] = json!({"chalky": {"sha256": sha, "license": license}});
    }
    doc
}

fn scene_layer(answer: &Value, doc: &str) -> Value {
    let layers = answer["presented"]["layers"].as_array();
    let layer = layers.and_then(|l| l.iter().find(|l| l["doc"] == doc && l["scene"].is_string()));
    layer
        .cloned()
        .unwrap_or_else(|| panic!("{doc}'s 3D layer names its scene: {answer}"))
}

#[test]
fn a_3d_layer_naming_no_look_names_the_look_the_session_took_from_the_document_shown_before() {
    let store = common::Store::new("5868");
    let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
    let look = store.keep(&chalk);
    let session = json!({"thread": "t", "name": "A", "process": {"pid": 0, "start": 0}});
    let world = json!({"world": {"evidence": store.0, "record": {}, "sessions": {"s": session},
        "panels": {"main": {"rect": [0, 0, 320, 240]}, "side": {"rect": [320, 0, 320, 240]}},
        "docs": {NAMED: {"panel": "main"}, PLAIN: {"panel": "side"}}}});
    let show = |doc: &str, document: Value| json!({"call": {"call": "deep_show", "session": "s", "doc": doc, "document": document}});
    let named = show(NAMED, box_scene("Chalk", Some(&look)));
    let plain = show(PLAIN, box_scene("Plain", None));
    let answers = common::canvas(&[world, named, plain]);
    let own = scene_layer(&answers[1], NAMED);
    let lookless = scene_layer(&answers[2], PLAIN);
    let named_look = lookless["look"].as_str().map(|sha| {
        let bytes = common::kept(&store.0, sha);
        serde_json::from_slice::<Value>(&bytes).expect("a JSON look")
    });
    assert_eq!(
        own["look"],
        Value::Null,
        "a document naming its own look names no session look: {own}"
    );
    assert_eq!(
        named_look,
        Some(chalk),
        "the look-less layer names the session's look: {lookless}"
    );
}

fn panels(store: &Store, height: u32) -> Value {
    let session = json!({"thread": "t", "name": "A", "process": {"pid": 0, "start": 0}});
    json!({"evidence": store.0, "record": {}, "sessions": {"s": session},
        "panels": {"main": {"rect": [0, 0, 320, height]}, "side": {"rect": [320, 0, 320, height]}},
        "docs": {NAMED: {"panel": "main"}, PLAIN: {"panel": "side"}}})
}

fn shown(side: &mut Side, doc: &str, document: &Value) -> Value {
    let call = json!({"call": {"call": "deep_show", "session": "s",
        "doc": doc, "document": document}});
    side.line(call)
}

fn is_refused(answer: &Value) {
    assert_eq!(answer["reply"]["outcome"], "refused", "{answer}");
}

fn names_no_session_look(answer: &Value) {
    let layer = scene_layer(answer, PLAIN);
    assert_eq!(layer["look"], Value::Null, "{layer}");
}

#[test]
fn a_refused_shows_look_dresses_no_document_shown_after_it() {
    let store = Store::new("1790-refused-look");
    let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
    let mut unfit = box_scene("Chalk", Some(&store.keep(&chalk)));
    unfit["items"]["box"]["params"]["paint"]["fill"]["role"] = json!("no_such_role");
    let mut side = Side::open(panels(&store, 240));
    is_refused(&shown(&mut side, NAMED, &unfit));
    names_no_session_look(&shown(&mut side, PLAIN, &box_scene("Plain", None)));
}

fn leaves_its_look_to_no_document_when_it_arrives_and_the_calls_are_played_again(refused: &str) {
    let store = Store::new(&format!("1790-late-look-{refused}"));
    let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
    let sha = store.keep(&chalk);
    std::fs::remove_file(store.0.join(&sha[..2]).join(&sha[2..])).expect("the file goes");
    let mut side = Side::open(panels(&store, 240));
    let mut plain = box_scene("Plain", None);
    names_no_session_look(&shown(&mut side, PLAIN, &plain));
    let answer = shown(&mut side, refused, &box_scene("Chalk", Some(&sha)));
    is_refused(&answer);
    let issues = answer["reply"]["issues"].to_string();
    assert!(issues.contains("look/asset"), "{answer}");

    store.keep(&chalk);
    side.takes(panels(&store, 200));
    plain["items"]["box"]["params"]["size"] = json!([2, 1, 1]);
    names_no_session_look(&shown(&mut side, PLAIN, &plain));
}

#[test]
fn a_look_that_arrives_after_its_show_was_refused_dresses_no_other_document() {
    leaves_its_look_to_no_document_when_it_arrives_and_the_calls_are_played_again(NAMED);
}

#[test]
fn a_look_that_arrives_after_its_show_was_refused_does_not_dress_that_documents_next_revision() {
    leaves_its_look_to_no_document_when_it_arrives_and_the_calls_are_played_again(PLAIN);
}
