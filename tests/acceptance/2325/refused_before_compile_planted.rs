mod common;

use common::*;
use deep_sandbox_wasmtime::{Faults, Runner};
use serde_json::Value;

fn service_that_compiles_before_it_checks(bytes: &[u8]) -> Value {
    let _ = Runner::new(bytes, Faults::default(), true);
    run_through_the_service(bytes)
}

#[test]
fn ac3_planted_service_that_compiles_before_it_checks_counts_1_and_fails_this_test() {
    let program = logic_program_with_one_branch_table(300_000);
    let served = serve_counting(service_that_compiles_before_it_checks, &program.bytes);
    assert_eq!(served.compiles, 1);
    assert!(refused_at_check_before_rewrite_or_compile(&served, &program, 300_000).is_err());
}
