use serde_json::{json, Value};

use super::fixtures::{dynamic, fixture, material, world, G, HZ};
use super::{Fixture, Measure, Tolerance};

const NO_LOAD_DEG_S: f64 = 1200.0;
const STALL_TORQUE_NM: f64 = 0.8;
const BALL_MASS_KG: f64 = 5.0;
const BALL_RADIUS_M: f64 = 0.2;
const LIFT_TARGET_M_S: f64 = 2.0;
const STALL_FORCE_N: f64 = 40.0;
const AT_ONE_TIME_CONSTANT: f64 = 0.632;

fn at(seconds: f64) -> u64 {
    (seconds * HZ).round() as u64
}

fn ball_world(scale: f64) -> Value {
    let inertia = 0.4 * BALL_MASS_KG * BALL_RADIUS_M * BALL_RADIUS_M * scale;
    let motor =
        json!({"mode": "velocity", "target": NO_LOAD_DEG_S, "stall_torque": STALL_TORQUE_NM});
    let joint = json!({"kind": "hinge", "a": "world", "b": "ball", "motor": motor,
                       "frame_a": {"anchor": [0, 0, 0], "axis": [0, 1, 0]}, "frame_b": {"anchor": [0, 0, 0], "axis": [0, 1, 0]}});
    let moments = json!({"mass": BALL_MASS_KG * scale, "inertia": [inertia, inertia, inertia]});
    world(
        json!({"gravity": [0, 0, 0], "contact_materials": {"m": material(0.0, 0.0)},
                 "shapes": {"ball": {"kind": "sphere", "radius": BALL_RADIUS_M}},
                 "bodies": {"ball": dynamic("ball", "m", [0.0; 3], moments)}, "joints": {"axle": joint},
                 "outputs": {"speed": {"from": "axle", "read": "joint_velocity"}}}),
    )
}

fn time_constant(scale: f64) -> f64 {
    let inertia = 0.4 * BALL_MASS_KG * BALL_RADIUS_M * BALL_RADIUS_M * scale;
    inertia * NO_LOAD_DEG_S.to_radians() / STALL_TORQUE_NM
}

fn spin(name: &str, scale: f64, seconds: f64, answer: f64) -> Fixture {
    let mut f = fixture(
        name,
        ball_world(scale),
        at(seconds),
        Measure::Read {
            output: "speed",
            step: at(seconds) as usize,
        },
        answer,
        Tolerance::Relative(0.01),
    );
    f.caps = vec!["stall_motors"];
    f
}

fn lift(kg: u32) -> Fixture {
    let mass = f64::from(kg);
    let motor =
        json!({"mode": "velocity", "target": LIFT_TARGET_M_S, "stall_force": STALL_FORCE_N});
    let joint = json!({"kind": "slider", "a": "world", "b": "weight", "motor": motor,
                       "frame_a": {"anchor": [0, 2, 0], "axis": [0, 1, 0]}, "frame_b": {"anchor": [0, 0, 0], "axis": [0, 1, 0]}});
    let w = world(json!({"contact_materials": {"m": material(0.0, 0.0)},
                         "shapes": {"weight": {"kind": "box", "half": [0.1, 0.1, 0.1]}},
                         "bodies": {"weight": dynamic("weight", "m", [0.0, 2.0, 0.0], json!({"mass": mass}))},
                         "joints": {"lift": joint}, "outputs": {"speed": {"from": "lift", "read": "joint_velocity"}}}));
    let mut f = fixture(
        format!("stall_lift_{kg}kg"),
        w,
        at(3.0),
        Measure::Read {
            output: "speed",
            step: at(3.0) as usize,
        },
        LIFT_TARGET_M_S * (1.0 - mass * G / STALL_FORCE_N),
        Tolerance::Relative(0.01),
    );
    f.caps = vec!["stall_motors"];
    f
}

pub fn all() -> Vec<Fixture> {
    let rise = AT_ONE_TIME_CONSTANT * NO_LOAD_DEG_S;
    vec![
        spin("stall_motor_spin_up", 1.0, time_constant(1.0), rise),
        spin("stall_motor_no_load", 1.0, 12.0, NO_LOAD_DEG_S),
        lift(1),
        lift(2),
        lift(3),
        spin("stall_motor_heavy_spin_up", 2.0, time_constant(2.0), rise),
        spin("stall_motor_heavy_no_load", 2.0, 24.0, NO_LOAD_DEG_S),
    ]
}
