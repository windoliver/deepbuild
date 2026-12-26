//! #523: a joint's own state and readings beside its bodies' (Joint). A hinge's `joint_coordinate`
//! counts whole turns: its angle between its bodies, which wraps at ±180°, plus 360° a turn,
//! counted when a step's shortest signed change crosses the wrap. A joint's force is its locks' and
//! limits' impulses over the substep they came from, never its motor's. Its turns and its steps
//! past `breaks_at` live in its `user_data`, which the world's bytes carry, so a checkpoint keeps
//! them. A step that would turn a hinge 180° or more, or whose start finds a body past the speed
//! the backend caps, writes `fault {kind: speed_cap}` naming it, so no cap is silent.

use std::f32::consts::PI;

use deep_canvas_physics::backend::{hinge_angle, turn, BodyState, JointState, Push};
use deep_canvas_physics::doc::{JointKind, Output, Read};
use deep_canvas_physics::occurrence::{code, Payload, Raw};
use deep_canvas_physics::reading::pushed;
use rapier3d::prelude::*;

use crate::{Rapier, Twin};

/// Rapier's cap on a body's turn in one step (its solver's `MAX_ROTATION`), rad.
const MAX_TURN: f32 = PI / 4.0;

/// The steps a joint has spent past `breaks_at`: its `user_data`'s low 32 bits.
pub(crate) fn past(user_data: u128) -> u32 {
    user_data as u32
}

/// A hinge's whole turns: its `user_data`'s next 32 bits, signed.
pub(crate) fn turns(user_data: u128) -> i32 {
    (user_data >> 32) as u32 as i32
}

pub(crate) const GIVEN: u128 = 1 << 64;

pub(crate) fn given(user_data: u128) -> bool {
    user_data & GIVEN != 0
}

pub(crate) fn packed(user_data: u128, past: u32, turns: i32) -> u128 {
    (user_data & GIVEN) | u128::from(past) | (u128::from(turns as u32) << 32)
}

/// What a step's start holds for its faults: each hinge's angle and its turn this step at its
/// bodies' velocities (deg), and each dynamic body's speed and turn rate.
#[derive(Default)]
pub(crate) struct Start {
    hinges: Vec<(usize, f64, f64)>,
    bodies: Vec<(usize, f32, f32)>,
}

/// A `fault {kind}` row naming `id`.
pub(crate) fn fault(id: &str, kind: &'static str) -> Raw {
    Raw {
        kind: code("fault").expect("a physics kind"),
        a: id.to_string(),
        a_use: None,
        b: None,
        b_use: None,
        payload: Payload::Fault { kind },
    }
}

pub(crate) fn reads_pushes(o: &Output) -> bool {
    let mut reads = o
        .expr
        .iter()
        .flat_map(|f| f.reads.iter().map(|(_, r, _)| *r));
    o.read.pushes() || reads.any(Read::pushes)
}

impl Rapier {
    /// Hinge `h`'s angle between its bodies, deg in (−180, 180]: the twist of its second body's
    /// frame about its first's axis.
    fn angle(&self, h: ImpulseJointHandle) -> Option<f64> {
        let j = self.world.impulse_joints.get(h)?;
        let r = |b: RigidBodyHandle| Some(*self.world.bodies.get(b)?.rotation());
        let q1 = r(j.body1())? * j.data.local_frame1.rotation;
        let q2 = r(j.body2())? * j.data.local_frame2.rotation;
        let e = q1.inverse() * q2;
        Some(hinge_angle([e.x, e.y, e.z, e.w].map(f64::from)))
    }

    /// How far hinge `h`'s bodies turn it in one step at their velocities now, deg.
    fn turn_rate(&self, h: ImpulseJointHandle) -> Option<f64> {
        let j = self.world.impulse_joints.get(h)?;
        let (b1, b2) = (
            self.world.bodies.get(j.body1())?,
            self.world.bodies.get(j.body2())?,
        );
        let axis = *b1.rotation() * (j.data.local_frame1.rotation * Vector::X);
        let dt = self.world.integration_parameters.dt;
        Some(f64::from((b2.angvel() - b1.angvel()).dot(axis) * dt).to_degrees())
    }

