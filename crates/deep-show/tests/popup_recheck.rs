use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JB5893D00000000000000001";

fn tent() -> Value {
    let tab = |x: f64, to: &str| json!({"path": [[x, 70], [x + 10.0, 70], [x + 10.0, 130], [x, 130]], "to": to});
    let fold = |x: f64, kind: &str| json!({"line": [[x, 70], [x, 130]], "kind": kind});
    json!({
        "format": 1, "profile": "figure", "title": "Tent", "description": "A spread and its glued card.", "size": [640, 480],
        "requires": {"modules": {"popup": "^1"}},
        "layers": {
            "you-main": {"writer": "you:you", "title": "You", "order": "a0"},
            "alpha-main": {"writer": "agent:thread-alpha", "title": "Alpha", "order": "a1"}
        },
        "items": {
            "book": {"id": "book", "kind": "spread@1", "layer": "alpha-main", "name": "book", "order": "a0",
                "params": {"pages": ["left", "right"], "size": [300, 200], "angle": 90}},
            "tent": {"id": "tent", "kind": "card@1", "layer": "you-main", "name": "tent", "order": "a1",
                "params": {"outline": [[90, 70], [230, 70], [230, 130], [90, 130]],
                    "folds": [fold(100.0, "valley"), fold(170.0, "mountain"), fold(220.0, "valley")],
                    "tabs": [tab(90.0, "left"), tab(220.0, "right")]}}
        },
        "constraints": {"tent-glue": {"kind": "glued", "card": "tent", "tabs": [
            {"to": "left", "line": [[100, 70], [100, 130]]},
            {"to": "right", "line": [[220, 70], [220, 130]]}
        ]}}
    })
}

fn run(document: Value, calls: Vec<Value>) -> Vec<Value> {
    let evidence = std::env::temp_dir().join(format!("deep-show-popup-{}", std::process::id()));
    let scenario = json!({
        "evidence": evidence,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 3002, "ppid": 1, "start": 3000}],
        "panels": {"main": {"rect": [0, 0, 640, 480]}},
        "docs": {DOC: {"panel": "main", "document": document}},
        "calls": calls,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let _ = std::fs::remove_dir_all(&evidence);
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    assert_eq!(answer["ok"], json!(true), "{answer}");
    answer["replies"].as_array().expect("replies").clone()
}

fn keys(issues: &Value) -> Vec<(String, Value)> {
    let mut out: Vec<_> = issues
        .as_array()
        .into_iter()
        .flatten()
        .map(|i| {
            (
                i["code"].as_str().unwrap_or_default().to_string(),
                i["ids"].clone(),
            )
        })
        .collect();
    out.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.to_string().cmp(&b.1.to_string())));
    out
}

#[test]
fn the_hubs_patch_deleting_a_spread_returns_what_a_full_check_of_the_revision_does() {
    let delete = json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC,
        "patch": {"patch": "01JB5893P00000000000000001", "doc": DOC, "base": 0, "reason": "test",
            "ops": [{"op": "delete", "id": "book"}]}});
    let patched = run(tent(), vec![delete, json!({"call": "read", "doc": DOC})]);
    assert_eq!(patched[0]["outcome"], json!("applied"), "{}", patched[0]);
    let mut without = tent();
    without["items"]
        .as_object_mut()
        .expect("items")
        .remove("book");
    let whole = run(without, vec![json!({"call": "read", "doc": DOC})]);
    let full = keys(&whole[0]["issues"]);
    assert!(
        full.contains(&("relation_cycle".to_string(), json!(["tent"]))),
        "a full check refuses the tent glued to nothing: {}",
        whole[0]
    );
    assert_eq!(keys(&patched[1]["issues"]), full, "{}", patched[1]);
}
