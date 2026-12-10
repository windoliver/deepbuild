mod common;
mod reinstantiate_common;

use common::*;
use deep_sandbox_wasmtime::{compiles, Faults, Runner};
use reinstantiate_common::*;

#[test]
fn ac1_reinstantiating_a_cached_1_mb_rewritten_module_takes_under_100_us_p95() {
    suite_disk_cache_dir();
    let bytes = one_mb_rewritten_module();
    let mut first = Runner::sized(&bytes, None, Faults::default(), true).unwrap_or_else(|e| panic!("{ID}: the first runner is made: {e}"));
    assert!(answers_right(&mut first), "{ID}: the first runner's gen gives the program's answer");
    reinstantiations_us(&bytes, Faults::default(), 20);

    let before = compiles();
    let samples = reinstantiations_us(&bytes, Faults::default(), 200);
    let after = compiles();
    let mut last = Runner::sized(&bytes, None, Faults::default(), true).unwrap_or_else(|e| panic!("{ID}: the last runner is made: {e}"));
    assert!(answers_right(&mut last), "{ID}: a re-instantiated runner's gen gives the program's answer");
    assert_eq!(after - before, 0, "{ID}: re-instantiating a cached module compiled {} times in 200 runners", after - before);

    let (median, high) = (p50(samples.clone()), p95(samples));
    judge_budget(
        ID,
        high < BUDGET_US,
        &format!("200 re-instantiations of a cached {}-byte rewritten module: p50 {median} us, p95 {high} us, budget under {BUDGET_US} us p95", bytes.len()),
    );
}
