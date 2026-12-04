use std::collections::BTreeMap;

use deep_canvas_physics::backend::Targets;
use deep_canvas_physics::doc::Refusal;
use deep_canvas_physics::occurrence::Raw;
use rapier3d::math::{Pose, Rotation};
use serde_json::json;

use crate::{joints, v3, Rapier, Twin};

fn normalized(q: [f64; 4]) -> [f64; 4] {
    let size = q.iter().map(|x| x * x).sum::<f64>().sqrt();
    if size > 0.0 && size.is_finite() {
        q.map(|x| x / size)
    } else {
        [0.0, 0.0, 0.0, 1.0]
    }
}

impl Rapier {
    pub(crate) fn turns(
        &self,
        t: &Targets,
    ) -> Result<(BTreeMap<String, Rotation>, Vec<Raw>), Box<Refusal>> {
        let (mut turns, mut flips) = (BTreeMap::new(), Vec::new());
        if self.twin == Twin::FollowKeepsRotation {
            return Ok((turns, flips));
        }
        let step = self.step + 1;
        for (id, q) in &t.turns {
            let Some(h) = self.handle_of(id) else {
                continue;
            };
            let q = match self.twin {
                Twin::FollowNormalizes => normalized(*q),
                _ => *q,
            };
            let size = q.iter().map(|x| x * x).sum::<f64>().sqrt();
            if !q.iter().all(|x| x.is_finite()) || (size - 1.0).abs() > 1e-6 {
                return Err(Box::new(Refusal {
                    code: "out_of_range",
                    path: format!("bodies/{id}/follow"),
                    actual: json!(q),
                    what: format!("body {id}'s follow gives the rotation {q:?} at step {step}, which isn't a finite unit quaternion"),
                }));
            }
            let now = self.world.bodies[h].rotation();
            let now = [now.x, now.y, now.z, now.w].map(f64::from);
            let dot = now.iter().zip(&q).map(|(a, b)| a * b).sum::<f64>();
            let quat = t.quats.contains(id);
            if dot <= 0.0 && !quat && self.twin != Twin::SpeedCapSilent {
                flips.push(joints::fault(id, "speed_cap"));
            }
            let q = if quat && dot < 0.0 { q.map(|x| -x) } else { q };
            let [x, y, z, w] = q.map(|x| x as f32);
            turns.insert(id.clone(), Rotation::from_xyzw(x, y, z, w).normalize());
        }
        Ok((turns, flips))
    }

    pub(crate) fn follow(&mut self, t: &Targets, turns: &BTreeMap<String, Rotation>) {
        let outright = self.twin == Twin::FollowSetsOutright;
        for (id, pos) in &t.poses {
            if let Some(h) = self.handle_of(id) {
                let rb = &mut self.world.bodies[h];
                let rot = turns.get(id).copied().unwrap_or(*rb.rotation());
                let p = Pose::from_parts(v3(*pos), rot);
                if outright {
                    rb.set_position(p, true);
                } else {
                    rb.set_next_kinematic_position(p);
                }
            }
        }
    }
}
