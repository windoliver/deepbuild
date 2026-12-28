use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JD945D000000000000000002";

#[test]
fn a_web_export_ships_the_shipped_library_a_piece_links() {
    let gallery = Path::new(env!("CARGO_MANIFEST_DIR")).join("gallery");
    let program = std::fs::read(gallery.join("logic_07_door.wasm")).expect("the program");
    let document: Value = serde_json::from_slice(
        &std::fs::read(gallery.join("logic_07_door.json")).expect("the example"),
    )
    .expect("JSON");
    let library = document["items"]["game"]["params"]["links"][0]["asset"]
        .as_str()
        .expect("a linked library")
        .to_string();
    let root = std::env::temp_dir().join(format!("deep-show-6004-library-{}", std::process::id()));
    let sha = format!("{:x}", Sha256::digest(&program));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the store");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), &program).expect("the program");
    let out = root.join("web");
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 1200, 800]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]},
            {"call": "export", "doc": DOC, "out": out, "video": {"codec": "web"}}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let answer = child.wait_with_output().expect("deep-show exits");
    let page = std::fs::read_to_string(out.join("index.html")).unwrap_or_default();
    std::fs::remove_dir_all(&root).ok();
    let answer: Value = serde_json::from_slice(&answer.stdout).expect("one JSON line");
    let reply = &answer["replies"][1];
    assert_eq!(reply["outcome"], "exported", "{reply}");
    assert!(page.contains(&library), "the bundle lists the library");
}
