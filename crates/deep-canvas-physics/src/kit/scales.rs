use serde_json::{json, Value};

use super::fixtures::{dynamic, fixture, floor, material, world, G, HZ};
use super::{Fixture, Measure, Tolerance};
use deep_canvas::ops;

const SECOND: usize = HZ as usize;

fn reads(from: &str, with: &str) -> Value {
    json!({"from": from, "read": "contact_force", "with": with})
}

fn shapes() -> Value {
    json!({"cube": {"kind": "box", "half": [0.5, 0.5, 0.5]}, "floor": {"kind": "box", "half": [10, 0.1, 10]}})
}

fn force(name: &str, w: Value, (from, to): (usize, usize), answer: f64) -> Fixture {
    let measure = Measure::Force {
        output: "scale",
        from,
        to,
    };
    fixture(
        format!("contact_force/{name}"),
        w,
        to as u64,
        measure,
        answer,
        Tolerance::Relative(0.01),
    )
}

fn stack(from: &str, with: &str) -> Value {
    world(
        json!({"contact_materials": {"m": material(0.5, 0.0)}, "shapes": shapes(),
                 "bodies": {"floor": floor("m"),
                            "lower": dynamic("cube", "m", [0.0, 0.5, 0.0], json!({"mass": 2})),
                            "upper": dynamic("cube", "m", [0.0, 1.5, 0.0], json!({"mass": 3}))},
                 "outputs": {"scale": reads(from, with)}}),
    )
}

fn slope() -> Value {
    let th = ops::rad(30.0);
    let n = [ops::sin(th), ops::cos(th)];
    let block =
        json!({"mass": 1, "pose": {"pos": [0.25 * n[0], 0.25 * n[1], 0.0], "rot": [0, 0, -30]}});
    world(json!({"contact_materials": {"m": material(0.6, 0.0)},
                 "shapes": {"block": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "ramp": {"kind": "box", "half": [10, 0.1, 2]}},
                 "bodies": {"ramp": {"kind": "static", "shapes": [{"shape": "ramp", "contact_material": "m"}],
                                     "pose": {"pos": [-0.1 * n[0], -0.1 * n[1], 0], "rot": [0, 0, -30]}},
                            "block": dynamic("block", "m", [0.0; 3], block)},
                 "outputs": {"scale": reads("block", "ramp")}}))
}

fn alone(cube: Value, with: &str) -> Value {
    world(
        json!({"contact_materials": {"m": material(0.5, 0.0)}, "shapes": shapes(),
                 "bodies": {"floor": floor("m"), "cube": cube,
                            "post": {"kind": "static", "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": [5, 0.5, 5]}}},
                 "outputs": {"scale": reads("cube", with)}}),
    )
}

fn lifted(w: Value, name: &str, window: (usize, usize), answer: f64) -> Fixture {
    let mut w = w;
    w["bodies"]["floor"]["kind"] = json!("kinematic");
    let mut f = force(name, w, window, answer);
    f.lifts = vec![("floor", 2.0, SECOND as u64)];
    f
}

pub fn all() -> Vec<Fixture> {
    let fourth = (3 * SECOND, 4 * SECOND);
    let cube = |extra: Value| dynamic("cube", "m", [0.0, 0.5, 0.0], extra);
    let resting = alone(cube(json!({"mass": 2})), "floor");
    let sleeping = alone(cube(json!({"mass": 2, "sleep": true})), "floor");
    let falling = alone(
        dynamic("cube", "m", [0.0, 10.0, 0.0], json!({"mass": 2})),
        "floor",
    );
    vec![
        force("stack_floor", stack("lower", "floor"), fourth, 5.0 * G),
        force("stack_upper", stack("lower", "upper"), fourth, 3.0 * G),
        force("floor_stack", stack("floor", "lower"), fourth, 5.0 * G),
        force(
            "slope",
            slope(),
            (SECOND, 2 * SECOND),
            G * ops::cos(ops::rad(30.0)),
        ),
        lifted(
            resting.clone(),
            "rising",
            (SECOND / 4, SECOND),
            2.0 * (G + 2.0),
        ),
        lifted(resting, "risen", (SECOND * 5 / 4, 2 * SECOND), 2.0 * G),
        force("asleep", sleeping, (SECOND, 10 * SECOND), 2.0 * G),
        force("falling", falling, (0, SECOND), 0.0),
        force(
            "untouched",
            alone(cube(json!({"mass": 2})), "post"),
            (0, SECOND),
            0.0,
        ),
    ]
}
