mod common;

use common::ten_frames;
use deep_gpu::device::{Backend, Gpu};
use serde_json::{json, Map, Value};

fn main() {
    let gpu = Gpu::open(Backend::Gpu).expect("the base's pixels are drawn on the machine's GPU");
    let device = gpu.device();
    let mut passes = Map::new();
    for (pass, (hashes, drew)) in ten_frames(&device) {
        assert!(drew, "{pass} draws nothing over its input in ten frames");
        passes.insert(pass, json!(hashes));
    }
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/2656/base-pixels.json");
    let text = serde_json::to_string_pretty(&Value::Object(passes)).expect("JSON") + "\n";
    std::fs::write(path, text).expect("the base's hashes are written");
    println!("wrote tests/acceptance/2656/base-pixels.json");
}
