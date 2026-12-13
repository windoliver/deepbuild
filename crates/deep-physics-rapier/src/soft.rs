#![cfg_attr(feature = "test-swap-soft-solver", allow(unused_imports, dead_code))]

use std::collections::BTreeMap;

use deep_canvas_physics::backend::{Canonical, SoftHeld, SoftState, PARTICLE_FIELDS};
use deep_canvas_physics::doc::{Force, ForceKind, Rule, Soft, Stiffness, World};
use deep_canvas_physics::occurrence::{self, Payload, Raw};
use deep_canvas_physics::wind::{self, Noise};
use deep_physics_vbd as vbd;
use rapier3d::parry::query::{DefaultQueryDispatcher, PersistentQueryDispatcher};
use rapier3d::parry::shape::Triangle;
use rapier3d::prelude::*;

use crate::planted::Kit;
use crate::{v3, Rapier, Twin};

#[cfg(not(feature = "test-swap-soft-solver"))]
pub const SOLVER: &str = "deep-physics-vbd vertex block descent";
#[cfg(feature = "test-swap-soft-solver")]
pub const SOLVER: &str = "deep xpbd particles, a test build (no contacts or tears)";
#[cfg(feature = "test-swap-soft-solver")]
pub(crate) use ours::Softs;

pub const VOLUME_STIFFER: f32 = 8.0;

const TAG: &[u8] = b"deep.soft@1";

const ITERATIONS: u32 = 2;

const REACH: f32 = 0.01;

#[cfg(not(feature = "test-swap-soft-solver"))]
#[derive(Clone, Debug, PartialEq)]
struct Held {
    particle: u32,
    body: RigidBodyHandle,
    local: Vector,
}

#[cfg(not(feature = "test-swap-soft-solver"))]
#[derive(Clone, Debug, PartialEq)]
struct Surface {
    id: String,
    addresses: Vec<String>,
    friction: f32,
    member: u32,
    collides: u32,
    faces: bool,
}

#[cfg(not(feature = "test-swap-soft-solver"))]
#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct Softs {
    solver: vbd::World,
    surfaces: Vec<Surface>,
    held: Vec<Held>,
    rule: Option<Rule>,
    pub(crate) no_volume: bool,
    blown: Vec<vbd::V>,
    stiffest: f64,
}

#[cfg(not(feature = "test-swap-soft-solver"))]
fn planted(s: &Soft, twin: Twin) -> Soft {
    let mut out = s.clone();
    match twin {
        Twin::Kit(Kit::SoftUnstepped) => {
            out.pins = (0..s.positions.len() as u32)
                .map(|particle| deep_canvas_physics::doc::Pin {
                    particle,
                    body: None,
                    point: None,
                })
                .collect();
        }
        Twin::Kit(Kit::InflateDropped) => out.inflate = 1.0,
        Twin::Kit(k @ (Kit::TearsLate | Kit::TearsEarly)) => {
            let times = if k == Kit::TearsLate { 2.0 } else { 0.5 };
            if let Some(t) = &mut out.tear {
                t.strain = t.strain.map(|x| times * x);
            }
        }
        _ => {}
    }
    out
}

#[cfg(not(feature = "test-swap-soft-solver"))]
fn stiffness(k: Stiffness, times: f32) -> vbd::Stiffness {
    vbd::Stiffness {
        hz: k.hz as f32 * times,
        damping_ratio: k.damping_ratio as f32,
    }
}

pub(crate) fn combine(r: Rule) -> CoefficientCombineRule {
    match r {
        Rule::Geometric => CoefficientCombineRule::GeometricMean,
        Rule::Average => CoefficientCombineRule::Average,
        Rule::Min => CoefficientCombineRule::Min,
        Rule::Max => CoefficientCombineRule::Max,
        Rule::Multiply => CoefficientCombineRule::Multiply,
    }
}

#[cfg(not(feature = "test-swap-soft-solver"))]
fn mixed(rule: Rule, a: f32, b: f32) -> f32 {
    match rule {
        Rule::Geometric => (a * b).sqrt(),
        Rule::Average => (a + b) / 2.0,
        Rule::Min => a.min(b),
        Rule::Max => a.max(b),
        Rule::Multiply => a * b,
    }
}

