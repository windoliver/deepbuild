mod common;

use std::path::Path;

use serde_json::{json, Value};

const DOC: &str = "01JD979C0000000000000000001";
const SNAKE: &[u8] = include_bytes!("../gallery/cells_03_snake.json");
const PROGRAM: &[u8] = include_bytes!("../gallery/cells_03_snake.wasm");

#[test]
fn a_film_of_a_logic_grid_shows_the_grid_its_rules_write_at_each_frame() {
    let root = common::root("cells-film");
    common::put(&root.join("evidence"), PROGRAM);
    let document: Value = serde_json::from_slice(SNAKE).expect("the snake's document");
    let film = json!({"range": ["0s", "1s"]});
    let mut run = common::deep_show("run");
    let frames = common::exported_frames(run.env("HOME", &root), &root, DOC, document, film);
    assert!(frames.len() > 30, "a second of frames: {}", frames.len());
    let pixels = |p: &Path| image::open(p).expect("a PNG").to_rgba8().into_raw();
    let (first, last) = (pixels(&frames[0]), pixels(&frames[frames.len() - 1]));
    let _ = std::fs::remove_dir_all(&root);
    assert_ne!(
        first, last,
        "the snake creeps on by itself, so the frame a second in isn't the first"
    );
}
