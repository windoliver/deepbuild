use std::f64::consts::PI;

use serde_json::{json, Value};

use super::fixtures::{dynamic, fixture, floor, material, world, G, HZ};
use super::{Fixture, Measure, Tolerance};
use deep_canvas::ops;

const AIR_DENSITY: f64 = 1.225;
const AIRSPEED: f64 = 20.0;
const LIFT_SLOPE: f64 = 5.0;
const EFFICIENCY: f64 = 0.8;
const DRAG_ZERO: f64 = 0.02;

fn hold(speed: f64, area: f64) -> f64 {
    0.5 * AIR_DENSITY * speed * speed * area
}

fn nose_up(deg: f64) -> [f64; 3] {
    let a = ops::rad(deg);
    [0.0, ops::sin(a), ops::cos(a)]
}

fn drag_coefficient(lift: f64, aspect: f64) -> f64 {
    DRAG_ZERO + lift * lift / (PI * aspect * EFFICIENCY)
}

fn headwind() -> Value {
    json!({"kind": {"wind": {"velocity": [0, 0, -AIRSPEED], "coupling": {"kind": "aero_triangles", "coefficient": 1}}}, "applies_to": []})
}

fn held_down(name: &str, deg: f64, lift_coefficient: f64) -> Fixture {
    let (mass, area) = (100.0, 2.0);
    let wing = json!({"wing": {"at": [0, 0, 0], "chord": nose_up(deg), "area": area, "aspect": 8, "air": "breeze"}});
    let w = world(json!({
        "contact_materials": {"m": material(0.5, 0.0)},
        "shapes": {"floor": {"kind": "box", "half": [50, 0.1, 50]}, "craft": {"kind": "box", "half": [1, 0.1, 1]}},
        "bodies": {"floor": floor("m"), "craft": dynamic("craft", "m", [0.0, 0.1, 0.0], json!({"mass": mass}))},
        "forces": {"breeze": headwind(), "wing": {"kind": wing, "applies_to": ["craft"]}},
        "outputs": {"held": {"from": "craft", "read": "contact_force", "with": "floor"}},
    }));
    let q = hold(AIRSPEED, area);
    let measure = Measure::Force {
        output: "held",
        from: 60,
        to: 120,
    };
    let answer = mass * G - q * lift_coefficient;
    let mut f = fixture(name, w, 120, measure, answer, Tolerance::Relative(0.01));
    f.caps = vec!["wing"];
    f
}

fn tail() -> Fixture {
    let (moment, arm, deflect, steps) = (5000.0, 4.0, 10.0, 2);
    let wing =
        json!({"wing": {"at": [0, 0, -arm], "area": 1, "deflect": "elevator", "air": "breeze"}});
    let body = json!({"mass": 1000, "gravity_scale": 0, "inertia": [moment, moment, moment],
                      "locks": {"linear": [true, true, true], "angular": [false, true, true]}});
    let w = world(json!({
        "contact_materials": {"m": material(0.0, 0.0)},
        "shapes": {"craft": {"kind": "box", "half": [0.5, 0.5, 4]}},
        "bodies": {"craft": dynamic("craft", "m", [0.0, 0.0, 0.0], body)},
        "forces": {"breeze": headwind(), "tail": {"kind": wing, "applies_to": ["craft"]}},
        "inputs": {"elevator": {"kind": "set", "targets": ["tail"], "path": "deflect", "value": 0}},
    }));
    let lift = hold(AIRSPEED, 1.0) * LIFT_SLOPE * ops::rad(deflect);
    let measure = Measure::Spin {
        body: "craft",
        step: steps,
    };
    let answer = ops::deg(lift * arm / moment * steps as f64 / HZ);
    let mut f = fixture(
        "wing_tail_turn",
        w,
        steps as u64,
        measure,
        answer,
        Tolerance::Relative(0.01),
    );
    f.track = json!([{"step": 0, "kind": "set", "target": "tail", "data": {"value": deflect}}]);
    f.caps = vec!["wing"];
    f
}

