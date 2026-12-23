mod common;

use common::Store;
use serde_json::{json, Value};

const DOC: &str = "01JB5680D00000000000000001";
const PICTURE: &str = "89504e470d0a1a0a0000000d4948445200000008000000080806000000c40fbe8b0000005c49444154789c15ca310103410800b053f24a50821294a00425186ac3902defbdfa7d0449d10ccb7b9f409014cdb0df85100892a219362ea4409014cdb079a10482a46886ad0b2d102445336c5f188120299a61e7c20a0449d10ccb1f831392419cc61d180000000049454e44ae426082";

fn store(name: &str) -> (Store, String) {
    let root = Store::new(&format!("5680-{name}"));
    let sha = common::put(&root.0, &common::unhex(PICTURE));
    (root, sha)
}

fn figure(kind: &str, params: Value) -> Value {
    json!({"format": 1, "profile": "figure", "title": "One picture", "description": "One stored picture.",
        "size": [160, 120], "items": {"drawn": {"id": "drawn", "kind": kind, "name": "Drawn", "order": "a0",
            "params": params}}})
}

fn run(root: &Store, document: Value, call: Value) -> Value {
    let scenario = json!({
        "evidence": root.0,
        "sessions": common::alpha(),
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 1200, 800]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document,
            "include": ["issues"]}, call],
    });
    let mut replies = common::replies(&scenario);
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    replies.remove(1)
}

#[test]
fn refs_to_a_picture_names_the_frame_that_draws_it() {
    let (root, sha) = store("refs");
    let frame = json!({"asset": sha, "box": [10, 10, 100, 80], "margins": {"left": 2, "right": 2}});
    let asked = json!({"call": "deep_query", "session": "sess-alpha", "doc": DOC, "what": "refs_to", "target": sha});
    let reply = run(&root, figure("nine_patch@1", frame), asked);
    let path = "items/drawn/params/asset";
    assert_eq!(
        reply["rows"],
        json!([{"row": "items/drawn", "path": path, "kind": "asset"}]),
        "{reply}"
    );
}

#[test]
fn a_web_export_ships_the_picture_an_atlas_set_draws() {
    let (root, sha) = store("atlas");
    let set = json!({"mark": "image", "n": 1, "grid": {"shape": "square", "cell": [8, 8]},
        "atlas": {"asset": sha, "cell": [8, 8], "margin": [0, 0], "separation": [0, 0]},
        "columns": {"cx": {"dtype": "i32", "len": 1, "data": "AgAAAA=="},
            "cy": {"dtype": "i32", "len": 1, "data": "AgAAAA=="},
            "tile": {"dtype": "u16", "len": 1, "data": "AAA="}}});
    let out = root.0.join("web");
    let asked = json!({"call": "export", "doc": DOC, "out": out, "video": {"codec": "web"}});
    let reply = run(&root, figure("marks@1", set), asked);
    let page = std::fs::read_to_string(out.join("index.html")).unwrap_or_default();
    assert_eq!(reply["outcome"], "exported", "{reply}");
    assert!(
        page.contains(&format!("\"source\":\"{sha}\"")),
        "the bundle lists the atlas in images"
    );
}