#[cfg(not(feature = "test-swap-soft-solver"))]
fn point(v: Vector) -> vbd::V {
    [v.x, v.y, v.z]
}

#[cfg(not(feature = "test-swap-soft-solver"))]
fn vector(p: vbd::V) -> Vector {
    Vector::new(p[0], p[1], p[2])
}

#[cfg(not(feature = "test-swap-soft-solver"))]
fn rigid_mass(b: &RigidBody, at: Vector, along: Vector) -> f32 {
    if !b.is_dynamic() {
        return f32::INFINITY;
    }
    let m = b.mass_properties();
    let arm = (at - m.world_com).cross(along);
    let spin = arm.dot(m.effective_world_inv_inertia * arm);
    let inv = m.effective_inv_mass.max_element() + spin;
    if inv > 0.0 {
        1.0 / inv
    } else {
        f32::INFINITY
    }
}

#[cfg(not(feature = "test-swap-soft-solver"))]
fn weights(t: &Triangle, p: Vector) -> [f32; 3] {
    let (e0, e1, e2) = (t.b - t.a, t.c - t.a, p - t.a);
    let (d00, d01, d11) = (e0.dot(e0), e0.dot(e1), e1.dot(e1));
    let (d20, d21) = (e2.dot(e0), e2.dot(e1));
    let det = d00 * d11 - d01 * d01;
    if det.abs() <= f32::EPSILON * d00 * d11 {
        return [1.0 / 3.0; 3];
    }
    let v = ((d11 * d20 - d01 * d21) / det).clamp(0.0, 1.0);
    let w = ((d00 * d21 - d01 * d20) / det).clamp(0.0, 1.0 - v);
    [1.0 - v - w, v, w]
}

#[cfg(not(feature = "test-swap-soft-solver"))]
impl Softs {
    pub(crate) fn build(
        &mut self,
        w: &World,
        world: &mut PhysicsWorld,
        handles: &BTreeMap<String, RigidBodyHandle>,
        twin: Twin,
    ) {
        self.solver = vbd::World::default();
        self.surfaces.clear();
        self.held.clear();
        self.rule = Some(w.friction_rule);
        self.stiffest = 0.0;
        let dt = world.integration_parameters.dt;
        for (id, s) in &w.soft {
            let s = planted(s, twin);
            let parts = [
                (&s.edges, s.stretch),
                (&s.shear_edges, s.shear),
                (&s.bend_edges, s.bend),
            ];
            for (edges, k) in parts {
                if !edges.is_empty() {
                    self.stiffest = self.stiffest.max(k.hz);
                }
            }
            let mut positions: Vec<vbd::V> = s.positions.iter().map(|p| point(v3(*p))).collect();
            let mut fixed = vec![false; positions.len()];
            for pin in &s.pins {
                let i = pin.particle as usize;
                let on = pin.body.as_ref().and_then(|b| handles.get(b));
                match (on, pin.point) {
                    (Some(b), Some(at)) => {
                        positions[i] = point(world.bodies[*b].position() * v3(at))
                    }
                    (None, Some(at)) => positions[i] = point(v3(at)),
                    _ => {}
                }
                fixed[i] |= on.is_none();
            }
            let tear = s.tear.map(|t| vbd::TearRule {
                strain: t.strain.map(|x| x as f32),
                force: t.force.map(|x| x as f32),
                blend: if t.smoothing > 0.0 {
                    (1.0 - deep_canvas::ops::exp(-f64::from(dt) / t.smoothing)) as f32
                } else {
                    1.0
                },
            });
            let volume = (s.closed() && !self.no_volume)
                .then(|| (s.inflate as f32, stiffness(s.stretch, VOLUME_STIFFER)));
            let spec = vbd::BodySpec {
                positions,
                masses: s.masses.iter().map(|m| *m as f32).collect(),
                fixed,
                stretch: s.edges.clone(),
                shear: s.shear_edges.clone(),
                bend: s.bend_edges.clone(),
                stretch_stiffness: stiffness(s.stretch, 1.0),
                shear_stiffness: stiffness(s.shear, 1.0),
                bend_stiffness: stiffness(s.bend, 1.0),
                triangles: s.triangles.clone(),
                volume,
                tension_only: s.tension_only,
                radius: s.particle_radius as f32,
                damping: s.damping as f32,
                self_contacts: s.self_contacts,
                member: s.member,
                collides: s.collides,
                tear,
            };
            let body = self.solver.add(&spec);
            let first = self.solver.bodies[body].first;
            for pin in &s.pins {
                if let Some(b) = pin.body.as_ref().and_then(|b| handles.get(b)) {
                    let at = vector(self.solver.x[(first + pin.particle) as usize]);
                    self.held.push(Held {
                        particle: first + pin.particle,
                        body: *b,
                        local: world.bodies[*b].position().inverse_transform_point(at),
                    });
                }
            }
            let m = s
                .material
                .as_ref()
                .map_or(&w.defaults, |m| &w.contact_materials[m]);
            self.surfaces.push(Surface {
                id: id.clone(),
                addresses: s.addresses.clone(),
                friction: m.friction as f32,
                member: s.member,
                collides: s.collides,
                faces: !s.triangles.is_empty(),
            });
        }
    }

