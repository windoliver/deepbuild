use std::f64::consts::PI;

use deep_canvas::camera::{cross, dot};
use deep_canvas::ops;

use crate::backend::rotate;
use crate::doc::Wing;
use crate::wind::{Seen, V3};

pub const FALL_DEG: f64 = 10.0;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Planted {
    #[default]
    None,
    KeepsRising,
    DragWithoutLift,
    IgnoresDeflect,
    IgnoresBodyVelocity,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Push {
    pub force: V3,
    pub torque: V3,
    pub lift: f64,
    pub drag: f64,
    pub alpha: f64,
}

impl Push {
    pub fn scaled(self, by: f64) -> Push {
        Push {
            force: self.force.map(|x| x * by),
            torque: self.torque.map(|x| x * by),
            lift: self.lift * by,
            drag: self.drag * by,
            alpha: self.alpha,
        }
    }
}

pub fn point(w: &Wing, seen: &Seen) -> V3 {
    let r = rotate(seen.rot, w.at);
    [0, 1, 2].map(|k| seen.pos[k] + r[k])
}

fn lift_coefficient(w: &Wing, alpha: f64, planted: Planted) -> f64 {
    let (stall, size) = (ops::rad(w.stall), alpha.abs());
    if size <= stall || planted == Planted::KeepsRising {
        return w.lift_slope * alpha;
    }
    let past = ((size - stall) / ops::rad(FALL_DEG)).min(1.0);
    let peak = w.lift_slope * stall;
    alpha.signum() * peak * (1.0 - (1.0 - w.after_stall) * past)
}

pub fn push(w: &Wing, air: V3, seen: &Seen, planted: Planted) -> Push {
    let arm = {
        let p = point(w, seen);
        [0, 1, 2].map(|k| p[k] - seen.com[k])
    };
    let spin = cross(seen.angular, arm);
    let own = match planted {
        Planted::IgnoresBodyVelocity => [0.0; 3],
        _ => [0, 1, 2].map(|k| seen.linear[k] + spin[k]),
    };
    let (span, chord) = (rotate(seen.rot, w.span), rotate(seen.rot, w.chord));
    let past = [0, 1, 2].map(|k| air[k] - own[k]);
    let along = dot(past, span);
    let across = [0, 1, 2].map(|k| past[k] - along * span[k]);
    let speed = ops::sqrt(dot(across, across));
    let deflect = match planted {
        Planted::IgnoresDeflect => 0.0,
        _ => w.deflect,
    };
    if speed == 0.0 {
        return Push {
            alpha: deflect,
            ..Push::default()
        };
    }
    let up = cross(chord, span);
    let alpha = ops::atan2(dot(across, up), -dot(across, chord)) + ops::rad(deflect);
    let c_lift = lift_coefficient(w, alpha, planted);
    let induced = match planted {
        Planted::DragWithoutLift => 0.0,
        _ => c_lift * c_lift / (PI * w.aspect * w.efficiency),
    };
    let hold = 0.5 * w.air_density * speed * speed * w.area;
    let (lift, drag) = (hold * c_lift, hold * (w.drag_zero + induced));
    let flow = across.map(|x| x / speed);
    let rise = cross(span, flow);
    let force = [0, 1, 2].map(|k| lift * rise[k] + drag * flow[k]);
    Push {
        force,
        torque: cross(arm, force),
        lift,
        drag,
        alpha: ops::deg(alpha),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wing(over: impl Fn(&mut Wing)) -> Wing {
        let mut w = Wing {
            at: [0.0; 3],
            chord: [0.0, 0.0, 1.0],
            span: [1.0, 0.0, 0.0],
            area: 2.0,
            lift_slope: 5.0,
            stall: 15.0,
            after_stall: 0.6,
            drag_zero: 0.02,
            aspect: 8.0,
            efficiency: 0.8,
            deflect: 0.0,
            deflect_by: None,
            deflect_max: 25.0,
            air: None,
            air_density: 1.225,
        };
        over(&mut w);
        w
    }

    fn pitched(nose_up: f64) -> Seen {
        let half = ops::rad(-nose_up / 2.0);
        Seen {
            pos: [0.0; 3],
            rot: [ops::sin(half), 0.0, 0.0, ops::cos(half)],
            com: [0.0; 3],
            linear: [0.0; 3],
            angular: [0.0; 3],
        }
    }

    const HEADWIND: V3 = [0.0, 0.0, -20.0];

    #[test]
    fn lift_rises_to_the_stall_then_falls_to_its_share_and_holds() {
        let at = |deg: f64| push(&wing(|_| ()), HEADWIND, &pitched(deg), Planted::None);
        for (deg, up) in [(5.0, 213.8), (15.0, 641.4), (20.0, 513.1), (40.0, 384.8)] {
            let p = at(deg);
            assert!((p.force[1] - up).abs() < 0.1, "{deg}: {p:?}");
            assert!((p.alpha - deg).abs() < 1e-9, "{deg}: {p:?}");
            assert!(p.force[2] < 0.0, "drag runs with the air: {p:?}");
            let down = at(-deg);
            assert!((down.force[1] + p.force[1]).abs() < 1e-9, "{down:?}");
        }
    }

    #[test]
    fn a_deflected_tail_turns_the_body_the_way_a_nose_up_wing_there_would() {
        let w = wing(|w| (w.at, w.area, w.deflect) = ([0.0, 0.0, -4.0], 1.0, 10.0));
        let p = push(&w, HEADWIND, &pitched(0.0), Planted::None);
        assert!((p.torque[0] - 4.0 * p.lift).abs() < 1e-9, "{p:?}");
        assert!(p.torque[0] > 0.0 && (p.alpha - 10.0).abs() < 1e-9, "{p:?}");
    }

    #[test]
    fn air_along_the_span_pushes_nothing_and_a_moving_body_makes_its_own() {
        let still = push(
            &wing(|_| ()),
            [30.0, 0.0, 0.0],
            &pitched(5.0),
            Planted::None,
        );
        assert_eq!((still.force, still.lift, still.drag), ([0.0; 3], 0.0, 0.0));
        let mut flown = pitched(5.0);
        flown.linear = HEADWIND.map(|x| -x);
        let w = wing(|_| ());
        let (own, blown) = (
            push(&w, [0.0; 3], &flown, Planted::None),
            push(&w, HEADWIND, &pitched(5.0), Planted::None),
        );
        assert_eq!(own, blown);
    }
}
