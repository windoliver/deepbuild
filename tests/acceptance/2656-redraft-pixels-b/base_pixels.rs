#[allow(dead_code)]
mod fixture;

use fixture::{cases, hash, Program, Stage};
use serde_json::{json, Value};

const BASE: &str = "7ad09163a64d90e3558b127e459dc37e302cd9a1";

fn main() {
    let stage = Stage::open();
    let frames: serde_json::Map<String, Value> = cases()
        .into_iter()
        .map(|(name, passes)| {
            let drawn = stage.frames(Program { passes: &passes, ..Program::default() });
            (name.to_string(), json!(drawn.iter().map(|f| hash(f)).collect::<Vec<_>>()))
        })
        .collect();
    let text = serde_json::to_string_pretty(&json!({"base": BASE, "device": stage.device_name(), "frames": frames})).expect("hashes serialize");
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/2656-redraft-pixels-b/base_pixels.json");
    std::fs::write(path, text + "\n").expect("writes the base's hashes");
    println!("wrote {} cases' hashes at {BASE} on {}", frames.len(), stage.device_name());
}
