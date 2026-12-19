//! Issue #5987: a dynamic or vehicle body's held thrust (canvas primitives: Input track entries).
//! Each step, with the world's forces, its force and torque, turned by the body's rotation at the
//! step's start, push the body at `at` turned by its pose, its centre of mass unless written, and
//! hold over the substeps as a force does; a force off the centre of mass turns the body too. It
//! holds until the body's next thrust, so it rides in every checkpoint and the canonical hash.

use deep_canvas_physics::backend::Canonical;
use rapier3d::prelude::*;
use serde_json::Value;

use crate::{v3, Rapier, Twin};

/// The tag that starts the held thrusts a checkpoint carries, before the held grabs.
const TAG: &[u8] = b"deep.thrusts@1";

/// The names of a held thrust's values in the canonical hash.
const FIELDS: [&str; 9] = [
    "thrust_force_x",
    "thrust_force_y",
    "thrust_force_z",
    "thrust_at_x",
    "thrust_at_y",
    "thrust_at_z",
    "thrust_torque_x",
    "thrust_torque_y",
    "thrust_torque_z",
];

/// A held thrust: N and N·m along the body's own axes, at its local point `at`, m.
#[derive(Clone, Copy, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Thrust {
    pub force: [f64; 3],
    pub at: Option<[f64; 3]>,
    pub torque: [f64; 3],
}

fn three(d: &Value, key: &str) -> Option<[f64; 3]> {
    let a = d.get(key)?.as_array()?;
    Some([
        a.first()?.as_f64()?,
        a.get(1)?.as_f64()?,
        a.get(2)?.as_f64()?,
    ])
}

impl Thrust {
    pub(crate) fn of(d: &Value) -> Thrust {
        Thrust {
            force: three(d, "force").unwrap_or_default(),
            at: three(d, "at"),
            torque: three(d, "torque").unwrap_or_default(),
        }
    }

    fn pushes(&self) -> bool {
        self.force.iter().chain(&self.torque).any(|x| *x != 0.0)
    }
}

impl Rapier {
    /// Holds `t` on body `h`, `id`, from this step until its next; one that pushes wakes it.
    pub(crate) fn hold_thrust(&mut self, id: &str, h: RigidBodyHandle, t: Thrust) {
        if t.pushes() {
            self.world.bodies[h].wake_up(true);
        }
        self.thrusts.insert(id.to_string(), t);
    }

    /// Adds each held thrust's force and torque for this step. Forces were reset by `push`,
    /// which runs first; a vehicle's hold then counts the force with the world's.
    pub(crate) fn thrust(&mut self) {
        let held: Vec<(RigidBodyHandle, Thrust)> = self
            .thrusts
            .iter()
            .filter(|(_, t)| t.pushes())
            .filter_map(|(id, t)| Some((self.handle_of(id)?, *t)))
            .collect();
        for (h, t) in held {
            let rb = &mut self.world.bodies[h];
            // A deactivated body sleeps, and a thrust held on it doesn't wake it (#2371).
            if rb.is_sleeping() && !rb.is_enabled() {
                continue;
            }
            let turn = match self.twin {
                Twin::ThrustWorldAxes => Rotation::IDENTITY,
                _ => *rb.rotation(),
            };
            let at = match t.at.filter(|_| self.twin != Twin::ThrustAtCentre) {
                Some(local) => rb.position() * v3(local),
                None => rb.center_of_mass(),
            };
            rb.add_force_at_point(turn * v3(t.force), at, true);
            rb.add_torque(turn * v3(t.torque), true);
        }
    }

    /// Body `id`'s held thrust as the canonical hash takes it after the body's own values: its
    /// force, its point (the centre of mass, local, when unwritten) and its torque; none unheld.
    pub(crate) fn thrust_canonical(&self, id: &str, h: RigidBodyHandle) -> Option<Canonical> {
        let t = self.thrusts.get(id)?;
        let com = self.world.bodies[h]
            .mass_properties()
            .local_mprops
            .local_com;
        let at = t.at.map_or(com, v3);
        let [f, q] = [t.force, t.torque].map(v3);
        Some(Canonical {
            id: id.to_string(),
            values: vec![f.x, f.y, f.z, at.x, at.y, at.z, q.x, q.y, q.z],
            names: &FIELDS,
        })
    }

    /// The held thrusts as the bytes a checkpoint carries before the held grabs; none when none
    /// is held, so a world that takes no thrust checkpoints the bytes it always did.
    pub(crate) fn thrust_bytes(&self) -> Vec<u8> {
        if self.thrusts.is_empty() {
            return Vec::new();
        }
        let body = crate::frame::encode(&self.thrusts);
        [TAG, &(body.len() as u64).to_le_bytes(), &body].concat()
    }

    /// Loads the held thrusts a checkpoint's bytes carry, and returns what follows them; under
    /// the planted `checkpoint_drops_thrust`, none.
    pub(crate) fn thrusts_of<'a>(&mut self, rest: &'a [u8]) -> &'a [u8] {
        self.thrusts.clear();
        let Some(after) = rest.strip_prefix(TAG) else {
            return rest;
        };
        let (len, after) = after.split_at(8.min(after.len()));
        let n = u64::from_le_bytes(len.try_into().unwrap_or([0; 8])) as usize;
        let (body, rest) = after.split_at(n.min(after.len()));
        if self.twin != Twin::CheckpointDropsThrust {
            self.thrusts = crate::frame::decode(body).unwrap_or_default();
        }
        rest
    }
}
