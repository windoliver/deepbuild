mod common;

use common::*;

#[test]
fn ac3_a_300000_target_program_is_refused_at_check_and_never_reaches_the_rewrite_or_the_engine() {
    let program = logic_program_with_one_branch_table(300_000);
    let served = serve_counting(run_through_the_service, &program.bytes);
    assert_eq!(refused_at_check_before_rewrite_or_compile(&served, &program, 300_000), Ok(()));
}
