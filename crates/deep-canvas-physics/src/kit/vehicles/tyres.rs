use serde_json::{json, Value};

use super::super::fixtures::{fixture, material, world, G};
use super::super::{reading, Fixture, Measure, Reading, Tolerance};
use super::{body, entry, vehicle, RADIUS, REST};
use crate::backend::{rotate, BodyState, State, VehicleState};
use deep_canvas::ops;

const TORQUE: f64 = 100.0;
const REDLINE: f64 = 6000.0;
const ENGINE_INERTIA: f64 = 0.1;
const RATIOS: [f64; 2] = [3.0, 2.0];
const FINAL: f64 = 4.0;
const MASS: f64 = 1000.0;
const WHEELS_AS_MASS: f64 = 4.0 / (RADIUS * RADIUS);
const SLIDE: f64 = 0.8;
const SLIP_ANGLE: f64 = 6.0;

#[derive(Clone, Debug, PartialEq)]
pub enum TyreMeasure {
    RearSlip {
        from: usize,
        to: usize,
    },
    Turned {
        to: usize,
    },
    Straight {
        to: usize,
    },
    Climb {
        low: f64,
        high: f64,
    },
    Spins {
        outer: &'static str,
        inner: &'static str,
        from: usize,
        to: usize,
    },
}

impl TyreMeasure {
    pub fn what(&self) -> String {
        match self {
            TyreMeasure::RearSlip { from, to } => {
                format!("mean slip angle at the middle of car's rear axle over steps {from} to {to}, deg")
            }
            TyreMeasure::Turned { to } => {
                format!("largest angle car's heading turns from its velocity by step {to}, deg")
            }
            TyreMeasure::Straight { .. } => {
                "largest angle between car's heading and its velocity until it stops, deg".into()
            }
            TyreMeasure::Climb { low, high } => {
                format!("time car takes from {low} to {high} m/s along its heading, s")
            }
            TyreMeasure::Spins { outer, inner, .. } => {
                format!("mean spin of car#{outer} over car#{inner}'s")
            }
        }
    }

    pub fn rescale(&mut self, k: &dyn Fn(usize) -> usize) {
        match self {
            TyreMeasure::RearSlip { from, to } | TyreMeasure::Spins { from, to, .. } => {
                (*from, *to) = (k(*from), k(*to));
            }
            TyreMeasure::Turned { to } | TyreMeasure::Straight { to } => *to = k(*to),
            TyreMeasure::Climb { .. } => {}
        }
    }
}

fn car_at(states: &[State], k: usize) -> Option<&BodyState> {
    body(states.get(k)?, "car")
}

fn along(b: &BodyState) -> f64 {
    let heading = rotate(b.rot, [0.0, 0.0, 1.0]);
    (0..3).map(|i| b.linear[i] * heading[i]).sum()
}

fn off_heading(b: &BodyState) -> Option<f64> {
    let heading = rotate(b.rot, [0.0, 0.0, 1.0]);
    let (vx, vz) = (b.linear[0], b.linear[2]);
    let speed = ops::sqrt(vx * vx + vz * vz);
    (speed > 0.5).then(|| {
        let cos = (heading[0] * vx + heading[2] * vz) / speed;
        let sin = (heading[2] * vx - heading[0] * vz) / speed;
        ops::deg(ops::atan2(sin, cos)).abs()
    })
}

fn rear_slip(b: &BodyState) -> f64 {
    let w = b.angular.map(ops::rad);
    let r = rotate(b.rot, [0.0, -0.5, -super::BASE / 2.0]);
    let spun = [
        w[1] * r[2] - w[2] * r[1],
        w[2] * r[0] - w[0] * r[2],
        w[0] * r[1] - w[1] * r[0],
    ];
    let v: Vec<f64> = (0..3).map(|i| b.linear[i] + spun[i]).collect();
    let (heading, axle) = (
        rotate(b.rot, [0.0, 0.0, 1.0]),
        rotate(b.rot, [1.0, 0.0, 0.0]),
    );
    let on = |d: [f64; 3]| (0..3).map(|i| v[i] * d[i]).sum::<f64>();
    ops::deg(ops::atan2(on(axle).abs(), on(heading).abs()))
}

fn crossing(states: &[State], level: f64, rate: f64) -> Option<f64> {
    let speeds: Vec<f64> = states
        .iter()
        .map(|s| body(s, "car").map_or(0.0, along))
        .collect();
    let k = (1..speeds.len()).find(|&k| speeds[k - 1] < level && speeds[k] >= level)?;
    let share = (level - speeds[k - 1]) / (speeds[k] - speeds[k - 1]);
    Some((k as f64 - 1.0 + share) / rate)
}

fn mean_spin(vehicles: &[Vec<VehicleState>], wheel: &str, from: usize, to: usize) -> Option<f64> {
    let rates: Option<Vec<f64>> = (from..=to)
        .map(|k| {
            let v = vehicles.get(k)?.iter().find(|v| v.id == "car")?;
            Some(v.wheels.iter().find(|w| w.name == wheel)?.spin_rate)
        })
        .collect();
    let rates = rates?;
    Some(rates.iter().sum::<f64>() / rates.len().max(1) as f64)
}

