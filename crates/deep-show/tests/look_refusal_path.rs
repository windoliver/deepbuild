use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB0687L0000000000000000A";

fn put(root: &Path, bytes: &[u8]) -> String {
    let sha: String = Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let dir = root.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the store's folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the file is kept");
    sha
}

fn issues_of_a_scene_in(look: &Value) -> Value {
    issues_in("scene", look)
}

fn issues_in(profile: &str, look: &Value) -> Value {
    let bytes = look.to_string();
    let tag: String = Sha256::digest(format!("{profile}{bytes}"))
        .iter()
        .take(6)
        .map(|b| format!("{b:02x}"))
        .collect();
    let root =
        std::env::temp_dir().join(format!("deep-show-look-path-{}-{tag}", std::process::id()));
    let sha = put(&root, bytes.as_bytes());
    let item = |kind: &str, order: &str, params: Value| json!({"id": order, "name": order, "kind": kind, "order": order, "params": params});
    let mut document = json!({
        "format": 1, "profile": "scene", "title": "Box", "description": "A box under a stored look.",
        "size": [64, 64], "camera": "a0", "requires": {"modules": {"scene3d": "^1"}},
        "look": {"asset": "pencil@1"}, "assets": {"pencil": {"sha256": sha, "license": "CC0-1.0"}},
        "items": {
            "a0": item("camera@1", "a0", json!({"projection": "perspective", "position": [0, 2, 6], "target": [0, 0, 0], "fov": 40})),
            "a1": item("mark.box@1", "a1", json!({"size": [1, 1, 1], "paint": {"fill": {"role": "ink"}}})),
        },
    });
    if profile == "board" {
        document["profile"] = json!("board");
        document["requires"] = json!({"modules": {"marks2d": "^1"}});
        document
            .as_object_mut()
            .expect("an object")
            .remove("camera");
        document["items"] = json!({"a1": item("rect@1", "a1", json!({"box": [8, 8, 40, 30], "paint": {"fill": {"role": "card"}}}))});
    }
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document,
                   "size": [64, 64], "include": ["issues", "pixels"]}],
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
    answer["replies"][0].clone()
}

#[test]
fn a_stored_look_without_a_ground_role_is_refused_at_that_role_inside_the_look() {
    let look = json!({"id": "pencil", "format": 1, "basis": "drawing", "license": "CC0-1.0",
                      "palette": {"graphite": "#1b1d22"}, "roles": {"ink": "graphite"}});
    let reply = issues_of_a_scene_in(&look);
    assert_eq!(reply["outcome"], "refused", "{reply}");
    assert_eq!(reply["snapshots"], json!([]), "{reply}");
    let at: Vec<&str> = (reply["issues"].as_array().into_iter().flatten())
        .filter(|i| i["code"] == "bad_look")
        .filter_map(|i| i["path"].as_str())
        .collect();
    assert_eq!(at, ["look/asset/roles/ground"], "{reply}");
}

#[test]
fn a_board_whose_stored_look_names_an_unshipped_font_is_refused_at_that_font_not_at_its_roles() {
    let look = json!({"id": "pencil", "format": 1, "basis": "drawing", "license": "CC0-1.0",
                      "palette": {"graphite": "#1b1d22", "paper": "#f7f4ec", "cream": "#f1e6cf"},
                      "roles": {"ink": "graphite", "ground": "paper", "card": "cream"},
                      "fonts": {"body": {"family": "Nope Sans", "file": "nope.ttf"}}});
    let reply = issues_in("board", &look);
    assert_eq!(reply["outcome"], "refused", "{reply}");
    let issues: Vec<(&str, &str)> = (reply["issues"].as_array().into_iter().flatten())
        .filter_map(|i| Some((i["code"].as_str()?, i["path"].as_str()?)))
        .collect();
    assert_eq!(
        issues,
        [("font_unshippable", "look/asset/fonts/body")],
        "{reply}"
    );
}

#[test]
fn a_board_whose_stored_look_leaves_a_status_color_under_its_contrast_is_refused_naming_that_state()
{
    let mut look: Value = serde_json::from_str(include_str!(
        "../../deep-canvas-marks/looks/notebook_pencil.json"
    ))
    .expect("the shipped look reads");
    look["id"] = json!("pencil");
    look["palette"]["wood"] = json!("#e4d9c6");
    look["palette"]["cream"] = json!("#f1e6cf");
    look["roles"]["ground"] = json!("wood");
    look["roles"]["card"] = json!("cream");
    let reply = issues_in("board", &look);
    assert_eq!(reply["outcome"], "refused", "{reply}");
    let issues: Vec<(&str, &str)> = (reply["issues"].as_array().into_iter().flatten())
        .filter_map(|i| Some((i["code"].as_str()?, i["path"].as_str()?)))
        .collect();
    assert_eq!(
        issues,
        [("status_contrast", "look/asset/status/blocked")],
        "{reply}"
    );
}

#[test]
fn a_stored_look_whose_fill_names_an_unknown_kind_or_field_is_refused_at_it() {
    let at = |fill: Value| {
        let look = json!({"id": "pencil", "format": 1, "basis": "drawing", "license": "CC0-1.0",
                          "palette": {"graphite": "#1b1d22", "paper": "#f7f4ec"},
                          "roles": {"ink": "graphite", "ground": "paper"}, "fills": {"fill": fill}});
        let reply = issues_of_a_scene_in(&look);
        let issues: Vec<(String, String)> = (reply["issues"].as_array().into_iter().flatten())
            .filter_map(|i| Some((i["code"].as_str()?.into(), i["path"].as_str()?.into())))
            .collect();
        (reply["outcome"].clone(), issues)
    };
    let refused = |path: &str| {
        (
            json!("refused"),
            vec![("bad_look".to_string(), path.to_string())],
        )
    };
    assert_eq!(
        at(json!({"kind": "hatch", "spacing": 2})),
        refused("look/asset/fills/fill/spacing")
    );
    assert_eq!(
        at(json!({"kind": "crosshatch"})),
        refused("look/asset/fills/fill/kind")
    );
    assert_eq!(
        at(json!({"kind": "hatch", "by_tone": true})),
        refused("look/asset/fills/fill/by_tone")
    );
    assert_eq!(
        at(json!({"kind": "hatch", "gap": 2, "cross": true})),
        (json!("presented"), vec![])
    );
    assert_eq!(
        at(json!({"kind": "hatch", "by_tone": [{"below": 0.4, "passes": 2, "cross": true}]})),
        (json!("presented"), vec![])
    );
}
