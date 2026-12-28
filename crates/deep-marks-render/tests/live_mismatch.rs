#![cfg(target_os = "macos")]

mod common;

use serde_json::json;

#[test]
fn a_video_whose_bytes_are_not_the_hash_it_names_is_refused_asset_mismatch() {
    let dir = common::scratch("deep-canvas-render-2140", "mismatch");
    let sha = "ab".repeat(32);
    let movie = [&[0, 0, 0, 16][..], b"ftypisom", &[0, 0, 2, 0]].concat();
    std::fs::write(dir.join("store").join(&sha), movie).unwrap();
    let doc = json!({
        "format": 1, "id": "movie", "size": [320, 240],
        "layers": {"main": {"order": "a0"}}, "transport": {"span": "1s"},
        "items": {"v": {"id": "v", "kind": "image@1", "layer": "main", "params": {
            "asset": sha, "fit": "fill", "box": [0, 0, 320, 240],
            "frames": {"start": "0s", "in": 0, "rate": [1, 1]}}}},
        "assets": {"v": {"sha256": sha}},
    });
    let look =
        json!({"light": {"ground": [255, 255, 255], "ink": [0, 0, 0], "accent": [0, 0, 255]}});
    let answer = common::run(
        "session",
        &json!({"look": look, "steps": [{"doc": doc, "t": 0, "frames": 1}], "store": dir.join("store")}),
    );
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(
        (answer["code"].as_str(), answer["path"].as_str()),
        (
            Some("asset_mismatch"),
            Some(format!("items/v/params/asset: {sha}").as_str())
        ),
        "{answer}"
    );
}
