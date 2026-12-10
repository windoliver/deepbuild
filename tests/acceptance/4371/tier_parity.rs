mod common;
mod parity_common;

use common::suite_disk_cache_dir;
use deep_sandbox_wasmtime::Faults;
use parity_common::*;

#[test]
fn ac3_the_fast_tier_leaves_what_the_cranelift_tier_leaves_on_the_238_fixtures_and_nan_payloads() {
    suite_disk_cache_dir();
    let problems = provider_differences(&PROVIDERS_238, &[("nan_payloads", NAN_PAYLOADS)], Faults::default());
    assert!(problems.is_empty(), "{ID}: the fast tier and the Cranelift tier leave the same results, traps, fuel and memory: {problems:?}");
}

#[test]
fn ac3_the_fast_tier_steps_a_logic_program_as_the_cranelift_tier_steps_it() {
    suite_disk_cache_dir();
    let problems = logic_step_differences(Faults::default());
    assert!(problems.is_empty(), "{ID}: {LOGIC_STEPS} logic steps leave the same memory, fuel, pages and traps on both tiers: {problems:?}");
}