    /// The step's start, after its inputs.
    pub(crate) fn start(&self) -> Start {
        let hinges = self
            .joints
            .iter()
            .enumerate()
            .filter(|(_, (_, _, k))| *k == JointKind::Hinge)
            .filter_map(|(i, (_, h, _))| Some((i, self.angle(*h)?, self.turn_rate(*h)?)))
            .collect();
        let bodies = self
            .bodies
            .iter()
            .enumerate()
            .filter(|(_, (_, h))| self.world.bodies[*h].is_dynamic())
            .map(|(i, (_, h))| {
                let rb = &self.world.bodies[*h];
                (i, rb.linvel().length(), rb.angvel().length())
            })
            .collect();
        Start { hinges, bodies }
    }

    /// After the step: each hinge's turn counted, and the faults of each cap the step met.
    pub(crate) fn turned(&mut self, s: &Start) -> Vec<Raw> {
        let mut out = Vec::new();
        for (i, a0, rate) in &s.hinges {
            let (id, h, _) = &self.joints[*i];
            let Some(a1) = self.angle(*h) else { continue };
            let crossed = turn(*a0, a1);
            if rate.abs() >= 180.0 && self.twin != Twin::SpeedCapSilent {
                out.push(fault(id, "speed_cap"));
            }
            if crossed != 0 {
                if let Some(j) = self.world.impulse_joints.get_mut(*h, false) {
                    let u = j.data.user_data;
                    j.data.user_data = packed(u, past(u), turns(u) + crossed);
                }
            }
        }
        let p = &self.world.integration_parameters;
        let (most, turn) = (p.max_linear_velocity(), MAX_TURN / p.dt);
        for (i, v0, w0) in &s.bodies {
            let (id, h) = &self.bodies[*i];
            let rb = &self.world.bodies[*h];
            let (v1, w1) = (rb.linvel().length(), rb.angvel().length());
            // Capped: it started past the cap, or the step carried it up to the cap from below. A
            // body that starts at the cap is in a cap it already wrote, so it writes no other.
            let at = |x: f32, cap: f32| x >= cap * (1.0 - 1e-4);
            let past = |x: f32, cap: f32| x > cap * (1.0 + 1e-4);
            let capped = past(*v0, most)
                || past(*w0, turn)
                || (at(v1, most) && !at(*v0, most))
                || (at(w1, turn) && !at(*w0, turn));
            if capped && self.twin != Twin::SpeedCapSilent {
                out.push(fault(id, "speed_cap"));
            }
        }
        out
    }

    /// Joint `h`'s force and torque after the step: its locks' and limits' impulses, never its
    /// motor's, over the substep they came from.
    pub(crate) fn load(&self, h: ImpulseJointHandle) -> Option<(f32, f32)> {
        let j = self.world.impulse_joints.get(h)?;
        // A broken or inactive joint holds nothing; Rapier keeps the impulses of its last step.
        if !j.data.is_enabled() {
            return Some((0.0, 0.0));
        }
        let p = &self.world.integration_parameters;
        let substep = match self.twin {
            Twin::ForcePerStep => p.dt,
            _ => p.dt / p.num_solver_iterations.max(1) as f32,
        };
        let i = |a: usize| j.impulses[a] + j.data.limits[a].impulse;
        let force = Vector::new(i(0), i(1), i(2)).length() / substep;
        let torque = Vector::new(i(3), i(4), i(5)).length() / substep;
        Some((force, torque))
    }

    pub(crate) fn motor_load(&self, h: ImpulseJointHandle, kind: JointKind) -> f32 {
        let Some(j) = self
            .world
            .impulse_joints
            .get(h)
            .filter(|j| j.data.is_enabled())
        else {
            return 0.0;
        };
        let p = &self.world.integration_parameters;
        let axis = match kind {
            JointKind::Hinge => JointAxis::AngX,
            _ => JointAxis::LinX,
        };
        let substep = p.dt / p.num_solver_iterations.max(1) as f32;
        j.data.motor(axis).map_or(0.0, |m| -m.impulse / substep)
    }

