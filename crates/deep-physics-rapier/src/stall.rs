use std::f32::consts::PI;

use deep_canvas_physics::doc::{Joint, JointKind};
use rapier3d::prelude::*;

use crate::{Rapier, Twin};

const PLANTED_INERTIA_KG_M2: f32 = 0.08;

impl Rapier {
    pub(crate) fn stall_line(&self, data: &mut GenericJoint, j: &Joint) {
        let Some(m) = j.motor.as_ref() else { return };
        let Some(stall) = m.stall_at_rest else { return };
        let scale = match self.twin {
            Twin::SlopeByInertia => 1.0 / self.inverse_inertia(j) as f32 / PLANTED_INERTIA_KG_M2,
            _ => 1.0,
        };
        set(data, j.kind, m.target, stall as f32 * scale, self.twin);
    }
}

pub(crate) fn set(data: &mut GenericJoint, kind: JointKind, target: f64, stall: f32, twin: Twin) {
    let (axis, x) = match kind {
        JointKind::Hinge => (JointAxis::AngX, target as f32 * PI / 180.0),
        _ => (JointAxis::LinX, target as f32),
    };
    if twin == Twin::StallAsCap {
        let (_, c) = crate::spring(1.0, 1.0);
        data.set_motor_model(axis, MotorModel::AccelerationBased);
        data.set_motor_velocity(axis, x, c);
    } else {
        data.set_motor_model(axis, MotorModel::ForceBased);
        data.set_motor_velocity(axis, x, stall / x.abs().max(f32::MIN_POSITIVE));
    }
    data.set_motor_max_force(axis, stall);
}
