use serde_json::{json, Value};

use super::fixtures::{articulated, dynamic, fixture, floor, material, reads, with, world, HZ};
use super::{Fixture, Measure, Tolerance};
use deep_canvas::ops;

const TORQUE_NM: f64 = 1.0;
const INERTIA_KG_M2: f64 = 0.5;
const COUPLE_ARM_M: f64 = 0.5;

fn torque_couple_track(body: &str, centre: [f64; 3], steps: u64) -> Value {
    let impulse_per_poke = TORQUE_NM / HZ / (2.0 * COUPLE_ARM_M);
    let pokes = (0..steps).flat_map(|k| {
        [1.0, -1.0].map(|side| {
            let point = [centre[0] + side * COUPLE_ARM_M, centre[1], centre[2]];
            json!({"step": k, "kind": "poke", "target": body,
                   "data": {"point": point, "impulse": [0, side * impulse_per_poke, 0]}})
        })
    });
    Value::Array(pokes.collect())
}

fn weightless_ball_world(centre: [f64; 3], parts: Value) -> Value {
    let moments = json!({"inertia": [INERTIA_KG_M2, INERTIA_KG_M2, INERTIA_KG_M2]});
    let w = world(
        json!({"gravity": [0, 0, 0], "contact_materials": {"m": material(0.0, 0.0)},
                             "shapes": {"ball": {"kind": "sphere", "radius": 0.5}},
                             "bodies": {"ball": dynamic("ball", "m", centre, moments)},
                             "inputs": {"turn": {"kind": "poke", "targets": ["ball"]}}}),
    );
    with(w, parts)
}

fn spin_up() -> Fixture {
    let w = weightless_ball_world(
        [0.0; 3],
        json!({"outputs": {"spin": {"from": "ball", "read": "angular_velocity"}}}),
    );
    let answer = ops::deg(TORQUE_NM / INERTIA_KG_M2);
    let mut f = reads("spin_up", w, 120, "spin", answer, 0.01);
    f.track = torque_couple_track("ball", [0.0; 3], 120);
    f
}

fn rolling_without_slipping() -> Fixture {
    let ball = dynamic(
        "ball",
        "m",
        [0.0, 0.5, 0.0],
        json!({"velocity": {"linear": [2, 0, 0]}}),
    );
    let ratio = json!({"expr": "length(v) / (length(w) * (pi / 180) * 0.5)",
                       "reads": {"v": {"from": "ball", "read": "velocity"}, "w": {"from": "ball", "read": "angular_velocity"}}});
    let w = world(json!({"contact_materials": {"m": material(0.5, 0.0)},
                         "shapes": {"ball": {"kind": "sphere", "radius": 0.5}, "floor": {"kind": "box", "half": [10, 0.1, 10]}},
                         "bodies": {"floor": floor("m"), "ball": ball}, "outputs": {"ratio": ratio}}));
    reads("rolling_without_slipping", w, 120, "ratio", 1.0, 0.02)
}

fn motor_speed(
    name: &str,
    (id, joint): (&str, Value),
    (body, half): (&str, [f64; 3]),
    at: [f64; 3],
    answer: f64,
) -> Fixture {
    let w = world(
        json!({"contact_materials": {"m": material(0.0, 0.0)}, "shapes": {body: {"kind": "box", "half": half}},
                         "bodies": {body: dynamic(body, "m", at, json!({}))}, "joints": {id: joint},
                         "outputs": {"speed": {"from": id, "read": "joint_velocity"}}}),
    );
    reads(name, w, 60, "speed", answer, 0.01)
}

fn hinge_motor_speed() -> Fixture {
    let motor = json!({"mode": "velocity", "target": 90, "max_torque": 1000, "hz": 10});
    let joint = json!({"kind": "hinge", "a": "world", "b": "bar", "motor": motor,
                       "frame_a": {"anchor": [0, 2, 0], "axis": [0, 1, 0]}, "frame_b": {"anchor": [-0.5, 0, 0], "axis": [0, 1, 0]}});
    let (bar, at) = (("bar", [0.5, 0.05, 0.05]), [0.5, 2.0, 0.0]);
    motor_speed("hinge_motor_speed", ("pin", joint), bar, at, 90.0)
}

fn slider_motor_speed() -> Fixture {
    let motor = json!({"mode": "velocity", "target": 1.5, "max_force": 1000, "hz": 10});
    let joint = json!({"kind": "slider", "a": "world", "b": "car", "motor": motor,
                       "frame_a": {"anchor": [0, 2, 0], "axis": [1, 0, 0]}, "frame_b": {"anchor": [0, 0, 0], "axis": [1, 0, 0]}});
    let (car, at) = (("car", [0.1, 0.1, 0.1]), [0.0, 2.0, 0.0]);
    motor_speed("slider_motor_speed", ("rail", joint), car, at, 1.5)
}

fn hinge_speed_crossing() -> Fixture {
    let centre = [0.0, 2.0, 0.0];
    let joint = json!({"kind": "hinge", "a": "world", "b": "ball",
                       "frame_a": {"anchor": centre, "axis": [0, 0, 1]}, "frame_b": {"anchor": [0, 0, 0], "axis": [0, 0, 1]}});
    let output = json!({"from": "pin", "read": "joint_velocity", "crossings": [45]});
    let w = weightless_ball_world(
        centre,
        json!({"joints": {"pin": joint}, "outputs": {"speed": output}}),
    );
    let mut f = fixture(
        "hinge_speed_crossing",
        w,
        120,
        Measure::Crossing { output: "speed" },
        INERTIA_KG_M2 * ops::rad(45.0) / TORQUE_NM,
        Tolerance::Steps(1.0),
    );
    f.track = torque_couple_track("ball", centre, 120);
    f
}

pub fn all() -> Vec<Fixture> {
    vec![
        spin_up(),
        rolling_without_slipping(),
        hinge_motor_speed(),
        slider_motor_speed(),
        hinge_speed_crossing(),
        articulated(hinge_motor_speed()),
        articulated(slider_motor_speed()),
    ]
}
