use serde_json::{json, Value};

use super::fixtures::{dynamic, fixture, floor, material, world, G, HZ};
use super::{body_of, dist, reading, Fixture, Measure, Reading, Tolerance, Trace};
use crate::backend::rotate;
use deep_canvas::ops;

const RADIUS: f64 = 0.25;
const SLOPE: f64 = 30.0;
const ROLL_STEPS: u64 = 240;
const SPIN_STEPS: u64 = 1200;
const ASLEEP_STEPS: u64 = 600;

fn on_slope(id: &str, shape: Value, extra: Value, rot: Option<Value>) -> Value {
    let th = ops::rad(SLOPE);
    let n = [ops::sin(th), ops::cos(th)];
    let mut body = dynamic(id, "m", [RADIUS * n[0], RADIUS * n[1], 0.0], extra);
    if let Some(r) = rot {
        body["pose"]["rot"] = r;
    }
    world(json!({"contact_materials": {"m": material(0.6, 0.0)},
                 "shapes": {"ramp": {"kind": "box", "half": [20, 0.1, 2]}, id: shape},
                 "bodies": {"ramp": {"kind": "static", "shapes": [{"shape": "ramp", "contact_material": "m"}],
                                     "pose": {"pos": [-0.1 * n[0], -0.1 * n[1], 0], "rot": [0, 0, -SLOPE]}},
                            id: body}}))
}

fn rolled(name: &str, body: &'static str, w: Value, k: f64, within: f64) -> Fixture {
    let t = ROLL_STEPS as f64 / HZ;
    let answer = 0.5 * G * ops::sin(ops::rad(SLOPE)) / (1.0 + k) * t * t;
    let m = Measure::Travel {
        body,
        step: ROLL_STEPS as usize,
    };
    fixture(name, w, ROLL_STEPS, m, answer, Tolerance::Relative(within))
}

fn ball() -> Value {
    json!({"kind": "sphere", "radius": RADIUS})
}

fn roll_sphere() -> Fixture {
    let w = on_slope("ball", ball(), json!({}), None);
    rolled("roll_sphere", "ball", w, 2.0 / 5.0, 0.01)
}

fn roll_cylinder() -> Fixture {
    let drum = json!({"kind": "cylinder", "half_height": RADIUS, "radius": RADIUS});
    let w = on_slope("roller", drum, json!({}), Some(json!([90, 0, 0])));
    rolled("roll_cylinder", "roller", w, 0.5, 0.05)
}

fn roll_hoop() -> Fixture {
    let mass = 1000.0 * 4.0 / 3.0 * std::f64::consts::PI * RADIUS * RADIUS * RADIUS;
    let hoop = mass * RADIUS * RADIUS;
    let w = on_slope("ball", ball(), json!({"inertia": [hoop, hoop, hoop]}), None);
    rolled("roll_hoop_inertia", "ball", w, 1.0, 0.01)
}

const MASS: f64 = 60.0;
const HALF: [f64; 3] = [0.5, 1.0, 1.5];
const TUMBLE: [f64; 3] = [90.0, 180.0, 45.0];

fn spun(angular: [f64; 3]) -> Value {
    let spinner = dynamic(
        "spun",
        "m",
        [0.0, 5.0, 0.0],
        json!({"mass": MASS, "gravity_scale": 0, "damping": {"linear": 0, "angular": 0},
               "velocity": {"linear": [0, 0, 0], "angular": angular}}),
    );
    world(json!({"contact_materials": {"m": material(0.5, 0.0)},
                 "shapes": {"spun": {"kind": "box", "half": HALF}},
                 "bodies": {"spun": spinner}}))
}

fn moments() -> [f64; 3] {
    let sq = HALF.map(|h| h * h);
    [0, 1, 2].map(|i| MASS / 3.0 * (sq[(i + 1) % 3] + sq[(i + 2) % 3]))
}

fn spin_long_axis() -> Fixture {
    let m = Measure::Spinning { body: "spun" };
    let w = spun([0.0, 0.0, 180.0]);
    fixture(
        "spin_long_axis",
        w,
        SPIN_STEPS,
        m,
        180.0,
        Tolerance::Relative(0.001),
    )
}

fn spin_tumble(name: &str, turn: bool) -> Fixture {
    let inertia = moments();
    let m = Measure::Momentum {
        body: "spun",
        inertia,
        turn,
    };
    let start = [0, 1, 2].map(|i| inertia[i] * ops::rad(TUMBLE[i]));
    let (answer, tolerance) = if turn {
        (0.0, Tolerance::Deg(1.0))
    } else {
        (dist(start, [0.0; 3]), Tolerance::Relative(0.005))
    };
    fixture(name, spun(TUMBLE), SPIN_STEPS, m, answer, tolerance)
}

