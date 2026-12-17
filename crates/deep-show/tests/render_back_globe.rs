use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const GLOBE: &str = "01JB0898G00000000000000001";
const BARE: &str = "01JB0898G00000000000000002";
const COAST: [[f64; 2]; 5] = [
    [-30.0, -30.0],
    [30.0, -30.0],
    [30.0, 30.0],
    [-30.0, 30.0],
    [-30.0, -30.0],
];

fn words(values: &[u32]) -> Vec<u8> {
    let mut bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    bytes.resize(bytes.len().next_multiple_of(8), 0);
    bytes
}

fn one_square_region() -> Vec<u8> {
    let points = COAST.len() as u32;
    let mut bytes = b"GEOSHAP1".to_vec();
    bytes.extend(words(&[1, 1, points, 1, 1, 1, 1, 1, 0, 4]));
    bytes.resize(64, 0);
    bytes.extend(words(&[0, points]));
    bytes.extend(COAST.as_flattened().iter().flat_map(|v| v.to_le_bytes()));
    for _ in 0..3 {
        bytes.extend(words(&[0, 1]));
    }
    bytes.extend(words(&[1]));
    bytes.extend(words(&[0, 4]));
    bytes.extend(words(&[0, 1]));
    bytes.extend([1.0f64, 2.0].iter().flat_map(|v| v.to_le_bytes()));
    bytes.extend(b"land");
    bytes
}

fn stored() -> (PathBuf, String) {
    let root = std::env::temp_dir().join(format!("deep-show-898-globe-{}", std::process::id()));
    let bytes = one_square_region();
    let sha = format!("{:x}", Sha256::digest(&bytes));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the store");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), &bytes).expect("the shapes");
    (root, sha)
}

fn globe(sha: &str) -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "One region on a globe",
        "description": "A square region on a sphere.", "size": [160, 120], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "geo": "^1"}},
        "assets": {"coast": {"sha256": sha, "license": {
            "id": "CC0-1.0", "terms": "Public domain dedication.", "shareable": true,
            "credit": "Made by the #898 test."}}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "perspective", "position": [0, 0, 4],
                               "target": [0, 0, 0], "fov": 40}},
            "ball": {"id": "ball", "kind": "mark.sphere@1", "name": "Ball", "order": "a1",
                     "params": {"size": [1.98, 1.98, 1.98], "paint": {"fill": {"role": "muted"}}}},
            "map": {"id": "map", "kind": "projection@1", "name": "Map", "order": "a2",
                    "params": {"kind": "equirectangular", "center": [0, 0], "scale": 1,
                               "placement": {"sphere": {"radius": 1}}}},
            "land": {"id": "land", "kind": "marks@1", "name": "Land", "order": "a3",
                     "params": {"mark": "regions", "shapes": "coast",
                                "paint": {"fill": {"role": "ink"}}}},
        },
    })
}

#[test]
fn the_hub_s_still_of_a_globe_shows_the_regions_on_it() {
    let (root, sha) = stored();
    let mut bare = globe(&sha);
    bare["items"].as_object_mut().expect("items").remove("land");
    let still = |doc: &str, document: Value| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": document,
               "size": [160, 120], "include": ["pixels"]})
    };
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}, "side": {"rect": [800, 0, 800, 600]}},
        "docs": {GLOBE: {"panel": "main"}, BARE: {"panel": "side"}},
        "calls": [still(GLOBE, globe(&sha)), still(BARE, bare)],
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
    let light_at_the_middle = |i: usize| {
        let reply = &answer["replies"][i];
        let sha = reply["snapshots"][0]["sha256"].as_str();
        let sha = sha.unwrap_or_else(|| panic!("the still is drawn: {reply}"));
        let png = std::fs::read(root.join(&sha[..2]).join(&sha[2..])).expect("the stored still");
        let still = image::load_from_memory(&png).expect("a PNG").to_luma8();
        still.get_pixel(still.width() / 2, still.height() / 2).0[0]
    };
    let (land, sea) = (light_at_the_middle(0), light_at_the_middle(1));
    std::fs::remove_dir_all(&root).ok();
    assert!(
        land.saturating_add(40) < sea,
        "the region's ink covers the middle of the globe: {land} with it, {sea} without"
    );
}
