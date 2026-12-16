use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Command, Stdio};

use deep_canvas_motion::eval::{items, Validity};
use deep_canvas_motion::program::Program;
use serde_json::{json, Value};

const DOC: &str = "01JC0687T00000000000000007";

fn card_over_a_lamp() -> Value {
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": id, "params": params});
    let mut lamp = item("mark.box@1", "lamp", json!({"size": [2, 2, 2]}));
    lamp["at"] = json!({"pos": [0, 0, 0]});
    json!({"format": 1, "profile": "figure", "title": "Card", "description": "A card that fades in over a lamp.",
    "size": [800, 600], "camera": "cam", "packs": ["deepbuild/verbs@1.0.0"],
    "requires": {"modules": {"scene3d": "^1", "motion": "^1", "marks2d": "^1"}},
    "transport": {"span": "8s", "frame_rate": [30, 1]},
    "items": {
        "cam": item("camera@1", "cam", json!({"projection": "orthographic", "target": [0, 0, 0],
            "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "view_width": 8})),
        "lamp": lamp,
        "card": item("rect@1", "card", json!({"box": [40, 40, 120, 80], "paint": {"fill": {"role": "accent"}}})),
        "story": item("cues@1", "story", json!({"cues": [
            {"id": "wait", "span": "2s"},
            {"id": "in", "targets": ["card"], "kind": "fade_in", "span": "1s"},
        ]})),
    }})
}

fn presented_scene() -> Value {
    let verbs = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packs/verbs-1.0.0");
    let root = std::env::temp_dir().join(format!("deep-show-0687-cues-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the store");
    let session = json!({"thread": "t", "name": "A", "process": {"pid": 0, "start": 0}});
    let world = json!({"world": {"evidence": root, "record": {}, "sessions": {"s": session},
        "panels": {"main": {"rect": [0, 0, 800, 600]}}, "docs": {DOC: {"panel": "main"}},
        "packs": [{"id": "deepbuild/verbs", "dir": verbs}]}});
    let show = json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": card_over_a_lamp()}});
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
    serde_json::from_slice(&bytes).expect("a JSON scene")
}

fn opacity_at(doc: &Value, seconds: f64) -> f64 {
    let doc = doc.as_object().expect("an object");
    let program = Program::compile(doc).expect("the scene compiles");
    let mut state = program.state();
    let t = (seconds * 705_600_000.0) as i64;
    program.evaluate(t, Validity::Full, &mut state);
    let shown = items(doc, &program, &state);
    shown["card"]["adjust"]["opacity"].as_f64().unwrap_or(1.0)
}

#[test]
fn the_scene_the_app_draws_hides_a_card_before_its_fade_in_cue_and_shows_it_after() {
    let scene = presented_scene();
    assert_eq!(
        [opacity_at(&scene, 0.5), opacity_at(&scene, 4.0)],
        [0.0, 1.0],
        "the card's opacity at 0.5 s and 4 s in the scene the app draws"
    );
}
