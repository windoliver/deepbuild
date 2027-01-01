use std::collections::BTreeMap;

use deep_canvas_effects::interp::Image;
use deep_canvas_effects::shipped;
use deep_effects_render::compile::{compile, Compiled};
use deep_effects_render::reference::{glow, Camera};
use deep_gpu::device::{Backend, Gpu};
use serde_json::{json, Value};

fn lift_the_bound(v: &mut Value, found: &mut usize) {
    match v {
        Value::Object(m) => {
            if m.get("op").and_then(Value::as_str) == Some("min@1") {
                let a = m["args"]["a"].clone();
                m["args"]["b"] = a;
                *found += 1;
            }
            m.values_mut().for_each(|v| lift_the_bound(v, found));
        }
        Value::Array(a) => a.iter_mut().for_each(|v| lift_the_bound(v, found)),
        _ => {}
    }
}

fn stages(bounded: bool) -> Vec<Compiled> {
    let mut graphs = shipped::glow_stages(true);
    if !bounded {
        let mut found = 0;
        lift_the_bound(&mut graphs[0], &mut found);
        assert_eq!(found, 1, "the first stage holds the one bound");
    }
    graphs
        .iter()
        .map(|g| compile(g).expect("a shipped stage checks"))
        .collect()
}

fn scene(seed: u64, size: [u32; 2], top: f64) -> Image {
    let mut state = seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1;
    let mut next = || {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        (state >> 11) as f64 / (1u64 << 53) as f64
    };
    let mut img = Image::new(size[0], size[1]);
    for p in &mut img.px {
        let bright = top.powf(next()) * if next() < 0.2 { 0.0 } else { 1.0 };
        *p = [bright * next(), bright * next(), bright * next(), 1.0];
    }
    img
}

#[test]
fn the_glow_draws_the_same_bits_with_and_without_the_bound() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let camera = Camera {
        clip: std::array::from_fn(|i| f64::from(u8::from(i % 5 == 0))),
        eye: [0.0; 3],
        near: 0.1,
        t: 0.0,
        seed: 0,
        lens: [0.0; 3],
    };
    let (new, old) = (stages(true), stages(false));
    let size = [64, 48];
    let (mut drawn, mut differ, mut lit) = (0u64, 0u64, 0u64);
    for (seed, top) in [(1, 1.0), (2, 4.0), (3, 100.0), (4, 60000.0), (5, 1e-5)] {
        let scene = scene(seed, size, top);
        for threshold in [None, Some(-6.0), Some(-1.0), Some(0.0), Some(3.0), Some(12.0)] {
            for exposure in [1.0, 0.01, 50.0, 1e6] {
                let mut params: BTreeMap<String, Value> =
                    BTreeMap::from([("bloom.exposure".into(), json!(exposure))]);
                params.extend(threshold.map(|ev| ("bloom.threshold".to_string(), json!(ev))));
                let run = |on: &[Compiled]| {
                    glow(&device, &new, on, &scene, &params, &camera, size)
                        .expect("the glow runs")
                        .gpu
                };
                let (a, b) = (run(&new), run(&old));
                for (a, b) in a.px.iter().flatten().zip(b.px.iter().flatten()) {
                    drawn += 1;
                    lit += u64::from(*a > 0.0);
                    differ += u64::from(a.to_bits() != b.to_bits());
                }
            }
        }
    }
    println!("DIAG {drawn} numbers drawn, {lit} above 0, {differ} differ");
    assert!(lit > drawn / 10, "the glow is lit");
    assert_eq!(differ, 0, "of {drawn} numbers");
}
