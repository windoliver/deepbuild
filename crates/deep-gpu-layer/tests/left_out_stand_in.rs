#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

fn field(sheep: &[&str], leaves_out: &[&str]) -> Value {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": id, "layer": "main", "kind": kind, "params": params});
    let mut items = json!({
        "cam": item("cam", "camera@1", json!({"position": [0, 0, 30], "target": [0, 0, 0], "fov": 40,
            "near": 0.05, "far": 400, "leaves_out": leaves_out})),
        "wool": item("wool", "material@1", json!({"base_color": [0.8, 0.1, 0.1, 1], "unlit": true})),
    });
    for (id, x) in [("ewe", -0.6), ("ram", 0.6), ("post", 4.0)] {
        if id == "post" || sheep.contains(&id) {
            let mut solid = item(id, "mark.box@1", json!({"size": [1, 1, 1]}));
            solid["material"] = json!("wool");
            solid["at"] = json!({"pos": [x, 0, 0]});
            items[id] = solid;
        }
    }
    let flock = json!({"members": sheep, "lod": {"below_px": 64, "proxy": "flock-merge"}});
    json!({
        "format": 1, "id": "field-2758", "profile": "scene", "title": "A flock far off",
        "description": "Two sheep and a post.", "size": [320, 240], "camera": "cam",
        "transport": {"span": "1s"}, "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "collections": if sheep.len() == 2 { json!({"flock": flock}) } else { json!({}) },
        "items": items,
    })
}

fn run(dir: &Path, calls: Value) -> Vec<Value> {
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": dir, "calls": calls}).to_string();
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("an answer");
    assert_eq!(answer["ok"], true, "{answer}");
    answer["replies"].as_array().expect("replies").clone()
}

#[test]
fn a_camera_draws_no_stand_in_for_a_collection_it_leaves_out_or_leaves_a_member_of() {
    let dir = std::env::temp_dir().join(format!("deep-2758-stand-in-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let both = ["ewe", "ram"];
    let views = [
        field(&both, &[]),
        field(&both, &["flock"]),
        field(&[], &[]),
        field(&both, &["ewe"]),
        field(&["ram"], &[]),
    ];
    let docs: Vec<_> = (views.iter().enumerate())
        .map(|(k, doc)| {
            let path = dir.join(format!("{k}.json"));
            std::fs::write(&path, doc.to_string()).expect("the document is written");
            path
        })
        .collect();
    let merge =
        json!({"call": "merge", "doc": docs[0], "collection": "flock", "id": "flock-merge"});
    let merged = run(&dir, json!([merge]));
    let sha = merged[0]["sha256"].as_str().expect("the flock merges");
    let stand_in = dir.join(format!("{sha}.gltf"));
    let calls: Vec<Value> = (docs.iter().zip(&views))
        .map(|(path, doc)| {
            json!({"call": "view3d", "doc": path, "look": deep_canvas_effects::particles::neutral_look(doc),
                "size": [320, 240], "frames": 1, "capture": [0], "targets": ["final"], "lod": true,
                "assets": {"flock-merge": stand_in}})
        })
        .collect();
    let replies = run(&dir, json!(calls));
    let _ = std::fs::remove_dir_all(&dir);
    let rows = replies[0]["frames"][0]["lod"].to_string();
    assert!(rows.contains(r#""bands":["proxy"]"#), "{}", replies[0]);
    let [kept, left, gone, one_left, one] =
        [0, 1, 2, 3, 4].map(|k| replies[k]["frames"][0]["final"].as_str());
    assert!(
        kept.is_some() && kept != gone && one != gone && one != kept,
        "{kept:?}, {gone:?} and {one:?} differ"
    );
    assert_eq!((left, one_left), (gone, one));
}
