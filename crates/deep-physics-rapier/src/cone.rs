use std::f32::consts::PI;

use deep_canvas_physics::doc::Joint;
use rapier3d::math::Rotation;
use rapier3d::prelude::*;

use crate::{spring, v3};

fn deg(x: f64) -> f32 {
    x as f32 * PI / 180.0
}

fn framed(mut data: GenericJoint, j: &Joint) -> GenericJoint {
    let toward = |a: [f64; 3]| {
        let a = v3(a);
        if a.length() == 0.0 {
            Rotation::IDENTITY
        } else {
            Rotation::from_rotation_arc(Vector::X, a.normalize())
        }
    };
    data.local_frame1.rotation = toward(j.a.axis);
    data.local_frame2.rotation = toward(j.b.axis);
    data
}

pub(crate) fn ball(j: &Joint, p1: Vector, p2: Vector, unlimited: bool) -> GenericJoint {
    let mut data: GenericJoint = SphericalJointBuilder::new()
        .local_anchor1(p1)
        .local_anchor2(p2)
        .into();
    let Some(c) = j.cone.as_ref().filter(|_| !unlimited) else {
        return data;
    };
    if let Some([a, b]) = c.swing {
        data.coupled_axes |= JointAxesMask::ANG_Y | JointAxesMask::ANG_Z;
        data.set_limits(JointAxis::AngY, [0.0, deg(a.min(b))]);
    }
    if let Some([lo, hi]) = c.twist {
        data.set_limits(JointAxis::AngX, [deg(lo), deg(hi)]);
    }
    framed(data, j)
}

pub(crate) fn pose_motor(j: &Joint) -> Option<GenericJoint> {
    let m = j.motor.as_ref()?;
    let q = m.pose?;
    let s = if q[3] < 0.0 { -1.0 } else { 1.0 };
    let (k, c) = spring(m.hz, m.damping_ratio);
    let mut data = GenericJointBuilder::new(JointAxesMask::empty())
        .local_anchor1(v3(j.a.point))
        .local_anchor2(v3(j.b.point))
        .build();
    for (axis, i) in [
        (JointAxis::AngX, 0),
        (JointAxis::AngY, 1),
        (JointAxis::AngZ, 2),
    ] {
        let target = 2.0 * deep_canvas::ops::asin((s * q[i]).clamp(-1.0, 1.0)) as f32;
        data.set_motor_model(axis, MotorModel::AccelerationBased);
        data.set_motor_position(axis, target, k, c);
        if let Some(max) = m.max {
            data.set_motor_max_force(axis, max as f32);
        }
    }
    data.set_contacts_enabled(j.collide_connected);
    Some(framed(data, j))
}
