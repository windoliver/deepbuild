use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JB4867H0000000000000000B";
const SIZE: u32 = 160;

fn shown(document: Value, t: &str, name: &str, pixels: bool) -> (Value, Option<image::RgbImage>) {
    let root = std::env::temp_dir().join(format!("deep-show-5916-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&root).expect("the evidence folder");
    let include = match pixels {
        true => json!(["issues", "pixels"]),
        false => json!(["issues"]),
    };
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document,
                   "t": t, "size": [SIZE, SIZE], "include": include}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    let reply = answer["replies"][0].clone();
    let frame = reply["snapshots"][0]["sha256"].as_str().map(|sha| {
        let png = std::fs::read(root.join(&sha[..2]).join(&sha[2..])).expect("the snapshot");
        if let Some(dir) = std::env::var_os("DEEP_SHOW_5916_OUT") {
            let _ = std::fs::create_dir_all(&dir);
            let _ = std::fs::write(Path::new(&dir).join(format!("{name}.png")), &png);
        }
        image::load_from_memory(&png).expect("a PNG").to_rgb8()
    });
    let _ = std::fs::remove_dir_all(&root);
    (reply, frame)
}

fn vase(driven: bool, radius: f64) -> Value {
    let item = |id: &str, kind: &str, order: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": order, "params": params});
    let mut vase = item(
        "vase",
        "lathe@1",
        "a3",
        json!({"outline": [[0.06, 0], [0.22, 0.04, true], [radius, 0.3, true], [0.12, 0.58, true], [0.15, 0.7]],
               "segments": 48, "caps": "none"}),
    );
    vase["material"] = json!("clay");
    let mut doc = json!({
        "format": 1, "profile": "scene", "title": "Vase", "description": "A lathe vase whose waist a driver widens.",
        "size": [SIZE, SIZE], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "transport": {"span": "2s", "frame_rate": [60, 1]},
        "items": {
            "cam": item("cam", "camera@1", "a1", json!({"projection": "perspective", "position": [0, 0.35, 2.2], "target": [0, 0.35, 0], "fov": 30})),
            "clay": item("clay", "material@1", "a2", json!({"base_color": [0.72, 0.42, 0.28]})),
            "vase": vase,
        },
    });
    if driven {
        doc["drivers"] = json!({"waist": {"target": "items/vase/params/outline/2/0",
                                          "expr": "0.1 + 0.2 * t", "vars": {"t": "time"}}});
    }
    doc
}

fn presented_frame(document: Value, t: &str, name: &str) -> image::RgbImage {
    let (reply, frame) = shown(document, t, name, true);
    assert_eq!(reply["outcome"], "presented", "{name}: {reply}");
    frame.unwrap_or_else(|| panic!("{name}: a frame is drawn: {reply}"))
}

#[test]
fn a_driver_on_a_lathes_outline_point_reshapes_the_vase_and_marks2d_leaves_it_alone() {
    let thin = presented_frame(vase(true, 0.27), "0s", "driven_0s");
    let wide = presented_frame(vase(true, 0.27), "1s", "driven_1s");
    assert_ne!(
        thin.as_raw(),
        wide.as_raw(),
        "the driven waist moves the vase between 0 s and 1 s"
    );
    let held_thin = presented_frame(vase(false, 0.1), "0s", "held_0.1");
    let held_wide = presented_frame(vase(false, 0.3), "1s", "held_0.3");
    assert!(
        thin.as_raw() == held_thin.as_raw(),
        "at 0 s the driven vase is the one whose waist is 0.1"
    );
    assert!(
        wide.as_raw() == held_wide.as_raw(),
        "at 1 s the driven vase is the one whose waist is 0.3"
    );
}

fn board(outline: Value, driver: Option<Value>) -> Value {
    let mut doc = json!({
        "format": 1, "profile": "board", "title": "Group", "description": "A group with a union outline.",
        "size": [SIZE, SIZE],
        "items": {
            "g": {"id": "g", "kind": "group@1", "name": "G", "order": "a1", "params": {"outline": outline}},
            "r": {"id": "r", "kind": "rect@1", "name": "R", "order": "a2", "parent": "g",
                  "params": {"box": [60, 60, 40, 30], "paint": {"fill": {"role": "ink"}}}},
        },
    });
    if let Some(d) = driver {
        doc["drivers"] = json!({"d": d});
    }
    doc
}

fn refused_at(document: Value, name: &str) -> Vec<(String, String)> {
    let (reply, _) = shown(document, "1s", name, false);
    assert_ne!(reply["outcome"], "presented", "{name}: {reply}");
    reply["issues"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|i| {
            let s = |k: &str| i[k].as_str().unwrap_or_default().to_string();
            (s("code"), s("path"))
        })
        .collect()
}

#[test]
fn a_real_groups_outline_that_is_no_union_outline_is_still_refused() {
    let union = json!({"kind": "union", "width": 3, "role": "ink"});
    let (reply, _) = shown(board(union.clone(), None), "1s", "union", false);
    assert_eq!(reply["outcome"], "presented", "{reply}");
    let listed = refused_at(board(json!([[0, 0], [1, 1]]), None), "listed");
    assert!(
        listed.contains(&("bad_doc".into(), "items/g/params/outline".into())),
        "{listed:?}"
    );
    let driver =
        json!({"target": "items/g/params/outline/width", "expr": "0 - t", "vars": {"t": "time"}});
    let driven = refused_at(board(union, Some(driver)), "driven_width");
    assert!(
        driven.contains(&("out_of_range".into(), "items/g/params/outline/width".into())),
        "{driven:?}"
    );
}
