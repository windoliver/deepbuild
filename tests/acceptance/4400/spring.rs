use deep_canvas::ops;
use deep_canvas_motion::spring::Spring;

const HEAVY: Spring = Spring {
    w0: 10.0,
    zeta: 1e8,
};
const NEAR_ONE: [f64; 5] = [
    1.0 - 1e-15,
    1.0 - 1e-9,
    1.0,
    1.0 + 1e-9,
    1.0 + 1e-15,
];

fn near_critical_springs() -> Vec<(String, Spring, Spring)> {
    let mut springs: Vec<(String, Spring, Spring)> = NEAR_ONE
        .iter()
        .map(|&zeta| {
            (
                format!("w0 10 zeta {zeta:e}"),
                Spring { w0: 10.0, zeta },
                Spring { w0: 10.0, zeta: 1.0 },
            )
        })
        .collect();
    let mass = Spring::from_mass(1.0, 3.0, 2.0 * ops::sqrt(3.0));
    springs.push((
        "from_mass(1, 3, 2 sqrt 3)".to_string(),
        mass,
        Spring {
            w0: mass.w0,
            zeta: 1.0,
        },
    ));
    springs
}

fn old_roots(w0: f64, zeta: f64) -> (f64, f64) {
    let root = ops::sqrt(zeta * zeta - 1.0);
    (-w0 * (zeta - root), -w0 * (zeta + root))
}

fn old_overdamped_integral(w0: f64, zeta: f64, e0: f64, v0: f64, t: f64) -> f64 {
    let (r1, r2) = old_roots(w0, zeta);
    let c2 = (v0 - r1 * e0) / (r2 - r1);
    let c1 = e0 - c2;
    c1 * (ops::exp(r1 * t) - 1.0) / r1 + c2 * (ops::exp(r2 * t) - 1.0) / r2
}

fn old_underdamped_first_extreme(w0: f64, zeta: f64, e0: f64, v0: f64) -> f64 {
    let l = zeta * w0;
    let wd = w0 * ops::sqrt(1.0 - zeta * zeta);
    let b = (v0 + l * e0) / wd;
    let q = -l * b - wd * e0;
    let r = ops::atan2(-v0, q).rem_euclid(ops::PI);
    r / wd
}

fn old_overdamped_extreme(w0: f64, zeta: f64, e0: f64, v0: f64) -> f64 {
    let (r1, r2) = old_roots(w0, zeta);
    let c2 = (v0 - r1 * e0) / (r2 - r1);
    let c1 = e0 - c2;
    ops::log(-(c2 * r2) / (c1 * r1)) / (r1 - r2)
}

fn first_extreme(spring: &Spring, e0: f64, v0: f64, span: f64) -> Option<f64> {
    spring.extremes(e0, v0, span)[0]
}

#[test]
fn heavily_damped_spring_integral_is_finite_and_half_a_second_of_slow_decay() {
    let integral = HEAVY.integral(1.0, 0.0, 0.5);
    assert!(integral.is_finite(), "{integral}");
    assert!((integral - 0.5).abs() < 1e-6, "{integral}");
    assert!((integral - 0.499_999_993_75).abs() < 1e-9, "{integral}");
}

#[test]
fn heavily_damped_spring_reads_the_slow_decay_displacement_and_rate() {
    let motion = HEAVY.at(1.0, 0.0, 0.5);
    assert!(motion.e.is_finite() && motion.rate.is_finite());
    assert!((motion.e - 0.999_999_975).abs() < 1e-9, "{}", motion.e);
    assert!((motion.rate + 5e-8).abs() < 1e-10, "{}", motion.rate);
}

#[test]
fn heavily_damped_spring_kicked_outward_peaks_after_eight_nanoseconds() {
    let first = first_extreme(&HEAVY, 1.0, 1.0, 1.0).expect("one finite extreme");
    assert!(first.is_finite());
    assert!((first - 8.405_621_44e-9).abs() < 1e-11, "{first:e}");
}