pub(in crate::kit) fn measured(
    m: &TyreMeasure,
    states: &[State],
    vehicles: &[Vec<VehicleState>],
    rate: f64,
) -> Reading {
    let named = json!({"body": "car"});
    match m {
        TyreMeasure::RearSlip { from, to } => {
            let slips: Option<Vec<f64>> = (*from..=*to)
                .map(|k| car_at(states, k).map(rear_slip))
                .collect();
            let slips = slips.filter(|s| !s.is_empty());
            let value = slips.map(|s| s.iter().sum::<f64>() / s.len() as f64);
            reading(value, json!({"wheels": ["car#rl", "car#rr"]}))
        }
        TyreMeasure::Turned { to } => {
            let most = (1..=*to).filter_map(|k| car_at(states, k).and_then(off_heading));
            let most = most.fold(0.0f64, f64::max);
            reading(Some(most), named)
        }
        TyreMeasure::Straight { to } => {
            let angles = (1..=*to).map_while(|k| car_at(states, k).and_then(off_heading));
            reading(Some(angles.fold(0.0f64, f64::max)), named)
        }
        TyreMeasure::Climb { low, high } => {
            let value = crossing(states, *high, rate)
                .zip(crossing(states, *low, rate))
                .map(|(b, a)| b - a);
            reading(value, named)
        }
        TyreMeasure::Spins {
            outer,
            inner,
            from,
            to,
        } => {
            let value = mean_spin(vehicles, outer, *from, *to)
                .zip(mean_spin(vehicles, inner, *from, *to))
                .map(|(a, b)| a / b);
            reading(
                value,
                json!({"wheels": [format!("car#{outer}"), format!("car#{inner}")]}),
            )
        }
    }
}

fn tyred(friction: f64, linear: [f64; 3], differential: Option<&str>) -> Value {
    let sag = G / ops::powi(4.0 * std::f64::consts::PI, 2);
    let y = REST + RADIUS - sag - 0.5;
    let wheel = |x: f64, z: f64, front: bool| {
        json!({"at": [x, y, z], "radius": RADIUS, "suspension": {"rest": REST, "travel": 0.2, "hz": 2, "damping_ratio": 0.3},
               "steers": front, "drives": !front, "handbrake": !front, "tyre": {"slide": SLIDE},
               "contact_material": "tyre"})
    };
    let (x, z) = (super::TRACK / 2.0, super::BASE / 2.0);
    let mut car = json!({"wheels": {"fl": wheel(x, z, true), "fr": wheel(-x, z, true),
                                    "rl": wheel(x, -z, false), "rr": wheel(-x, -z, false)}});
    let targets = json!(["car"]);
    let mut inputs = json!({"brake": {"kind": "brake", "targets": targets}, "steer": {"kind": "steer", "targets": targets},
                            "handbrake": {"kind": "handbrake", "targets": targets}});
    match differential {
        Some(d) => {
            car["engine"] = json!({"torque": [[1000, TORQUE], [REDLINE, TORQUE]], "redline": REDLINE, "inertia": ENGINE_INERTIA});
            car["gearbox"] = json!({"ratios": RATIOS, "reverse": 3, "final": FINAL});
            car["differential"] = json!(d);
            inputs["throttle"] = json!({"kind": "throttle", "targets": targets});
            inputs["shift"] = json!({"kind": "shift", "targets": targets});
        }
        None => inputs["drive"] = json!({"kind": "drive", "targets": targets}),
    }
    world(json!({
        "contact_materials": {"tyre": material(0.5, 0.0), "road": material(0.5, 0.0), "shell": material(0.3, 0.0)},
        "contact_pairs": [{"between": ["tyre", "road"], "friction": friction}],
        "shapes": {"floor": {"kind": "box", "half": [400, 0.1, 400]}, "chassis": {"kind": "box", "half": [0.9, 0.25, 2.0]}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "road"}], "pose": {"pos": [0, -0.1, 0]}},
            "car": {"kind": "vehicle", "shapes": [{"shape": "chassis", "contact_material": "shell"}], "mass": MASS, "sleep": false,
                    "pose": {"pos": [0, 0.5, 0]}, "velocity": {"linear": linear}, "vehicle": car}},
        "inputs": inputs}))
}

fn tyre(
    name: &str,
    w: Value,
    steps: u64,
    m: Measure,
    (answer, within): (f64, Tolerance),
    track: Value,
) -> Fixture {
    vehicle(fixture(name, w, steps, m, answer, within), track)
}

