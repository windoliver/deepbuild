#![cfg(target_os = "macos")]

mod common;

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const FOUR_POINTS_5_CM_LOWER_A_STEP: &[u8] =
    include_bytes!("../../deep-canvas-scene3d/fixtures/four-points-5-cm-lower-a-step.wasm");
const STEPS_A_SECOND: u64 = 60;
const HALF_A_SECOND: u64 = STEPS_A_SECOND / 2;

fn heights_of_the_sheet(name: &str, beside: Value) -> [f64; 2] {
    let dir = std::env::temp_dir().join(format!("deep-sheet-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let sha = format!("{:x}", Sha256::digest(FOUR_POINTS_5_CM_LOWER_A_STEP));
    let program = dir.join(format!("{sha}.wasm"));
    std::fs::write(&program, FOUR_POINTS_5_CM_LOWER_A_STEP).expect("the program is written");
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0.5, 1, 6], "target": [0.5, 1, 0], "fov": 45}},
        "weaver": {"kind": "logic@1", "params": {"program": sha, "step_rate": STEPS_A_SECOND, "writes": {"points": {"type": "vec3", "count": 4}}}},
        "sheet": {"kind": "plate@1", "params": {"grid": [1, 1], "size": [1, 1], "two_sided": true, "paint": {"fill": {"role": "ink"}}}},
        "drape": {"kind": "mesh.logic@1", "params": {"skin": {"logic": "weaver", "positions": "points", "item": "sheet"}}},
    });
    for (id, item) in beside.as_object().into_iter().flatten() {
        items[id] = item.clone();
    }
    for (id, item) in items.as_object_mut().expect("items") {
        for (field, value) in [
            ("id", id.as_str()),
            ("name", id),
            ("order", id),
            ("layer", "main"),
        ] {
            item[field] = json!(value);
        }
    }
    let doc = json!({
        "format": 1, "id": "sheet-shaped-by-logic", "profile": "scene", "title": "A sheet", "description": "A logic program lowers a sheet.",
        "size": [320, 240], "camera": "cam", "seed": 1, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1", "logic": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    });
    let path = dir.join("doc.json");
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = json!({"roles": {"ink": "#ffffff", "ground": "#000000"}});
    let call = json!({"call": "view3d", "doc": path, "look": look, "size": [320, 240], "fps": STEPS_A_SECOND,
                      "frames": HALF_A_SECOND + 1, "assets": {sha: program}, "world": ["sheet"]});
    let reply = common::run(&dir, &[], json!([call])).remove(0);
    std::fs::remove_dir_all(&dir).ok();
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
    let dust = json!({"dust": {"kind": "particles@1", "params": {
        "count": 1, "life": 1, "space": "world", "emit": {"shape": "point", "bursts": [{"t": "0f", "count": 1}]},
        "motion": {"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}}}}});
    let alone = heights_of_the_sheet("alone", json!({}));
    let beside_dust = heights_of_the_sheet("dust", dust);
    assert_eq!([alone, beside_dust], [[1.95, 0.45]; 2]);
}
