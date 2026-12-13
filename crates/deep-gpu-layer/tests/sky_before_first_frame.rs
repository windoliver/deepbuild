use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

fn view3d_on_noop(dir: &std::path::Path, call: Value) -> Value {
    let line = json!({"out": dir, "calls": [call]}).to_string();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .args(["run", "--backend", "noop"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    assert_eq!(answer["ok"], true, "the scenario ran: {answer}");
    answer["replies"][0].clone()
}

fn compiled_on_first_frame(doc: &Value, name: &str) -> (Vec<String>, Vec<String>) {
    let dir = std::env::temp_dir().join(format!("deep-854-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let path = dir.join("doc.json");
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(doc);
    let call = json!({"call": "view3d", "doc": path, "look": look, "size": [1280, 800], "frames": 1, "fps": 60, "cold": true});
    let reply = view3d_on_noop(&dir, call);
    let pipelines = reply["cold"]["pipelines"]
        .as_array()
        .unwrap_or_else(|| panic!("the cold start lists its pipelines: {reply}"));
    let named = |first: bool| -> Vec<String> {
        pipelines
            .iter()
            .filter(|p| p["on_first_frame"] == first)
            .filter_map(|p| p["name"].as_str().map(String::from))
            .collect()
    };
    let _ = std::fs::remove_dir_all(&dir);
    (named(true), named(false))
}

fn figure() -> Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../benchmarks/canvas/figure.json");
    serde_json::from_str(&std::fs::read_to_string(path).expect("the replica's fixture"))
        .expect("the fixture is JSON")
}

#[test]
fn a_view_of_a_document_under_a_sky_compiles_the_sky_before_its_first_frame() {
    let (first, before) = compiled_on_first_frame(&figure(), "sky");
    assert!(
        first.is_empty(),
        "no pipeline compiles on the first frame, but {first:?} did"
    );
    assert!(
        before.iter().any(|p| p == "scene3d.sky"),
        "the sky's pipeline is compiled as the view opens: {before:?}"
    );
}

#[test]
fn a_view_of_a_document_without_a_sky_compiles_no_sky() {
    let mut doc = figure();
    let items = doc["items"].as_object_mut().expect("the fixture's items");
    items.retain(|_, item| item["kind"] != "sky@1");
    let (first, before) = compiled_on_first_frame(&doc, "skyless");
    assert!(
        !first.iter().chain(&before).any(|p| p == "scene3d.sky"),
        "no sky, no sky pipeline: {first:?} {before:?}"
    );
}
