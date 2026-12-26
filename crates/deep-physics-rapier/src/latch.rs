use deep_canvas_physics::occurrence::{code, Payload, Raw};
use rapier3d::prelude::JointAxis;

use crate::{joints, Rapier, Twin};

impl Rapier {
    pub(crate) fn gives(&mut self) -> Vec<Raw> {
        let mut out = Vec::new();
        for (id, h, latch) in &self.latched {
            let torque = self.load(*h).map_or(0.0, |(_, torque)| torque);
            let holds = self.world.impulse_joints.get(*h);
            let holds = holds.is_some_and(|j| !joints::given(j.data.user_data));
            if !holds || f64::from(torque) <= latch.torque {
                continue;
            }
            let Some(j) = self.world.impulse_joints.get_mut(*h, true) else {
                continue;
            };
            j.data.user_data |= joints::GIVEN;
            let opens = latch.opens.map(|x| x.to_radians() as f32);
            j.data.set_limits(JointAxis::AngX, opens);
            if self.twin == Twin::LatchDisablesJoint {
                j.data.set_enabled(false);
            }
            out.push(Raw {
                kind: code("give").expect("a physics kind"),
                a: id.clone(),
                a_use: None,
                b: None,
                b_use: None,
                payload: Payload::Give { torque },
            });
        }
        out
    }
}
