mod common;

use std::collections::BTreeMap;

use common::{ten_frames, unlike_a_fresh_chain, LET_GO_AND_MADE_AGAIN, PASSES, RESIZED_AND_BACK};
use deep_effects_render::frame::Planted;
use deep_gpu::device::{Backend, Gpu};

const BASE: &str = include_str!("base-pixels.json");

#[test]
fn ac3_e2217a13_ten_frames_of_each_pass_hash_as_the_merge_base_drew_them() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let base: BTreeMap<String, Vec<String>> =
        serde_json::from_str(BASE).expect("the merge base's hashes are JSON");
    let drawn = ten_frames(&device);
    let mut failures = Vec::new();
    for pass in PASSES {
        let (hashes, _) = &drawn[pass];
        println!("PROOF #2656 hashes {pass}: {}", hashes.join(" "));
        let was = base.get(pass).cloned().unwrap_or_default();
        if was.len() != 10 {
            failures.push(format!(
                "{pass}: the merge base recorded {} frames, not 10",
                was.len()
            ));
            continue;
        }
        for (k, (now, then)) in hashes.iter().zip(&was).enumerate() {
            if now != then {
                failures.push(format!(
                    "{pass}: frame {k} hashes {now} here and {then} on the merge base"
                ));
            }
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}

#[test]
fn ac3_e2217a13_a_pass_switched_off_and_on_again_draws_byte_for_byte_what_a_fresh_chain_draws() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let failures: Vec<String> = PASSES
        .iter()
        .flat_map(|pass| {
            unlike_a_fresh_chain(&device, pass, Planted::default(), &LET_GO_AND_MADE_AGAIN)
        })
        .collect();
    assert!(failures.is_empty(), "{}", failures.join("\n"));
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}

#[test]
fn ac3_e2217a13_after_a_resize_and_back_each_pass_draws_byte_for_byte_what_a_fresh_chain_draws() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let failures: Vec<String> = PASSES
        .iter()
        .flat_map(|pass| unlike_a_fresh_chain(&device, pass, Planted::default(), &RESIZED_AND_BACK))
        .collect();
    assert!(failures.is_empty(), "{}", failures.join("\n"));
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}
