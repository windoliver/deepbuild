use deep_canvas_scene3d::ies;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DISTRIBUTION: &[u8] = include_bytes!("fixtures/uniform-4000lm.ies");

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn document_with_lamp(params: Value) -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": [128, 96], "camera": "cam",
        "transport": {"span": "1s"},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "orbit": {"azimuth": 30, "elevation": 35, "distance": 14}, "fov": 40}},
            "a": {"id": "a", "kind": "mark.box@1", "name": "A", "order": "b0", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}},
            "lamp": {"id": "lamp", "kind": "light.point@1", "name": "L", "order": "c0", "params": params, "at": {"pos": [0, 3, 0]}}
        }
    })
}

fn lamp_range(params: Value) -> f64 {
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}}))
        .expect("the look reads");
    let sha = sha256_hex(DISTRIBUTION);
    let assets = |asked: &str| (asked == sha).then(|| DISTRIBUTION.to_vec());
    let scene = evaluate_with(
        &document_with_lamp(params.clone()),
        0,
        &look,
        &mut Labels::new(),
        &assets,
    )
    .unwrap_or_else(|r| panic!("the lamp {params} is refused: {} at {}", r.code, r.path));
    let lamp = scene
        .lights
        .iter()
        .find(|l| l.id == "lamp")
        .unwrap_or_else(|| panic!("the lamp {params} is in the scene"));
    lamp.range
}

fn close(a: f64, b: f64) -> bool {
    (a - b).abs() <= 1e-9 * a.abs().max(b.abs())
}

#[test]
fn ac4_from_file_with_range_auto_takes_the_files_lumens_as_no_range_does() {
    let sha = sha256_hex(DISTRIBUTION);
    let file = ies::parse(&sha, &String::from_utf8_lossy(DISTRIBUTION)).expect("the file parses");
    assert_eq!(file.lumens, 4000.0, "the fixture states {} lm", file.lumens);
    let auto = lamp_range(json!({"power": "from_file", "distribution": sha, "range": "auto"}));
    let absent = lamp_range(json!({"power": "from_file", "distribution": sha}));
    let at_800 = lamp_range(json!({"power": 800}));
    let at_4000 = lamp_range(json!({"power": 4000}));
    assert!(
        close(absent, at_4000),
        "with no range the from_file lamp reaches {absent} m, the 4000 lm lamp {at_4000} m"
    );
    assert!(
        close(auto, absent),
        "range auto gives {auto} m and no range gives {absent} m (an 800 lm lamp reaches {at_800} m, a 4000 lm lamp {at_4000} m)"
    );
}
