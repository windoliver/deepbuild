mod common;

use common::{unlike_a_fresh_chain, OPERATOR, RESIZED_AND_BACK};
use deep_effects_render::frame::Planted;
use deep_gpu::device::{Backend, Gpu};

#[test]
fn ac3_e2217a13_a_chain_planted_to_bind_last_frames_target_after_a_resize_fails_naming_the_document_operator() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let planted = Planted {
        kept_after_resize: true,
        ..Planted::default()
    };
    let failures = unlike_a_fresh_chain(&device, OPERATOR, planted, &RESIZED_AND_BACK);
    println!("PROOF #2656 planted resize: {failures:?}");
    assert!(
        !failures.is_empty(),
        "the planted chain that binds last frame's target after a resize draws what a fresh chain draws"
    );
    assert!(
        failures.iter().all(|f| f.starts_with("document operator: frame")),
        "the failures name another pass: {failures:?}"
    );
}
