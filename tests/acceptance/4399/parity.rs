mod common;

use common::*;
use deep_canvas_media::delay::Delay;
use deep_canvas_media::eq::Eq;
use deep_canvas_media::reverb::Reverb;

const NOISE_FRAMES: usize = 44_100;

fn assert_matches_reference(reference: &[f32], actual: &[f32]) {
    let (first, compared) = first_disagreement_above_minus_120_dbfs(reference, actual);
    assert_eq!(first, None, "first sample differing by more than 1e-7");
    assert!(compared > NOISE_FRAMES, "only {compared} samples were above -120 dBFS");
}

#[test]
fn reverb_matches_the_unflushed_recursion_above_minus_120_dbfs_through_its_tail() {
    let mut reverb = Reverb::new(reverb_spec(), RATE);
    let total = NOISE_FRAMES + (reverb.tail_seconds() * RATE as f64).ceil() as usize;
    let input = noise_with_impulse_then_silence(NOISE_FRAMES, total);
    let mut reference = input.clone();
    let mut actual = input;
    let mut unflushed = UnflushedReverb::new(reverb_spec(), RATE);
    blocks(&mut reference, |b| unflushed.process(b));
    blocks(&mut actual, |b| reverb.process(b));
    assert_matches_reference(&reference, &actual);
}

#[test]
fn delay_matches_the_unflushed_recursion_above_minus_120_dbfs_through_its_tail() {
    let mut delay = Delay::new(delay_spec(), RATE);
    let total = NOISE_FRAMES + Delay::tail(&delay_spec(), RATE) as usize;
    let input = noise_with_impulse_then_silence(NOISE_FRAMES, total);
    let mut reference = input.clone();
    let mut actual = input;
    let mut unflushed = UnflushedDelay::new(delay_spec(), RATE);
    blocks(&mut reference, |b| unflushed.process(b));
    blocks(&mut actual, |b| delay.process(b));
    assert_matches_reference(&reference, &actual);
}

#[test]
fn eq_matches_the_unflushed_recursion_above_minus_120_dbfs_through_a_silent_stretch() {
    let mut eq = Eq::new(&eq_bands(), RATE);
    let input = noise_with_impulse_then_silence(NOISE_FRAMES, 2 * NOISE_FRAMES);
    let mut reference = input.clone();
    let mut actual = input;
    let mut unflushed = UnflushedEq::new(&eq_bands(), RATE);
    blocks(&mut reference, |b| unflushed.process(b));
    blocks(&mut actual, |b| eq.process(b));
    assert_matches_reference(&reference, &actual);
}
