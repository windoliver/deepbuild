use std::sync::Arc;

use deep_canvas::registry::Sealed;
use serde_json::{json, Value};

use super::Draw;
use crate::play::{sha256_hex, Played};

const MAP: &[u8] = include_bytes!("../../../deep-canvas-scene3d/fixtures/pillow-16-bit-33x17.png");
const COLS: usize = 33;
const ROWS: usize = 17;
const RANGE: [f64; 2] = [2.0, 12.0];

fn sample(x: usize, y: usize) -> u16 {
    ((x * 1999 + y * y * 731 + (x * y) % 97 * 311) % 65536) as u16
}

fn bundle(sha: &str) -> Value {
    let item = |order: &str, kind: &str, params: Value| json!({"order": order, "layer": "main", "kind": kind, "params": params});
    let mut items = json!({
        "cam": item("a0", "camera@1", json!({"projection": "orthographic", "position": [0, 30, 30],
                                             "target": [0, 5, 0], "view_width": 40, "near": 1, "far": 200})),
        "white": item("a1", "material@1", json!({"base_color": [1, 1, 1, 1], "unlit": true})),
        "ground": item("a2", "plate@1", json!({"terrain": {
            "height": {"heightmap": {"sha256": sha, "range": RANGE}},
            "size": [COLS - 1, ROWS - 1], "spacing": 1}})),
    });
    items["ground"]["material"] = json!("white");
    for (id, item) in items.as_object_mut().expect("items") {
        item["id"] = json!(id);
        item["name"] = json!(id);
    }
    json!({
        "format": 1, "id": "terrain-5392", "profile": "scene", "title": "A heightmap plate",
        "description": "A #5392 bundle: one heightmap terrain plate, played in the web player.",
        "size": [320, 240], "camera": "cam", "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "assets": {"heightmap": {"sha256": sha, "license": {"id": "CC0-1.0",
            "terms": "Public domain dedication.", "shareable": true, "credit": "deepbuild tests"}}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

#[test]
fn a_bundle_with_a_heightmap_plate_plays_with_the_heights_its_store_holds() {
    let set = crate::seal::sealed().expect("the sealed set");
    // fixed: the sealed set this test plays, made once
    let sealed: &'static Sealed = Box::leak(Box::new(set));
    let store = Arc::new(deep_images::Store::memory());
    store.hold(MAP.to_vec());
    let sha = sha256_hex(MAP);
    let held = store.clone();
    let read = move |s: &str| held.read(&deep_images::hash_of(s)?).ok();
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let clean = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    let look = deep_canvas_marks::look::resolve(&clean, &bundled).expect("it resolves");
    let doc = bundle(&sha);
    let played = Played::new(sealed, &doc, &[], &read, look).expect("the bundle plays");
    let mut draw = Draw::new(store);
    let (scene, _) = draw
        .evaluated(&played, &played.shown(), [320, 240])
        .expect("the scene evaluates: its heightmap plate is not refused");
    let mesh = scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .find(|s| s.id == "ground")
        .and_then(|s| s.mesh.clone())
        .expect("the plate draws a mesh");
    let step = (RANGE[1] - RANGE[0]) / 65535.0;
    let mut met = 0;
    for p in &mesh.positions {
        let (x, y) = (
            p[0] + (COLS - 1) as f64 / 2.0,
            p[2] + (ROWS - 1) as f64 / 2.0,
        );
        let (col, row) = (x.round() as usize, y.round() as usize);
        if (x - col as f64).abs() > 1e-6
            || (y - row as f64).abs() > 1e-6
            || col >= COLS
            || row >= ROWS
        {
            continue;
        }
        let want = RANGE[0] + f64::from(sample(col, row)) * step;
        assert!(
            (p[1] - want).abs() < 1e-3,
            "sample ({col}, {row}) stands at {want} m, drawn at {} m",
            p[1]
        );
        met += 1;
    }
    assert!(
        met >= COLS * ROWS,
        "every sample is drawn: {met} of {}",
        COLS * ROWS
    );
}
