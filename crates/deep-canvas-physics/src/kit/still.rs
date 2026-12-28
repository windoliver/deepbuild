use deep_canvas::ops;
use serde_json::{json, Value};

use super::fixtures::{dynamic, fixture, material, world, G, HZ};
use super::{Fixture, Measure, Tolerance};

const KINETIC: f64 = 0.4;
const STATIC: f64 = 0.6;
const LAUNCH: u64 = 120;
const NUDGE: f64 = 0.5;

fn slope(deg: f64) -> Value {
    let th = ops::rad(deg);
    let n = [ops::sin(th), ops::cos(th)];
    let mut m = material(KINETIC, 0.0);
    m["friction_static"] = json!(STATIC);
    let pose =
        json!({"pose": {"pos": [0.25 * n[0], 0.25 * n[1], 0.0], "rot": [0, 0, -deg]}, "mass": 1});
    world(
        json!({"combine": {"friction": "geometric", "restitution": "max"},
                 "contact_materials": {"m": m},
                 "shapes": {"block": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "ramp": {"kind": "box", "half": [15, 0.1, 2]}},
                 "bodies": {"ramp": {"kind": "static", "shapes": [{"shape": "ramp", "contact_material": "m"}],
                                     "pose": {"pos": [-0.1 * n[0], -0.1 * n[1], 0], "rot": [0, 0, -deg]}},
                            "block": dynamic("block", "m", [0.25 * n[0], 0.25 * n[1], 0.0], pose)},
                 "inputs": {"nudge": {"kind": "launch", "targets": ["block"]}}}),
    )
}

fn sliding(deg: f64) -> f64 {
    let th = ops::rad(deg);
    G * (ops::sin(th) - KINETIC * ops::cos(th))
}

fn travel(s: f64) -> Measure {
    Measure::Travel {
        body: "block",
        step: (s * HZ) as usize,
    }
}

fn rest() -> Fixture {
    let steps = (5.0 * HZ) as u64;
    fixture(
        "friction_static_rest",
        slope(30.0),
        steps,
        travel(5.0),
        0.0,
        Tolerance::M(0.001),
    )
}

fn launched() -> Fixture {
    let th = ops::rad(30.0);
    let down = [NUDGE * ops::cos(th), -NUDGE * ops::sin(th), 0.0];
    let t = 2.0;
    let answer = NUDGE * t + 0.5 * sliding(30.0) * t * t;
    let mut f = fixture(
        "friction_static_launch",
        slope(30.0),
        LAUNCH + (t * HZ) as u64,
        travel(1.0 + t),
        answer,
        Tolerance::Relative(0.01),
    );
    f.track =
        json!([{"step": LAUNCH, "kind": "launch", "target": "block", "data": {"linear": down}}]);
    f
}

fn slopes() -> [Fixture; 2] {
    let steps = (3.0 * HZ) as u64;
    let hold = fixture(
        "friction_static_slope_30",
        slope(30.0),
        steps,
        travel(3.0),
        0.0,
        Tolerance::M(0.001),
    );
    let slide = fixture(
        "friction_static_slope_33",
        slope(33.0),
        steps,
        travel(3.0),
        0.5 * sliding(33.0) * 9.0,
        Tolerance::Relative(0.02),
    );
    [hold, slide]
}

pub fn all() -> Vec<Fixture> {
    let [hold, slide] = slopes();
    vec![
        rest(),
        launched(),
        hold,
        slide,
        super::small::stack_beside_still(),
    ]
}
