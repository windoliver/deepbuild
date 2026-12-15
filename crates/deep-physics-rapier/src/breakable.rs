use std::borrow::Cow;
use std::collections::HashMap;

use deep_canvas::ops;
use deep_canvas_physics::backend::{rotate, Canonical, ShapeRef};
use deep_canvas_physics::breakable::{Bond, Graph, Loaded};
use deep_canvas_physics::doc::{Breakable, Load, Material, Refusal, World};
use deep_canvas_physics::occurrence::{code, Payload, Raw};
use rapier3d::parry::shape::ConvexPolyhedron;
use rapier3d::prelude::*;
use serde_json::{json, Value};

use crate::{back, pose, refusal, soft::combine, v3};

const INSET: f32 = 0.9995;

pub const SHIFT_FIELDS: [&str; 3] = ["shift.x", "shift.y", "shift.z"];

pub(crate) struct Piece {
    pub collider: ColliderHandle,
    pub mass: f64,
    pub centre: [f64; 3],
}

pub(crate) struct One {
    pub id: String,
    pub doc: Breakable,
    pub graph: Graph,
    pub pieces: Vec<Piece>,
    pub anchored: Vec<bool>,
    pub slots: Vec<RigidBodyHandle>,
    pub of: Vec<u32>,
    pub used: u32,
    pub passes: u32,
    pub first: Option<u64>,
    pub carried: Vec<f64>,
}

#[derive(Default)]
pub(crate) struct Breakables {
    pub all: Vec<One>,
    owner: HashMap<ColliderHandle, (usize, usize)>,
    built: Option<crate::delta::Reference>,
}

pub fn slot_name(id: &str, slot: usize) -> String {
    if slot == 0 {
        id.to_string()
    } else {
        format!("{id}#{slot}")
    }
}

pub fn piece_name(id: &str, piece: &str) -> String {
    format!("{id}#{piece}")
}

