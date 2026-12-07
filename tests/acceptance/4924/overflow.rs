mod common;

use common::{overflow_refusal_failures, shown, stepped_i32_counter, AC1};
use deep_canvas_effects::check::read_and_check;
use deep_canvas_effects::graph::Class;

#[test]
fn ac1_ce3c110b_an_i32_stepped_add_that_can_leave_the_i32_range_with_no_declared_range_is_refused_naming_the_step_and_the_input(
) {
    let failures = overflow_refusal_failures(&read_and_check(&stepped_i32_counter(None)));
    assert!(failures.is_empty(), "{AC1}:\n  {}", failures.join("\n  "));
}

#[test]
fn ac2_e745be33_the_same_operator_with_a_declared_range_that_keeps_it_in_is_accepted_and_stays_exact() {
    let checked = match read_and_check(&stepped_i32_counter(Some([-1000, 1000]))) {
        Ok(c) => c,
        Err(issues) => panic!(
            "#4924.e745be33 the counter with {} declared [-1000, 1000] is refused: {}",
            common::INPUT,
            shown(&issues)
        ),
    };
    assert!(
        checked.class == Class::Exact,
        "#4924.e745be33 the accepted counter's class is {}, not exact",
        checked.class.name()
    );
}
