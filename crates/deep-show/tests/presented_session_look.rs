use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const NAMED: &str = "01JC5868N00000000000000001";
const PLAIN: &str = "01JC5868P00000000000000001";

fn keep(root: &std::path::Path, bytes: &[u8]) -> String {
    let sha: String = Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let folder = root.join(&sha[..2]);
    std::fs::create_dir_all(&folder).expect("the store's folder");
    std::fs::write(folder.join(&sha[2..]), bytes).expect("kept");
    sha
}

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
    let root = std::env::temp_dir().join(format!("deep-show-5868-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the store");
    let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
    let look = keep(&root, chalk.to_string().as_bytes());
    let session = json!({"thread": "t", "name": "A", "process": {"pid": 0, "start": 0}});
    let world = json!({"world": {"evidence": root, "record": {}, "sessions": {"s": session},
        "panels": {"main": {"rect": [0, 0, 320, 240]}, "side": {"rect": [320, 0, 320, 240]}},
        "docs": {NAMED: {"panel": "main"}, PLAIN: {"panel": "side"}}}});
    let show = |doc: &str, document: Value| json!({"call": {"call": "deep_show", "session": "s", "doc": doc, "document": document}});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("canvas")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    let mut stdin = child.stdin.take().expect("stdin");
    let named = show(NAMED, box_scene("Chalk", Some(&look)));
    let plain = show(PLAIN, box_scene("Plain", None));
    writeln!(stdin, "{world}\n{named}\n{plain}").expect("written");
    drop(stdin);
    let answers: Vec<Value> = BufReader::new(child.stdout.take().expect("stdout"))
        .lines()
        .map(|l| serde_json::from_str(&l.expect("a line")).expect("JSON"))
        .collect();
    child.wait().expect("deep-show ends");
    let read = |sha: &str| std::fs::read(root.join(&sha[..2]).join(&sha[2..])).ok();
    let own = scene_layer(&answers[1], NAMED);
    let lookless = scene_layer(&answers[2], PLAIN);
    let named_look = lookless["look"].as_str().map(|sha| {
        let bytes = read(sha).unwrap_or_else(|| panic!("the store holds {sha}"));
        serde_json::from_slice::<Value>(&bytes).expect("a JSON look")
    });
    std::fs::remove_dir_all(&root).ok();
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
