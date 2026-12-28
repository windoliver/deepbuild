use deep_canvas_motion::curve::{Curve, Extrapolate, Interp, Key};

fn auto() -> Interp {
    Interp::Auto {
        clamp: true,
        smoothness: 0.33,
    }
}

fn curve(
    keys: &[(i64, f64)],
    interp: Interp,
    before: Extrapolate,
    after: Extrapolate,
) -> Curve {
    let ids = ["a", "b", "c", "d", "e"];
    Curve::extrapolated(
        keys.iter()
            .enumerate()
            .map(|(i, (t, v))| Key::new(ids[i], *t, vec![*v], interp))
            .collect(),
        before,
        after,
    )
}

fn at(curve: &Curve, t: i64) -> f64 {
    let mut out = [0.0];
    curve.sample_into(t, &mut out);
    out[0]
}

fn assert_finite_everywhere(curve: &Curve, from: i64, to: i64) {
    for key in &curve.keys {
        for pair in &key.slopes {
            assert!(pair[0].is_finite() && pair[1].is_finite(), "slopes {pair:?}");
        }
    }
    for t in from..=to {
        let v = at(curve, t);
        assert!(v.is_finite(), "t={t} gave {v}");
    }
}

const JUMP_FIRST: [(i64, f64); 3] = [(0, 0.0), (0, 10.0), (100, 20.0)];
const JUMP_LAST: [(i64, f64); 3] = [(0, 0.0), (100, 10.0), (100, 20.0)];
const JUMP_LAST_EQUAL: [(i64, f64); 3] = [(0, 0.0), (100, 10.0), (100, 10.0)];

#[test]
fn before_linear_over_a_jump_at_the_first_flick_extrapolates_by_the_slope_of_the_first_real_span() {
    let c = curve(&JUMP_FIRST, Interp::Linear, Extrapolate::Linear, Extrapolate::Hold);
    let v = at(&c, -50);
    assert!(v.is_finite());
    assert!((v - -5.0).abs() < 1e-9, "got {v}");
}

#[test]
fn before_linear_over_a_jump_at_the_first_flick_stays_finite_for_auto_and_catmull_rom() {
    for interp in [auto(), Interp::CatmullRom] {
        let c = curve(&JUMP_FIRST, interp, Extrapolate::Linear, Extrapolate::Hold);
        assert_finite_everywhere(&c, -200, 300);
    }
}

#[test]
fn after_linear_over_a_jump_at_the_last_flick_extrapolates_by_the_slope_of_the_last_real_span() {
    let c = curve(&JUMP_LAST, Interp::Linear, Extrapolate::Hold, Extrapolate::Linear);
    let v = at(&c, 150);
    assert!(v.is_finite());
    assert!((v - 25.0).abs() < 1e-9, "got {v}");
}

#[test]
fn after_linear_over_a_jump_between_equal_values_is_not_nan() {
    let c = curve(&JUMP_LAST_EQUAL, Interp::Linear, Extrapolate::Hold, Extrapolate::Linear);
    let v = at(&c, 150);
    assert!(v.is_finite());
    assert!((v - 15.0).abs() < 1e-9, "got {v}");
}

#[test]
fn after_linear_over_a_jump_at_the_last_flick_stays_finite_for_auto_and_catmull_rom() {
    for interp in [auto(), Interp::CatmullRom] {
        for keys in [JUMP_LAST, JUMP_LAST_EQUAL] {
            let c = curve(&keys, interp, Extrapolate::Hold, Extrapolate::Linear);
            assert_finite_everywhere(&c, -200, 300);
        }
    }
}

#[test]
fn three_keys_on_one_flick_give_finite_slopes_and_values_at_every_flick() {
    let keys = [(0, 0.0), (0, 5.0), (0, 10.0), (100, 20.0)];
    for interp in [auto(), Interp::CatmullRom] {
        let c = curve(&keys, interp, Extrapolate::Linear, Extrapolate::Linear);
        assert_finite_everywhere(&c, -100, 200);
    }
}

#[test]
fn three_keys_on_one_flick_at_the_end_give_finite_values_after_the_last() {
    let keys = [(-100, -20.0), (0, 0.0), (0, 5.0), (0, 10.0)];
    for interp in [auto(), Interp::CatmullRom] {
        let c = curve(&keys, interp, Extrapolate::Linear, Extrapolate::Linear);
        assert_finite_everywhere(&c, -200, 100);
    }
}

#[test]
fn a_clamped_auto_key_beside_a_same_flick_jump_has_finite_slopes_and_values() {
    let keys = [(0, 0.0), (100, 10.0), (100, 20.0), (200, 30.0)];
    let c = curve(&keys, auto(), Extrapolate::Linear, Extrapolate::Linear);
    assert_finite_everywhere(&c, -100, 300);

    let keys = [(0, 0.0), (0, 5.0), (100, 20.0)];
    let c = curve(&keys, auto(), Extrapolate::Linear, Extrapolate::Linear);
    assert_finite_everywhere(&c, -100, 200);
}
