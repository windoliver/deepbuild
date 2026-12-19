use deep_canvas_physics::backend::Canonical;
use rapier3d::prelude::*;
use serde_json::Value;

use crate::{v3, Rapier, Twin};

const TAG: &[u8] = b"deep.thrusts@1";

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

#[derive(Clone, Copy, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Thrust {
    pub force: [f64; 3],
    pub at: Option<[f64; 3]>,
    pub torque: [f64; 3],
}

fn three(d: &Value, key: &str) -> Option<[f64; 3]> {
    let a = d.get(key)?.as_array()?;
    let positive_zero = |x: f64| x + 0.0;
    Some([
        positive_zero(a.first()?.as_f64()?),
        positive_zero(a.get(1)?.as_f64()?),
        positive_zero(a.get(2)?.as_f64()?),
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
    pub(crate) fn hold_thrust(&mut self, id: &str, h: RigidBodyHandle, t: Thrust) {
        if t.pushes() {
            self.world.bodies[h].wake_up(true);
        }
        self.thrusts.insert(id.to_string(), t);
    }

    pub(crate) fn thrust(&mut self) {
        let held: Vec<(RigidBodyHandle, Thrust)> = self
            .thrusts
            .iter()
            .filter(|(_, t)| t.pushes())
            .filter_map(|(id, t)| Some((self.handle_of(id)?, *t)))
            .collect();
        for (h, t) in held {
            let rb = &mut self.world.bodies[h];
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

    pub(crate) fn thrust_bytes(&self) -> Vec<u8> {
        if self.thrusts.is_empty() {
            return Vec::new();
        }
        let body = crate::frame::encode(&self.thrusts);
        [TAG, &(body.len() as u64).to_le_bytes(), &body].concat()
    }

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
