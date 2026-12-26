//! A damped spring in closed form (canvas primitives: Channel and key's `spring`; Follow's
//! spring model): x'' + 2ζω0·x' + ω0²·(x − target) = 0 solved exactly from a displacement and a
//! rate, in all three damping regimes, with its rate, its running integral and the times of its
//! extremes, so a hard range is checked without a search and nothing integrates frame by frame.

use deep_canvas::ops;

const NEAR_CRITICAL: f64 = 1e-7;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spring {
    /// ω0, rad/s.
    pub w0: f64,
    /// ζ.
    pub zeta: f64,
}

/// Displacement from the target and its rate at one time.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Motion {
    pub e: f64,
    pub rate: f64,
}

impl Spring {
    /// `{freq_hz, damping_ratio}`: ω0 = 2π · freq_hz.
    pub fn from_freq(freq_hz: f64, damping_ratio: f64) -> Spring {
        Spring {
            w0: ops::TAU * freq_hz,
            zeta: damping_ratio,
        }
    }

    /// `{decay, omega}`: ζ·ω0 = decay and the damped frequency is omega.
    pub fn from_decay(decay: f64, omega: f64) -> Spring {
        let w0 = ops::sqrt(decay * decay + omega * omega);
        Spring {
            w0,
            zeta: if omega == 0.0 { 1.0 } else { decay / w0 },
        }
    }

    /// `{duration, bounce}`: ω0 = 2π ÷ duration and ζ = 1 − bounce.
    pub fn from_duration(duration: f64, bounce: f64) -> Spring {
        Spring {
            w0: ops::TAU / duration,
            zeta: 1.0 - bounce,
        }
    }

    /// `{mass, stiffness, damping}`: ω0 = √(k ÷ m) and ζ = c ÷ (2√(km)).
    pub fn from_mass(mass: f64, stiffness: f64, damping: f64) -> Spring {
        Spring {
            w0: ops::sqrt(stiffness / mass),
            zeta: damping / (2.0 * ops::sqrt(stiffness * mass)),
        }
    }

    fn decay(&self) -> f64 {
        self.zeta * self.w0
    }

    fn critical(&self) -> bool {
        self.w0 == 0.0 || (self.zeta - 1.0).abs() <= NEAR_CRITICAL
    }

    fn damped(&self) -> f64 {
        self.w0 * ops::sqrt(1.0 - self.zeta * self.zeta)
    }

    /// The two rates of an overdamped spring, slow first.
    fn roots(&self) -> (f64, f64) {
        let root = ops::sqrt(self.zeta * self.zeta - 1.0);
        (-self.w0 / (self.zeta + root), -self.w0 * (self.zeta + root))
    }

    pub fn slowest(&self) -> f64 {
        match self.zeta > 1.0 && !self.critical() {
            true => -self.roots().0,
            false => self.decay(),
        }
    }

    /// The overdamped weights of `e0` and `v0` on each root.
    fn weights(&self, e0: f64, v0: f64) -> (f64, f64, f64, f64) {
        let (r1, r2) = self.roots();
        let c2 = (v0 - r1 * e0) / (r2 - r1);
        (r1, r2, e0 - c2, c2)
    }

    /// The displacement and its rate `t` seconds after a start at displacement `e0` and rate `v0`.
    pub fn at(&self, e0: f64, v0: f64, t: f64) -> Motion {
        if self.critical() {
            let w = self.w0;
            let c = v0 + w * e0;
            let k = ops::exp(-w * t);
            Motion {
                e: k * (e0 + c * t),
                rate: k * (c - w * (e0 + c * t)),
            }
        } else if self.zeta < 1.0 {
            let (l, wd) = (self.decay(), self.damped());
            let b = (v0 + l * e0) / wd;
            let (c, s, k) = (ops::cos(wd * t), ops::sin(wd * t), ops::exp(-l * t));
            Motion {
                e: k * (e0 * c + b * s),
                rate: k * ((-l * e0 + wd * b) * c + (-l * b - wd * e0) * s),
            }
        } else {
            let (r1, r2, c1, c2) = self.weights(e0, v0);
            let (k1, k2) = (ops::exp(r1 * t), ops::exp(r2 * t));
            Motion {
                e: c1 * k1 + c2 * k2,
                rate: c1 * r1 * k1 + c2 * r2 * k2,
            }
        }
    }