    pub(crate) fn step(
        &mut self,
        world: &mut PhysicsWorld,
        hooks: &dyn PhysicsHooks,
        spent: &mut std::time::Duration,
    ) -> Vec<Raw> {
        if self.surfaces.is_empty() {
            crate::timed(spent, || world.step_with_events(hooks, &()));
            return Vec::new();
        }
        let mut torn = Vec::new();
        crate::timed(spent, || {
            let from: Vec<Vector> = self
                .held
                .iter()
                .map(|h| world.bodies[h.body].position() * h.local)
                .collect();
            world.step_with_events(hooks, &());
            let anchors: Vec<vbd::Anchor> = self
                .held
                .iter()
                .zip(&from)
                .map(|(h, from)| {
                    let b = &world.bodies[h.body];
                    let to = b.position() * h.local;
                    let along = (to - *from).normalize_or(Vector::Y);
                    vbd::Anchor {
                        particle: h.particle,
                        from: point(*from),
                        to: point(to),
                        mass: rigid_mass(b, to, along),
                    }
                })
                .collect();
            let (contacts, on) = self.contacts(world);
            let settings = vbd::Settings {
                h: world.integration_parameters.dt,
                substeps: self.substeps(world),
                iterations: ITERATIONS,
                gravity: point(world.gravity),
            };
            let r = self
                .solver
                .step(&settings, &anchors, &contacts, &self.blown);
            for (h, j) in self.held.iter().zip(&r.anchors) {
                let b = &mut world.bodies[h.body];
                if b.is_dynamic() {
                    let at = b.position() * h.local;
                    b.apply_impulse_at_point(vector(*j), at, true);
                }
            }
            for ((c, j), body) in contacts.iter().zip(&r.contacts).zip(&on) {
                if let Some(b) = body.and_then(|h| world.bodies.get_mut(h)) {
                    if b.is_dynamic() {
                        b.apply_impulse_at_point(vector(*j), vector(c.point), true);
                    }
                }
            }
            torn = r.torn;
        });
        self.tears(&torn)
    }

    fn substeps(&self, world: &PhysicsWorld) -> u32 {
        let most = world.integration_parameters.num_solver_iterations.max(1) as u32;
        let dt = f64::from(world.integration_parameters.dt);
        let need = (4.0 * self.stiffest * dt * (1.0 - 1e-6)).ceil();
        (need as u32).clamp(1, most)
    }

