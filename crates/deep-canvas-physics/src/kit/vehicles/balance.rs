use serde_json::{json, Value};

use super::super::fixtures::{fixture, material, world, G, HZ};
use super::super::{body_of, reading, Fixture, Measure, Reading, Tolerance};
use super::RADIUS;
use crate::backend::{State, VehicleState};
use deep_canvas::ops;

const MASS: f64 = 200.0;
const BASE: f64 = 1.4;
const HEIGHT: f64 = 0.9;
const ROLL_INERTIA: f64 = 12.0;
const SPRING_HZ: f64 = 3.0;
const HALF_WIDTH: f64 = 0.1;

#[derive(Clone, Debug, PartialEq)]
pub enum BikeMeasure {
    Leans {
        from: usize,
        to: usize,
    },
    Most {
        from: usize,
        to: usize,
    },
    Passes {
        lean: f64,
    },
    Lifts {
        wheel: &'static str,
        from: usize,
        each_second: f64,
    },
}

impl BikeMeasure {
    pub fn what(&self) -> String {
        match self {
            BikeMeasure::Leans { from, to } => {
                format!("mean lean of bike over steps {from} to {to}, deg")
            }
            BikeMeasure::Most { from, to } => {
                format!("largest lean of bike over steps {from} to {to}, deg")
            }
            BikeMeasure::Passes { lean } => format!("time bike's lean passes {lean} deg, s"),
            BikeMeasure::Lifts { wheel, .. } => format!("force that lifts bike#{wheel}, N"),
        }
    }

    pub fn rescale(&mut self, k: &dyn Fn(usize) -> usize) {
        match self {
            BikeMeasure::Leans { from, to } | BikeMeasure::Most { from, to } => {
                (*from, *to) = (k(*from), k(*to));
            }
            BikeMeasure::Lifts { from, .. } => *from = k(*from),
            BikeMeasure::Passes { .. } => {}
        }
    }
}

fn leans(states: &[State]) -> Option<Vec<f64>> {
    let lean = |s| body_of(s, "bike").map(|b| crate::reading::lean(b.rot));
    states.iter().map(lean).collect()
}

fn lifted(vehicles: &[Vec<VehicleState>], wheel: &str, from: usize) -> Option<usize> {
    let touching = |k: usize| {
        let bike = vehicles[k].iter().find(|v| v.id == "bike");
        let wheel = bike.and_then(|v| v.wheels.iter().find(|w| w.name == wheel));
        wheel.is_some_and(|w| w.touching)
    };
    (from + 1..vehicles.len()).find(|&k| touching(k - 1) && !touching(k))
}

pub(in crate::kit) fn balanced(
    m: &BikeMeasure,
    states: &[State],
    vehicles: &[Vec<VehicleState>],
    rate: f64,
) -> Reading {
    let named = json!({"body": "bike"});
    let over = |from: usize, to: usize| leans(states)?.get(from..=to).map(<[f64]>::to_vec);
    match m {
        BikeMeasure::Leans { from, to } => {
            let mean = |l: Vec<f64>| l.iter().sum::<f64>() / l.len() as f64;
            reading(over(*from, *to).map(mean), named)
        }
        BikeMeasure::Most { from, to } => {
            let most = |l: Vec<f64>| l.iter().fold(0.0f64, |a, x| a.max(x.abs()));
            reading(over(*from, *to).map(most), named)
        }
        BikeMeasure::Passes { lean } => {
            let all = leans(states).unwrap_or_default();
            let k = (1..all.len()).find(|&k| all[k].abs() >= *lean);
            let time = k.map(|k| {
                let (a, b) = (all[k - 1].abs(), all[k].abs());
                (k as f64 - 1.0 + (lean - a) / (b - a)) / rate
            });
            reading(time, named)
        }
        BikeMeasure::Lifts {
            wheel,
            from,
            each_second,
        } => {
            let k = lifted(vehicles, wheel, *from);
            let force = k.map(|k| (k - from) as f64 / rate * each_second);
            reading(
                force,
                json!({"body": "bike", "wheel": format!("bike#{wheel}")}),
            )
        }
    }
}

