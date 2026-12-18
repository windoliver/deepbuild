use crate::interval::{self as iv, Iv};
use crate::ops;

pub const RADIUS_KM: f64 = 6_371.008_8;

pub fn km([lon1, lat1]: [f64; 2], [lon2, lat2]: [f64; 2]) -> f64 {
    let north = ops::sin(ops::rad(lat2 - lat1) / 2.0);
    let east = ops::sin(ops::rad(lon2 - lon1) / 2.0);
    let h = north * north + ops::cos(ops::rad(lat1)) * ops::cos(ops::rad(lat2)) * east * east;
    let half = ops::sqrt(h);
    2.0 * RADIUS_KM * ops::asin(if half > 1.0 { 1.0 } else { half })
}

pub fn bearing([lon1, lat1]: [f64; 2], [lon2, lat2]: [f64; 2]) -> f64 {
    let (a, b, turn) = (ops::rad(lat1), ops::rad(lat2), ops::rad(lon2 - lon1));
    let east = ops::sin(turn) * ops::cos(b);
    let north = ops::cos(a) * ops::sin(b) - ops::sin(a) * ops::cos(b) * ops::cos(turn);
    let deg = ops::deg(ops::atan2(east + 0.0, north + 0.0));
    if deg < 0.0 {
        (deg + 360.0) % 360.0
    } else {
        deg
    }
}

fn rad_iv(x: Iv) -> Iv {
    x.mul(Iv::point(ops::PI / 180.0).widen(1))
}

pub fn km_iv([lon1, lat1]: [Iv; 2], [lon2, lat2]: [Iv; 2]) -> Iv {
    let half = |a: Iv, b: Iv| iv::sin(rad_iv(b.sub(a)).mul(Iv::point(0.5))).sqr();
    let across = iv::cos(rad_iv(lat1)).mul(iv::cos(rad_iv(lat2)));
    let h = half(lat1, lat2).add(across.mul(half(lon1, lon2)));
    let angle = iv::asin(iv::sqrt(h.max(Iv::point(0.0)).min(Iv::point(1.0))).min(Iv::point(1.0)));
    angle.mul(Iv::point(2.0 * RADIUS_KM)).widen(4)
}

pub fn bearing_iv([lon1, lat1]: [Iv; 2], [lon2, lat2]: [Iv; 2]) -> Iv {
    let (a, b, turn) = (rad_iv(lat1), rad_iv(lat2), rad_iv(lon2.sub(lon1)));
    let east = iv::sin(turn).mul(iv::cos(b));
    let north = iv::cos(a)
        .mul(iv::sin(b))
        .sub(iv::sin(a).mul(iv::cos(b)).mul(iv::cos(turn)));
    let deg = iv::atan2(east, north).mul(Iv::point(180.0 / ops::PI).widen(1));
    if deg.lo >= 0.0 {
        deg.widen(2)
    } else if deg.hi < 0.0 {
        deg.add(Iv::point(360.0)).widen(2)
    } else {
        Iv::new(0.0, 360.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_quarter_of_the_equator_and_two_cities_measure_their_distance() {
        assert!((km([0.0, 0.0], [90.0, 0.0]) - 10_007.557).abs() < 1e-3);
        assert!((km([108.940, 34.341], [112.454, 34.620]) - 323.6).abs() < 0.1);
        assert!((km([0.0, 0.0], [180.0, 0.0]) - ops::PI * RADIUS_KM).abs() < 1e-9);
        assert_eq!(km([12.5, -40.0], [12.5, -40.0]), 0.0);
    }

    #[test]
    fn a_bearing_is_clockwise_from_north() {
        for (to, deg) in [
            ([0.0, 10.0], 0.0),
            ([10.0, 0.0], 90.0),
            ([0.0, -10.0], 180.0),
        ] {
            assert!((bearing([0.0, 0.0], to) - deg).abs() < 1e-12, "{to:?}");
        }
        assert!((bearing([0.0, 0.0], [-10.0, 0.0]) - 270.0).abs() < 1e-12);
    }

    #[test]
    fn the_interval_forms_hold_every_point_inside_their_box() {
        let boxes = [
            [(-20.0, 15.0), (-30.0, 40.0), (10.0, 60.0), (20.0, 55.0)],
            [(100.0, 101.0), (30.0, 31.0), (110.0, 112.0), (33.0, 36.0)],
            [(-5.0, 5.0), (80.0, 90.0), (170.0, 190.0), (-90.0, -80.0)],
        ];
        for b in boxes {
            let [a, c, d, e] = b.map(|(lo, hi)| Iv::new(lo, hi));
            let (far, turn) = (km_iv([a, c], [d, e]), bearing_iv([a, c], [d, e]));
            for k in 0..625 {
                let at = |i: u32| {
                    let (lo, hi) = b[i as usize];
                    lo + (hi - lo) * f64::from(k / 5_u32.pow(i) % 5) / 4.0
                };
                let (p, q) = ([at(0), at(1)], [at(2), at(3)]);
                assert!(far.contains(km(p, q)), "{p:?} {q:?}");
                assert!(turn.contains(bearing(p, q)), "{p:?} {q:?}");
            }
        }
    }
}