    pub(crate) fn blow<'a>(
        &mut self,
        winds: impl Iterator<Item = &'a Force>,
        t: f64,
        noise: Noise,
    ) {
        let s = &self.solver;
        self.blown = vec![[0.0; 3]; s.x.len()];
        for f in winds {
            let ForceKind::Wind(wind) = &f.kind else {
                continue;
            };
            let coefficient = wind.coefficient * f.strength;
            let on = self.surfaces.iter().zip(&s.bodies);
            let on = on.filter(|(u, _)| f.applies_to.contains(&u.id));
            for tri in on.flat_map(|(_, b)| &b.triangles) {
                let [a, b, c] = tri.map(|i| i as usize);
                let at = |i: usize| s.x[i].map(f64::from);
                let (xa, xb, xc) = (at(a), at(b), at(c));
                let centroid = [0, 1, 2].map(|k| (xa[k] + xb[k] + xc[k]) / 3.0);
                if !crate::forces::within(&f.region, vector(centroid.map(|x| x as f32))) {
                    continue;
                }
                let (u, v) = (
                    [0, 1, 2].map(|k| xb[k] - xa[k]),
                    [0, 1, 2].map(|k| xc[k] - xa[k]),
                );
                let n = [
                    u[1] * v[2] - u[2] * v[1],
                    u[2] * v[0] - u[0] * v[2],
                    u[0] * v[1] - u[1] * v[0],
                ];
                let twice = deep_canvas::ops::sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
                if twice <= 0.0 {
                    continue;
                }
                let moving = [0, 1, 2].map(|k| {
                    (f64::from(s.v[a][k]) + f64::from(s.v[b][k]) + f64::from(s.v[c][k])) / 3.0
                });
                let blowing = wind::at(wind, t, centroid, noise);
                let rel = [0, 1, 2].map(|k| blowing[k] - moving[k]);
                let across = (rel[0] * n[0] + rel[1] * n[1] + rel[2] * n[2]) / twice;
                let each = coefficient * 0.5 * across / 3.0;
                for i in [a, b, c] {
                    let w = f64::from(s.w[i]);
                    for (into, along) in self.blown[i].iter_mut().zip(n) {
                        *into += (each * along * w) as f32;
                    }
                }
            }
        }
    }

    fn contacts(&self, world: &PhysicsWorld) -> (Vec<vbd::Contact>, Vec<Option<RigidBodyHandle>>) {
        let mut out = Vec::new();
        let mut on = Vec::new();
        let dt = world.integration_parameters.dt;
        let rule = self.rule.unwrap_or(Rule::Average);
        for (b, surface) in self.solver.bodies.iter().zip(&self.surfaces) {
            if b.quarantined {
                continue;
            }
            let span = b.particles();
            let reach = |i: usize| b.radius + REACH + vbd::length(self.solver.v[i]) * dt;
            let mut lo = Vector::splat(f32::MAX);
            let mut hi = Vector::splat(f32::MIN);
            for i in span.clone() {
                let p = vector(self.solver.x[i]);
                let r = Vector::splat(reach(i));
                (lo, hi) = (lo.min(p - r), hi.max(p + r));
            }
            if !(lo.is_finite() && hi.is_finite()) {
                continue;
            }
            let groups = InteractionGroups::new(
                Group::from_bits_retain(surface.member),
                Group::from_bits_retain(surface.collides),
                InteractionTestMode::And,
            );
            let filter = QueryFilter::default().exclude_sensors().groups(groups);
            let q = world.query_pipeline_with_filter(filter);
            let mut near: Vec<(ColliderHandle, &Collider)> =
                q.intersect_aabb_conservative(Aabb::new(lo, hi)).collect();
            if near.is_empty() {
                continue;
            }
            near.sort_by_key(|(h, _)| h.into_raw_parts());
            for (_, c) in &near {
                let rigid = c.parent().and_then(|p| world.bodies.get(p).map(|b| (p, b)));
                let friction = mixed(rule, surface.friction, c.friction());
                let bounds = c.compute_aabb();
                let mut touch = |particles: [u32; 3], weights: [f32; 3], at: Vector, n: Vector| {
                    let (mass, velocity, handle) = match rigid {
                        Some((h, b)) => (rigid_mass(b, at, n), b.velocity_at_point(at), Some(h)),
                        None => (f32::INFINITY, Vector::ZERO, None),
                    };
                    out.push(vbd::Contact {
                        particles,
                        weights,
                        point: point(at),
                        normal: point(n),
                        surface_velocity: point(velocity),
                        friction,
                        mass,
                    });
                    on.push(handle);
                };
                for i in span.clone() {
                    if self.solver.w[i] == 0.0 || self.holds(i as u32, rigid.map(|r| r.0)) {
                        continue;
                    }
                    let p = vector(self.solver.x[i]);
                    let r = reach(i);
                    if !bounds.loosened(r).contains_local_point(p) {
                        continue;
                    }
                    let proj = c.shape().project_point(c.position(), p, false);
                    let d = p - proj.point;
                    let len = d.length();
                    if len <= 1e-7 {
                        continue;
                    }
                    let n = if proj.is_inside { -d / len } else { d / len };
                    let gap = if proj.is_inside { -len } else { len } - b.radius;
                    if gap < r - b.radius {
                        touch([i as u32; 3], [1.0, 0.0, 0.0], proj.point, n);
                    }
                }
                if !surface.faces {
                    continue;
                }
                let mut manifolds: Vec<rapier3d::parry::query::ContactManifold<(), ()>> =
                    Vec::new();
                for t in &b.triangles {
                    let [p0, p1, p2] = t.map(|k| vector(self.solver.x[k as usize]));
                    if t.iter().all(|k| self.solver.w[*k as usize] == 0.0) {
                        continue;
                    }
                    let r = t.iter().map(|k| reach(*k as usize)).fold(0.0f32, f32::max);
                    let tri = Triangle::new(p0, p1, p2);
                    if !tri.local_aabb().loosened(r).intersects(&bounds) {
                        continue;
                    }
                    manifolds.clear();
                    let pos12 = c.position();
                    if DefaultQueryDispatcher
                        .contact_manifolds(pos12, &tri, c.shape(), r, &mut manifolds, &mut None)
                        .is_err()
                    {
                        continue;
                    }
                    let deepest = manifolds
                        .iter()
                        .flat_map(|m| m.points.iter().map(move |pt| (m, pt)))
                        .min_by(|a, b| a.1.dist.total_cmp(&b.1.dist));
                    let Some((m, pt)) = deepest else {
                        continue;
                    };
                    let n = -m.local_n1;
                    if !n.is_finite() || n.length_squared() < 0.5 {
                        continue;
                    }
                    let at = *pos12 * pt.local_p2;
                    touch(*t, weights(&tri, pt.local_p1), at, n);
                }
            }
        }
        (out, on)
    }

    fn holds(&self, particle: u32, body: Option<RigidBodyHandle>) -> bool {
        body.is_some_and(|b| {
            self.held
                .iter()
                .any(|h| h.particle == particle && h.body == b)
        })
    }

    fn tears(&self, torn: &[u32]) -> Vec<Raw> {
        let mut rows: BTreeMap<usize, Vec<[String; 2]>> = BTreeMap::new();
        for k in torn {
            let sp = self.solver.springs[*k as usize];
            let b = sp.body as usize;
            let first = self.solver.bodies[b].first;
            let names = &self.surfaces[b].addresses;
            let (a, c) = ((sp.a - first) as usize, (sp.b - first) as usize);
            let (lo, hi) = (a.min(c), a.max(c));
            rows.entry(b)
                .or_default()
                .push([names[lo].clone(), names[hi].clone()]);
        }
        rows.into_iter()
            .filter_map(|(b, mut edges)| {
                edges.sort();
                Some(Raw {
                    kind: occurrence::code("tear")?,
                    a: self.surfaces[b].id.clone(),
                    a_use: None,
                    b: None,
                    b_use: None,
                    payload: Payload::Tear { edges },
                })
            })
            .collect()
    }

    pub(crate) fn canonical(&self, _: &PhysicsWorld) -> Vec<Canonical> {
        let mut out = Vec::new();
        for (b, s) in self.solver.bodies.iter().zip(&self.surfaces) {
            for (i, name) in b.particles().zip(&s.addresses) {
                let (p, v) = (self.solver.x[i], self.solver.v[i]);
                out.push(Canonical {
                    id: format!("{}#{name}", s.id),
                    values: vec![p[0], p[1], p[2], v[0], v[1], v[2]],
                    names: &PARTICLE_FIELDS,
                });
            }
        }
        out
    }

    pub(crate) fn read(&self, _: &PhysicsWorld) -> Vec<SoftState> {
        let back = |v: &vbd::V| v.map(f64::from);
        self.solver
            .bodies
            .iter()
            .zip(&self.surfaces)
            .map(|(b, s)| SoftState {
                id: s.id.clone(),
                positions: self.solver.x[b.particles()].iter().map(back).collect(),
                velocities: self.solver.v[b.particles()].iter().map(back).collect(),
            })
            .collect()
    }

    pub(crate) fn held(&self, _: &PhysicsWorld) -> Vec<SoftHeld> {
        self.solver
            .bodies
            .iter()
            .enumerate()
            .zip(&self.surfaces)
            .map(|((k, b), s)| SoftHeld {
                id: s.id.clone(),
                bodies: self.solver.pieces(k),
                particles: b.count as usize,
                volume_ratio: b.inflate().map(f64::from),
                volume_held: b.inflate().is_some(),
            })
            .collect()
    }

    pub(crate) fn particles(&self, _: &PhysicsWorld) -> usize {
        self.solver.particles()
    }

    pub(crate) fn quarantined(&self, _: &PhysicsWorld) -> Vec<String> {
        self.solver
            .bodies
            .iter()
            .zip(&self.surfaces)
            .filter(|(b, _)| b.quarantined)
            .map(|(_, s)| s.id.clone())
            .collect()
    }

    pub(crate) fn bytes(&self) -> Vec<u8> {
        if self.surfaces.is_empty() {
            return Vec::new();
        }
        let mut out = TAG.to_vec();
        self.solver.write_flat(&mut out);
        out
    }

    pub(crate) fn restore<'a>(&mut self, rest: &'a [u8]) -> &'a [u8] {
        let Some(after) = rest.strip_prefix(TAG) else {
            return rest;
        };
        self.solver.read_flat(after).unwrap_or(after)
    }
}

