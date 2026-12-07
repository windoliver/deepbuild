mod common;

use common::{overflow_refusal_failures, shown, stepped_i32_counter};
use deep_canvas_effects::check::{read_and_check_with, CheckOptions};

#[test]
fn ac3_dd304654_a_planted_check_that_skips_integer_steps_accepts_criterion_1s_operator_and_fails_its_test() {
    let planted = CheckOptions {
        skips_integer_steps: true,
        ..CheckOptions::default()
    };
    let result = read_and_check_with(&stepped_i32_counter(None), planted);
    assert!(
        result.is_ok(),
        "#4924.dd304654 the planted check (skips_integer_steps) accepts criterion 1's operator: {}",
        result.as_ref().err().map(|i| shown(i)).unwrap_or_default()
    );
    assert!(
        !overflow_refusal_failures(&result).is_empty(),
        "#4924.dd304654 criterion 1's judge fails the planted check"
    );
}
