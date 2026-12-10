mod common;

use common::*;

const SILENCE_SECONDS: usize = 5;

#[test]
fn reverb_after_an_impulse_and_five_seconds_of_silence_holds_no_subnormal_in_output_or_state() {
    let (in_output, in_state) = subnormals_through_reverb(&impulse_then_silence(SILENCE_SECONDS));
    assert_eq!((in_output, in_state), (0, 0), "subnormals seen in output samples, in delay lines and stores");
}

#[test]
fn delay_after_an_impulse_and_five_seconds_of_silence_holds_no_subnormal_in_output_or_line() {
    let (in_output, in_state) = subnormals_through_delay(&impulse_then_silence(SILENCE_SECONDS));
    assert_eq!((in_output, in_state), (0, 0), "subnormals seen in output samples and the delay line");
}

#[test]
fn eq_after_an_impulse_and_five_seconds_of_silence_holds_no_subnormal_in_output_or_filter_store() {
    let (in_output, in_state) = subnormals_through_eq(&impulse_then_silence(SILENCE_SECONDS));
    assert_eq!((in_output, in_state), (0, 0), "subnormals seen in output samples and filter stores");
}

#[test]
fn a_reverb_recursion_without_the_flush_is_reported_as_holding_subnormals() {
    let (in_output, in_state) = subnormals_through_unflushed_reverb(&impulse_then_silence(SILENCE_SECONDS));
    assert!(in_output + in_state > 0, "the subnormal checker found nothing in the unflushed recursion");
}