    /// Joint `h`'s `joint_coordinate`: a hinge's angle plus its turns, deg; a slider's travel, m.
    fn coordinate(&self, h: ImpulseJointHandle, kind: JointKind) -> Option<f64> {
        let j = self.world.impulse_joints.get(h)?;
        match kind {
            JointKind::Hinge => {
                let a = self.angle(h)?;
                let turns = match self.twin {
                    Twin::CoordinateWraps => 0,
                    _ => turns(j.data.user_data),
                };
                Some(a + 360.0 * f64::from(turns))
            }
            JointKind::Slider => {
                let b1 = self.world.bodies.get(j.body1())?.position();
                let b2 = self.world.bodies.get(j.body2())?.position();
                let f1 = *b1 * j.data.local_frame1;
                let f2 = *b2 * j.data.local_frame2;
                let axis = f1.rotation * Vector::X;
                Some(f64::from((f2.translation - f1.translation).dot(axis)))
            }
            _ => None,
        }
    }

    pub(crate) fn speed(
        &self,
        (b1, b2): (RigidBodyHandle, RigidBodyHandle),
        data: &GenericJoint,
        kind: JointKind,
    ) -> Option<f64> {
        let (r1, r2) = (self.world.bodies.get(b1)?, self.world.bodies.get(b2)?);
        let f1 = *r1.position() * data.local_frame1;
        let axis = f1.rotation * Vector::X;
        match kind {
            JointKind::Hinge => Some(f64::from((r2.angvel() - r1.angvel()).dot(axis)).to_degrees()),
            JointKind::Slider => {
                let f2 = *r2.position() * data.local_frame2;
                let v = r2.velocity_at_point(f2.translation) - r1.velocity_at_point(f1.translation);
                Some(f64::from(v.dot(axis)))
            }
            _ => None,
        }
    }

    /// The planted twin's restore: every hinge's turn count dropped.
    pub(crate) fn drop_turns(&mut self) {
        for (_, h, _) in &self.joints {
            if let Some(j) = self.world.impulse_joints.get_mut(*h, false) {
                let u = j.data.user_data;
                j.data.user_data = packed(u, past(u), 0);
            }
        }
    }

    /// Each watched output's reading now: a joint's coordinate, its speed, or its force.
    pub(crate) fn readings(&self) -> Vec<Option<f64>> {
        if self.watched.is_empty() {
            return Vec::new();
        }
        let states = self.joint_states();
        let rate = deep_canvas::grammar::FLICKS_PER_SECOND as f64 / self.step_flicks as f64;
        let substeps = self.world.integration_parameters.num_solver_iterations as f64;
        self.watched
            .iter()
            .map(|(_, o)| {
                if o.read.pushes() {
                    let (_, h) = self.bodies.iter().find(|(id, _)| *id == o.from)?;
                    let (_, pushes, _) = self.pushes(&self.world.bodies[*h]);
                    return Some(pushed(o.read, &pushes, &o.with, rate, substeps));
                }
                let s = states.iter().find(|s| s.id == o.from)?;
                match o.read {
                    Read::JointCoordinate => s.coordinate,
                    Read::JointVelocity => s.velocity,
                    Read::MotorForce => Some(s.motor),
                    _ => Some(s.force),
                }
            })
            .collect()
    }

    pub(crate) fn speeds_before_inputs(
        &self,
        mut now: Vec<Option<f64>>,
        before_inputs: Vec<Option<f64>>,
    ) -> Vec<Option<f64>> {
        let watched = self.watched.iter().zip(&mut now).zip(before_inputs);
        for (((_, o), reading), before) in watched {
            if o.read == Read::JointVelocity {
                *reading = before;
            }
        }
        now
    }

