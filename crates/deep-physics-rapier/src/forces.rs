//! A world's forces on Rapier in 3D (Force): each force's push on each body it applies to, from
//! the state at t(k), held over the step; and (#2098) the triangles a wind pushes, each box's
//! faces where its collider sits on its body.

use std::collections::BTreeMap;
use std::f32::consts::PI;

use deep_canvas_physics::backend::{Targets, WingState};
use deep_canvas_physics::doc::{Buoyancy, Force, ForceKind, Law, Region, Shape, Wing, World};
use deep_canvas_physics::wind::{self, Seen, Triangle};
use deep_canvas_physics::wing;
use rapier3d::prelude::*;

use crate::planted::Kit;
use crate::{back, laws, planted, pose, spring, v3, Rapier, Twin};

/// The triangles each wind of `w` pushes, by body, in the body's frame.
pub(crate) fn aero(w: &World) -> BTreeMap<String, Vec<Triangle>> {
    let winds = w.forces.values();
    let winds = winds.filter(|f| matches!(f.kind, ForceKind::Wind(_)));
    let faces = |id: &String| {
        let solid = w.bodies[id].shapes.iter().filter(|u| !u.sensor);
        let on = solid.flat_map(|u| {
            let Some(Shape::Box { half }) = w.shapes.get(&u.shape) else {
                return Vec::new();
            };
            let at = pose(&u.offset);
            let q = at.rotation;
            wind::faces(
                *half,
                back(at.translation),
                [q.x, q.y, q.z, q.w].map(f64::from),
            )
        });
        (id.clone(), on.collect())
    };
    let rigid = winds
        .flat_map(|f| &f.applies_to)
        .filter(|id| w.bodies.contains_key(*id));
    rigid.map(faces).collect()
}

/// Whether `p` is inside a force's `region`; everywhere is, with none.
pub(crate) fn within(region: &Option<Region>, p: Vector) -> bool {
    match region {
        None => true,
        Some(Region::Box { center, half }) => {
            let d = (p - v3(*center)).abs();
            let h = v3(*half);
            d.x <= h.x && d.y <= h.y && d.z <= h.z
        }
        Some(Region::Sphere { center, radius }) => (p - v3(*center)).length() <= *radius as f32,
    }
}

fn seen(rb: &RigidBody) -> Seen {
    let q = rb.rotation();
    Seen {
        pos: back(rb.translation()),
        rot: [q.x, q.y, q.z, q.w].map(f64::from),
        com: back(rb.center_of_mass()),
        linear: back(rb.linvel()),
        angular: back(rb.angvel()),
    }
}

impl Rapier {
    fn gusts(&self) -> wind::Noise {
        match self.twin {
            Twin::WindNoiseFromSin => planted::noise_from_sin,
            _ => wind::NOISE,
        }
    }

    fn air_at(&self, w: &Wing, p: [f64; 3]) -> [f64; 3] {
        let named = self
            .forces
            .iter()
            .find(|(id, _)| Some(id) == w.air.as_ref());
        let blows = named.filter(|(_, f)| within(&f.region, v3(p)));
        let Some(ForceKind::Wind(air)) = blows.map(|(_, f)| &f.kind) else {
            return [0.0; 3];
        };
        let t = wind::seconds(self.step, self.step_flicks);
        wind::at(air, t, p, self.gusts())
    }

    fn lifts(&self, f: &Force) -> Option<(RigidBodyHandle, wing::Push, bool)> {
        let w = f.wing()?;
        let h = self.handle_of(f.applies_to.first()?)?;
        let rb = &self.world.bodies[h];
        let body = seen(rb);
        let air = self.air_at(w, wing::point(w, &body));
        let planted = match self.twin {
            Twin::Wing(planted) => planted,
            _ => wing::Planted::None,
        };
        let flies = rb.is_enabled() && within(&f.region, rb.translation());
        let share = if flies { f.strength } else { 0.0 };
        let push = wing::push(w, air, &body, planted).scaled(share);
        Some((h, push, air != [0.0; 3]))
    }

    fn lift(&mut self) {
        let all: Vec<_> = self
            .forces
            .iter()
            .filter_map(|(_, f)| self.lifts(f))
            .collect();
        for (h, push, moving_air_wakes) in all {
            let rb = &mut self.world.bodies[h];
            rb.add_force(v3(push.force), moving_air_wakes);
            rb.add_torque(v3(push.torque), moving_air_wakes);
        }
    }

