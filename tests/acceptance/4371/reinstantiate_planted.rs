mod common;
mod reinstantiate_common;

use common::*;
use deep_sandbox_wasmtime::{Faults, Runner};
use reinstantiate_common::*;

#[test]
fn ac1_planted_engine_per_call_runner_fails_the_100_us_budget() {
    suite_disk_cache_dir();
    let bytes = one_mb_rewritten_module();
    let planted = Faults { engine_per_call: true, ..Faults::default() };
    let mut first = Runner::sized(&bytes, None, planted, true).unwrap_or_else(|e| panic!("{ID}: the planted runner is made: {e}"));
    assert!(answers_right(&mut first), "{ID}: the planted runner's gen gives the program's answer");

    let samples = reinstantiations_us(&bytes, planted, 20);
    let (median, high) = (p50(samples.clone()), p95(samples));
    eprintln!("{ID}: the planted engine_per_call runner: 20 re-instantiations, p50 {median} us, p95 {high} us");
    assert!(
        high >= BUDGET_US,
        "{ID}: a runner that makes a fresh Engine per call re-instantiates the cached module in p95 {high} us, under the {BUDGET_US} us budget, so the budget test can't tell it apart"
    );
}
