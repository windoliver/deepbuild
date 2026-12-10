use std::hint::black_box;
use std::io::Read;

use deep_canvas_scene3d::gltf;
use serde_json::json;

const RIGS: usize = 5000;

fn main() {
    let mut bytes = Vec::new();
    std::io::stdin()
        .read_to_end(&mut bytes)
        .expect("a .glb on stdin");
    let mut nodes = 0;
    for _ in 0..RIGS {
        nodes = black_box(gltf::rig(black_box(&bytes), 0).expect("the file's rig")).len();
    }
    println!("{}", json!({"rigs": RIGS, "nodes": nodes}));
}
