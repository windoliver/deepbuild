mod common;

use common::Store;
use serde_json::{json, Value};

const FIRST: &str = "01JB0898G00000000000000001";
const SECOND: &str = "01JB0898G00000000000000002";
const COAST: [[f64; 2]; 5] = [
    [-30.0, -30.0],
    [30.0, -30.0],
    [30.0, 30.0],
    [-30.0, 30.0],
    [-30.0, -30.0],
];

fn one_square_region() -> Vec<u8> {
    let points = COAST.len() as u32;
    let mut bytes = b"GEOSHAP1".to_vec();
    bytes.extend(common::words(&[1, 1, points, 1, 1, 1, 1, 1, 0, 4]));
    bytes.resize(64, 0);
    bytes.extend(common::words(&[0, points]));
    bytes.extend(COAST.as_flattened().iter().flat_map(|v| v.to_le_bytes()));
    for _ in 0..3 {
        bytes.extend(common::words(&[0, 1]));
    }
    bytes.extend(common::words(&[1]));
    bytes.extend(common::words(&[0, 4]));
    bytes.extend(common::words(&[0, 1]));
    bytes.extend([1.0f64, 2.0].iter().flat_map(|v| v.to_le_bytes()));
    bytes.extend(b"land");
    bytes
}

fn stored(test: &str) -> (Store, String) {
    let root = Store::new(&format!("898-{test}"));
    let sha = common::put(&root.0, &one_square_region());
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

fn light_at(root: &Store, documents: [(Value, &str); 2], at: [f32; 2]) -> [u8; 2] {
    let still = |doc: &str, (document, t): (Value, &str)| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": document,
               "t": t, "size": [160, 120], "include": ["pixels"]})
    };
    let [first, second] = documents;
    let scenario = json!({
        "evidence": root.0,
        "sessions": common::alpha(),
        "panels": {"main": {"rect": [0, 0, 800, 600]}, "side": {"rect": [800, 0, 800, 600]}},
        "docs": {FIRST: {"panel": "main"}, SECOND: {"panel": "side"}},
        "calls": [still(FIRST, first), still(SECOND, second)],
    });
    let answer = common::run(&scenario);
    [0, 1].map(|i: usize| {
        let sha = common::frame_hash(&answer, i);
        let still = common::picture(&root.0, sha).to_luma8();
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
    assert!(
        large.saturating_add(40) < small,
        "the region reaches this pixel only once the map has grown: {small} at 0 s, {large} at 1 s"
    );
}

#[test]
fn the_picture_the_hub_hands_the_app_shows_a_map_s_regions() {
    let (root, sha) = stored("handed");
    let world = json!({"world": {"evidence": root.0, "record": {},
        "sessions": {"alpha": {"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}}},
        "panels": {"main": {"rect": [0, 0, 160, 120]}}, "docs": {FIRST: {"panel": "main"}}}});
    let call = json!({"call": {"call": "deep_show", "session": "alpha", "doc": FIRST, "document": flat(&sha)}});
    let shown = &common::canvas(&[world, call])[1];
    let layer = &shown["presented"]["layers"][0];
    let picture = layer["picture"].as_str();
    let picture = picture.unwrap_or_else(|| panic!("the app is handed a picture: {shown}"));
    let drawn = common::picture(&root.0, picture).to_rgba8();
    let [w, h] = [drawn.width(), drawn.height()];
    let covered = [[w / 2, h / 2], [w / 10, h / 2]].map(|[x, y]| drawn.get_pixel(x, y).0[3]);
    assert_eq!(
        covered,
        [255, 0],
        "the region covers the middle and not the sea beside it"
    );
}