    pub(crate) fn wing_states(&self) -> Vec<WingState> {
        let forces = self.forces.iter();
        let wings = forces.filter_map(|(id, f)| Some((id, self.lifts(f)?.1)));
        wings
            .map(|(id, push)| WingState {
                id: id.clone(),
                lift_newtons: push.lift,
                drag_newtons: push.drag,
                alpha_deg: push.alpha,
            })
            .collect()
    }

    pub(crate) fn spring_half_kicks(&mut self, targets: &Targets) {
        if self.twin == Twin::Kit(Kit::SpringHeld) {
            return;
        }
        let half_step = self.world.integration_parameters.dt / 2.0;
        for (name, f) in &self.forces {
            let read = targets.forces.get(name);
            if f.channel.is_some() && read.is_none() {
                continue;
            }
            for id in &f.applies_to {
                let Some(h) = self.bodies.iter().find(|(b, _)| b == id).map(|(_, h)| *h) else {
                    continue;
                };
                let rb = &mut self.world.bodies[h];
                let Some(pull) = spring_pull(f, read, rb, self.twin) else {
                    continue;
                };
                let (m, v) = (rb.mass(), rb.linvel());
                rb.set_linvel(v + pull * (f.strength as f32 * half_step / m), true);
            }
        }
    }

    fn float(&mut self, f: &Force, b: &Buoyancy, id: &str) {
        let Some(h) = self.bodies.iter().find(|(x, _)| x == id).map(|(_, h)| *h) else {
            return;
        };
        let (rb, colliders) = (&self.world.bodies[h], &self.world.colliders);
        let deactivated = rb.is_sleeping() && !rb.is_enabled();
        if !rb.is_dynamic() || deactivated || !within(&f.region, rb.translation()) {
            return;
        }
        let (n, at, g) = (v3(b.normal), v3(b.point), self.world.gravity);
        let whole = self.twin == Twin::Kit(Kit::WholeUnderwater);
        let mut lifts = Vec::new();
        for c in rb.colliders().iter().filter_map(|c| colliders.get(*c)) {
            let Some(ball) = c.shape().as_ball().filter(|_| !c.is_sensor()) else {
                continue;
            };
            let (r, centre) = (ball.radius, c.translation());
            let depth = (r - (centre - at).dot(n)).clamp(0.0, 2.0 * r);
            if depth <= 0.0 {
                continue;
            }
            let (under, below) = if whole {
                (4.0 / 3.0 * PI * r * r * r, 0.0)
            } else {
                let cap = PI * depth * depth * (3.0 * r - depth) / 3.0;
                let s = 2.0 * r - depth;
                (cap, 3.0 * s * s / (4.0 * (3.0 * r - depth)))
            };
            lifts.push((-g * (b.fluid_density as f32 * under), centre - n * below));
        }
        if lifts.is_empty() {
            return;
        }
        let k = f.strength as f32;
        let rb = &mut self.world.bodies[h];
        for (lift, point) in lifts {
            rb.add_force_at_point(lift * k, point, true);
        }
        let flow = rb.linvel() - v3(b.flow);
        rb.add_force(-flow * (rb.mass() * b.linear_drag as f32 * k), true);
        let spin = rb.mass_properties().effective_angular_inertia() * rb.angvel();
        rb.add_torque(-spin * (b.angular_drag as f32 * k), true);
    }

