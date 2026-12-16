use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::Digest as _;

const DOC: &str = "01JD977C000000000000000001";

fn installed() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("gallery")
}

fn sha(bytes: &[u8]) -> String {
    sha2::Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn counter_entry() -> Value {
    let index: Value = serde_json::from_slice(
        &std::fs::read(installed().join("gallery.json")).expect("the gallery index"),
    )
    .expect("JSON");
    let examples = index["examples"].as_array().expect("examples");
    let entry = examples.iter().find(|e| e["name"] == "logic_01_counter");
    entry.expect("the counter example").clone()
}

fn put_example(gallery: &Path, name: &str, document: &[u8]) -> Value {
    for ext in ["wat", "wasm"] {
        std::fs::copy(
            installed().join(format!("logic_01_counter.{ext}")),
            gallery.join(format!("{name}.{ext}")),
        )
        .expect("copied");
    }
    std::fs::write(gallery.join(format!("{name}.json")), document).expect("written");
    let mut entry = counter_entry();
    entry["name"] = json!(name);
    entry["file"] = json!(format!("{name}.json"));
    entry["source"] = json!(format!("{name}.wat"));
    entry["hash"] = json!(sha(document));
    entry
}

fn corpus_runs(gallery: &Path, evidence: &Path) -> Vec<Value> {
    let scenario = json!({
        "evidence": evidence,
        "gallery": gallery,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"p1": {"rect": [0, 0, 1280, 800]}},
        "docs": {DOC: {"panel": "p1"}},
        "calls": [{"call": "corpus_run"}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .env("HOME", evidence)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    answer["replies"][0]["runs"]
        .as_array()
        .unwrap_or_else(|| panic!("a corpus run: {answer}"))
        .clone()
}

#[test]
fn an_example_after_one_with_more_ids_than_a_reply_lists_still_plays() {
    let root = std::env::temp_dir().join(format!("deep-show-corpus-ids-{}", std::process::id()));
    let (gallery, evidence) = (root.join("gallery"), root.join("evidence"));
    std::fs::create_dir_all(&gallery).expect("a gallery");
    std::fs::create_dir_all(&evidence).expect("an evidence store");
    let counter = std::fs::read(installed().join("logic_01_counter.json")).expect("the counter");
    let mut many: Value = serde_json::from_slice(&counter).expect("JSON");
    for k in 0..80 {
        let id = format!("tile_{k:02}");
        many["items"][&id] = json!({"id": id, "kind": "rect@1", "name": "Tile", "order": format!("a2{k:02}"),
            "params": {"box": [4 * (k % 20), 8 * (k / 20), 3, 6], "paint": {"fill": {"role": "muted"}}}});
    }
    let entries = vec![
        put_example(&gallery, "logic_90_tiles", many.to_string().as_bytes()),
        put_example(&gallery, "logic_91_after", &counter),
    ];
    std::fs::write(
        gallery.join("gallery.json"),
        json!({"examples": entries, "guides": []}).to_string(),
    )
    .expect("written");
    let runs = corpus_runs(&gallery, &evidence);
    let _ = std::fs::remove_dir_all(&root);
    let after = runs.iter().find(|r| r["name"] == "logic_91_after");
    let after = after.unwrap_or_else(|| panic!("a run of logic_91_after: {runs:?}"));
    assert_eq!(after["played"], json!(600), "{after}");
    assert_eq!(after["bot"]["verdict"], json!("PASS"), "{after}");
}
