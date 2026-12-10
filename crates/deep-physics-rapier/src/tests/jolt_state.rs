// Jolt Physics Library (https://github.com/jrouwe/JoltPhysics)
// SPDX-FileCopyrightText: 2021 Jorrit Rouwe
// SPDX-License-Identifier: MIT

use crate::{Rapier, Recorder, RingPlant};
use deep_canvas_physics::backend::{Backend, Targets};
use deep_canvas_physics::caps::RAPIER3D;
use rapier3d::math::Pose;
use rapier3d::prelude::RigidBodyHandle;
use serde_json::json;

const REST_STEPS: i64 = 360;
const PAIRS: [&str; 4] = ["box1", "sphere1", "box2", "sphere2"];

fn two_resting_pairs() -> Rapier {
    let dynamic = |shape: &str, pos: [f64; 3]| json!({"kind": "dynamic", "shapes": [{"shape": shape, "contact_material": "m"}], "pose": {"pos": pos}});
    let doc = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "substeps": 1, "gravity": [0, -9.81, 0], "mode": "dynamic",
        "capacity": {"bodies": 5, "shapes": 5, "joints": 0, "contacts": 64, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0.0, "density": 1000}},
        "shapes": {"box": {"kind": "box", "half": [1, 1, 1]}, "ball": {"kind": "sphere", "radius": 1}, "floor": {"kind": "box", "half": [100, 0.5, 100]}},
        "bodies": {
            "ground": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}},
            "box1": dynamic("box", [0.0, 1.0, 0.0]),
            "sphere1": dynamic("ball", [0.0, 1.0, 0.1]),
            "box2": dynamic("box", [5.0, 1.0, 0.0]),
            "sphere2": dynamic("ball", [5.0, 1.0, 0.1])
        }
    });
    let w = deep_canvas_physics::check::check(&doc, &RAPIER3D, &deep_canvas_physics::roles::TABLE)
        .unwrap_or_else(|e| panic!("{e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap();
    b
}

fn handles(b: &Rapier) -> Vec<RigidBodyHandle> {
    PAIRS.iter().map(|id| b.handle_of(id).unwrap()).collect()
}

fn poses(b: &Rapier) -> Vec<Pose> {
    handles(b)
        .iter()
        .map(|h| *b.world.bodies[*h].position())
        .collect()
}

fn asleep(b: &Rapier) -> Vec<bool> {
    handles(b)
        .iter()
        .map(|h| b.world.bodies[*h].is_sleeping())
        .collect()
}

fn simulate_keeping(b: &mut Rapier, rec: &mut Recorder) {
    for s in 0..REST_STEPS {
        rec.keep(b, s, s as u64);
        b.step(&[], &Targets::default()).unwrap();
    }
}

#[test]
fn filtered_rollback_checkpoints_restore_resting_bodies_awake_at_their_start_and_replay_to_the_same_rest(
) {
    let mut b = two_resting_pairs();
    let mut rec = Recorder::new(REST_STEPS as usize + 1, false, RingPlant::None);
    let initial = poses(&b);
    simulate_keeping(&mut b, &mut rec);
    let intermediate = poses(&b);
    let intermediate_state = b.state_bytes();
    assert!(
        initial.iter().zip(&intermediate).all(|(a, z)| a != z),
        "every body moved from its start"
    );
    assert_eq!(asleep(&b), [true; 4], "every body came to rest and sleeps");
    rec.back(&mut b, 0).unwrap().unwrap();
    assert!(
        poses(&b) == initial,
        "restoring the first save puts every body back at its start"
    );
    assert_eq!(
        asleep(&b),
        [false; 4],
        "restoring the first save wakes every body"
    );
    simulate_keeping(&mut b, &mut rec);
    assert!(
        poses(&b) == intermediate,
        "simulating again brings every body to the same rest"
    );
    assert_eq!(
        asleep(&b),
        [true; 4],
        "simulating again puts every body back to sleep"
    );
    assert!(
        b.state_bytes() == intermediate_state,
        "the state saved after the second run equals the first run's"
    );
    rec.back(&mut b, 0).unwrap().unwrap();
    assert!(
        poses(&b) == initial,
        "restoring the start again puts every body back at its start"
    );
    assert_eq!(
        asleep(&b),
        [false; 4],
        "restoring the start again wakes every body"
    );
}
