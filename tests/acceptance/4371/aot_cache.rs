mod aot_cache_common;
mod common;

use aot_cache_common::*;
use deep_sandbox_wasmtime::Faults;

#[test]
fn ac5_the_disk_aot_cache_rejects_corrupted_and_mismatched_artifacts_and_recompiles() {
    let problems = rejection_problems(Faults::default());
    assert!(problems.is_empty(), "{ID}: each bad artifact is rejected, recompiled and run right: {problems:?}");
}