impl Rapier {
    /// The fault rows a step's soft bodies wrote: `nan` for each the engine newly quarantined for
    /// a non-finite state, and `capacity` once the engine's particles first pass
    /// `capacity.particles`, naming the soft body whose tear passed it; `before` and
    /// `quarantined` are the particles and quarantined bodies the step started with.
    pub(crate) fn soft_faults(&self, before: usize, quarantined: &[String]) -> Vec<Raw> {
        let fault = |a: &str, kind| Raw {
            kind: occurrence::code("fault").unwrap_or(u8::MAX),
            a: a.to_string(),
            a_use: None,
            b: None,
            b_use: None,
            payload: Payload::Fault { kind },
        };
        let now = self.soft.quarantined(&self.world);
        let mut out: Vec<Raw> = now
            .iter()
            .filter(|id| !quarantined.contains(id))
            .map(|id| fault(id, "nan"))
            .collect();
        let cap = self.particle_capacity;
        if self.soft.particles(&self.world) as u64 > cap && before as u64 <= cap {
            let tear = occurrence::code("tear");
            if let Some(r) = self.last.iter().rev().find(|r| Some(r.kind) == tear) {
                out.push(fault(&r.a, "capacity"));
            }
        }
        out
    }

    /// The engine's rigid bodies, none a soft body's own frame, and its joints.
    pub(crate) fn rigid_held(&self) -> (usize, usize) {
        let rigid = self.world.bodies.len();
        let joints =
            self.world.impulse_joints.iter().count() + self.world.multibody_joints.iter().count();
        (rigid, joints)
    }
}

