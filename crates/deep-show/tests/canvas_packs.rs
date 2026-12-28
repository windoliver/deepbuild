//! #3044: `deep-show canvas` builds its pack store afresh for every call, and a pack version's
//! check runs once a process, not on each call (#1720), its libraries' and interfaces' fixtures
//! included. A copy of the first-party lanes pack at a version the binary records no check for
//! carries a library and its interface: its check compiles and runs their fixtures, seconds in a dev build.
mod common;

use std::path::{Path, PathBuf};

use common::{Side, Store};
use serde_json::{json, Value};

const DOCS: [&str; 3] = [
    "01JB3044000000000000000001",
    "01JB3044000000000000000002",
    "01JB3044000000000000000003",
];

fn copied(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).expect("a folder");
    for entry in std::fs::read_dir(from).expect("a pack folder") {
        let entry = entry.expect("an entry");
        let path = entry.path();
        if path.is_dir() {
            copied(&path, &to.join(entry.file_name()));
        } else {
            std::fs::copy(&path, to.join(entry.file_name())).expect("copied");
        }
    }
}

fn unrecorded_lanes(repo: &Path, into: &Path) -> PathBuf {
    let dir = into.join("lanes-1.0.1");
    copied(&repo.join("packs/lanes-1.0.0"), &dir);
    let manifest = dir.join("pack.json");
    let mut pack: Value =
        serde_json::from_str(&std::fs::read_to_string(&manifest).expect("pack.json"))
            .expect("JSON");
    pack["version"] = json!("1.0.1");
    std::fs::write(&manifest, pack.to_string()).expect("written");
    dir
}

#[test]
fn a_library_packs_check_runs_on_the_first_call_only() {
    let repo = common::repo();
    let evidence = Store::new("3044");
    let lanes = unrecorded_lanes(&repo, &evidence.0);
    let mut side = Side::open(json!({
        "evidence": evidence.0,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 0, "start": 0}}},
        "record": {},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": DOCS.iter().map(|d| (d.to_string(), json!({"panel": "main"}))).collect::<serde_json::Map<_, _>>(),
        "packs": [{"id": "deepbuild/lanes", "dir": lanes}],
    }));
    let (packs, first) = side.timed(json!({"call": {"call": "packs"}}));
    let row = packs["reply"]["packs"]
        .as_array()
        .and_then(|rows| rows.iter().find(|r| r["pack"] == "deepbuild/lanes"))
        .cloned();
    assert_eq!(
        row.as_ref().map(|r| r["state"].clone()),
        Some(json!("installed")),
        "the lanes pack passes its check: {packs}"
    );
    let board = json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.", "size": [320, 200],
        "items": {"back": {"id": "back", "kind": "rect@1", "name": "Backdrop", "order": "a0",
                           "params": {"box": [0, 0, 320, 200], "paint": {"fill": {"role": "ground"}}}}}});
    for doc in DOCS {
        let (shown, took) = side.timed(
            json!({"call": {"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": board, "include": ["issues"]}}),
        );
        assert_eq!(shown["reply"]["outcome"], json!("presented"), "{shown}");
        assert!(
            took <= first / 5.0,
            "deep_show of {doc} took {took:.2} s, against {first:.2} s for the call that checked the pack: the pack's check ran again"
        );
    }
}
