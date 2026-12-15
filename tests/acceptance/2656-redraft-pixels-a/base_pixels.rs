mod chains;
mod drive;

use chains::chains;
use drive::{declared_failures, hash, metal, ten_frames, Program};
use serde_json::{json, Value};

fn main() {
    let device = metal();
    let mut lines = Vec::new();
    for chain in chains() {
        let frames = ten_frames(&device, &chain, Program::Shipped);
        let failures = declared_failures(&chain, &frames);
        assert!(failures.is_empty(), "{}", failures.join("\n"));
        let hashes: Vec<Value> = frames.iter().map(|f| json!(hash(&f.pixels))).collect();
        lines.push(format!("    {}: {}", json!(chain.name), json!(hashes)));
    }
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../tests/acceptance/2656-redraft-pixels-a/base-pixels.json"
    );
    let text = format!(
        "{{\n  \"gpu\": {},\n  \"passes\": {{\n{}\n  }}\n}}\n",
        json!(device.name),
        lines.join(",\n")
    );
    std::fs::write(path, text).expect("the base's pixels are written");
    println!("wrote the base's ten frames of {} chains", lines.len());
}