#[test]
fn old_slow_root_cancels_to_zero_at_zeta_1e8_and_integrates_to_nan() {
    let (r1, _) = old_roots(10.0, 1e8);
    assert_eq!(r1, 0.0);
    assert!(old_overdamped_integral(10.0, 1e8, 1.0, 0.0, 0.5).is_nan());
    assert!(!old_overdamped_extreme(10.0, 1e8, 1.0, 1.0).is_finite());
}

#[test]
fn near_critical_values_stay_within_1e_6_of_the_critically_damped_ones() {
    for (name, spring, critical) in near_critical_springs() {
        for (e0, v0) in [(1.0, -3.0), (-1.0, 6.5), (0.7, 20.0)] {
            for t in [0.05, 0.5, 2.0] {
                let (a, b) = (spring.at(e0, v0, t), critical.at(e0, v0, t));
                assert!((a.e - b.e).abs() < 1e-6, "{name} e {e0} {v0} {t}");
                assert!((a.rate - b.rate).abs() < 1e-6, "{name} rate {e0} {v0} {t}");
                let (i, j) = (spring.integral(e0, v0, t), critical.integral(e0, v0, t));
                assert!((i - j).abs() < 1e-6, "{name} integral {e0} {v0} {t}");
            }
        }
    }
}

#[test]
fn near_critical_extremes_land_within_1e_6_of_the_critical_one_in_radians() {
    for (name, spring, critical) in near_critical_springs() {
        for (e0, v0) in [(1.0, -10.1 * spring.w0 / 10.0), (1.0, -3.0), (-1.0, 6.5)] {
            let want = first_extreme(&critical, e0, v0, 200.0);
            let got = first_extreme(&spring, e0, v0, 200.0);
            match (want, got) {
                (None, None) => {}
                (Some(w), Some(g)) => assert!(
                    (w - g).abs() * spring.w0 < 1e-6,
                    "{name} {e0} {v0}: {w} vs {g}"
                ),
                other => panic!("{name} {e0} {v0}: {other:?}"),
            }
        }
    }
}

#[test]
fn near_critical_rate_and_value_agree_with_finite_differences() {
    let h = 1e-5;
    for (name, spring, _) in near_critical_springs() {
        let (e0, v0, t) = (1.0, -3.0, 0.4);
        let slope = (spring.at(e0, v0, t + h).e - spring.at(e0, v0, t - h).e) / (2.0 * h);
        assert!((spring.at(e0, v0, t).rate - slope).abs() < 1e-6, "{name} rate");
        let area = (spring.integral(e0, v0, t + h) - spring.integral(e0, v0, t - h)) / (2.0 * h);
        assert!((spring.at(e0, v0, t).e - area).abs() < 1e-6, "{name} area");
    }
}

#[test]
fn old_underdamped_extreme_drifts_past_1e_6_radians_from_critical_at_zeta_one_less_1e_9() {
    let w0 = 10.0;
    let critical = Spring { w0, zeta: 1.0 };
    let want = first_extreme(&critical, 1.0, -10.1, 200.0).unwrap();
    let old = old_underdamped_first_extreme(w0, 1.0 - 1e-9, 1.0, -10.1);
    assert!((want - old).abs() * w0 > 1e-6, "{want} {old}");
}

#[test]
fn zero_decay_zero_omega_spring_is_a_free_particle_and_never_nan() {
    let spring = Spring::from_decay(0.0, 0.0);
    let (e0, v0, t) = (1.0, 0.5, 0.5);
    let motion = spring.at(e0, v0, t);
    assert!((motion.e - (e0 + v0 * t)).abs() < 1e-12, "{}", motion.e);
    assert!((motion.rate - v0).abs() < 1e-12, "{}", motion.rate);
    let integral = spring.integral(e0, v0, t);
    assert!(
        (integral - (e0 * t + 0.5 * v0 * t * t)).abs() < 1e-12,
        "{integral}"
    );
    for extreme in spring.extremes(e0, v0, 10.0).into_iter().flatten() {
        assert!(extreme.is_finite());
    }
}
