use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const FLICKS: i64 = 705_600_000;
const DOC_A: &str = "01JB388700000000000000000A";
const DOC_B: &str = "01JB388700000000000000000B";

fn board(id: &str, title: &str, sha: &str) -> Value {
    json!({"format": 1, "id": id, "profile": "board", "title": title,
        "description": "A board whose cell grid plays a terminal recording.",
        "size": [320, 200], "transport": {"span": "3s", "frame_rate": [30, 1]},
        "requires": {"modules": {"cells": "^1"}},
        "items": {"run": {"id": "run", "kind": "cells@1", "name": "Test run", "order": "a1", "at": {"pos": [16, 16, 0]},
            "params": {"size": {"cols": 20, "rows": 4, "cell": [8, 16]},
                "font": {"family": "mono", "size": 13, "fallback": [], "ligatures": false},
                "palette": {"fg": "ink", "bg": "ground", "ansi": ["term_black", "term_red", "term_green", "term_yellow", "term_blue", "term_magenta", "term_cyan", "term_white", "term_bright_black", "term_bright_red", "term_bright_green", "term_bright_yellow", "term_bright_blue", "term_bright_magenta", "term_bright_cyan", "term_bright_white"], "truecolor": true},
                "play": {"asset": sha, "start": "0s", "in": 0, "rate": [1, 1]}}}},
        "assets": {"rec": {"sha256": sha, "license": {"id": "CC0-1.0", "shareable": true, "credit": "A test recording."}}}})
}

#[test]
fn a_recording_shown_again_or_in_another_document_is_probed_and_converted_once() {
    let root = std::env::temp_dir().join(format!("deep-show-3887-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let rec = format!(
        "{}\n{}\n{}\n",
        json!({"cols": 20, "rows": 4}),
        json!({"at": FLICKS / 2, "text": "step 1\r\n"}),
        json!({"at": 3 * FLICKS / 2, "text": "step 2\r\n"}),
    );
    let sha: String = Sha256::digest(rec.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let dir = root.join("evidence").join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the evidence folder");
    std::fs::write(dir.join(&sha[2..]), &rec).expect("the recording");

    let peer = json!({"pid": 3002, "start": 3000});
    let show = |doc: &str, title: &str| json!({"call": "deep show", "peer": peer, "doc": doc, "document": board(doc, title, &sha), "include": ["issues"]});
    let scenario = json!({
        "evidence": root.join("evidence"), "sessions": {},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 3000, "ppid": 1, "start": 100}, {"pid": 3001, "ppid": 3000, "start": 110}, {"pid": 3002, "ppid": 3001, "start": 3000}],
        "panels": {"a": {"rect": [0, 0, 960, 540]}, "b": {"rect": [960, 0, 960, 540]}},
        "docs": {DOC_A: {"panel": "a"}, DOC_B: {"panel": "b"}},
        "calls": [show(DOC_A, "First"), show(DOC_A, "First, again"), show(DOC_B, "Second"), {"call": "workers"}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let _ = std::fs::remove_dir_all(&root);
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    assert_eq!(answer["ok"], json!(true), "{answer}");
    let replies = answer["replies"].as_array().expect("replies");

    for (i, r) in replies[..3].iter().enumerate() {
        assert_eq!(r["outcome"], json!("presented"), "show {i}: {r}");
        assert_eq!(r["issues"], json!([]), "show {i}: {r}");
    }
    let workers = replies[3]["workers"].as_array().expect("workers");
    let ops: Vec<&str> = workers
        .iter()
        .filter(|w| w["role"] == json!("decode_worker"))
        .flat_map(|w| w["jobs"].as_array().into_iter().flatten())
        .filter_map(|j| j["op"].as_str())
        .collect();
    let count = |op: &str| ops.iter().filter(|o| **o == op).count();
    assert_eq!(count("decode"), 1, "{}", replies[3]);
    assert!(count("probe") <= 1, "{}", replies[3]);
}
