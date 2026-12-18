use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const FIRST: &str = "01JB0898G00000000000000001";
const SECOND: &str = "01JB0898G00000000000000002";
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

fn stored(test: &str) -> (PathBuf, String) {
    let root = std::env::temp_dir().join(format!("deep-show-898-{test}-{}", std::process::id()));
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

fn flat(sha: &str) -> Value {
    let mut page = globe(sha);
    page["profile"] = json!("figure");
    page["requires"] = json!({"modules": {"geo": "^1"}});
    page.as_object_mut().expect("a document").remove("camera");
    let items = page["items"].as_object_mut().expect("items");
    items.remove("cam");
    items.remove("ball");
    items["map"]["params"] = json!({"kind": "equirectangular", "center": [0, 0], "scale": 0.004});
    items["map"]["at"] = json!({"pos": [80, 60, 0]});
    page
}

fn light_at(root: &Path, documents: [(Value, &str); 2], at: [f32; 2]) -> [u8; 2] {
    let still = |doc: &str, (document, t): (Value, &str)| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": document,
               "t": t, "size": [160, 120], "include": ["pixels"]})
    };
    let [first, second] = documents;
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}, "side": {"rect": [800, 0, 800, 600]}},
        "docs": {FIRST: {"panel": "main"}, SECOND: {"panel": "side"}},
        "calls": [still(FIRST, first), still(SECOND, second)],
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
    [0, 1].map(|i: usize| {
        let reply = &answer["replies"][i];
        let sha = reply["snapshots"][0]["sha256"].as_str();
        let sha = sha.unwrap_or_else(|| panic!("the still is drawn: {reply}"));
        let png = std::fs::read(root.join(&sha[..2]).join(&sha[2..])).expect("the stored still");
        let still = image::load_from_memory(&png).expect("a PNG").to_luma8();
        let [x, y] = [at[0] * still.width() as f32, at[1] * still.height() as f32];
        still.get_pixel(x as u32, y as u32).0[0]
    })
}

#[test]
fn the_hub_s_still_of_a_globe_shows_the_regions_on_it() {
    let (root, sha) = stored("globe");
    let mut bare = globe(&sha);
    bare["items"].as_object_mut().expect("items").remove("land");
    let [land, sea] = light_at(&root, [(globe(&sha), "0s"), (bare, "0s")], [0.5, 0.5]);
    std::fs::remove_dir_all(&root).ok();
    assert!(
        land.saturating_add(40) < sea,
        "the region's ink covers the middle of the globe: {land} with it, {sea} without"
    );
}

#[test]
fn the_hub_s_still_of_a_map_follows_a_channel_on_its_scale() {
    let (root, sha) = stored("scale");
    let mut page = flat(&sha);
    page["transport"] = json!({"span": "1s", "frame_rate": [60, 1]});
    page["channels"] = json!({"grow": {"target": "items/map/params/scale", "type": "f32", "keys": {
        "small": {"t": "0s", "value": 0.004},
        "large": {"t": "1s", "value": 0.012, "interp": "linear"}}}});
    let [small, large] = light_at(&root, [(page.clone(), "0s"), (page, "1s")], [0.7, 0.5]);
    std::fs::remove_dir_all(&root).ok();
    assert!(
        large.saturating_add(40) < small,
        "the region reaches this pixel only once the map has grown: {small} at 0 s, {large} at 1 s"
    );
}

#[test]
fn the_picture_the_hub_hands_the_app_shows_a_map_s_regions() {
    let (root, sha) = stored("handed");
    let world = json!({"world": {"evidence": root, "record": {},
        "sessions": {"alpha": {"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}}},
        "panels": {"main": {"rect": [0, 0, 160, 120]}}, "docs": {FIRST: {"panel": "main"}}}});
    let call = json!({"call": {"call": "deep_show", "session": "alpha", "doc": FIRST, "document": flat(&sha)}});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("canvas")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    write!(child.stdin.take().expect("stdin"), "{world}\n{call}\n").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let answers = String::from_utf8(out.stdout).expect("text");
    let shown: Value = serde_json::from_str(answers.lines().nth(1).expect("the call's answer"))
        .expect("one JSON line");
    let layer = &shown["presented"]["layers"][0];
    let picture = layer["picture"].as_str();
    let picture = picture.unwrap_or_else(|| panic!("the app is handed a picture: {shown}"));
    let png = std::fs::read(root.join(&picture[..2]).join(&picture[2..])).expect("the picture");
    let drawn = image::load_from_memory(&png).expect("a PNG").to_rgba8();
    std::fs::remove_dir_all(&root).ok();
    let [w, h] = [drawn.width(), drawn.height()];
    let covered = [[w / 2, h / 2], [w / 10, h / 2]].map(|[x, y]| drawn.get_pixel(x, y).0[3]);
    assert_eq!(
        covered,
        [255, 0],
        "the region covers the middle and not the sea beside it"
    );
}
