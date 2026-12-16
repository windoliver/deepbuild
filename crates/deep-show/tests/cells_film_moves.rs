use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JD979C0000000000000000001";
const SNAKE: &[u8] = include_bytes!("../gallery/cells_03_snake.json");
const PROGRAM: &[u8] = include_bytes!("../gallery/cells_03_snake.wasm");

fn walk(dir: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if p.is_dir() {
            found.extend(walk(&p));
        } else {
            found.push(p);
        }
    }
    found.sort();
    found
}

#[test]
fn a_film_of_a_logic_grid_shows_the_grid_its_rules_write_at_each_frame() {
    let root = std::env::temp_dir().join(format!("deep-show-cells-film-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let root = root.as_path();
    let sha: String = Sha256::digest(PROGRAM)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let store = root.join("evidence").join(&sha[..2]);
    std::fs::create_dir_all(&store).expect("the store");
    std::fs::write(store.join(&sha[2..]), PROGRAM).expect("the program");
    let document: Value = serde_json::from_slice(SNAKE).expect("the snake's document");
    let out = root.join("frames");
    let scenario = json!({
        "evidence": root.join("evidence"),
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 320, 180]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]},
            {"call": "export", "doc": DOC, "out": out, "range": ["0s", "1s"], "video": {"codec": "png_seq"}},
        ],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .env("HOME", root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let answer: Value =
        serde_json::from_slice(&child.wait_with_output().expect("deep-show exits").stdout)
            .expect("one JSON line");
    let replies = &answer["replies"];
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    assert_eq!(replies[1]["outcome"], "exported", "{}", replies[1]);
    let frames: Vec<PathBuf> = walk(&out)
        .into_iter()
        .filter(|p| p.extension().is_some_and(|e| e == "png"))
        .collect();
    assert!(frames.len() > 30, "a second of frames: {}", replies[1]);
    let pixels = |p: &Path| image::open(p).expect("a PNG").to_rgba8().into_raw();
    let (first, last) = (pixels(&frames[0]), pixels(&frames[frames.len() - 1]));
    let _ = std::fs::remove_dir_all(root);
    assert_ne!(
        first, last,
        "the snake creeps on by itself, so the frame a second in isn't the first: {}",
        replies[1]
    );
}
