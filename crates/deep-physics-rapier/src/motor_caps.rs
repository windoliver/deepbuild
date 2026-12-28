use super::*;

impl Rapier {
    pub(crate) fn inverse_inertia(&self, j: &Joint) -> f64 {
        let (at, axis) = match j.a.body.as_deref().and_then(|b| self.handle_of(b)) {
            Some(h) => {
                let p = self.world.bodies[h].position();
                (*p * v3(j.a.point), p.rotation * v3(j.a.axis).normalize())
            }
            None => (v3(j.a.point), v3(j.a.axis).normalize()),
        };
        let inverse = |e: &End| {
            let rb = &self.world.bodies[self.handle_of(e.body.as_deref()?)?];
            if !rb.is_dynamic() {
                return Some(0.0);
            }
            let mp = rb.mass_properties();
            if j.kind != JointKind::Hinge {
                return Some(1.0 / f64::from(rb.mass()));
            }
            let turn = axis.dot(mp.effective_world_inv_inertia * axis);
            let off = mp.world_com - at;
            let d = (off - axis * off.dot(axis)).length();
            let held = 1.0 / turn + rb.mass() * d * d;
            Some(f64::from(1.0 / held))
        };
        inverse(&j.a).unwrap_or(0.0) + inverse(&j.b).unwrap_or(0.0)
    }

    pub(crate) fn cap(&mut self, t: &Targets) {
        for (id, cap) in &t.caps {
            let axis = |kind: &JointKind| match kind {
                JointKind::Hinge => JointAxis::AngX,
                _ => JointAxis::LinX,
            };
            let cap = *cap as f32;
            if let Some((_, h, kind)) = self.links.iter().find(|(j, _, _)| j == id) {
                let held = self.world.multibody_joints.get_mut(*h);
                if let Some(l) = held.and_then(|(mb, link)| mb.link_mut(link)) {
                    l.joint.data.set_motor_max_force(axis(kind), cap);
                }
                continue;
            }
            let Some((_, h, kind)) = self.joints.iter().find(|(j, _, _)| j == id) else {
                continue;
            };
            let axis = axis(kind);
            let now = self.world.impulse_joints.get(*h);
            if now
                .and_then(|j| j.data.motor(axis))
                .is_some_and(|m| m.max_force == cap)
            {
                continue;
            }
            if let Some(j) = self.world.impulse_joints.get_mut(*h, true) {
                j.data.set_motor_max_force(axis, cap);
            }
        }
    }
}