/// #524 criterion 3's swapped solver, a test build: each soft body's particles stepped by our own
/// position-based solver after the engine steps the rigid world, each substep moving every free
/// particle by gravity, holding a particle pinned to a body at its anchor, then projecting each
/// edge to its rest length and a closed body to `inflate` times its rest volume, softened by
/// their frequencies (XPBD). It meets no contact and tears nothing.
#[cfg(feature = "test-swap-soft-solver")]
mod ours {
    use super::*;
    use serde_json::{json, Value};

    /// One soft body's particles: where each is, its velocity and inverse mass; its constraints;
    /// and the bodies some particles are pinned to, at a point in each body's frame.
    #[derive(Clone, Debug, Default, PartialEq)]
    struct Body {
        addresses: Vec<String>,
        x: Vec<Vector>,
        v: Vec<Vector>,
        w: Vec<f32>,
        edges: Vec<(usize, usize, f32, f32)>,
        attached: Vec<(usize, RigidBodyHandle, Vector)>,
        volume: Option<(Vec<[u32; 3]>, f32, f32)>,
        damping: f32,
    }

    fn volume(x: &[Vector], triangles: &[[u32; 3]]) -> f32 {
        let at = |i: u32| x[i as usize];
        triangles
            .iter()
            .map(|[a, b, c]| at(*a).dot(at(*b).cross(at(*c))) / 6.0)
            .sum()
    }

    #[derive(Clone, Debug, Default, PartialEq)]
    pub(crate) struct Softs {
        bodies: BTreeMap<String, Body>,
        pub(crate) no_volume: bool,
    }