    /// Each force's push on each body it applies to, from the state at t(k), held over the step.
    /// A drag's medium or a spring's point that reads a channel is what `targets` holds for the
    /// force at this step's time (#2371), and with nothing read the force pushes nothing.
    pub(crate) fn push(&mut self, targets: &Targets) {
        for (_, h) in &self.bodies {
            self.world.bodies[*h].reset_forces(false);
            self.world.bodies[*h].reset_torques(false);
        }
        let t = deep_canvas_physics::wind::seconds(self.step, self.step_flicks);
        let noise = self.gusts();
        let (twin, dt) = (self.twin, self.world.integration_parameters.dt);
        if twin == Twin::Kit(Kit::SpringHeld) {
            self.world.integration_parameters.num_solver_iterations = 4;
        }
        let substeps = match twin {
            Twin::Kit(Kit::DragEachSubstep) => {
                self.world.integration_parameters.num_solver_iterations as f32
            }
            _ => 1.0,
        };
        for (name, f) in &self.forces {
            let read = targets.forces.get(name);
            if f.channel.is_some() && read.is_none() {
                continue;
            }
            // #1931: where the bodies a pair law applies to stand, in canonical order.
            let pairs = matches!(f.kind, ForceKind::Law(Law::LennardJones { .. }));
            let all = f.applies_to.iter().filter(|_| pairs);
            let live = all.map(|id| {
                &self.world.bodies[self.handle_of(id).expect("a body the world declares")]
            });
            let stands: Vec<Vector> = live
                .filter(|rb| rb.is_enabled() && within(&f.region, rb.translation()))
                .map(|rb| rb.translation())
                .collect();
            for id in &f.applies_to {
                let Some(h) = self.handle_of(id) else {
                    continue;
                };
                let rb = &mut self.world.bodies[h];
                let p = rb.translation();
                let inside = within(&f.region, p);
                // #2371: a deactivated body sleeps, and no force wakes it.
                let deactivated = rb.is_sleeping() && !rb.is_enabled();
                if !rb.is_dynamic() || deactivated || !inside {
                    continue;
                }
                let (m, v) = (rb.mass(), rb.linvel());
                let force = match &f.kind {
                    ForceKind::Wind(_) => {
                        let on = self.aero.get(id).map_or(&[][..], Vec::as_slice);
                        let (force, torque) =
                            deep_canvas_physics::wind::push(f, t, &seen(rb), on, noise);
                        rb.add_torque(v3(torque) * f.strength as f32, true);
                        v3(force)
                    }
                    ForceKind::Uniform { accel } => v3(*accel) * m,
                    ForceKind::Drag {
                        linear,
                        quadratic,
                        medium,
                    } => {
                        let rel = v - v3(*read.unwrap_or(medium));
                        let drag =
                            -rel * (m * *linear as f32) - rel * (rel.length() * *quadratic as f32);
                        drag * substeps
                    }
                    ForceKind::SpringToPoint { .. } if twin == Twin::Kit(Kit::SpringHeld) => {
                        let Some(pull) = spring_pull(f, read, rb, twin) else {
                            continue;
                        };
                        pull
                    }
                    ForceKind::SpringToPoint { .. }
                    | ForceKind::Buoyancy(_)
                    | ForceKind::Wing(_) => continue,
                    // #1931: a law takes the strength itself, since a magnetic turn scales its
                    // field, never its push.
                    ForceKind::Law(law) => {
                        let at = (p, v, rb.angvel(), m);
                        let push = laws::push(law, twin, f.strength as f32, at, &stands, dt);
                        rb.add_force(push, true);
                        continue;
                    }
                };
                rb.add_force(force * f.strength as f32, true);
            }
        }
        self.lift();
        let winds = self.forces.iter().map(|(_, f)| f);
        let winds = winds.filter(|f| matches!(f.kind, ForceKind::Wind(_)));
        self.soft.blow(winds, t, noise);
        let floats: Vec<(Force, Buoyancy)> = self
            .forces
            .iter()
            .filter_map(|(_, f)| match &f.kind {
                ForceKind::Buoyancy(b) => Some((f.clone(), b.clone())),
                _ => None,
            })
            .collect();
        for (f, b) in &floats {
            for id in &f.applies_to {
                self.float(f, b, id);
            }
        }
    }
}

fn spring_pull(f: &Force, read: Option<&[f64; 3]>, rb: &RigidBody, twin: Twin) -> Option<Vector> {
    let ForceKind::SpringToPoint {
        point,
        hz,
        damping_ratio,
        max_force,
    } = &f.kind
    else {
        return None;
    };
    let p = rb.translation();
    let deactivated = rb.is_sleeping() && !rb.is_enabled();
    if !rb.is_dynamic() || deactivated || !within(&f.region, p) {
        return None;
    }
    let (k, c) = spring(*hz, *damping_ratio);
    let m = match twin {
        Twin::Kit(Kit::SpringMassless) => 1.0,
        _ => rb.mass(),
    };
    let pull = ((v3(*read.unwrap_or(point)) - p) * k - rb.linvel() * c) * m;
    Some(match max_force {
        Some(max) if pull.length() > *max as f32 => pull * (*max as f32 / pull.length()),
        _ => pull,
    })
}
