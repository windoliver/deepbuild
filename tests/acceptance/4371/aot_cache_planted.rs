mod aot_cache_common;
mod common;

use aot_cache_common::*;
use deep_sandbox_wasmtime::Faults;

#[test]
fn ac5_planted_cache_that_skips_the_digest_runs_another_programs_artifact() {
    let planted = Faults { aot_cache_skips_digest: true, ..Faults::default() };
    let problems = rejection_problems(planted);
    eprintln!("{ID}: aot_cache_skips_digest: {problems:?}");
    assert!(
        problems.iter().any(|p| p.starts_with("the artifact swapped for another program's valid artifact")),
        "{ID}: a disk cache that skips the artifact's digest still runs the right program for a swapped artifact: {problems:?}"
    );
}