    /// The crossings the step just run wrote: each watched level its output's reading passed
    /// from `before`, at the time interpolated between the two steps, floored to a flick.
    pub(crate) fn crossings(&self, before: &[Option<f64>]) -> Vec<Raw> {
        let after = self.readings();
        let mut out = Vec::new();
        let h = self.step_flicks;
        let t0 = (self.step as i64 - 1) * h;
        let at_step = self.module.is("joint_velocity_crossing_at_step");
        for (((output, o), r0), r1) in self.watched.iter().zip(before).zip(&after) {
            let (Some(r0), Some(r1)) = (r0, r1) else {
                continue;
            };
            for level in &o.crossings {
                let direction = if *r0 < *level && *r1 >= *level {
                    1
                } else if *r0 > *level && *r1 <= *level {
                    -1
                } else {
                    continue;
                };
                let at = match at_step && o.read == Read::JointVelocity {
                    true => h as f64,
                    false => (level - r0) / (r1 - r0) * h as f64,
                };
                out.push(Raw {
                    kind: code("crossing").expect("a physics kind"),
                    a: o.from.clone(),
                    a_use: None,
                    b: None,
                    b_use: None,
                    payload: Payload::Crossing {
                        t: t0 + at.floor() as i64,
                        output: output.clone(),
                        level: *level,
                        direction,
                    },
                });
            }
        }
        out
    }

    pub(crate) fn pushes(&self, rb: &RigidBody) -> (Vector, Vec<Push>, u32) {
        let (mut net, mut contacts) = (Vector::ZERO, 0);
        let mut by_body: Vec<(&str, Vector, Vector)> = Vec::new();
        for c in rb.colliders() {
            for pair in self.world.contact_pairs_with(*c) {
                let (sign, other) = if pair.collider1 == *c {
                    (-1.0, pair.collider2)
                } else {
                    (1.0, pair.collider1)
                };
                let impulse = pair.total_impulse() * sign;
                net += impulse;
                contacts += u32::from(pair.has_any_active_contact());
                if !self.pushes_read {
                    continue;
                }
                let Some(u) = self.uses.get(&other) else {
                    continue;
                };
                let friction = pair
                    .solver_manifolds()
                    .iter()
                    .flat_map(|m| {
                        let links = &self.world.multibody_joints;
                        let linked = [m.data.rigid_body1, m.data.rigid_body2]
                            .iter()
                            .flatten()
                            .any(|h| links.rigid_body_link(*h).is_some());
                        let shares = if linked {
                            m.data.solver_contacts.len()
                        } else {
                            1
                        };
                        m.data.solver_contacts.iter().take(shares).filter_map(|c| {
                            let at = c.contact_indices()[0] as usize;
                            Some(m.points.get(at)?.data.warmstart_tangent_world)
                        })
                    })
                    .sum::<Vector>()
                    * -sign;
                match by_body.iter_mut().find(|(with, _, _)| *with == u.body) {
                    Some((_, v, f)) => {
                        *v += impulse;
                        *f += friction;
                    }
                    None => by_body.push((&u.body, impulse, friction)),
                }
            }
        }
        if by_body.is_empty() {
            return (net, Vec::new(), contacts);
        }
        by_body.sort_unstable_by_key(|(with, _, _)| *with);
        let pushes = by_body.into_iter().map(|(with, v, f)| Push {
            with: with.to_string(),
            impulse: [v.x, v.y, v.z].map(f64::from),
            friction: [f.x, f.y, f.z].map(f64::from),
        });
        (net, pushes.collect(), contacts)
    }

    /// #2248: what an output reads of body `rb` beside its pose and velocity: its mass, kg, its
    /// energy, J (kinetic plus its potential where it stands, −m g·p), and the pairs of shape
    /// uses it is one of that touch.
    pub(crate) fn measured(&self, rb: &RigidBody) -> BodyState {
        let energy =
            rb.kinetic_energy() + rb.gravitational_potential_energy(0.0, self.world.gravity);
        BodyState {
            mass: f64::from(rb.mass()),
            energy: f64::from(energy),
            ..BodyState::default()
        }
    }

