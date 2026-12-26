use deep_canvas_physics::doc;

pub(crate) const LEAST_SPEED: f64 = 0.5;
const HALVINGS: usize = 60;
const LEAST_LEFT: f64 = 0.01;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Curve {
    #[default]
    Falls,
    HoldsPeak,
    PeakAtAnySlip,
}

impl Curve {
    fn share(self, sigma: f64, slide: f64) -> f64 {
        match self {
            Curve::PeakAtAnySlip => 1.0,
            Curve::HoldsPeak => sigma.min(1.0),
            Curve::Falls if sigma <= 1.0 => sigma,
            Curve::Falls if sigma <= 2.0 => 1.0 - (1.0 - slide) * (sigma - 1.0),
            Curve::Falls => slide,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Patch {
    pub(crate) along: f64,
    pub(crate) across: f64,
    pub(crate) load: f64,
    pub(crate) peak: f64,
    pub(crate) radius: f64,
    pub(crate) ratio: f64,
    pub(crate) angle: f64,
    pub(crate) slide: f64,
    pub(crate) curve: Curve,
}

impl Patch {
    pub(crate) fn new(t: &doc::Tyre, radius: f64, curve: Curve) -> Patch {
        let angle = deep_canvas::ops::tan(deep_canvas::ops::rad(t.slip_angle));
        Patch {
            along: 0.0,
            across: 0.0,
            load: 0.0,
            peak: 0.0,
            radius,
            ratio: t.slip_ratio,
            angle,
            slide: t.slide,
            curve,
        }
    }

    pub(crate) fn slip(&self, spin: f64) -> (f64, f64) {
        let d = self.along.abs().max(LEAST_SPEED);
        ((spin * self.radius - self.along) / d, self.across / d)
    }

    pub(crate) fn push(&self, spin: f64) -> (f64, f64) {
        if self.load <= 0.0 {
            return (0.0, 0.0);
        }
        let (kappa, tan) = self.slip(spin);
        let (x, y) = (kappa / self.ratio, tan / self.angle);
        let sigma = (x * x + y * y).sqrt();
        let slip = (kappa * kappa + tan * tan).sqrt();
        if slip == 0.0 {
            return (0.0, 0.0);
        }
        let f = self.load * self.peak * self.curve.share(sigma, self.slide);
        (f * kappa / slip, -f * tan / slip)
    }

    pub(crate) fn angle_for(&self, spin: f64, push: f64) -> f64 {
        let d = self.along.abs().max(LEAST_SPEED);
        let used = self.slip(spin).0 / self.ratio;
        let left = (1.0 - used * used).max(LEAST_LEFT).sqrt();
        let short = |tan: f64| {
            let turned = Patch {
                across: -tan * d,
                ..*self
            };
            turned.push(spin).1 - push.abs()
        };
        deep_canvas::ops::atan(halve(short, 0.0, self.angle * left)).copysign(push)
    }

    fn most(&self) -> f64 {
        (self.load * self.peak * self.radius).max(0.0)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Spun {
    pub(crate) inertia: f64,
    pub(crate) spin: f64,
    pub(crate) brake: f64,
    pub(crate) patch: Option<Patch>,
}

fn reaction(wheels: &[&Spun], x: f64) -> f64 {
    let push = |w: &&Spun| w.patch.map_or(0.0, |p| p.push(x).0 * p.radius);
    wheels.iter().map(push).sum()
}

fn halve(f: impl Fn(f64) -> f64, mut lo: f64, mut hi: f64) -> f64 {
    for _ in 0..HALVINGS {
        let mid = 0.5 * (lo + hi);
        if mid <= lo || mid >= hi {
            break;
        }
        if f(mid) < 0.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    lo
}

pub(crate) fn turn(wheels: &[&Spun], extra: f64, start: f64, drive: f64, dt: f64) -> f64 {
    let inertia: f64 = wheels.iter().map(|w| w.inertia).sum::<f64>() + extra;
    let a = inertia / dt;
    let brake: f64 = wheels.iter().map(|w| w.brake).sum();
    let most: f64 = wheels
        .iter()
        .map(|w| w.patch.map_or(0.0, |p| p.most()))
        .sum();
    let g = |x: f64| a * (x - start) - drive + reaction(wheels, x);
    let at_rest = g(0.0);
    if at_rest.abs() <= brake {
        return 0.0;
    }
    let reach = (drive.abs() + most + brake) / a + 1.0;
    if at_rest < -brake {
        halve(|x| g(x) + brake, 0.0, start.max(0.0) + reach)
    } else {
        halve(|x| g(x) - brake, start.min(0.0) - reach, 0.0)
    }
}

pub(crate) fn split(
    wheels: &[&Spun],
    carrier: impl Fn(f64) -> f64,
    start: f64,
    dt: f64,
) -> Vec<f64> {
    let n = wheels.len().max(1) as f64;
    let each = |c: f64| -> Vec<f64> {
        let share = carrier(c) / n;
        wheels
            .iter()
            .map(|w| turn(&[w], 0.0, w.spin, share, dt))
            .collect()
    };
    let mean = |v: &[f64]| v.iter().sum::<f64>() / n;
    let psi = |c: f64| c - mean(&each(c));
    let mut step = 1.0 + start.abs();
    let (mut lo, mut hi) = (start - step, start + step);
    for _ in 0..HALVINGS {
        if psi(lo) <= 0.0 {
            break;
        }
        lo -= step;
        step *= 2.0;
    }
    step = 1.0 + start.abs();
    for _ in 0..HALVINGS {
        if psi(hi) >= 0.0 {
            break;
        }
        hi += step;
        step *= 2.0;
    }
    each(halve(psi, lo, hi))
}

pub(crate) fn slip_deg(p: &Patch, spin: f64) -> (f64, f64) {
    let (kappa, tan) = p.slip(spin);
    (kappa, deep_canvas::ops::deg(deep_canvas::ops::atan(tan)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tyre() -> doc::Tyre {
        doc::Tyre {
            slip_ratio: 0.1,
            slip_angle: 6.0,
            slide: 0.8,
            inertia: 1.0,
        }
    }

    fn patch(along: f64, across: f64) -> Patch {
        Patch {
            along,
            across,
            load: 2452.5,
            peak: 1.0,
            ..Patch::new(&tyre(), 0.3, Curve::Falls)
        }
    }

    #[test]
    fn a_locked_wheel_slides_at_slide_times_its_peak_load() {
        let (fx, fy) = patch(20.0, 0.0).push(0.0);
        assert!((fx + 0.8 * 2452.5).abs() < 1e-9, "{fx}");
        assert_eq!(fy, 0.0);
    }

    #[test]
    fn grip_rises_to_its_peak_at_the_peak_slip_and_falls_past_it() {
        let p = patch(10.0, 0.0);
        let at = |kappa: f64| p.push((1.0 + kappa) * 10.0 / 0.3).0 / 2452.5;
        assert!((at(0.05) - 0.5).abs() < 1e-9);
        assert!((at(0.1) - 1.0).abs() < 1e-9);
        assert!((at(0.15) - 0.9).abs() < 1e-9);
        assert!((at(0.5) - 0.8).abs() < 1e-9);
    }

    #[test]
    fn a_wheel_turned_for_a_push_gives_it_while_it_brakes() {
        let spin = 0.97 * 10.0 / 0.3;
        for push in [-1500.0, -200.0, 200.0, 1500.0] {
            let angle = patch(10.0, 0.0).angle_for(spin, push);
            let across = -10.0 * deep_canvas::ops::tan(angle);
            let given = patch(10.0, across).push(spin).1;
            assert!((given - push).abs() < 1e-6, "{given} for {push}");
        }
    }

    #[test]
    fn a_brake_past_what_the_tyre_holds_locks_the_wheel_in_a_step() {
        let w = Spun {
            inertia: 1.0,
            spin: 1.0,
            brake: 1500.0,
            patch: Some(patch(20.0, 0.0)),
        };
        assert_eq!(turn(&[&w], 0.0, w.spin, 0.0, 1.0 / 120.0), 0.0);
    }

    #[test]
    fn a_free_wheel_rolls_with_the_ground() {
        let w = Spun {
            inertia: 1.0,
            spin: 0.0,
            brake: 0.0,
            patch: Some(patch(20.0, 0.0)),
        };
        let mut spin = w.spin;
        for _ in 0..240 {
            let now = Spun { spin, ..w.clone() };
            spin = turn(&[&now], 0.0, spin, 0.0, 1.0 / 120.0);
        }
        assert!((spin * 0.3 - 20.0).abs() < 1e-6, "{spin}");
    }
}
