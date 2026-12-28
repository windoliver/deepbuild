mod common;
mod parity_common;

use common::suite_disk_cache_dir;
use deep_sandbox_wasmtime::Faults;
use parity_common::*;

#[test]
fn ac3_planted_fast_tier_drops_fuel_fails_the_parity_check_naming_a_fuel_program() {
    suite_disk_cache_dir();
    let planted = Faults { fast_tier_drops_fuel: true, ..Faults::default() };
    let problems = provider_differences(&PROVIDERS_238, &[], planted);
    eprintln!("{ID}: fast_tier_drops_fuel: {problems:?}");
    assert!(
        problems.iter().any(|p| p.starts_with("fuel_loop.wat")),
        "{ID}: a fast tier that drops the rewrite's fuel passes the parity check on fuel_loop.wat: {problems:?}"
    );
    assert!(
        !logic_step_differences(planted).is_empty(),
        "{ID}: a fast tier that drops the rewrite's fuel steps the logic program as the Cranelift tier does"
    );
}

#[test]
fn ac3_planted_fast_tier_drops_nan_canonicalization_fails_the_parity_check_naming_a_nan_program() {
    suite_disk_cache_dir();
    let planted = Faults { fast_tier_drops_nan_canonicalization: true, ..Faults::default() };
    let problems = provider_differences(&["nan.wat"], &[("nan_payloads", NAN_PAYLOADS)], planted);
    eprintln!("{ID}: fast_tier_drops_nan_canonicalization: {problems:?}");
    assert!(
        problems.iter().any(|p| p.starts_with("nan_payloads") || p.starts_with("nan.wat")),
        "{ID}: a fast tier that drops NaN canonicalization passes the parity check on the NaN programs: {problems:?}"
    );
}
