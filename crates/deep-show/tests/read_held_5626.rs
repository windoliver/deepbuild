//! #5626: a check's reads share one revision, and a read after the document changes reads the new one.
use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JC5626D00000000000000001";

fn board(x: i64) -> Value {
    json!({"format": 1, "profile": "board", "title": "Dot", "description": "A dot that moves.",
        "size": [320, 200], "items": {"dot": {"id": "dot", "kind": "circle@1", "name": "Dot", "order": "a0",
            "at": {"pos": [x, 60, 0]}, "params": {"center": [0, 0], "r": 8, "paint": {"fill": {"role": "accent"}}}}}})
}

fn read() -> Value {
    json!({"call": "deep_query", "session": "sess-alpha", "doc": DOC, "paths": ["items/dot/at/pos"], "at": ["0s"]})
}

fn show(x: i64) -> Value {
    json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": board(x), "include": ["issues"]})
}

fn replies(calls: Vec<Value>) -> Vec<Value> {
    let evidence = std::env::temp_dir().join(format!("deep-show-5626-{}", std::process::id()));
    let scenario = json!({
        "evidence": evidence,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 3000, "ppid": 1, "start": 100}, {"pid": 4100, "ppid": 3000, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 1200, 800]}},
        "docs": {DOC: {"panel": "main"}},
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
    std::fs::remove_dir_all(&evidence).ok();
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    answer["replies"]
        .as_array()
        .unwrap_or_else(|| panic!("replies: {answer}"))
        .clone()
}

#[test]
fn a_read_after_the_document_changes_reads_the_new_revision_and_a_repeat_reads_the_same() {
    let r = replies(vec![show(10), read(), read(), show(90), read()]);
    let at = |reply: &Value| reply["values"]["items/dot/at/pos"].clone();
    assert_eq!(at(&r[1]), json!([[10.0, 60.0, 0.0]]), "{}", r[1]);
    assert_eq!(at(&r[2]), at(&r[1]), "{}", r[2]);
    assert_eq!(at(&r[4]), json!([[90.0, 60.0, 0.0]]), "{}", r[4]);
}
