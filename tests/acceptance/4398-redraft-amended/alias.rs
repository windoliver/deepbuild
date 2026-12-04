mod common;

use common::{bin_amplitude, db, planted_one_times, shaped};

#[test]
fn four_times_drops_the_2khz_alias_of_a_driven_10khz_sine_by_24_db_against_one_times() {
    let alias_one_times = bin_amplitude(&planted_one_times(10_000.0, 18.0), 2_000.0);
    let alias_four_times = bin_amplitude(&shaped(10_000.0, 18.0, 4), 2_000.0);
    let drop = db(alias_one_times / alias_four_times);
    assert!(
        drop >= 24.0,
        "2 kHz alias fell only {drop:.2} dB ({alias_one_times:.4} to {alias_four_times:.4})"
    );
}

#[test]
fn four_times_puts_the_3khz_alias_of_a_driven_9khz_sine_10_db_under_two_times() {
    let alias_two_times = bin_amplitude(&shaped(9_000.0, 18.0, 2), 3_000.0);
    let alias_four_times = bin_amplitude(&shaped(9_000.0, 18.0, 4), 3_000.0);
    let further = db(alias_two_times / alias_four_times);
    assert!(
        further >= 10.0,
        "4x alias only {further:.2} dB under 2x ({alias_two_times:.4} vs {alias_four_times:.4})"
    );
}

#[test]
fn four_times_drops_the_18khz_alias_of_a_driven_10khz_sine_by_20_db_against_one_times() {
    let alias_one_times = bin_amplitude(&planted_one_times(10_000.0, 18.0), 18_000.0);
    let alias_four_times = bin_amplitude(&shaped(10_000.0, 18.0, 4), 18_000.0);
    let drop = db(alias_one_times / alias_four_times);
    assert!(
        drop >= 20.0,
        "18 kHz alias fell only {drop:.2} dB ({alias_one_times:.4} to {alias_four_times:.4})"
    );
}

#[test]
fn two_times_and_four_times_give_distinct_spectra_on_a_driven_10khz_sine() {
    let two = shaped(10_000.0, 18.0, 2);
    let four = shaped(10_000.0, 18.0, 4);
    let widest = (1..=11)
        .map(|k| f64::from(k) * 2_000.0)
        .map(|f| (bin_amplitude(&two, f) - bin_amplitude(&four, f)).abs())
        .fold(0.0, f64::max);
    assert!(widest >= 1e-4, "spectra differ by at most {widest:.6}");
}

#[test]
fn a_full_scale_100hz_sine_at_zero_drive_matches_the_memoryless_curve_within_half_a_db() {
    let memoryless = bin_amplitude(&planted_one_times(100.0, 0.0), 100.0);
    for oversample in [2, 4] {
        let heard = bin_amplitude(&shaped(100.0, 0.0, oversample), 100.0);
        let off = db(heard / memoryless).abs();
        assert!(
            off <= 0.5,
            "oversample {oversample}: fundamental {heard:.4} vs memoryless {memoryless:.4} ({off:.2} dB)"
        );
    }
}
