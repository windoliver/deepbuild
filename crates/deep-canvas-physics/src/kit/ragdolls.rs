use serde_json::{json, Map, Value};

use super::centres::turn_between;
use super::fixtures::{dynamic, fixture, material, world};
use super::{body_of, reading, Fixture, Measure, Reading, Tolerance, Trace};

const DRIVEN_HZ: f64 = 2.0;
const OFF_TARGET_DEG: f64 = 30.0;
const BY_STEP: usize = 36;

#[derive(Clone, Debug, PartialEq)]
pub struct Rotated {
    pub body: &'static str,
    pub step: usize,
}

impl Rotated {
    pub(super) fn read(&self, t: &Trace) -> Reading {
        let Rotated { body, step } = self;
        let rot = |k: usize| {
            t.states
                .get(k)
                .and_then(|s| body_of(s, body))
                .map(|b| b.rot)
        };
        let turned = rot(0).zip(rot(*step)).map(|(q0, q)| turn_between(q0, q));
        reading(turned, json!({"body": body, "step": step}))
    }

    pub(super) fn named(&self) -> String {
        let Rotated { body, step } = self;
        format!("{body} turned from how it was built after step {step}, deg")
    }
}

fn capsules(bodies: Map<String, Value>, joints: Map<String, Value>) -> Value {
    world(
        json!({"gravity": [0, 0, 0], "contact_materials": {"m": material(0.5, 0.0)},
        "shapes": {"limb": {"kind": "capsule", "half_height": 0.25, "radius": 0.05}},
        "bodies": bodies, "joints": joints}),
    )
}

pub fn ragdoll_drive() -> Fixture {
    let half = OFF_TARGET_DEG.to_radians() / 2.0;
    let target = [
        0.0,
        0.0,
        deep_canvas::ops::sin(half),
        deep_canvas::ops::cos(half),
    ];
    let mut bodies = Map::new();
    bodies.insert(
        "limb".into(),
        dynamic("limb", "m", [0.0, -0.25, 0.0], json!({"mass": 1})),
    );
    let motor = json!({"mode": "position", "target": target, "hz": DRIVEN_HZ, "damping_ratio": 1});
    let mut joints = Map::new();
    joints.insert(
        "shoulder".into(),
        json!({"kind": "ball", "a": "world", "b": "limb",
        "frame_a": {"anchor": [0, 0, 0], "axis": [1, 0, 0]},
        "frame_b": {"anchor": [0, 0.25, 0], "axis": [1, 0, 0]}, "motor": motor}),
    );
    let m = Measure::Rotated(Rotated {
        body: "limb",
        step: BY_STEP,
    });
    fixture(
        "ragdoll_drive",
        capsules(bodies, joints),
        BY_STEP as u64,
        m,
        OFF_TARGET_DEG,
        Tolerance::Deg(5.0),
    )
}

pub fn ragdoll_joined_rest() -> Fixture {
    let mut bodies = Map::new();
    bodies.insert(
        "upper".into(),
        dynamic("limb", "m", [0.0, 0.0, 0.0], json!({"mass": 1})),
    );
    bodies.insert(
        "lower".into(),
        dynamic("limb", "m", [0.0, -0.5, 0.0], json!({"mass": 1})),
    );
    let mut joints = Map::new();
    joints.insert(
        "elbow".into(),
        json!({"kind": "ball", "a": "upper", "b": "lower",
        "frame_a": {"anchor": [0, -0.25, 0], "axis": [0, -1, 0]},
        "frame_b": {"anchor": [0, 0.25, 0], "axis": [0, -1, 0]},
        "swing": [60, 60], "twist": [-30, 30], "collide_connected": false}),
    );
    let m = Measure::Reach {
        body: "lower",
        from: [0.0, -0.5, 0.0],
    };
    let mut f = fixture(
        "ragdoll_joined_rest",
        capsules(bodies, joints),
        120,
        m,
        0.0,
        Tolerance::M(1e-3),
    );
    f.caps = vec!["swing_cones"];
    f
}

pub fn all() -> Vec<Fixture> {
    vec![ragdoll_drive(), ragdoll_joined_rest()]
}