fn takeoff() -> Fixture {
    let (mass, area, aspect, drive) = (600.0, 12.0, 6.0, 1200.0);
    let lift_coefficient = LIFT_SLOPE * ops::rad(6.0);
    let (radius, rest, half_base) = (0.2, 0.15, 3.5);
    let mut w = super::vehicles::car_world(0.0);
    w["shapes"]["floor"]["half"] = json!([20, 0.1, 1000]);
    w["shapes"]["chassis"]["half"] = json!([0.9, 0.1, 3.75]);
    let car = &mut w["bodies"]["car"];
    car["mass"] = json!(mass);
    car["pose"]["pos"] = json!([0, rest + radius, 0]);
    for (wheel, end) in [("fl", 1.0), ("fr", 1.0), ("rl", -1.0), ("rr", -1.0)] {
        let wheel = &mut car["vehicle"]["wheels"][wheel];
        wheel["at"][2] = json!(end * half_base);
        wheel["radius"] = json!(radius);
        wheel["suspension"] = json!({"rest": rest, "travel": 0.1, "hz": 3, "damping_ratio": 0.3});
    }
    let wing =
        json!({"wing": {"at": [0, 0, 0], "chord": nose_up(6.0), "area": area, "aspect": aspect}});
    w["forces"] = json!({"wing": {"kind": wing, "applies_to": ["car"]}});
    let leaves_at = ops::sqrt(mass * G / hold(1.0, area) / lift_coefficient);
    let drag = hold(1.0, area) * drag_coefficient(lift_coefficient, aspect);
    let top = ops::sqrt(drive / drag);
    let share = leaves_at / top;
    let answer = mass * top / drive * 0.5 * ops::log((1.0 + share) / (1.0 - share));
    let measure = Measure::Wheels {
        kind: "contact_end",
        body: "car",
        ground: "floor",
    };
    let steps = (1.2 * answer * HZ) as u64;
    let mut f = fixture(
        "wing_takeoff",
        w,
        steps,
        measure,
        answer,
        Tolerance::Relative(0.03),
    );
    f.track = json!([{"step": 0, "kind": "drive", "target": "car", "data": {"force": drive}}]);
    f.caps = vec!["vehicle_controller", "wing"];
    f
}

fn flyer(name: &str, height: f64, track: Value, travels: f64, within: Tolerance) -> Fixture {
    let (radius, half) = (0.3, 0.6);
    let w = world(json!({
        "contact_materials": {"m": material(0.5, 0.0)},
        "shapes": {"capsule": {"kind": "capsule", "half_height": half, "radius": radius},
                   "floor": {"kind": "box", "half": [60, 0.1, 60]}, "wall": {"kind": "box", "half": [0.1, 10, 10]}},
        "bodies": {
            "floor": floor("m"),
            "wall": {"kind": "static", "shapes": [{"shape": "wall", "contact_material": "m"}], "pose": {"pos": [5.1, 0, 0]}},
            "flyer": {"kind": "character", "shapes": [{"shape": "capsule", "contact_material": "m"}],
                      "pose": {"pos": [0, height + radius + half, 0]}, "character": {"fly": {}}}},
        "inputs": {"lift": {"kind": "lift", "targets": ["flyer"]}, "go": {"kind": "move", "targets": ["flyer"]}},
    }));
    let measure = Measure::Travel {
        body: "flyer",
        step: HZ as usize,
    };
    let mut f = fixture(name, w, HZ as u64, measure, travels, within);
    f.track = track;
    f.caps = vec!["character_controller"];
    f
}

fn lifted(accel: f64) -> Value {
    json!({"step": 0, "kind": "lift", "target": "flyer", "data": {"accel": accel}})
}

fn flyers() -> [Fixture; 3] {
    let hover = flyer(
        "character/hover",
        2.0,
        json!([lifted(G)]),
        0.0,
        Tolerance::M(0.001),
    );
    let climb = flyer(
        "character/climb",
        0.01,
        json!([lifted(1.5 * G)]),
        0.25 * G,
        Tolerance::Relative(0.02),
    );
    let into_wall = json!([lifted(G), {"step": 0, "kind": "move", "target": "flyer", "data": {"velocity": [10, 0, 0]}}]);
    let stopped = flyer(
        "character/flies_into_wall",
        2.0,
        into_wall,
        5.0 - 0.3 - 0.01,
        Tolerance::M(0.005),
    );
    [hover, climb, stopped]
}

pub fn all() -> Vec<Fixture> {
    let peak = LIFT_SLOPE * ops::rad(15.0);
    let mut out = vec![
        held_down("wing_lift", 5.0, LIFT_SLOPE * ops::rad(5.0)),
        held_down("wing_at_stall", 15.0, peak),
        held_down("wing_past_stall", 20.0, 0.8 * peak),
        tail(),
        takeoff(),
    ];
    out.extend(flyers());
    out
}