fn row(kind: &str, a: String, b: Option<String>, payload: Payload) -> Raw {
    Raw {
        kind: code(kind).expect("a physics kind"),
        a,
        a_use: None,
        b,
        b_use: None,
        payload,
    }
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn hull2(mut p: Vec<[f64; 2]>) -> Vec<[f64; 2]> {
    p.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
    p.dedup();
    if p.len() < 3 {
        return p;
    }
    let cross = |o: [f64; 2], a: [f64; 2], b: [f64; 2]| {
        (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    };
    let mut lower: Vec<[f64; 2]> = Vec::new();
    for q in &p {
        while lower.len() >= 2 && cross(lower[lower.len() - 2], lower[lower.len() - 1], *q) <= 0.0 {
            lower.pop();
        }
        lower.push(*q);
    }
    let mut upper: Vec<[f64; 2]> = Vec::new();
    for q in p.iter().rev() {
        while upper.len() >= 2 && cross(upper[upper.len() - 2], upper[upper.len() - 1], *q) <= 0.0 {
            upper.pop();
        }
        upper.push(*q);
    }
    lower.pop();
    upper.pop();
    lower.extend(upper);
    lower
}

fn clip(subject: &[[f64; 2]], by: &[[f64; 2]]) -> Vec<[f64; 2]> {
    let mut out = subject.to_vec();
    for i in 0..by.len() {
        if out.is_empty() {
            break;
        }
        let (a, b) = (by[i], by[(i + 1) % by.len()]);
        let side = |p: [f64; 2]| (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
        let input = std::mem::take(&mut out);
        for j in 0..input.len() {
            let (p, q) = (input[j], input[(j + 1) % input.len()]);
            let (sp, sq) = (side(p), side(q));
            if sp >= 0.0 {
                out.push(p);
            }
            if (sp >= 0.0) != (sq >= 0.0) {
                let t = sp / (sp - sq);
                out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
            }
        }
    }
    out
}

fn area2(p: &[[f64; 2]]) -> f64 {
    let n = p.len();
    if n < 3 {
        return 0.0;
    }
    let twice: f64 = (0..n)
        .map(|i| p[i][0] * p[(i + 1) % n][1] - p[(i + 1) % n][0] * p[i][1])
        .sum();
    (twice / 2.0).abs()
}

pub(crate) fn shared(a: &[[f64; 3]], b: &[[f64; 3]]) -> ([f64; 3], f64) {
    let to = |p: &[[f64; 3]]| {
        p.iter()
            .map(|x| Vector::new(x[0] as f32, x[1] as f32, x[2] as f32))
            .collect::<Vec<_>>()
    };
    let (pa, pb) = (
        ConvexPolyhedron::from_convex_hull(&to(a)),
        ConvexPolyhedron::from_convex_hull(&to(b)),
    );
    let mut axes: Vec<[f64; 3]> = Vec::new();
    for (poly, sign) in [(&pa, 1.0), (&pb, -1.0)] {
        if let Some(poly) = poly {
            for f in poly.faces() {
                axes.push([f.normal.x, f.normal.y, f.normal.z].map(|x| f64::from(x) * sign));
            }
        }
    }
    let extent = |p: &[[f64; 3]], n: [f64; 3]| {
        p.iter()
            .map(|x| dot(*x, n))
            .fold((f64::MAX, f64::MIN), |(lo, hi), d| (lo.min(d), hi.max(d)))
    };
    let mut best: Option<([f64; 3], f64)> = None;
    for n in axes {
        let len = dot(n, n).sqrt();
        if len == 0.0 {
            continue;
        }
        let n = n.map(|x| x / len);
        let (_, a_hi) = extent(a, n);
        let (b_lo, _) = extent(b, n);
        let gap = b_lo - a_hi;
        if best.is_none_or(|(_, g)| gap > g) {
            best = Some((n, gap));
        }
    }
    let Some((n, _)) = best else {
        return ([0.0, 1.0, 0.0], 0.0);
    };
    let size = a
        .iter()
        .chain(b)
        .map(|x| x.iter().map(|c| c.abs()).fold(0.0, f64::max))
        .fold(0.0, f64::max);
    let tol = 1e-4 * size.max(1e-3);
    let (_, a_hi) = extent(a, n);
    let (b_lo, _) = extent(b, n);
    let helper = if n[0].abs() < 0.9 {
        [1.0, 0.0, 0.0]
    } else {
        [0.0, 1.0, 0.0]
    };
    let cross = |x: [f64; 3], y: [f64; 3]| {
        [
            x[1] * y[2] - x[2] * y[1],
            x[2] * y[0] - x[0] * y[2],
            x[0] * y[1] - x[1] * y[0],
        ]
    };
    let u = cross(n, helper);
    let ul = dot(u, u).sqrt();
    let u = u.map(|x| x / ul);
    let v = cross(n, u);
    let face = |p: &[[f64; 3]], at: f64| {
        hull2(
            p.iter()
                .filter(|x| (dot(**x, n) - at).abs() <= tol)
                .map(|x| [dot(*x, u), dot(*x, v)])
                .collect(),
        )
    };
    let (fa, fb) = (face(a, a_hi), face(b, b_lo));
    if fa.len() < 3 || fb.len() < 3 {
        return (n, 0.0);
    }
    (n, area2(&clip(&fa, &fb)))
}

fn pushes(one: &One, world: &PhysicsWorld) -> (Vec<[f64; 3]>, Vec<f64>) {
    let mut hits: Vec<(usize, Option<RigidBodyHandle>, [f64; 3], f32)> = Vec::new();
    for (k, p) in one.pieces.iter().enumerate() {
        for pair in world.contact_pairs_with(p.collider) {
            let (sign, other) = if pair.collider1 == p.collider {
                (-1.0, pair.collider2)
            } else {
                (1.0, pair.collider1)
            };
            let j = back(pair.total_impulse()).map(|x| x * sign);
            let near = pair
                .manifolds()
                .iter()
                .flat_map(|m| m.points.iter())
                .map(|c| c.dist)
                .fold(f32::INFINITY, f32::min);
            hits.push((
                k,
                world.colliders.get(other).and_then(|c| c.parent()),
                j,
                near,
            ));
        }
    }
    let slack = world.integration_parameters.allowed_linear_error();
    let pushing =
        |h: &&(usize, Option<RigidBodyHandle>, [f64; 3], f32)| h.1.is_some() && dot(h.2, h.2) > 0.0;
    let mut vector = vec![[0.0f64; 3]; one.pieces.len()];
    let mut size = vec![0.0f64; one.pieces.len()];
    for h in &hits {
        let first = hits
            .iter()
            .filter(pushing)
            .filter(|f| f.1 == h.1)
            .min_by(|a, b| a.3.total_cmp(&b.3));
        let k = match first {
            Some(f) if h.3 > f.3 + slack => f.0,
            _ => h.0,
        };
        for (v, x) in vector[k].iter_mut().zip(h.2) {
            *v += x;
        }
        size[k] += ops::sqrt(dot(h.2, h.2));
    }
    (vector, size)
}

impl Breakables {
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn build(
        &mut self,
        w: &World,
        world: &mut PhysicsWorld,
        bodies: &mut Vec<(String, RigidBodyHandle)>,
        uses: &mut HashMap<ColliderHandle, ShapeRef>,
        sleep: f64,
        out: &mut Vec<Refusal>,
    ) {
        self.all.clear();
        self.owner.clear();
        for (id, b) in &w.breakables {
            let p = format!("breakables/{id}");
            let m: &Material = b
                .material
                .as_ref()
                .and_then(|m| w.contact_materials.get(m))
                .unwrap_or(&w.defaults);
            let Some(density) = m.density else {
                out.push(refusal("physics.missing_field", format!("{p}/contact_material"), Value::Null,
                    format!("breakable {id} needs a contact material with a density, which gives each piece its mass")));
                continue;
            };
            let anchored = b.anchored();
            let fixed = anchored.iter().any(|a| *a);
            let n = b.fracture.pieces.len();
            let slots_n = 1 + (b.max_active as usize).min(n);
            let sleeps = w.solver.sleep.on;
            let body = |fixed: bool, on: bool| {
                let builder = if fixed {
                    RigidBodyBuilder::fixed()
                } else {
                    RigidBodyBuilder::dynamic()
                };
                let mut rb = builder
                    .pose(pose(&b.at))
                    .can_sleep(sleeps)
                    .enabled(on)
                    .build();
                let a = rb.activation_mut();
                a.normalized_linear_threshold = (w.solver.sleep.speed / sleep) as f32;
                a.time_until_sleep = w.solver.sleep.time as f32;
                rb
            };
            let mut slots = Vec::with_capacity(slots_n);
            slots.push(world.bodies.insert(body(fixed, true)));
            for _ in 1..slots_n {
                slots.push(world.bodies.insert(body(false, false)));
            }
            let mut pieces = Vec::with_capacity(n);
            let mut bad = false;
            for (i, piece) in b.fracture.pieces.iter().enumerate() {
                let mid = v3([0, 1, 2].map(|k| {
                    piece.hull.iter().map(|x| x[k]).sum::<f64>() / piece.hull.len().max(1) as f64
                }));
                let pts: Vec<Vector> = piece.hull.iter().map(|x| (v3(*x) - mid) * INSET).collect();
                let Some(c) = ColliderBuilder::convex_hull(&pts) else {
                    out.push(refusal("out_of_range", format!("{p}/pieces"), json!(piece.name),
                        format!("piece {} of breakable {id}'s fracture asset builds no hull: its points are flat", piece.name)));
                    bad = true;
                    continue;
                };
                let c = c
                    .translation(mid)
                    .density(density as f32)
                    .friction(m.friction as f32)
                    .restitution(m.restitution as f32)
                    .friction_combine_rule(combine(w.friction_rule))
                    .restitution_combine_rule(combine(w.restitution_rule))
                    .collision_groups(InteractionGroups::new(
                        Group::from_bits_retain(b.member),
                        Group::from_bits_retain(b.collides),
                        InteractionTestMode::And,
                    ));
                let mp = c.mass_properties.mass_properties(&*c.shape);
                let h = world
                    .colliders
                    .insert_with_parent(c, slots[0], &mut world.bodies);
                uses.insert(
                    h,
                    ShapeRef {
                        body: id.clone(),
                        index: i,
                    },
                );
                self.owner.insert(h, (self.all.len(), i));
                pieces.push(Piece {
                    collider: h,
                    mass: f64::from(mp.mass()),
                    centre: back(mp.local_com + mid),
                });
            }
            if bad {
                continue;
            }
            let mut bonds = Vec::with_capacity(b.fracture.bonds.len());
            for link in &b.fracture.bonds {
                let (normal, area) = shared(
                    &b.fracture.pieces[link.a].hull,
                    &b.fracture.pieces[link.b].hull,
                );
                let Some(strength) = b.modes(link, &w.contact_materials) else {
                    continue;
                };
                let (ca, cb) = (pieces[link.a].centre, pieces[link.b].centre);
                let length = ops::sqrt(dot(
                    [0, 1, 2].map(|k| cb[k] - ca[k]),
                    [0, 1, 2].map(|k| cb[k] - ca[k]),
                ));
                bonds.push(Bond {
                    a: link.a,
                    b: link.b,
                    normal,
                    area,
                    length,
                    strength,
                });
            }
            for (k, h) in slots.iter().enumerate() {
                bodies.push((slot_name(id, k), *h));
            }
            self.all.push(One {
                id: id.clone(),
                doc: b.clone(),
                graph: Graph::new(bonds, n),
                pieces,
                anchored,
                slots,
                of: vec![0; n],
                used: 1,
                passes: 0,
                first: None,
                carried: vec![0.0; n],
            });
            let last = self.all.len() - 1;
            let mut rows = Vec::new();
            self.split(last, 0, world, uses, &mut rows);
        }
    }

    fn split(
        &mut self,
        i: usize,
        slot: u32,
        world: &mut PhysicsWorld,
        uses: &mut HashMap<ColliderHandle, ShapeRef>,
        rows: &mut Vec<Raw>,
    ) {
        let one = &mut self.all[i];
        let members: Vec<usize> = (0..one.pieces.len())
            .filter(|p| one.of[*p] == slot)
            .collect();
        let groups = one.graph.groups(one.pieces.len(), &members);
        if groups.len() < 2 {
            return;
        }
        let keep = groups
            .iter()
            .position(|g| g.iter().any(|p| one.anchored[*p]))
            .unwrap_or_else(|| {
                let most = groups.iter().map(Vec::len).max().unwrap_or(0);
                groups.iter().position(|g| g.len() == most).unwrap_or(0)
            });
        let from = one.slots[slot as usize];
        let (pose_from, lin, ang, com) = {
            let rb = &world.bodies[from];
            (
                *rb.position(),
                rb.linvel(),
                rb.angvel(),
                rb.center_of_mass(),
            )
        };
        for (g, group) in groups.iter().enumerate() {
            if g == keep {
                continue;
            }
            if one.used as usize >= one.slots.len() {
                rows.push(row(
                    "fault",
                    one.id.clone(),
                    None,
                    Payload::Fault { kind: "capacity" },
                ));
                continue;
            }
            let to_slot = one.used;
            one.used += 1;
            let to = one.slots[to_slot as usize];
            let mass: f64 = group.iter().map(|p| one.pieces[*p].mass).sum();
            let local = [0, 1, 2].map(|k| {
                group
                    .iter()
                    .map(|p| one.pieces[*p].centre[k] * one.pieces[*p].mass)
                    .sum::<f64>()
                    / mass.max(f64::MIN_POSITIVE)
            });
            let centroid = pose_from * v3(local);
            let anchored = group.iter().any(|p| one.anchored[*p]);
            {
                let rb = &mut world.bodies[to];
                rb.set_position(pose_from, true);
                rb.set_body_type(
                    if anchored {
                        RigidBodyType::Fixed
                    } else {
                        RigidBodyType::Dynamic
                    },
                    true,
                );
                rb.set_enabled(true);
                if !anchored {
                    rb.set_linvel(lin + ang.cross(centroid - com), true);
                    rb.set_angvel(if one.doc.spin { ang } else { Vector::ZERO }, true);
                }
            }
            for p in group {
                one.of[*p] = to_slot;
                let c = one.pieces[*p].collider;
                world.colliders.set_parent(c, Some(to), &mut world.bodies);
                if let Some(u) = uses.get_mut(&c) {
                    u.body = slot_name(&one.id, to_slot as usize);
                }
            }
            world.bodies[to].recompute_mass_properties_from_colliders(&world.colliders);
        }
        world.bodies[from].recompute_mass_properties_from_colliders(&world.colliders);
        world.bodies[from].wake_up(true);
    }

    fn awake(&self, one: &One, world: &PhysicsWorld) -> bool {
        if one.anchored.iter().any(|a| *a) {
            return true;
        }
        let live = |h: RigidBodyHandle| {
            let rb = &world.bodies[h];
            rb.is_enabled() && rb.is_dynamic() && !rb.is_sleeping()
        };
        if one.slots[..one.used as usize].iter().any(|h| live(*h)) {
            return true;
        }
        one.pieces.iter().any(|p| {
            world.contact_pairs_with(p.collider).any(|pair| {
                let other = if pair.collider1 == p.collider {
                    pair.collider2
                } else {
                    pair.collider1
                };
                pair.has_any_active_contact()
                    && world
                        .colliders
                        .get(other)
                        .and_then(|c| c.parent())
                        .is_some_and(live)
            })
        })
    }

    pub(crate) fn after(
        &mut self,
        world: &mut PhysicsWorld,
        step: u64,
        uses: &mut HashMap<ColliderHandle, ShapeRef>,
        plant: Plant,
    ) -> Vec<Raw> {
        let mut rows = Vec::new();
        let dt = f64::from(world.integration_parameters.dt);
        let g = back(world.gravity);
        for i in 0..self.all.len() {
            let one = &self.all[i];
            let n = one.pieces.len();
            let (vector, size) = pushes(one, world);
            let loaded: Vec<Loaded> = match one.doc.load.clone() {
                Load::Contact => {
                    self.all[i].passes = 0;
                    let carried = plant.carries(&mut self.all[i], &size);
                    self.all[i].graph.contact(&carried, dt)
                }
                Load::Stress {
                    iterations,
                    gravity,
                } => {
                    if !self.awake(one, world) {
                        self.all[i].passes = 0;
                        Vec::new()
                    } else {
                        let one = &mut self.all[i];
                        let mut load = vec![[0.0f64; 3]; n];
                        for (k, p) in one.pieces.iter().enumerate() {
                            let q = *world.bodies[one.slots[one.of[k] as usize]].rotation();
                            let mut f = vector[k].map(|x| x / dt);
                            if gravity {
                                for d in 0..3 {
                                    f[d] += p.mass * g[d];
                                }
                            }
                            load[k] = rotate([-q.x, -q.y, -q.z, q.w].map(f64::from), f);
                        }
                        let all: Vec<usize> = (0..n).collect();
                        for group in one.graph.groups(n, &all) {
                            let mass: f64 = group.iter().map(|p| one.pieces[*p].mass).sum();
                            if mass <= 0.0 || group.iter().any(|p| one.anchored[*p]) {
                                continue;
                            }
                            let net =
                                [0, 1, 2].map(|d| group.iter().map(|p| load[*p][d]).sum::<f64>());
                            for p in &group {
                                for d in 0..3 {
                                    load[*p][d] -= one.pieces[*p].mass * net[d] / mass;
                                }
                            }
                        }
                        one.passes = iterations;
                        one.graph.stress(&one.anchored, &load, iterations)
                    }
                }
            };
            let mut touched: Vec<u32> = Vec::new();
            for l in &loaded {
                let one = &mut self.all[i];
                one.graph.sever(l.bond);
                let bond = &one.graph.bonds[l.bond];
                let (a, b) = (
                    &one.doc.fracture.pieces[bond.a].name,
                    &one.doc.fracture.pieces[bond.b].name,
                );
                rows.push(row(
                    "break",
                    piece_name(&one.id, a),
                    Some(piece_name(&one.id, b)),
                    Payload::Bond {
                        stress: l.stress as f32,
                        strength: l.strength as f32,
                    },
                ));
                one.first.get_or_insert(step);
                let slot = one.of[bond.a];
                if !touched.contains(&slot) {
                    touched.push(slot);
                }
            }
            touched.sort_unstable();
            for slot in touched {
                self.split(i, slot, world, uses, &mut rows);
            }
        }
        rows
    }

    pub(crate) fn canonical(&self) -> Vec<Canonical> {
        let mut out = Vec::new();
        for one in &self.all {
            if !matches!(one.doc.load, Load::Stress { .. }) {
                continue;
            }
            for (piece, shift) in one.doc.fracture.pieces.iter().zip(&one.graph.shifts) {
                out.push(Canonical {
                    id: format!("{}#{}", one.id, piece.name),
                    values: shift.to_vec(),
                    names: &SHIFT_FIELDS,
                });
            }
        }
        out
    }

    pub(crate) fn keep_built(&mut self, state: Vec<u8>) {
        self.built = Some(crate::delta::Reference::new(state));
    }

    pub(crate) fn thin(&self, state: Vec<u8>) -> Vec<u8> {
        match &self.built {
            Some(r) => miniz_oxide::deflate::compress_to_vec(&r.encode(&state), 6),
            None => state,
        }
    }

    pub(crate) fn whole<'a>(&self, state: &'a [u8]) -> Option<std::borrow::Cow<'a, [u8]>> {
        match &self.built {
            Some(r) => miniz_oxide::inflate::decompress_to_vec(state)
                .ok()
                .and_then(|d| r.decode(&d))
                .map(std::borrow::Cow::Owned),
            None => Some(std::borrow::Cow::Borrowed(state)),
        }
    }

    pub(crate) fn bytes(&self) -> Vec<u8> {
        let mut out = Vec::new();
        for one in &self.all {
            let g = one.graph.bytes(&one.doc.load);
            out.extend_from_slice(&(g.len() as u32).to_le_bytes());
            out.extend(g);
            out.extend_from_slice(&one.used.to_le_bytes());
            out.extend_from_slice(&one.passes.to_le_bytes());
            out.extend_from_slice(&one.first.unwrap_or(u64::MAX).to_le_bytes());
            for s in &one.of {
                out.extend_from_slice(&s.to_le_bytes());
            }
        }
        out
    }

    pub(crate) fn restore<'a>(
        &mut self,
        mut rest: &'a [u8],
        uses: &mut HashMap<ColliderHandle, ShapeRef>,
    ) -> &'a [u8] {
        let take = |rest: &mut &'a [u8], n: usize| {
            let (h, t) = rest.split_at(n);
            *rest = t;
            h
        };
        for one in &mut self.all {
            let len = u32::from_le_bytes(take(&mut rest, 4).try_into().expect("4")) as usize;
            let g = take(&mut rest, len);
            one.graph.restore(&one.doc.load, g);
            one.used = u32::from_le_bytes(take(&mut rest, 4).try_into().expect("4"));
            one.passes = u32::from_le_bytes(take(&mut rest, 4).try_into().expect("4"));
            let first = u64::from_le_bytes(take(&mut rest, 8).try_into().expect("8"));
            one.first = (first != u64::MAX).then_some(first);
            for (k, s) in one.of.iter_mut().enumerate() {
                *s = u32::from_le_bytes(take(&mut rest, 4).try_into().expect("4"));
                if let Some(u) = uses.get_mut(&one.pieces[k].collider) {
                    u.body = slot_name(&one.id, *s as usize);
                }
            }
        }
        rest
    }

    pub(crate) fn states(&self, world: &PhysicsWorld) -> Vec<State> {
        self.all
            .iter()
            .map(|one| State {
                id: one.id.clone(),
                pool: one.slots.len() - 1,
                released: one.of.iter().filter(|s| **s != 0).count(),
                asleep: !self.awake(one, world),
                passes: one.passes,
                drawn: one.first.is_some(),
                of: one.of.clone(),
            })
            .collect()
    }
}

pub(crate) struct State {
    pub id: String,
    pub pool: usize,
    pub released: usize,
    pub asleep: bool,
    pub passes: u32,
    pub drawn: bool,
    pub of: Vec<u32>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Plant {
    #[default]
    None,
    CarriesLoad,
}

impl Plant {
    fn carries(self, one: &mut One, size: &[f64]) -> Vec<f64> {
        if self != Plant::CarriesLoad {
            return size.to_vec();
        }
        for (c, s) in one.carried.iter_mut().zip(size) {
            *c += s;
        }
        one.carried.clone()
    }
}

pub fn inlined<'a>(doc: &'a Value, read: crate::source::Assets<'_>) -> Cow<'a, Value> {
    let Some(all) = doc.get("breakables").and_then(Value::as_object) else {
        return Cow::Borrowed(doc);
    };
    let mut out = doc.clone();
    for (id, b) in all {
        let sha = b.get("pieces").and_then(Value::as_str);
        if let Some(asset) = sha
            .and_then(read)
            .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        {
            out["breakables"][id]["fracture"] = asset;
        }
    }
    Cow::Owned(out)
}