    impl Softs {
        pub(crate) fn blow<'a>(&mut self, _: impl Iterator<Item = &'a Force>, _: f64, _: Noise) {}

        pub(crate) fn build(
            &mut self,
            w: &World,
            world: &mut PhysicsWorld,
            handles: &BTreeMap<String, RigidBodyHandle>,
            _: crate::Twin,
        ) {
            self.bodies.clear();
            for (id, s) in &w.soft {
                let x: Vec<Vector> = s.positions.iter().map(|p| v3(*p)).collect();
                let mut b = Body {
                    addresses: s.addresses.clone(),
                    v: vec![Vector::ZERO; x.len()],
                    w: s.masses.iter().map(|m| 1.0 / *m as f32).collect(),
                    damping: s.damping as f32,
                    ..Body::default()
                };
                for pin in &s.pins {
                    let i = pin.particle as usize;
                    match pin.body.as_ref().and_then(|id| handles.get(id)) {
                        Some(h) => {
                            let local = world.bodies[*h].position().inverse_transform_point(x[i]);
                            b.attached.push((i, *h, local));
                        }
                        None => b.w[i] = 0.0,
                    }
                }
                let kinds = [
                    (&s.edges, s.stretch),
                    (&s.shear_edges, s.shear),
                    (&s.bend_edges, s.bend),
                ];
                for (list, k) in kinds {
                    for [a, c] in list {
                        let (a, c) = (*a as usize, *c as usize);
                        b.edges.push((a, c, (x[a] - x[c]).length(), k.hz as f32));
                    }
                }
                if s.closed() && !self.no_volume {
                    let rest = volume(&x, &s.triangles);
                    b.volume = Some((
                        s.triangles.clone(),
                        rest * s.inflate as f32,
                        s.stretch.hz as f32 * VOLUME_STIFFER,
                    ));
                }
                b.x = x;
                self.bodies.insert(id.clone(), b);
            }
        }

        pub(crate) fn step(
            &mut self,
            world: &mut PhysicsWorld,
            hooks: &dyn PhysicsHooks,
            spent: &mut std::time::Duration,
        ) -> Vec<Raw> {
            crate::timed(spent, || world.step_with_events(hooks, &()));
            let n = world.integration_parameters.num_solver_iterations.max(1);
            let h = world.integration_parameters.dt / n as f32;
            let g = world.gravity;
            for b in self.bodies.values_mut() {
                for _ in 0..n {
                    let mut p: Vec<Vector> = (0..b.x.len())
                        .map(|i| {
                            if b.w[i] > 0.0 {
                                b.x[i] + (b.v[i] + g * h) * h
                            } else {
                                b.x[i]
                            }
                        })
                        .collect();
                    for (i, body, local) in &b.attached {
                        p[*i] = world.bodies[*body].position() * *local;
                    }
                    for (a, c, rest, hz) in &b.edges {
                        let (wa, wc) = (b.w[*a], b.w[*c]);
                        let d = p[*a] - p[*c];
                        let len = d.length();
                        if wa + wc == 0.0 || len == 0.0 {
                            continue;
                        }
                        let omega = 2.0 * std::f32::consts::PI * hz;
                        let lambda =
                            -(len - rest) / ((wa + wc) * (1.0 + 1.0 / (omega * omega * h * h)));
                        let n = d / len;
                        p[*a] += n * (wa * lambda);
                        p[*c] -= n * (wc * lambda);
                    }
                    if let Some((triangles, target, hz)) = &b.volume {
                        let mut grad = vec![Vector::ZERO; p.len()];
                        for [i, j, k] in triangles {
                            let (pi, pj, pk) = (p[*i as usize], p[*j as usize], p[*k as usize]);
                            grad[*i as usize] += pj.cross(pk) / 6.0;
                            grad[*j as usize] += pk.cross(pi) / 6.0;
                            grad[*k as usize] += pi.cross(pj) / 6.0;
                        }
                        let sum: f32 = (0..p.len())
                            .map(|i| b.w[i] * grad[i].length_squared())
                            .sum();
                        let omega = 2.0 * std::f32::consts::PI * hz;
                        if sum > 0.0 {
                            let lambda = -(volume(&p, triangles) - target)
                                / (sum * (1.0 + 1.0 / (omega * omega * h * h)));
                            for ((q, g), w) in p.iter_mut().zip(&grad).zip(&b.w) {
                                *q += *g * (w * lambda);
                            }
                        }
                    }
                    let keep = (1.0 - b.damping * h).max(0.0);
                    for ((q, x), v) in p.iter().zip(b.x.iter_mut()).zip(b.v.iter_mut()) {
                        *v = (*q - *x) / h * keep;
                        *x = *q;
                    }
                }
            }
            Vec::new()
        }

