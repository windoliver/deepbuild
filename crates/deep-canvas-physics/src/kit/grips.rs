use serde_json::{json, Value};

use super::fixtures::{articulated, dynamic, fixture, material, world, G, HZ};
use super::{Fixture, Measure, Tolerance};
use deep_canvas::ops;

const SECOND: usize = HZ as usize;

fn reads(read: &str, from: &str, with: &str) -> Value {
    json!({"from": from, "read": read, "with": with})
}

fn share(from: &str, with: &str) -> Value {
    json!({"expr": "f / n", "reads": {"f": reads("contact_friction", from, with), "n": reads("contact_force", from, with)}})
}

fn normal(deg: f64) -> [f64; 2] {
    let th = ops::rad(deg);
    [ops::sin(th), ops::cos(th)]
}

fn incline(deg: f64, friction: f64, mut bodies: Value, outputs: Value) -> Value {
    let n = normal(deg);
    bodies["ramp"] = json!({"kind": "static", "shapes": [{"shape": "ramp", "contact_material": "m"}],
                            "pose": {"pos": [-0.1 * n[0], -0.1 * n[1], 0], "rot": [0, 0, -deg]}});
    world(json!({"contact_materials": {"m": material(friction, 0.0)},
                 "shapes": {"block": {"kind": "box", "half": [0.25, 0.25, 0.25]},
                            "cube": {"kind": "box", "half": [0.5, 0.5, 0.5]},
                            "ramp": {"kind": "box", "half": [10, 0.1, 2]}},
                 "bodies": bodies, "outputs": outputs}))
}

fn on_incline(deg: f64, shape: &str, mass: f64, height: f64, sleep: bool) -> Value {
    let n = normal(deg);
    let pose = json!({"pos": [height * n[0], height * n[1], 0.0], "rot": [0, 0, -deg]});
    dynamic(
        shape,
        "m",
        [0.0; 3],
        json!({"mass": mass, "pose": pose, "sleep": sleep}),
    )
}

fn block(deg: f64, friction: f64, outputs: Value) -> Value {
    let bodies = json!({"block": on_incline(deg, "block", 1.0, 0.25, false)});
    incline(deg, friction, bodies, outputs)
}

fn grip(
    name: &str,
    w: Value,
    output: &'static str,
    (from, to): (usize, usize),
    answer: f64,
) -> Fixture {
    let measure = Measure::Force { output, from, to };
    fixture(
        format!("contact_friction/{name}"),
        w,
        to as u64,
        measure,
        answer,
        Tolerance::Relative(0.01),
    )
}

fn held(deg: f64) -> Value {
    block(
        deg,
        0.6,
        json!({"grip": reads("contact_friction", "block", "ramp"), "share": share("block", "ramp")}),
    )
}

fn stack(from: &str, with: &str) -> Value {
    let bodies = json!({"lower": on_incline(20.0, "cube", 2.0, 0.5, false),
                        "upper": on_incline(20.0, "cube", 3.0, 1.5, false)});
    let outputs = json!({"grip": reads("contact_friction", from, with)});
    incline(20.0, 0.6, bodies, outputs)
}

fn alone(height: f64, with: &str) -> Value {
    let bodies = json!({"block": on_incline(20.0, "block", 1.0, height, true),
                        "post": {"kind": "static", "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": [5, 5, 5]}}});
    incline(
        20.0,
        0.6,
        bodies,
        json!({"grip": reads("contact_friction", "block", with)}),
    )
}

fn linked() -> Fixture {
    let bodies = json!({"block": on_incline(20.0, "block", 1.0, 0.25, false),
                        "flag": on_incline(20.0, "flag", 1.0, 0.85, false)});
    let mut w = incline(
        20.0,
        0.6,
        bodies,
        json!({"grip": reads("contact_friction", "block", "ramp")}),
    );
    w["shapes"]["flag"] = json!({"kind": "box", "half": [0.1, 0.1, 0.1]});
    w["joints"] = json!({"mast": {"kind": "hinge", "a": "block", "b": "flag",
                                  "frame_a": {"anchor": [0, 0.6, 0], "axis": [0, 0, 1]},
                                  "frame_b": {"anchor": [0, 0, 0], "axis": [0, 0, 1]}}});
    let answer = 2.0 * G * ops::sin(ops::rad(20.0));
    articulated(grip("linked", w, "grip", (SECOND, 2 * SECOND), answer))
}

pub fn all() -> Vec<Fixture> {
    let second = (SECOND, 2 * SECOND);
    let at_3 = (3 * SECOND - 1, 3 * SECOND);
    let sin = |deg: f64| ops::sin(ops::rad(deg));
    let tan = |deg: f64| ops::sin(ops::rad(deg)) / ops::cos(ops::rad(deg));
    let mut out = vec![grip("hold_30", held(30.0), "grip", second, G * sin(30.0))];
    for deg in [5.0, 10.0, 20.0] {
        out.push(grip(
            &format!("hold_{deg}"),
            held(deg),
            "grip",
            second,
            G * sin(deg),
        ));
        out.push(grip(
            &format!("share_{deg}"),
            held(deg),
            "share",
            second,
            tan(deg),
        ));
    }
    let sliding = || {
        let outputs = json!({"grip": reads("contact_friction", "block", "ramp"), "share": share("block", "ramp")});
        block(30.0, 0.2, outputs)
    };
    let cos30 = ops::cos(ops::rad(30.0));
    out.extend([
        grip("slide_30", sliding(), "grip", second, 0.2 * G * cos30),
        grip("slide_share", sliding(), "share", second, 0.2),
        grip(
            "stack_slope",
            stack("lower", "ramp"),
            "grip",
            at_3,
            5.0 * G * sin(20.0),
        ),
        grip(
            "stack_upper",
            stack("lower", "upper"),
            "grip",
            at_3,
            3.0 * G * sin(20.0),
        ),
        grip(
            "slope_stack",
            stack("ramp", "lower"),
            "grip",
            at_3,
            5.0 * G * sin(20.0),
        ),
        grip(
            "asleep",
            alone(0.25, "ramp"),
            "grip",
            (SECOND, 10 * SECOND),
            G * sin(20.0),
        ),
        grip("falling", alone(10.0, "ramp"), "grip", (0, SECOND), 0.0),
        grip(
            "untouched",
            alone(0.25, "post"),
            "grip",
            (0, 10 * SECOND),
            0.0,
        ),
    ]);
    out.push(linked());
    out
}
