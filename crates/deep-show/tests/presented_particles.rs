use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JC6113P00000000000000001";

fn trail_beside(other_kind: Option<&str>) -> Value {
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": id, "params": params});
    let mut lamp = item(
        "mark.box@1",
        "lamp",
        json!({"size": [0.3, 0.3, 0.3], "paint": {"fill": {"role": "lamp"}}}),
    );
    lamp["at"] = json!({"pos": [0, 1, 0]});
    let mut sparkles = item(
        "particles@1",
        "sparkles",
        json!({
        "count": 4096, "life": [0.6, 1.4], "size": 3, "opacity": 1,
        "color": [{"at": 0, "role": "spark"}, {"at": 1, "role": "glint"}],
        "emit": {"anchor": "lamp", "shape": "sphere", "rate": 900, "span": 3},
        "motion": {"drift": {"amplitude": 0.4, "frequency": 0.7}}, "draw": "spark", "seed": 17}),
    );
    sparkles["at"] = json!({"pos": [0, 1.2, 0]});
    let mut doc = json!({"format": 1, "profile": "figure", "title": "Trail", "description": "A sparkle trail over a lamp.",
    "size": [800, 600], "camera": "cam", "seed": 7, "transport": {"span": "3s"},
    "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
    "items": {
        "cam": item("camera@1", "cam", json!({"projection": "perspective", "position": [0, 2, 9], "target": [0, 1.2, 0], "fov": 45})),
        "lamp": lamp,
        "sparkles": sparkles,
    }});
    if let Some(kind) = other_kind {
        doc["items"]["mystery"] = item(kind, "mystery", json!({}));
    }
    doc
}

fn presented(name: &str, document: Value) -> (Value, Value) {
    let root = std::env::temp_dir().join(format!("deep-show-6113-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the store");
    let session = json!({"thread": "t", "name": "A", "process": {"pid": 0, "start": 0}});
    let world = json!({"world": {"evidence": root, "record": {}, "sessions": {"s": session},
        "panels": {"main": {"rect": [0, 0, 800, 600]}}, "docs": {DOC: {"panel": "main"}}}});
    let show =
        json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": document}});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("canvas")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    let mut stdin = child.stdin.take().expect("stdin");
    writeln!(stdin, "{world}\n{show}").expect("written");
    drop(stdin);
    let answers: Vec<Value> = BufReader::new(child.stdout.take().expect("stdout"))
        .lines()
        .map(|l| serde_json::from_str(&l.expect("a line")).expect("JSON"))
        .collect();
    child.wait().expect("deep-show ends");
    let presented = &answers[1]["presented"];
    let sha = (presented["layers"].as_array().into_iter().flatten())
        .find_map(|l| l["scene"].as_str())
        .unwrap_or_else(|| panic!("a 3D layer names its scene: {}", answers[1]));
    let bytes = std::fs::read(root.join(&sha[..2]).join(&sha[2..])).expect("the scene");
    std::fs::remove_dir_all(&root).ok();
    (
        answers[1]["reply"].clone(),
        serde_json::from_slice(&bytes).expect("a JSON scene"),
    )
}

fn skipped_kinds(reply: &Value) -> Vec<String> {
    (reply["notices"].as_array().into_iter().flatten())
        .filter(|n| n["code"] == "unknown_kind")
        .filter_map(|n| n["actual"].as_str().map(str::to_string))
        .collect()
}

fn drawn_items(scene: &Value) -> Vec<String> {
    let mut ids: Vec<String> = scene["items"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(id, _)| id.clone())
        .collect();
    ids.sort();
    ids
}

#[test]
fn the_scene_the_app_draws_keeps_a_particles_item_and_no_notice_calls_it_skipped() {
    let (reply, scene) = presented("drawn", trail_beside(None));
    assert_eq!(skipped_kinds(&reply), Vec::<String>::new(), "{reply}");
    assert!(
        drawn_items(&scene).contains(&"sparkles".to_string()),
        "{:?}",
        drawn_items(&scene)
    );
}

#[test]
fn a_kind_the_build_does_not_know_is_still_named_and_left_out_of_the_scene() {
    let (reply, scene) = presented("unknown", trail_beside(Some("made.up@1")));
    assert_eq!(
        skipped_kinds(&reply),
        vec!["made.up@1".to_string()],
        "{reply}"
    );
    assert_eq!(drawn_items(&scene), ["cam", "lamp", "sparkles"], "{reply}");
}
