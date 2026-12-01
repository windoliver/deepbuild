use std::path::Path;

use deep_canvas::schedule::sha256_hex;
use serde_json::Value;

const FILES: &[(&str, &[u8])] = &[
    (
        "logic_01_counter.json",
        include_bytes!("../../gallery/logic_01_counter.json"),
    ),
    (
        "logic_01_counter.wat",
        include_bytes!("../../gallery/logic_01_counter.wat"),
    ),
    (
        "logic_01_counter.wasm",
        include_bytes!("../../gallery/logic_01_counter.wasm"),
    ),
    (
        "logic_02_dice.json",
        include_bytes!("../../gallery/logic_02_dice.json"),
    ),
    (
        "logic_02_dice.wat",
        include_bytes!("../../gallery/logic_02_dice.wat"),
    ),
    (
        "logic_02_dice.wasm",
        include_bytes!("../../gallery/logic_02_dice.wasm"),
    ),
    (
        "logic_03_reflex.json",
        include_bytes!("../../gallery/logic_03_reflex.json"),
    ),
    (
        "logic_03_reflex.wat",
        include_bytes!("../../gallery/logic_03_reflex.wat"),
    ),
    (
        "logic_03_reflex.wasm",
        include_bytes!("../../gallery/logic_03_reflex.wasm"),
    ),
    (
        "logic_04_twentyone.json",
        include_bytes!("../../gallery/logic_04_twentyone.json"),
    ),
    (
        "logic_04_twentyone.wat",
        include_bytes!("../../gallery/logic_04_twentyone.wat"),
    ),
    (
        "logic_04_twentyone.wasm",
        include_bytes!("../../gallery/logic_04_twentyone.wasm"),
    ),
    (
        "logic_05_lights.json",
        include_bytes!("../../gallery/logic_05_lights.json"),
    ),
    (
        "logic_05_lights.wat",
        include_bytes!("../../gallery/logic_05_lights.wat"),
    ),
    (
        "logic_05_lights.wasm",
        include_bytes!("../../gallery/logic_05_lights.wasm"),
    ),
    (
        "logic_06_simon.json",
        include_bytes!("../../gallery/logic_06_simon.json"),
    ),
    (
        "logic_06_simon.wat",
        include_bytes!("../../gallery/logic_06_simon.wat"),
    ),
    (
        "logic_06_simon.wasm",
        include_bytes!("../../gallery/logic_06_simon.wasm"),
    ),
    (
        "marks2d_01_paddle.json",
        include_bytes!("../../gallery/marks2d_01_paddle.json"),
    ),
    (
        "marks2d_01_paddle.wat",
        include_bytes!("../../gallery/marks2d_01_paddle.wat"),
    ),
    (
        "marks2d_01_paddle.wasm",
        include_bytes!("../../gallery/marks2d_01_paddle.wasm"),
    ),
    (
        "marks2d_02_maze.json",
        include_bytes!("../../gallery/marks2d_02_maze.json"),
    ),
    (
        "marks2d_02_maze.wat",
        include_bytes!("../../gallery/marks2d_02_maze.wat"),
    ),
    (
        "marks2d_02_maze.wasm",
        include_bytes!("../../gallery/marks2d_02_maze.wasm"),
    ),
    (
        "marks2d_03_quiz.json",
        include_bytes!("../../gallery/marks2d_03_quiz.json"),
    ),
    (
        "marks2d_03_quiz.wat",
        include_bytes!("../../gallery/marks2d_03_quiz.wat"),
    ),
    (
        "marks2d_03_quiz.wasm",
        include_bytes!("../../gallery/marks2d_03_quiz.wasm"),
    ),
    (
        "marks2d_04_pairs.json",
        include_bytes!("../../gallery/marks2d_04_pairs.json"),
    ),
    (
        "marks2d_04_pairs.wat",
        include_bytes!("../../gallery/marks2d_04_pairs.wat"),
    ),
    (
        "marks2d_04_pairs.wasm",
        include_bytes!("../../gallery/marks2d_04_pairs.wasm"),
    ),
    (
        "marks2d_05_spotlight.json",
        include_bytes!("../../gallery/marks2d_05_spotlight.json"),
    ),
    (
        "marks2d_05_spotlight.wat",
        include_bytes!("../../gallery/marks2d_05_spotlight.wat"),
    ),
    (
        "marks2d_05_spotlight.wasm",
        include_bytes!("../../gallery/marks2d_05_spotlight.wasm"),
    ),
    (
        "marks2d_06_shutter.json",
        include_bytes!("../../gallery/marks2d_06_shutter.json"),
    ),
    (
        "marks2d_06_shutter.wat",
        include_bytes!("../../gallery/marks2d_06_shutter.wat"),
    ),
    (
        "marks2d_06_shutter.wasm",
        include_bytes!("../../gallery/marks2d_06_shutter.wasm"),
    ),
    (
        "marks2d_06_shutter.png",
        include_bytes!("../../gallery/marks2d_06_shutter.png"),
    ),
];

pub(super) fn bytes(file: &str) -> Option<Vec<u8>> {
    let held = FILES.iter().find(|(name, _)| *name == file);
    held.map(|(_, bytes)| bytes.to_vec())
}

pub(crate) fn keep(evidence: &Path, document: &Value) {
    let assets = document["assets"].as_object().into_iter().flatten();
    for sha in assets.filter_map(|(_, asset)| asset["sha256"].as_str()) {
        if crate::evidence::has(evidence, sha) {
            continue;
        }
        if let Some((_, bytes)) = FILES.iter().find(|(_, bytes)| sha256_hex(bytes) == sha) {
            let _ = crate::evidence::put(evidence, bytes);
        }
    }
}
