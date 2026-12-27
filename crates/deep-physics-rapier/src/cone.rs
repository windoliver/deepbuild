use std::f32::consts::PI;

use deep_canvas_physics::doc::{Joint, Motor};
use rapier3d::math::{AngularInertia, Rotation};
use rapier3d::prelude::*;

use crate::{spring, v3};

const GRIP: f32 = 1.0e6;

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

fn unlocked(j: &Joint) -> GenericJoint {
    let mut data = GenericJointBuilder::new(JointAxesMask::empty())
        .local_anchor1(v3(j.a.point))
        .local_anchor2(v3(j.b.point))
        .build();
    data.set_contacts_enabled(j.collide_connected);
    framed(data, j)
}

pub(crate) fn pose_motor(j: &Joint) -> Option<GenericJoint> {
    let m = j.motor.as_ref()?;
    let q = m.pose?;
    let mut data = unlocked(j);
    aim(&mut data, q, m, [1.0; 3]);
    Some(data)
}

pub(crate) fn drags(j: &Joint) -> impl Iterator<Item = GenericJoint> + '_ {
    let [damping, friction] = match &j.cone {
        Some(c) => [c.damping as f32, c.friction as f32],
        None => [0.0; 2],
    };
    [(damping, f32::MAX), (GRIP, friction)]
        .into_iter()
        .filter(|(c, most)| c.min(*most) > 0.0)
        .map(|(c, most)| {
            let mut data = unlocked(j);
            for axis in [JointAxis::AngX, JointAxis::AngY, JointAxis::AngZ] {
                data.set_motor_model(axis, MotorModel::ForceBased);
                data.set_motor_velocity(axis, 0.0, c);
                data.set_motor_max_force(axis, most);
            }
            data
        })
}

fn solved([x, y, z]: [Vector; 3], b: Vector) -> Vector {
    let det = x.dot(y.cross(z));
    if det == 0.0 {
        return Vector::ZERO;
    }
    Vector::new(b.dot(y.cross(z)), x.dot(b.cross(z)), x.dot(y.cross(b))) / det
}

pub(crate) fn inertia_ratios(world: &PhysicsWorld, h: ImpulseJointHandle) -> Option<[f32; 3]> {
    let j = world.impulse_joints.get(h)?;
    let (b1, b2) = (world.bodies.get(j.body1())?, world.bodies.get(j.body2())?);
    let frame = *b1.position() * j.data.local_frame1;
    let sides: [(Vector, Vector, AngularInertia); 2] = [b1, b2].map(|b| {
        let m = b.mass_properties();
        let arm = frame.translation - m.world_com;
        (arm, m.effective_inv_mass, m.effective_world_inv_inertia)
    });
    let sum = |each: &dyn Fn(Vector, Vector, AngularInertia) -> Vector| {
        let [(r1, m1, i1), (r2, m2, i2)] = sides;
        each(r1, m1, i1) + each(r2, m2, i2)
    };
    let moved_by = |f: Vector| sum(&|r, m, i| m * f + (i * r.cross(f)).cross(r));
    let anchor = [Vector::X, Vector::Y, Vector::Z].map(moved_by);
    Some([Vector::X, Vector::Y, Vector::Z].map(|axis| {
        let a = frame.rotation * axis;
        let free = sum(&|_, _, i| i * a);
        let pull = solved(anchor, -sum(&|r, _, i| (i * a).cross(r)));
        let jointed = free + sum(&|r, _, i| i * r.cross(pull));
        match a.dot(jointed) > 0.0 {
            true => a.dot(free) / a.dot(jointed),
            false => 1.0,
        }
    }))
}

pub(crate) fn aim(data: &mut GenericJoint, q: [f64; 4], m: &Motor, ratios: [f32; 3]) {
    let s = if q[3] < 0.0 { -1.0 } else { 1.0 };
    let (k, c) = spring(m.hz, m.damping_ratio);
    for (axis, i) in [
        (JointAxis::AngX, 0),
        (JointAxis::AngY, 1),
        (JointAxis::AngZ, 2),
    ] {
        let target = 2.0 * deep_canvas::ops::asin((s * q[i]).clamp(-1.0, 1.0)) as f32;
        data.set_motor_model(axis, MotorModel::AccelerationBased);
        data.set_motor_position(axis, target, k * ratios[i], c * ratios[i]);
        if let Some(max) = m.max {
            data.set_motor_max_force(axis, max as f32);
        }
    }
}
