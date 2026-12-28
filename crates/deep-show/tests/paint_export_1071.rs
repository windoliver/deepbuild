mod common;

use std::path::Path;

use serde_json::{json, Value};

const DOC: &str = "01JD1071P00000000000000001";
const FLICKS: i64 = 705_600_000;
const GALLERY: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/gallery/");

fn graffiti_still_at_step_300(root: &Path) -> (u32, u32, Vec<u8>) {
    let program = std::fs::read(format!("{GALLERY}effects_03_graffiti.wasm")).expect("the program");
    common::put(&root.join("evidence"), &program);
    let text = std::fs::read(format!("{GALLERY}effects_03_graffiti.json")).expect("the document");
    let document: Value = serde_json::from_slice(&text).expect("a document");
    let track: Vec<Value> = [0.3, 0.6, 0.9, 1.2, 1.6, 2.0, 2.4, 2.8, 3.3, 3.8, 4.3, 4.8]
        .iter()
        .map(|s: &f64| json!({"t": (s * FLICKS as f64) as i64, "control": "spray_key", "value": 1, "writer": "bot"}))
        .collect();
    let still = json!({"range": {"still": {"t": 300 * FLICKS / 60}}, "track": track});
    let mut run = common::deep_show("run");
    let frames = common::exported_frames(run.env("HOME", root), root, DOC, document, still);
    let image = image::open(&frames[0]).expect("a PNG").to_rgba8();
    (image.width(), image.height(), image.into_raw())
}

fn saturated_on_the_wall(w: u32, rgba: &[u8]) -> usize {
    let mut count = 0;
    for y in 60..120 {
        for x in 50..270 {
            let p = &rgba[((y * w + x) * 4) as usize..][..3];
            let (hi, lo) = (p.iter().max().unwrap(), p.iter().min().unwrap());
            if hi - lo > 80 {
                count += 1;
            }
        }
    }
    count
}

#[test]
fn the_graffiti_examples_splats_show_on_its_wall_in_an_exported_still() {
    let root = common::root("paint-1071");
    let (w, h, rgba) = graffiti_still_at_step_300(&root);
    std::fs::remove_dir_all(&root).ok();
    assert_eq!((w, h), (320, 180));
    let painted = saturated_on_the_wall(w, &rgba);
    assert!(
        painted > 1500,
        "the wall at step 300 holds {painted} saturated px, where twelve splats paint more than 1500"
    );
}