fn stopped(name: &str, friction: f64, speed: f64, brake: f64) -> Fixture {
    let w = tyred(friction, [0.0, 0.0, speed], None);
    let answer = if brake > MASS * SLIDE * friction * G {
        speed * speed / (2.0 * SLIDE * friction * G)
    } else {
        (MASS + WHEELS_AS_MASS) * speed * speed / (2.0 * brake)
    };
    let m = Measure::Stop {
        body: "car",
        step: 0,
    };
    let track = json!([entry(0, "brake", json!({"force": brake}))]);
    tyre(name, w, 1800, m, (answer, Tolerance::Relative(0.03)), track)
}

fn sideways() -> Fixture {
    let w = tyred(1.0, [10.0, 0.0, 0.0], None);
    let m = Measure::Stop {
        body: "car",
        step: 0,
    };
    let answer = 100.0 / (2.0 * SLIDE * G);
    tyre(
        "tyre_sideways_slide",
        w,
        240,
        m,
        (answer, Tolerance::Relative(0.03)),
        json!([]),
    )
}

fn circle() -> Fixture {
    let w = tyred(1.0, [0.0, 0.0, 10.0], None);
    let m = Measure::Tyres(TyreMeasure::RearSlip { from: 120, to: 360 });
    let answer = SLIP_ANGLE * 100.0 / (30.0 * G);
    let track = json!([
        entry(0, "steer", json!({"angle": 4.76})),
        entry(0, "drive", json!({"stall": 3000, "free_speed": 10}))
    ]);
    tyre(
        "tyre_circle_slip_angle",
        w,
        360,
        m,
        (answer, Tolerance::Relative(0.05)),
        track,
    )
}

fn turned(name: &str, kind: &str, m: TyreMeasure, answer: (f64, Tolerance)) -> Fixture {
    let w = tyred(1.0, [0.0, 0.0, 20.0], None);
    let track = json!([
        entry(0, "steer", json!({"angle": 5})),
        entry(0, kind, json!({"force": 20000}))
    ]);
    tyre(name, w, 480, Measure::Tyres(m), answer, track)
}

fn engine(name: &str, gear: u32, steps: u64, m: Measure, answer: (f64, Tolerance)) -> Fixture {
    let w = tyred(1.0, [0.0, 0.0, 4.0], Some("open"));
    let track = json!([
        entry(0, "shift", json!({"to": gear})),
        entry(0, "throttle", json!({"share": 1}))
    ]);
    tyre(name, w, steps, m, answer, track)
}

fn top(gear: usize) -> f64 {
    REDLINE * std::f64::consts::PI / 30.0 * RADIUS / (RATIOS[gear - 1] * FINAL)
}

fn run() -> f64 {
    let g = RATIOS[0] * FINAL;
    let inertia = MASS + ENGINE_INERTIA * ops::powi(g / RADIUS, 2) + WHEELS_AS_MASS;
    5.0 * inertia / (TORQUE * g / RADIUS)
}

fn differential(name: &str, d: &str, answer: f64) -> Fixture {
    let w = tyred(1.0, [0.0, 0.0, 5.0], Some(d));
    let m = TyreMeasure::Spins {
        outer: "rr",
        inner: "rl",
        from: 360,
        to: 720,
    };
    let track = json!([
        entry(0, "shift", json!({"to": 1})),
        entry(0, "throttle", json!({"share": 0.05})),
        entry(0, "steer", json!({"angle": 14.04}))
    ]);
    tyre(
        name,
        w,
        720,
        Measure::Tyres(m),
        (answer, Tolerance::Relative(0.005)),
        track,
    )
}

pub fn all() -> Vec<Fixture> {
    let half = super::TRACK / 2.0;
    let r = Tolerance::Relative(0.01);
    vec![
        stopped("tyre_lockup", 1.0, 20.0, 20000.0),
        stopped("tyre_brake_under_limit", 1.0, 20.0, 4000.0),
        sideways(),
        circle(),
        Fixture {
            past: true,
            ..turned(
                "tyre_handbrake_turn",
                "handbrake",
                TyreMeasure::Turned { to: 240 },
                (90.0, Tolerance::Deg(0.0)),
            )
        },
        turned(
            "tyre_four_wheel_lock",
            "brake",
            TyreMeasure::Straight { to: 480 },
            (0.0, Tolerance::Deg(2.0)),
        ),
        stopped("tyre_ice_lockup", 0.1, 10.0, 20000.0),
        engine(
            "engine_run",
            1,
            360,
            Measure::Tyres(TyreMeasure::Climb {
                low: 5.0,
                high: 10.0,
            }),
            (run(), Tolerance::Relative(0.03)),
        ),
        engine(
            "engine_redline_gear_1",
            1,
            720,
            Measure::Speed {
                body: "car",
                step: 720,
            },
            (top(1), r),
        ),
        engine(
            "engine_redline_gear_2",
            2,
            1440,
            Measure::Speed {
                body: "car",
                step: 1440,
            },
            (top(2), r),
        ),
        differential("differential_open", "open", (10.0 + half) / (10.0 - half)),
        differential("differential_locked", "locked", 1.0),
    ]
}
