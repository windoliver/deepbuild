use std::f64::consts::FRAC_1_SQRT_2;

use serde_json::{json, Value};

use super::fixtures::{articulated, dynamic, fixture, material, world};
use super::{Fixture, Measure, Tolerance};
use deep_canvas::ops;

const TURNED: [f64; 4] = [-FRAC_1_SQRT_2, 0.0, 0.0, FRAC_1_SQRT_2];

fn held(name: &str, w: Value, body: &'static str) -> Fixture {
    fixture(
        name,
        w,
        240,
        Measure::Turn { body },
        0.0,
        Tolerance::Deg(0.1),
    )
}

fn bar(pos: [f64; 3], rot: [f64; 4], joint: Value) -> Value {
    let mut pin = json!({"kind": "hinge", "a": "world", "b": "bar",
                         "frame_a": {"anchor": [0, 2, 0], "axis": [0, 1, 0]},
                         "frame_b": {"anchor": [-0.5, 0, 0], "axis": [0, 0, 1]}});
    for (k, v) in joint.as_object().into_iter().flatten() {
        pin[k] = v.clone();
    }
    world(json!({"contact_materials": {"m": material(0.0, 0.0)},
        "shapes": {"bar": {"kind": "box", "half": [0.5, 0.05, 0.05]}},
        "bodies": {"bar": dynamic("bar", "m", pos, json!({"pose": {"pos": pos, "rot": rot}}))},
        "joints": {"pin": pin}}))
}

fn hinge() -> Fixture {
    held(
        "frames/hinge",
        bar([0.5, 2.0, 0.0], TURNED, json!({})),
        "bar",
    )
}

fn compound() -> Fixture {
    let (c, s) = (ops::sqrt(6.0) / 4.0, ops::sqrt(2.0) / 4.0);
    let pos = [0.25, 2.0 - ops::sqrt(3.0) / 4.0, 0.0];
    let limits = json!({"articulated": true, "limits": {"min": -30, "max": 30}});
    let mut f = held(
        "articulated/frames/hinge",
        bar(pos, [-c, s, -s, c], limits),
        "bar",
    );
    f.caps.push("articulations");
    f
}

fn rail() -> Value {
    let car = dynamic(
        "car",
        "m",
        [0.0, 2.0, 0.0],
        json!({"pose": {"pos": [0.0, 2.0, 0.0], "rot": TURNED}}),
    );
    world(json!({"contact_materials": {"m": material(0.0, 0.0)},
        "shapes": {"car": {"kind": "box", "half": [0.1, 0.1, 0.1]}},
        "bodies": {"car": car},
        "joints": {"rail": {"kind": "slider", "a": "world", "b": "car",
                            "frame_a": {"anchor": [0, 2, 0], "axis": [0, -1, 0]},
                            "frame_b": {"anchor": [0, 0, 0], "axis": [0, 0, -1]},
                            "limits": {"min": 0, "max": 0.5}}}}))
}

fn slider() -> Fixture {
    held("frames/slider", rail(), "car")
}

fn falls() -> Fixture {
    let down = Measure::Along {
        body: "car",
        along: [0.0, -1.0, 0.0],
        step: 240,
    };
    articulated(fixture(
        "frames/slider",
        rail(),
        240,
        down,
        0.5,
        Tolerance::M(0.005),
    ))
}

fn robot() -> Fixture {
    let w = world(json!({
        "capacity": {"bodies": 2, "contacts": 8, "joints": 1, "particles": 0, "shapes": 2},
        "shapes": {"arm": {"half": [0.025, 0.025, 0.23], "kind": "box"}, "base": {"half": [0.1, 0.1, 0.1], "kind": "box"}},
        "bodies": {
            "arm": {"centre_of_mass": [0, 0, -0.25], "inertia": [0.018, 0.018, 0.0004], "kind": "dynamic", "mass": 1,
                    "pose": {"pos": [0.15, 0, 0], "rot": [-0.7071080798594735, 0, 0, 0.7071054825112363]},
                    "shapes": [{"offset": {"pos": [0, 0, -0.25]}, "shape": "arm"}], "sleep": false},
            "base": {"kind": "static", "pose": {"pos": [0, 0, 0], "rot": [0, 0, 0, 1]},
                     "shapes": [{"offset": {"pos": [0, 0, 0]}, "shape": "base"}]}},
        "joints": {"shoulder": {"a": "base", "articulated": true, "b": "arm",
                                "frame_a": {"anchor": [0.15, 0, 0], "axis": [0, -0.000003673205103346574, -0.9999999999932537]},
                                "frame_b": {"anchor": [0, 0, 0], "axis": [0, 1, 0]}, "kind": "hinge",
                                "limits": {"max": 30.0000701530499, "min": -30.0000701530499},
                                "motor": {"max_torque": 87, "mode": "velocity", "target": 0}}}}));
    articulated(held("frames/robot", w, "arm"))
}

pub fn all() -> Vec<Fixture> {
    vec![hinge(), slider(), compound(), falls(), robot()]
}