fn sensor_rest() -> Fixture {
    let crate_ = dynamic("crate", "m", [0.0, 0.7, 0.0], json!({"sleep": true}));
    let plate = json!({"kind": "static", "shapes": [{"shape": "zone", "contact_material": "m", "sensor": true}],
                      "pose": {"pos": [0, 1, 0]}});
    let w = world(json!({"contact_materials": {"m": material(0.5, 0.0)},
                         "shapes": {"crate": {"kind": "box", "half": [0.5, 0.5, 0.5]},
                                    "floor": {"kind": "box", "half": [10, 0.1, 10]},
                                    "zone": {"kind": "box", "half": [1.5, 1.5, 1.5]}},
                         "bodies": {"floor": floor("m"), "plate": plate, "crate": crate_}}));
    let m = Measure::Kept {
        mover: "crate",
        sensor: "plate",
        asleep: ASLEEP_STEPS as usize,
    };
    let steps = 2 * HZ as u64 + ASLEEP_STEPS;
    fixture("sensor_rest", w, steps, m, 0.0, Tolerance::Steps(0.0))
}

pub fn all() -> Vec<Fixture> {
    vec![
        roll_sphere(),
        roll_cylinder(),
        roll_hoop(),
        spin_long_axis(),
        spin_tumble("spin_tumble_size", false),
        spin_tumble("spin_tumble_turn", true),
        sensor_rest(),
    ]
}

pub(super) fn spinning(t: &Trace, body: &str, answer: f64) -> Reading {
    let rates = t.states.iter().enumerate().skip(1).filter_map(|(k, s)| {
        let w = body_of(s, body)?.angular;
        Some((k, dist(w, [0.0; 3])))
    });
    let worst = farthest(rates, answer);
    reading(
        worst.map(|w| w.1),
        json!({"body": body, "step": worst.map(|w| w.0)}),
    )
}

fn farthest(values: impl Iterator<Item = (usize, f64)>, answer: f64) -> Option<(usize, f64)> {
    let off = |x: &(usize, f64)| (x.1 - answer).abs();
    values.reduce(|a, b| if off(&b) > off(&a) { b } else { a })
}

fn momentum(rot: [f64; 4], angular: [f64; 3], inertia: [f64; 3]) -> [f64; 3] {
    let n = ops::sqrt(rot.iter().map(|x| x * x).sum());
    let rot = rot.map(|x| x / n);
    let back = [-rot[0], -rot[1], -rot[2], rot[3]];
    let own = rotate(back, angular);
    rotate(rot, [0, 1, 2].map(|i| inertia[i] * own[i]))
}

fn angle(a: [f64; 3], b: [f64; 3]) -> f64 {
    let dot: f64 = (0..3).map(|i| a[i] * b[i]).sum();
    let cross = [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ];
    ops::deg(ops::atan2(dist(cross, [0.0; 3]), dot))
}

pub(super) fn conserved(
    t: &Trace,
    body: &str,
    inertia: [f64; 3],
    turn: bool,
    answer: f64,
) -> Reading {
    let held: Vec<[f64; 3]> = t
        .states
        .iter()
        .filter_map(|s| {
            let b = body_of(s, body)?;
            Some(momentum(b.rot, b.angular.map(ops::rad), inertia))
        })
        .collect();
    let Some(&first) = held.first() else {
        return reading(None, json!({"body": body}));
    };
    let read = |l: &[f64; 3]| {
        if turn {
            angle(first, *l)
        } else {
            dist(*l, [0.0; 3])
        }
    };
    let worst = farthest(held.iter().map(read).enumerate().skip(1), answer);
    reading(
        worst.map(|w| w.1),
        json!({"body": body, "step": worst.map(|w| w.0)}),
    )
}

pub(super) fn kept(t: &Trace, mover: &str, sensor: &str, asleep: usize) -> Reading {
    let of = |kind: &str| -> Vec<usize> {
        t.rows
            .iter()
            .filter(|r| super::kind_is(r, kind) && super::between(r, mover, sensor))
            .map(|r| r.step as usize)
            .collect()
    };
    let (ins, outs) = (of("sensor_enter"), of("sensor_exit"));
    let rest = t
        .rows
        .iter()
        .find(|r| super::kind_is(r, "rest") && r.raw.a == mover)
        .map(|r| r.step as usize);
    let mut r = reading(
        Some(outs.len() as f64),
        json!({"body": mover, "sensor": sensor, "rest": rest, "step": outs.first()}),
    );
    let last = t.states.len() - 1;
    let broke = match rest {
        _ if ins.len() != 1 => Some(format!(
            "{mover} entered {sensor} at steps {ins:?}, where one sensor_enter is due"
        )),
        None => Some(format!("{mover} wrote no rest")),
        Some(k) if k + asleep > last => Some(format!(
            "{mover} wrote rest at step {k}, leaving under {asleep} steps asleep before step {last}"
        )),
        Some(k) if ins[0] > k => Some(format!(
            "{mover} entered {sensor} at step {}, after its rest at step {k}",
            ins[0]
        )),
        _ => outs.first().map(|s| {
            format!("{mover} wrote sensor_exit from {sensor} at step {s}, while it sleeps inside")
        }),
    };
    r.broke = broke;
    r
}