    /// The displacement's integral over [0, t].
    pub fn integral(&self, e0: f64, v0: f64, t: f64) -> f64 {
        if self.critical() {
            let w = self.w0;
            if w == 0.0 {
                return e0 * t + v0 * t * t / 2.0;
            }
            let c = v0 + w * e0;
            let k = ops::exp(-w * t);
            e0 * (1.0 - k) / w + c * (1.0 - k * (1.0 + w * t)) / (w * w)
        } else if self.zeta < 1.0 {
            let (l, wd) = (self.decay(), self.damped());
            let b = (v0 + l * e0) / wd;
            let (c, s, k) = (ops::cos(wd * t), ops::sin(wd * t), ops::exp(-l * t));
            let n = l * l + wd * wd;
            let ic = (k * (wd * s - l * c) + l) / n;
            let is = (k * (-l * s - wd * c) + wd) / n;
            e0 * ic + b * is
        } else {
            let (r1, r2, c1, c2) = self.weights(e0, v0);
            c1 * ops::expm1(r1 * t) / r1 + c2 * ops::expm1(r2 * t) / r2
        }
    }

    /// The times in (0, `span`) where the displacement has an extreme: an underdamped spring's
    /// first two (every later one is smaller, its envelope decaying), the one an overdamped or
    /// critically damped spring may have, in closed form.
    pub fn extremes(&self, e0: f64, v0: f64, span: f64) -> [Option<f64>; 2] {
        let inside = |t: f64| (t > 0.0 && t < span && t.is_finite()).then_some(t);
        if self.critical() {
            let w = self.w0;
            let c = v0 + w * e0;
            [(c != 0.0).then(|| v0 / (w * c)).and_then(inside), None]
        } else if self.zeta < 1.0 {
            let (l, wd) = (self.decay(), self.damped());
            let b = (v0 + l * e0) / wd;
            // rate ∝ v0·cos(ωd t) + q·sin(ωd t), zero where the angle is atan2(−v0, q) mod π.
            let q = -l * b - wd * e0;
            if v0 == 0.0 && q == 0.0 {
                return [None, None];
            }
            let r = ops::atan2(-v0, q).rem_euclid(ops::PI);
            let first = if r == 0.0 { ops::PI } else { r };
            [inside(first / wd), inside((first + ops::PI) / wd)]
        } else {
            let (r1, r2, c1, c2) = self.weights(e0, v0);
            let ratio = -(c2 * r2) / (c1 * r1);
            [
                (c1 != 0.0 && ratio > 0.0)
                    .then(|| ops::log(ratio) / (r1 - r2))
                    .and_then(inside),
                None,
            ]
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_decay_form_peaks_where_the_issue_says() {
        // #489: 0 → 1 with {decay: 6.5, omega: 15} and velocity 6.5 peaks at 1.2808, 0.1822 s in.
        let s = Spring::from_decay(6.5, 15.0);
        let [first, _] = s.extremes(-1.0, 6.5, 10.0);
        let t = first.unwrap();
        assert!((t - 0.1822).abs() < 5e-5, "{t}");
        assert!((1.0 + s.at(-1.0, 6.5, t).e - 1.2808).abs() < 5e-5);
        // From rest it reads 0.7374 at 0.1 s.
        assert!((1.0 + s.at(-1.0, 0.0, 0.1).e - 0.7374).abs() < 5e-5);
    }

    #[test]
    fn the_rate_and_the_integral_agree_with_the_value() {
        for zeta in [0.3, 1.0, 2.5] {
            let s = Spring::from_freq(1.5, zeta);
            let (e0, v0, t, h) = (0.7, -2.0, 0.4, 1e-6);
            let m = s.at(e0, v0, t);
            let slope = (s.at(e0, v0, t + h).e - s.at(e0, v0, t - h).e) / (2.0 * h);
            assert!((m.rate - slope).abs() < 1e-6, "ζ {zeta}");
            let area = (s.integral(e0, v0, t + h) - s.integral(e0, v0, t - h)) / (2.0 * h);
            assert!((m.e - area).abs() < 1e-6, "ζ {zeta}");
        }
    }

    #[test]
    fn a_heavily_overdamped_spring_decays_slowly_and_integrates_finitely() {
        let s = Spring {
            w0: 10.0,
            zeta: 1e8,
        };
        let m = s.at(1.0, 0.0, 0.5);
        assert!((m.e - 1.0).abs() < 1e-6, "{m:?}");
        assert!((m.rate + 5e-8).abs() < 1e-10, "{m:?}");
        let area = s.integral(1.0, 0.0, 0.5);
        assert!((area - 0.5).abs() < 1e-6, "{area}");
        for t in s.extremes(1.0, 0.0, 1.0).into_iter().flatten() {
            assert!(t.is_finite());
        }
    }

    #[test]
    fn a_spring_near_critical_damping_matches_the_critical_one() {
        let critical = Spring { w0: 1.7, zeta: 1.0 };
        let near = [1.0 - 1e-15, 1.0 - 1e-9, 1.0, 1.0 + 1e-9, 1.0 + 1e-15];
        let from_mass = Spring::from_mass(1.0, 3.0, 2.0 * ops::sqrt(3.0));
        let (e0, v0, t, h) = (0.7, -2.0, 0.9, 1e-5);
        let mut springs: Vec<Spring> = near.iter().map(|&zeta| Spring { w0: 1.7, zeta }).collect();
        springs.push(from_mass);
        for s in springs {
            let reference = if s.w0 == from_mass.w0 {
                Spring {
                    w0: s.w0,
                    zeta: 1.0,
                }
            } else {
                critical
            };
            let (m, r) = (s.at(e0, v0, t), reference.at(e0, v0, t));
            assert!(
                (m.e - r.e).abs() < 1e-6 && (m.rate - r.rate).abs() < 1e-6,
                "{s:?}"
            );
            let (a, b) = (s.integral(e0, v0, t), reference.integral(e0, v0, t));
            assert!((a - b).abs() < 1e-6, "{s:?}");
            let slope = (s.at(e0, v0, t + h).e - s.at(e0, v0, t - h).e) / (2.0 * h);
            assert!((m.rate - slope).abs() < 1e-5, "{s:?}");
            let area = (s.integral(e0, v0, t + h) - s.integral(e0, v0, t - h)) / (2.0 * h);
            assert!((m.e - area).abs() < 1e-5, "{s:?}");
            let (x, y) = (s.extremes(e0, v0, 10.0), reference.extremes(e0, v0, 10.0));
            match (x[0], y[0]) {
                (Some(p), Some(q)) => assert!((p - q).abs() < 1e-6, "{s:?}"),
                (None, None) => {}
                other => panic!("{s:?} {other:?}"),
            }
        }
    }

    #[test]
    fn a_spring_with_no_stiffness_never_returns_nan() {
        for s in [Spring::from_decay(0.0, 0.0), Spring { w0: 0.0, zeta: 2.0 }] {
            let m = s.at(1.0, 2.0, 0.5);
            assert!(
                (m.e - 2.0).abs() < 1e-12 && (m.rate - 2.0).abs() < 1e-12,
                "{s:?} {m:?}"
            );
            let area = s.integral(1.0, 2.0, 0.5);
            assert!((area - 0.75).abs() < 1e-12, "{s:?} {area}");
            for t in s.extremes(1.0, 2.0, 1.0).into_iter().flatten() {
                assert!(t.is_finite());
            }
        }
    }
}
