use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB5680D00000000000000001";
const PICTURE: &str = "89504e470d0a1a0a0000000d4948445200000008000000080806000000c40fbe8b0000005c49444154789c15ca310103410800b053f24a50821294a00425186ac3902defbdfa7d0449d10ccb7b9f409014cdb0df85100892a219362ea4409014cdb079a10482a46886ad0b2d102445336c5f188120299a61e7c20a0449d10ccb1f831392419cc61d180000000049454e44ae426082";

fn picture() -> Vec<u8> {
    (0..PICTURE.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&PICTURE[i..i + 2], 16).expect("hex"))
        .collect()
}

fn store(name: &str, bytes: &[u8]) -> (PathBuf, String) {
    let root = std::env::temp_dir().join(format!("deep-show-5680-{name}-{}", std::process::id()));
    let sha = format!("{:x}", Sha256::digest(bytes));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the store");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), bytes).expect("the asset");
    (root, sha)
}

fn figure(kind: &str, params: Value) -> Value {
    json!({"format": 1, "profile": "figure", "title": "One picture", "description": "One stored picture.",
        "size": [160, 120], "items": {"drawn": {"id": "drawn", "kind": kind, "name": "Drawn", "order": "a0",
            "params": params}}})
}

fn run(root: &PathBuf, document: Value, call: Value) -> Value {
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 1200, 800]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document,
            "include": ["issues"]}, call],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    assert_eq!(
        answer["replies"][0]["outcome"], "presented",
        "{}",
        answer["replies"][0]
    );
    answer["replies"][1].clone()
}

#[test]
fn refs_to_a_picture_names_the_frame_that_draws_it() {
    let (root, sha) = store("refs", &picture());
    let frame = json!({"asset": sha, "box": [10, 10, 100, 80], "margins": {"left": 2, "right": 2}});
    let asked = json!({"call": "deep_query", "session": "sess-alpha", "doc": DOC, "what": "refs_to", "target": sha});
    let reply = run(&root, figure("nine_patch@1", frame), asked);
    std::fs::remove_dir_all(&root).ok();
    let path = "items/drawn/params/asset";
    assert_eq!(
        reply["rows"],
        json!([{"row": "items/drawn", "path": path, "kind": "asset"}]),
        "{reply}"
    );
}

#[test]
fn a_web_export_ships_the_picture_an_atlas_set_draws() {
    let (root, sha) = store("atlas", &picture());
    let set = json!({"mark": "image", "n": 1, "grid": {"shape": "square", "cell": [8, 8]},
        "atlas": {"asset": sha, "cell": [8, 8], "margin": [0, 0], "separation": [0, 0]},
        "columns": {"cx": {"dtype": "i32", "len": 1, "data": "AgAAAA=="},
            "cy": {"dtype": "i32", "len": 1, "data": "AgAAAA=="},
            "tile": {"dtype": "u16", "len": 1, "data": "AAA="}}});
    let out = root.join("web");
    let asked = json!({"call": "export", "doc": DOC, "out": out, "video": {"codec": "web"}});
    let reply = run(&root, figure("marks@1", set), asked);
    let page = std::fs::read_to_string(out.join("index.html")).unwrap_or_default();
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(reply["outcome"], "exported", "{reply}");
    assert!(
        page.contains(&format!("\"source\":\"{sha}\"")),
        "the bundle lists the atlas in images"
    );
}

#[test]
fn a_web_export_ships_the_mesh_that_only_its_worlds_hull_is_made_from() {
    let block = include_bytes!("../../../packages/jobs/game/fixtures/block.glb");
    let (root, sha) = store("hull", block);
    let dot = json!({"box": [0, 0, 4, 4], "paint": {"fill": {"role": "ink"}}});
    let mut document = figure("rect@1", dot);
    document["profile"] = json!("board");
    document["transport"] = json!({"span": "1s", "frame_rate": [60, 1]});
    document["worlds"] = json!({"yard": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 8, "particles": 0},
        "contact_materials": {"m": {"density": 1000}},
        "shapes": {"hull": {"kind": "convex", "from": {"asset": sha}}},
        "bodies": {"block": {"kind": "static", "shapes": [{"shape": "hull", "contact_material": "m"}],
            "pose": {"pos": [0, 0, 0]}}}}});
    let out = root.join("web");
    let asked = json!({"call": "export", "doc": DOC, "out": out, "video": {"codec": "web"}});
    let reply = run(&root, document, asked);
    let page = std::fs::read_to_string(out.join("index.html")).unwrap_or_default();
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(reply["outcome"], "exported", "{reply}");
    assert!(
        page.contains(&format!("\"sha256\":\"{sha}\"")),
        "the bundle holds the block's mesh"
    );
}
