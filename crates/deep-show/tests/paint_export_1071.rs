use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JD1071P00000000000000001";
const FLICKS: i64 = 705_600_000;
const GALLERY: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/gallery/");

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
    found
}

fn graffiti_still_at_step_300(root: &Path) -> (u32, u32, Vec<u8>) {
    let program = std::fs::read(format!("{GALLERY}effects_03_graffiti.wasm")).expect("the program");
    let sha = format!("{:x}", Sha256::digest(&program));
    let stored = root.join("evidence").join(&sha[..2]);
    std::fs::create_dir_all(&stored).expect("the evidence folder");
    std::fs::write(stored.join(&sha[2..]), &program).expect("the program stored");
    let text = std::fs::read(format!("{GALLERY}effects_03_graffiti.json")).expect("the document");
    let document: Value = serde_json::from_slice(&text).expect("a document");
    let track: Vec<Value> = [0.3, 0.6, 0.9, 1.2, 1.6, 2.0, 2.4, 2.8, 3.3, 3.8, 4.3, 4.8]
        .iter()
        .map(|s: &f64| json!({"t": (s * FLICKS as f64) as i64, "control": "spray_key", "value": 1, "writer": "bot"}))
        .collect();
    let out = root.join("still");
    let scenario = json!({
        "evidence": root.join("evidence"),
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 320, 180]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]},
            {"call": "export", "doc": DOC, "out": out, "range": {"still": {"t": 300 * FLICKS / 60}}, "video": {"codec": "png_seq"}, "track": track},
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
    let png = walk(&out)
        .into_iter()
        .find(|p| p.extension().is_some_and(|e| e == "png"))
        .unwrap_or_else(|| panic!("the export wrote a PNG: {}", replies[1]));
    let image = image::open(&png).expect("a PNG").to_rgba8();
    (image.width(), image.height(), image.into_raw())
}

fn saturated_on_the_wall(w: u32, rgba: &[u8]) -> usize {
    let mut count = 0;
    for y in 60..120 {
        for x in 50..270 {
            let p = &rgba[((y * w + x) * 4) as usize..][..3];
            let (hi, lo) = (p.iter().max().unwrap(), p.iter().min().unwrap());
            if hi - lo > 80 {
                count += 1;
            }
        }
    }
    count
}

#[test]
fn the_graffiti_examples_splats_show_on_its_wall_in_an_exported_still() {
    let root = std::env::temp_dir().join(format!("deep-show-paint-1071-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("a temp folder");
    let (w, h, rgba) = graffiti_still_at_step_300(&root);
    std::fs::remove_dir_all(&root).ok();
    assert_eq!((w, h), (320, 180));
    let painted = saturated_on_the_wall(w, &rgba);
    assert!(
        painted > 1500,
        "the wall at step 300 holds {painted} saturated px, where twelve splats paint more than 1500"
    );
}
