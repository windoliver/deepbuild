#![cfg(target_os = "macos")]

mod common;

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const FOUR_POINTS_5_CM_LOWER_A_STEP: &[u8] =
    include_bytes!("../../deep-canvas-scene3d/fixtures/four-points-5-cm-lower-a-step.wasm");
const STEPS_A_SECOND: u64 = 60;
const HALF_A_SECOND: u64 = STEPS_A_SECOND / 2;

fn plate(at: Value) -> Value {
    json!({"kind": "plate@1", "at": {"pos": at}, "params":
        {"grid": [1, 1], "size": [1, 1], "two_sided": true, "paint": {"fill": {"role": "ink"}}}})
}

fn drawn(name: &str, beside: Value, films: &[u64]) -> Vec<Value> {
    let dir = std::env::temp_dir().join(format!("deep-sheet-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let sha = format!("{:x}", Sha256::digest(FOUR_POINTS_5_CM_LOWER_A_STEP));
    let program = dir.join(format!("{sha}.wasm"));
    std::fs::write(&program, FOUR_POINTS_5_CM_LOWER_A_STEP).expect("the program is written");
    let items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0.5, 1, 6], "target": [0.5, 1, 0], "fov": 45}},
        "weaver": {"kind": "logic@1", "params": {"program": sha, "step_rate": STEPS_A_SECOND, "writes": {"points": {"type": "vec3", "count": 4}}}},
        "sheet": plate(json!([0, 0, 0])),
        "drape": {"kind": "mesh.logic@1", "params": {"skin": {"logic": "weaver", "positions": "points", "item": "sheet"}}},
    });
    let mut doc = json!({
        "format": 1, "id": "sheet-shaped-by-logic", "profile": "scene", "title": "A sheet", "description": "A logic program lowers a sheet.",
        "size": [320, 240], "camera": "cam", "seed": 1, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1", "logic": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    });
    for (section, entries) in beside.as_object().into_iter().flatten() {
        for (id, entry) in entries.as_object().into_iter().flatten() {
            doc[section][id] = entry.clone();
        }
        if entries.is_array() {
            doc[section] = entries.clone();
        }
    }
    for (id, item) in doc["items"].as_object_mut().expect("items") {
        for (field, value) in [
            ("id", id.as_str()),
            ("name", id),
            ("order", id),
            ("layer", "main"),
        ] {
            item[field] = json!(value);
        }
    }
    let path = dir.join("doc.json");
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = json!({"roles": {"ink": "#ffffff", "ground": "#000000"}});
    let lamps = concat!(env!("CARGO_MANIFEST_DIR"), "/../../packs/lights_cm-1.0.0");
    let film = |frames: &u64| {
        json!({"call": "view3d", "doc": path, "look": look, "size": [320, 240], "fps": STEPS_A_SECOND,
               "frames": frames, "assets": {&sha: program}, "world": ["sheet"],
               "packs": [{"id": "deepbuild/lights_cm", "dir": lamps}],
               "capture": [frames - 1], "targets": ["final"]})
    };
    let calls: Vec<Value> = films.iter().map(film).collect();
    let replies = common::run(&dir, &[], json!(calls));
    std::fs::remove_dir_all(&dir).ok();
    replies
}

fn heights_of_the_sheet(name: &str, beside: Value) -> [f64; 2] {
    let reply = drawn(name, beside, &[HALF_A_SECOND + 1]).remove(0);
    [0, HALF_A_SECOND].map(|frame| {
        let corners = reply["frames"][frame as usize]["world"]["sheet"].as_array();
        let corners = corners.unwrap_or_else(|| panic!("the sheet's corners: {reply}"));
        let highest = corners
            .iter()
            .filter_map(|c| c[1].as_f64())
            .fold(f64::MIN, f64::max);
        (highest * 100.0).round() / 100.0
    })
}

#[test]
fn a_sheet_logic_lowers_is_drawn_where_logic_put_it_alone_and_beside_dust_left_in_the_world() {
    let dust = json!({"items": {"dust": {"kind": "particles@1", "params": {
        "count": 1, "life": 1, "space": "world", "emit": {"shape": "point", "bursts": [{"t": "0f", "count": 1}]},
        "motion": {"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}}}}}});
    let alone = heights_of_the_sheet("alone", json!({}));
    let beside_dust = heights_of_the_sheet("dust", dust);
    assert_eq!([alone, beside_dust], [[1.95, 0.45]; 2]);
}

fn sparks_off_the_sheet() -> Value {
    json!({"items": {"sparks": {"kind": "particles@1", "params": {
        "count": 64, "life": 1, "draw": "dot", "size": 6,
        "emit": {"shape": {"surface": {"of": "sheet"}}, "bursts": [{"t": "20f", "count": 64}]},
        "motion": {"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}}}}}})
}

#[test]
fn a_sheet_logic_lowers_is_drawn_where_logic_put_it_beside_a_lamp_from_a_pack() {
    let mut beside = sparks_off_the_sheet();
    beside["packs"] = json!(["deepbuild/lights_cm@1.0.0"]);
    beside["items"]["lamp"] = json!({"kind": "lights_cm.point_light@1", "params": {}});
    assert_eq!(heights_of_the_sheet("pack", beside), [1.95, 0.45]);
}

#[test]
fn sparks_leave_a_sheet_where_logic_put_it_whatever_was_drawn_before() {
    let sparks = sparks_off_the_sheet();
    let mut keyed = sparks.clone();
    keyed["items"]["drape"] = json!({"kind": "group@1", "params": {}});
    keyed["items"]["sheet"] = plate(json!([0.5, 0.95, 0.5]));
    keyed["channels"]["drop"] = json!({"target": "items/sheet/at/pos/1", "type": "f32", "keys": {
        "k0": {"t": "0f", "value": 0.95, "interp": "hold"},
        "k1": {"t": "21f", "value": 0.45, "interp": "hold"}}});
    let last_picture = |name: &str, beside: &Value, films: &[u64]| {
        let reply = drawn(name, beside.clone(), films).pop();
        let frames = reply.as_ref().and_then(|r| r["frames"].as_array());
        let last = frames.and_then(|f| f.last()).map(|f| f["final"].clone());
        last.filter(Value::is_string)
            .unwrap_or_else(|| panic!("a picture: {reply:?}"))
    };
    let alone = last_picture("sparks", &sparks, &[HALF_A_SECOND + 1]);
    let after_its_start = last_picture("sparks-again", &sparks, &[2, HALF_A_SECOND + 1]);
    assert_eq!(after_its_start, alone);
    let by_keys = last_picture("sparks-by-keys", &keyed, &[HALF_A_SECOND + 1]);
    assert_eq!(by_keys, alone, "keys move the sheet the same way");
    let bare = last_picture("no-sparks", &json!({}), &[HALF_A_SECOND + 1]);
    assert_ne!(bare, alone, "the sparks are in the picture");
}
