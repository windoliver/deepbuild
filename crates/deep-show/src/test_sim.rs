//! The test builds of `test.sim@1` (issues #185 and #1920): each `test-sim-*` feature puts one
//! implementation of it in a build, A or B or a variant of one, or test module c, which reads
//! B's private array. None is in a shipped build.

use deep_canvas::registry::Module;

/// The test.sim modules this build holds.
// Each push is under its own feature, so a build holds any subset.
#[allow(clippy::vec_init_then_push)]
pub fn modules() -> Vec<Module> {
    #[allow(unused_mut)]
    let mut out: Vec<Module> = Vec::new();
    with_module! { out, "test-sim-a", deep_canvas_test_modules::sim::a() }
    with_module! { out, "test-sim-b", deep_canvas_test_modules::sim::b() }
    with_module! { out, "test-sim-b-f64", deep_canvas_test_modules::sim::b_f64() }
    with_module! { out, "test-sim-b-private-renamed", deep_canvas_test_modules::sim::b_private_renamed() }
    with_module! { out, "test-sim-b-public-renamed", deep_canvas_test_modules::sim::b_public_renamed() }
    with_module! { out, "test-sim-b-false-bit", deep_canvas_test_modules::sim::b_false_bit() }
    with_module! { out, "test-sim-b-off", deep_canvas_test_modules::sim::b_off() }
    // Issue #191: B adding one unit at step 300 of a recorded input track.
    with_module! { out, "test-sim-b-plus-one", deep_canvas_test_modules::sim::b_plus_one() }
    with_module! { out, "test-sim-c", deep_canvas_test_modules::sim::c() }
    // Issue #1920: A and B at version 1.0.1, and B with its pin's feature changed.
    with_module! { out, "test-sim-a-1-0-1", deep_canvas_test_modules::sim::a_1_0_1() }
    with_module! { out, "test-sim-b-1-0-1", deep_canvas_test_modules::sim::b_1_0_1() }
    with_module! { out, "test-sim-b-pin-feature", deep_canvas_test_modules::sim::b_pin_feature() }
    out
}
