mod common;

use common::*;

fn alias_amplitudes(frames: &[f32]) -> (f64, f64) {
    let w = left_window(frames);
    (amplitude_at(&w, 2_000.0), amplitude_at(&w, 18_000.0))
}

#[test]
fn the_planted_one_times_shaper_folds_back_the_aliases_the_issue_measured() {
    let one = planted_one_times_shaper(spec(4, 18.0), &driven_tone());
    let w = left_window(&one);
    let (fundamental, third, fifth) = (
        amplitude_at(&w, 10_000.0),
        amplitude_at(&w, 18_000.0),
        amplitude_at(&w, 2_000.0),
    );
    assert!((fundamental - 1.2629).abs() < 0.01, "{fundamental}");
    assert!((third - 0.3946).abs() < 0.01, "{third}");
    assert!((fifth - 0.2065).abs() < 0.01, "{fifth}");
}

#[test]
fn four_times_oversampling_drops_the_2_khz_alias_by_30_db_against_one_times() {
    let tone = driven_tone();
    let (one, _) = alias_amplitudes(&planted_one_times_shaper(spec(4, 18.0), &tone));
    let (four, _) = alias_amplitudes(&through_shaper(spec(4, 18.0), &tone));
    let drop = db(one / four.max(1e-12));
    assert!(drop >= 30.0, "2 kHz alias dropped {drop} dB ({one} to {four})");
}

#[test]
fn four_times_oversampling_drops_the_18_khz_alias_by_20_db_against_one_times() {
    let tone = driven_tone();
    let (_, one) = alias_amplitudes(&planted_one_times_shaper(spec(4, 18.0), &tone));
    let (_, four) = alias_amplitudes(&through_shaper(spec(4, 18.0), &tone));
    let drop = db(one / four.max(1e-12));
    assert!(drop >= 20.0, "18 kHz alias dropped {drop} dB ({one} to {four})");
}

#[test]
fn two_and_four_times_oversampling_give_distinct_spectra() {
    let tone = driven_tone();
    let two = through_shaper(spec(2, 18.0), &tone);
    let four = through_shaper(spec(4, 18.0), &tone);
    let (w2, w4) = (left_window(&two), left_window(&four));
    let spread = [2_000.0, 18_000.0, 10_000.0, 14_000.0, 6_000.0]
        .iter()
        .map(|&hz| (db(amplitude_at(&w2, hz) / amplitude_at(&w4, hz).max(1e-12))).abs())
        .fold(0.0, f64::max);
    assert!(spread > 1.0, "spectra differ by at most {spread} dB");
}

#[test]
fn four_times_suppresses_the_fifth_harmonic_alias_further_than_two_times() {
    let tone = driven_tone();
    let (two, _) = alias_amplitudes(&through_shaper(spec(2, 18.0), &tone));
    let (four, _) = alias_amplitudes(&through_shaper(spec(4, 18.0), &tone));
    let margin = db(two / four.max(1e-12));
    assert!(margin >= 1.0, "2 kHz alias: 2x {two}, 4x {four}");
}

#[test]
fn a_100_hz_sine_at_zero_drive_matches_the_memoryless_curve_within_half_a_db() {
    let tone = sine_frames(100.0, 0.8, WARMUP + WINDOW);
    let memoryless = left_window(&planted_one_times_shaper(spec(4, 0.0), &tone));
    for oversample in [2, 4] {
        let heard = left_window(&through_shaper(spec(oversample, 0.0), &tone));
        for hz in [100.0, 300.0] {
            let off = db(amplitude_at(&heard, hz) / amplitude_at(&memoryless, hz)).abs();
            assert!(off <= 0.5, "oversample {oversample}, {hz} Hz off by {off} dB");
        }
    }
}