        pub(crate) fn canonical(&self, _: &PhysicsWorld) -> Vec<Canonical> {
            let mut out = Vec::new();
            for (id, b) in &self.bodies {
                for (i, a) in b.addresses.iter().enumerate() {
                    let (p, v) = (b.x[i], b.v[i]);
                    out.push(Canonical {
                        id: format!("{id}#{a}"),
                        values: vec![p.x, p.y, p.z, v.x, v.y, v.z],
                        names: &PARTICLE_FIELDS,
                    });
                }
            }
            out
        }

        pub(crate) fn read(&self, _: &PhysicsWorld) -> Vec<SoftState> {
            let back = |v: &Vector| [f64::from(v.x), f64::from(v.y), f64::from(v.z)];
            let state = |(id, b): (&String, &Body)| SoftState {
                id: id.clone(),
                positions: b.x.iter().map(back).collect(),
                velocities: b.v.iter().map(back).collect(),
            };
            self.bodies.iter().map(state).collect()
        }

        pub(crate) fn held(&self, _: &PhysicsWorld) -> Vec<SoftHeld> {
            let held = |(id, b): (&String, &Body)| SoftHeld {
                id: id.clone(),
                bodies: 1,
                particles: b.x.len(),
                volume_ratio: b.volume.as_ref().map(|(t, target, _)| {
                    f64::from(target / volume(&b.x, t).max(f32::MIN_POSITIVE))
                }),
                volume_held: b.volume.is_some(),
            };
            self.bodies.iter().map(held).collect()
        }

        pub(crate) fn particles(&self, _: &PhysicsWorld) -> usize {
            self.bodies.values().map(|b| b.x.len()).sum()
        }

        pub(crate) fn quarantined(&self, _: &PhysicsWorld) -> Vec<String> {
            Vec::new()
        }

        pub(crate) fn owner(&self, _: &PhysicsWorld, _: ColliderHandle) -> Option<&String> {
            None
        }

        pub(crate) fn bytes(&self) -> Vec<u8> {
            if self.bodies.is_empty() {
                return Vec::new();
            }
            let all: BTreeMap<&String, Value> = self
                .bodies
                .iter()
                .map(|(id, b)| {
                    let f = |v: &Vec<Vector>| {
                        v.iter()
                            .flat_map(|p| [p.x.to_bits(), p.y.to_bits(), p.z.to_bits()])
                            .collect::<Vec<_>>()
                    };
                    (id, json!({"x": f(&b.x), "v": f(&b.v)}))
                })
                .collect();
            let body = serde_json::to_vec(&all).expect("particles serialize");
            [
                TAG.to_vec(),
                (body.len() as u64).to_le_bytes().to_vec(),
                body,
            ]
            .concat()
        }

        pub(crate) fn restore<'a>(&mut self, rest: &'a [u8]) -> &'a [u8] {
            let Some(after) = rest.strip_prefix(TAG) else {
                return rest;
            };
            let (len, after) = after.split_at(8.min(after.len()));
            let len = u64::from_le_bytes(len.try_into().unwrap_or([0; 8])) as usize;
            let (body, after) = after.split_at(len.min(after.len()));
            let all: BTreeMap<String, Value> = serde_json::from_slice(body).unwrap_or_default();
            for (id, v) in all {
                let read = |k: &str| -> Vec<Vector> {
                    let bits: Vec<u32> = serde_json::from_value(v[k].clone()).unwrap_or_default();
                    bits.as_chunks::<3>()
                        .0
                        .iter()
                        .map(|c| {
                            Vector::new(
                                f32::from_bits(c[0]),
                                f32::from_bits(c[1]),
                                f32::from_bits(c[2]),
                            )
                        })
                        .collect()
                };
                if let Some(b) = self.bodies.get_mut(&id) {
                    (b.x, b.v) = (read("x"), read("v"));
                }
            }
            after
        }
    }
}