    /// Every joint's state and readings, by ID.
    pub(crate) fn joint_states(&self) -> Vec<JointState> {
        let mut all: Vec<JointState> = self
            .joints
            .iter()
            .map(|(id, h, kind)| {
                let u = self
                    .world
                    .impulse_joints
                    .get(*h)
                    .map_or(0, |j| j.data.user_data);
                let (force, torque) = self.load(*h).unwrap_or_default();
                let velocity = self
                    .world
                    .impulse_joints
                    .get(*h)
                    .and_then(|j| self.speed((j.body1(), j.body2()), &j.data, *kind));
                JointState {
                    id: id.clone(),
                    turns: turns(u),
                    past: past(u),
                    given: given(u),
                    coordinate: self.coordinate(*h, *kind),
                    velocity,
                    force: f64::from(force),
                    torque: f64::from(torque),
                    motor: f64::from(self.motor_load(*h, *kind)),
                }
            })
            .collect();
        // #2310: the articulated joints among them, each at its place by ID.
        if !self.links.is_empty() {
            all.extend(self.link_states());
            all.sort_by(|a, b| a.id.cmp(&b.id));
        }
        self.planted_speeds(&mut all);
        all
    }

    fn planted_speeds(&self, all: &mut [JointState]) {
        let (coordinate, zero) = (
            self.module.is("joint_velocity_reads_coordinate"),
            self.module.is("joint_velocity_reads_zero"),
        );
        let from_last_step = self.module.is("joint_velocity_from_last_step");
        let rate = 1.0 / f64::from(self.world.integration_parameters.dt);
        for s in all.iter_mut().filter(|s| s.velocity.is_some()) {
            let last = self.last_coordinates.iter().find(|(id, _)| *id == s.id);
            if coordinate {
                s.velocity = s.coordinate;
            } else if zero {
                s.velocity = Some(0.0);
            } else if from_last_step {
                let before = last.map_or(0.0, |(_, c)| *c);
                s.velocity = s.coordinate.map(|c| (c - before) * rate);
            }
        }
    }

    pub(crate) fn hold_coordinates_after_step(&mut self) {
        if self.module.is("joint_velocity_from_last_step") {
            let states = self.joint_states().into_iter();
            self.coordinates_after_step =
                states.filter_map(|s| Some((s.id, s.coordinate?))).collect();
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::runner::Run;

    #[test]
    fn an_expr_alone_reads_the_contact_force_a_resting_cube_takes_from_the_floor() {
        let cube = json!({"kind": "dynamic", "shapes": [{"shape": "cube", "contact_material": "m"}],
                          "pose": {"pos": [0, 0.5, 0]}, "mass": 2});
        let floor = json!({"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}],
                           "pose": {"pos": [0, -0.1, 0]}});
        let reads = json!({"f": {"from": "cube", "read": "contact_force", "with": "floor"}});
        let world = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
            "gravity": [0, -9.81, 0], "mode": "dynamic",
            "capacity": {"bodies": 4, "shapes": 4, "joints": 1, "contacts": 16, "particles": 0},
            "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
            "shapes": {"cube": {"kind": "box", "half": [0.5, 0.5, 0.5]}, "floor": {"kind": "box", "half": [10, 0.1, 10]}},
            "bodies": {"cube": cube, "floor": floor},
            "outputs": {"weight": {"expr": "f", "unit": "N", "reads": reads}}});
        let call = json!({"call": "bake", "world": world, "steps": 120, "frame_rate": "120/1"});
        let run = Run::new(None).expect("the runner");
        let reply = run.answer(&call).expect("a bake reply");
        let last = reply["outputs"]["series"]["weight"]
            .as_array()
            .and_then(|s| s.last()?.as_f64());
        let weight = 2.0 * 9.81;
        assert!(
            last.is_some_and(|f| (f - weight).abs() < 0.01 * weight),
            "{last:?} N, not the cube's weight {weight} N: {}",
            reply["outputs"]
        );
    }
}
