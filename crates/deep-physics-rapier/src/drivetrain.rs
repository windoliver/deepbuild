use std::f64::consts::PI;

use deep_canvas_physics::doc::{Differential, Engine, Gearbox};

use crate::tyre::{self, Spun};

pub(crate) const RPM: f64 = 60.0 / (2.0 * PI);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Plant {
    #[default]
    None,
    NoEngineInertia,
    NoRedline,
    OpenHoldsEqual,
}

pub(crate) fn torque(e: &Engine, rpm: f64) -> f64 {
    let rows = &e.torque;
    let (first, last) = (rows[0], rows[rows.len() - 1]);
    if rpm <= first[0] {
        return first[1];
    }
    if rpm >= last[0] {
        return last[1];
    }
    let i = rows
        .iter()
        .position(|r| r[0] > rpm)
        .unwrap_or(rows.len() - 1);
    let (a, b) = (rows[i - 1], rows[i]);
    a[1] + (b[1] - a[1]) * (rpm - a[0]) / (b[0] - a[0])
}

pub(crate) fn ratio(g: &Gearbox, gear: i32) -> f64 {
    match gear {
        0 => 0.0,
        -1 => -g.reverse * g.last,
        n => g.ratios[(n - 1) as usize] * g.last,
    }
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Run {
    pub(crate) gear: i32,
    pub(crate) share: f64,
    pub(crate) speed: f64,
    pub(crate) braked: bool,
    pub(crate) diff: Differential,
    pub(crate) plant: Plant,
}

fn mean(v: &[f64]) -> f64 {
    v.iter().sum::<f64>() / v.len().max(1) as f64
}

fn group(
    driven: &[&Spun],
    (carried, inertia): (f64, f64),
    start: f64,
    dt: f64,
    diff: Differential,
) -> Vec<f64> {
    match diff {
        Differential::Open => {
            let carrier = |c: f64| carried - inertia * (c - start) / dt;
            tyre::split(driven, carrier, start, dt)
        }
        Differential::Locked => {
            let x = tyre::turn(driven, inertia, start, carried, dt);
            vec![x; driven.len()]
        }
    }
}

pub(crate) fn spins(e: &Engine, g: &Gearbox, run: &mut Run, driven: &[&Spun], dt: f64) -> Vec<f64> {
    let diff = match run.plant {
        Plant::OpenHoldsEqual => Differential::Locked,
        _ => run.diff,
    };
    let redline = run.plant != Plant::NoRedline;
    let start = mean(&driven.iter().map(|w| w.spin).collect::<Vec<_>>());
    let (share, braked) = (run.share, run.braked);
    let free = (e.idle + share * (e.redline - e.idle)) / RPM;
    let pushing = if braked { 0.0 } else { share };
    let at = |rad: f64| match rad * RPM {
        rpm if redline && rpm >= e.redline => 0.0,
        rpm => pushing * torque(e, rpm),
    };
    let clutch = pushing * torque(e, free * RPM);
    let ratio = ratio(g, run.gear);
    let idle = e.idle / RPM;
    let slipping = |run: &mut Run| {
        let out = group(driven, (ratio * clutch, 0.0), start, dt, diff);
        let caught = ratio * mean(&out);
        run.speed = if run.gear != 0 && caught >= idle {
            caught
        } else {
            free
        };
        out
    };
    if run.gear == 0 || run.speed < idle {
        return slipping(run);
    }
    let inertia = match run.plant {
        Plant::NoEngineInertia => 0.0,
        _ => e.inertia * ratio * ratio,
    };
    let full = at(run.speed);
    let mut out = group(driven, (ratio * full, inertia), start, dt, diff);
    let top = e.redline / RPM;
    if redline && full > 0.0 && ratio * mean(&out) > top {
        let held = top / ratio;
        let under = |t: f64| {
            let carried = ratio * t - inertia * (held - start) / dt;
            group(driven, (carried, 0.0), start, dt, diff)
        };
        let (mut lo, mut hi) = (0.0, full);
        for _ in 0..60 {
            let mid = 0.5 * (lo + hi);
            if mid <= lo || mid >= hi {
                break;
            }
            if ratio * mean(&under(mid)) > top {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        out = under(lo);
    }
    if ratio * mean(&out) < idle {
        return slipping(run);
    }
    run.speed = ratio * mean(&out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tyre::{Curve, Patch};
    use deep_canvas_physics::doc::Tyre;

    fn pulled_from_rest(last_row: f64, redline: f64) -> f64 {
        let engine = Engine {
            torque: vec![[1000.0, 100.0], [last_row, 100.0]],
            idle: 900.0,
            redline,
            inertia: 0.1,
        };
        let gearbox = Gearbox {
            ratios: vec![3.0],
            reverse: 3.0,
            last: 4.0,
        };
        let tyre = Tyre {
            slip_ratio: 0.1,
            slip_angle: 6.0,
            slide: 0.8,
            inertia: 1.0,
        };
        let wheel = Spun {
            inertia: 1.0,
            spin: 0.0,
            brake: 0.0,
            patch: Some(Patch {
                load: 2452.5,
                peak: 1.0,
                ..Patch::new(&tyre, 0.3, Curve::Falls)
            }),
        };
        let mut run = Run {
            gear: 1,
            share: 1.0,
            speed: 0.0,
            braked: false,
            diff: Differential::Open,
            plant: Plant::None,
        };
        let out = spins(&engine, &gearbox, &mut run, &[&wheel, &wheel], 1.0 / 120.0);
        mean(&out)
    }

    #[test]
    fn full_throttle_from_rest_turns_the_wheels_wherever_the_curve_ends() {
        for redline in [5000.0, 5500.0, 6000.0, 6500.0, 7000.0, 7500.0, 8000.0] {
            for last_row in [4000.0, redline] {
                let spin = pulled_from_rest(last_row, redline);
                assert!(
                    spin > 0.1,
                    "rows to {last_row}, redline {redline}: {spin} rad/s"
                );
            }
        }
    }
}
