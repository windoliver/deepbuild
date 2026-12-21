use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JB1372S00000000000000001";

#[test]
fn a_series_by_stages_prints_each_stage_as_the_document_stands_then() {
    let root = std::env::temp_dir().join(format!("deep-show-1372-stages-{}", std::process::id()));
    let out = root.join("pages");
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": "a1", "params": params});
    let mut bar = item(
        "rect@1",
        "bar",
        json!({"box": [100, 100, 200, 60], "paint": {"fill": {"role": "ink"}}}),
    );
    bar["parent"] = json!("page");
    let sheet = json!({"size": "a4", "landscape": true, "margin": 10, "dpi": 300});
    let page = item(
        "frame@1",
        "page",
        json!({"box": [0, 0, 1188, 840], "page": sheet}),
    );
    let stage = |name: &str, t: &str| json!({"kind": "stage", "name": name, "t": t});
    let document = json!({
        "format": 1, "profile": "figure", "title": "Stages", "description": "A bar that slides, a page a stage.",
        "size": [1188, 840], "transport": {"span": "4s", "frame_rate": [30, 1]},
        "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "markers": {"s1": stage("Start", "0s"), "s2": stage("Middle", "2s"), "s3": stage("End", "3s")},
        "channels": {"slide": {"target": "items/bar/params/box/0", "keys": {
            "k0": {"t": "0s", "value": 100, "ease": "linear"}, "k1": {"t": "4s", "value": 500}}}},
        "items": {"page": page, "bar": bar},
    });
    let scenario = json!({
        "evidence": root.join("evidence"),
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]},
            {"call": "export", "doc": DOC, "out": out, "target": {"page": {"format": "svg"}}, "series": {"by": "stages"}},
        ],
    });
    std::fs::create_dir_all(root.join("evidence")).expect("the store");
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let answered = child.wait_with_output().expect("deep-show exits");
    let answer: Value = serde_json::from_slice(&answered.stdout).expect("one JSON line");
    let left_edge = |k: usize| {
        let svg = std::fs::read_to_string(out.join(format!("page-{k}.svg"))).unwrap_or_default();
        let bar = svg.lines().find(|l| l.contains("data-item=\"bar\""));
        let d = bar.and_then(|l| l.split(" d=\"M").nth(1));
        d.and_then(|d| d.split(' ').next()?.parse::<f64>().ok())
    };
    let edges = [left_edge(1), left_edge(2), left_edge(3), left_edge(4)];
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(
        edges,
        [Some(25.0), Some(75.0), Some(100.0), None],
        "the bar's left edge in mm on each stage's page: {}",
        answer["replies"][1]
    );
}