fn bike(speed: f64, lean: f64, balance: Value, rear_brakes: bool) -> Value {
    let sag = G / ops::powi(2.0 * std::f64::consts::PI * SPRING_HZ, 2);
    let rest = HEIGHT - RADIUS + sag;
    let wheel = |z: f64, front: bool| {
        json!({"at": [0, 0, z], "radius": RADIUS, "steers": front, "drives": !front, "brakes": front || rear_brakes,
               "suspension": {"rest": rest, "travel": 0.2, "hz": SPRING_HZ, "damping_ratio": 0.3}})
    };
    let tall = ops::sqrt(3.0 * ROLL_INERTIA / MASS - HALF_WIDTH * HALF_WIDTH);
    let targets = json!(["bike"]);
    let input = |kind: &str| json!({"kind": kind, "targets": targets});
    world(json!({
        "contact_materials": {"m": material(0.8, 0.0)},
        "shapes": {"floor": {"kind": "box", "half": [200, 0.1, 200]}, "frame": {"kind": "box", "half": [HALF_WIDTH, tall, 0.6]}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}},
            "bike": {"kind": "vehicle", "shapes": [{"shape": "frame", "contact_material": "m"}], "mass": MASS, "sleep": false, "anchors": {"seat": [0, 0.2, 0]},
                     "pose": {"pos": [0, HEIGHT, 0], "rot": [0, 0, -lean]}, "velocity": {"linear": [0, 0, speed]},
                     "vehicle": {"wheels": {"front": wheel(BASE / 2.0, true), "rear": wheel(-BASE / 2.0, false)}, "balance": balance}}},
        "inputs": {"steer": input("steer"), "drive": input("drive"), "brake": input("brake"), "poke": input("poke")}}))
}

fn entry(step: u64, kind: &str, data: Value) -> Value {
    json!({"step": step, "kind": kind, "target": "bike", "data": data})
}

fn raised(kind: &str, from: u64, each_second: f64, steps: u64) -> Value {
    let at = |k: u64| each_second * (k - from) as f64 / HZ;
    let entries = (from..steps).map(|k| entry(k, kind, json!({"force": at(k)})));
    entries.collect()
}

fn ridden(
    name: &str,
    w: Value,
    steps: u64,
    m: Measure,
    (answer, within): (f64, Tolerance),
    track: Value,
) -> Fixture {
    super::vehicle(fixture(name, w, steps, m, answer, within), track)
}

fn on_tyres(mut w: Value) -> Value {
    for name in ["front", "rear"] {
        w["bodies"]["bike"]["vehicle"]["wheels"][name]["tyre"] = json!({"inertia": 0.4});
    }
    w
}

fn turning(name: &str, w: Value, m: Measure, answer: (f64, Tolerance)) -> Fixture {
    let track = json!([entry(0, "steer", json!({"angle": 4}))]);
    ridden(name, w, 1800, m, answer, track)
}

fn tipping() -> f64 {
    let about_the_ground = ROLL_INERTIA + MASS * HEIGHT * HEIGHT;
    let rate = ops::sqrt(MASS * G * HEIGHT / about_the_ground);
    ops::acosh(10.0) / rate
}

pub fn all() -> Vec<Fixture> {
    let radius = BASE / ops::tan(ops::rad(4.0));
    let lean = ops::deg(ops::atan(100.0 / (G * radius)));
    let lifts = MASS * G * (BASE / 2.0) / HEIGHT;
    let r = Tolerance::Relative(0.05);
    let force = |wheel, from, each_second| {
        Measure::Bikes(BikeMeasure::Lifts {
            wheel,
            from,
            each_second,
        })
    };
    let most = |from, to| Measure::Bikes(BikeMeasure::Most { from, to });
    let circle = || Measure::Circle {
        body: "bike",
        point: [0.0; 3],
        step: 360,
    };
    let wide = (radius, Tolerance::Relative(0.03));
    let turns = || bike(10.0, 0.0, json!({}), true);
    vec![
        turning("balance_circle", turns(), circle(), wide),
        turning("balance_circle_tyres", on_tyres(turns()), circle(), wide),
        turning(
            "balance_lean",
            turns(),
            Measure::Bikes(BikeMeasure::Leans {
                from: 360,
                to: 1800,
            }),
            (lean, Tolerance::Deg(0.5)),
        ),
        ridden(
            "balance_poke",
            bike(8.0, 0.0, json!({}), true),
            600,
            most(360, 600),
            (0.0, Tolerance::Deg(1.0)),
            json!([entry(
                120,
                "poke",
                json!({"impulse": [40, 0, 0], "address": "bike#seat"})
            )]),
        ),
        ridden(
            "balance_falls",
            bike(0.0, 1.0, json!({"stand": false}), true),
            240,
            Measure::Bikes(BikeMeasure::Passes { lean: 10.0 }),
            (tipping(), r),
            json!([]),
        ),
        ridden(
            "balance_stands",
            bike(0.0, 1.0, json!({}), true),
            1200,
            most(60, 1200),
            (0.0, Tolerance::Deg(0.1)),
            json!([]),
        ),
        ridden(
            "balance_wheelie",
            bike(0.0, 0.0, json!({}), true),
            480,
            force("front", 0, 500.0),
            (lifts, r),
            raised("drive", 0, 500.0, 480),
        ),
        ridden(
            "balance_stoppie",
            bike(15.0, 0.0, json!({}), false),
            360,
            force("rear", 60, 1000.0),
            (lifts, r),
            raised("brake", 60, 1000.0, 360),
        ),
    ]
}
