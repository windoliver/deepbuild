mod flat;
mod math;
mod pairs;

pub use flat::Unread;
pub use math::{cross, dot, length, sub, V};

use math::{add, madd, scale, Sym, ZERO};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stiffness {
    pub hz: f32,
    pub damping_ratio: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TearRule {
    pub strain: Option<f32>,
    pub force: Option<f32>,
    pub blend: f32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SpringKind {
    Stretch,
    Shear,
    Bend,
}

#[derive(Clone, Debug, PartialEq)]
pub struct BodySpec {
    pub positions: Vec<V>,
    pub masses: Vec<f32>,
    pub fixed: Vec<bool>,
    pub stretch: Vec<[u32; 2]>,
    pub shear: Vec<[u32; 2]>,
    pub bend: Vec<[u32; 2]>,
    pub stretch_stiffness: Stiffness,
    pub shear_stiffness: Stiffness,
    pub bend_stiffness: Stiffness,
    pub triangles: Vec<[u32; 3]>,
    pub volume: Option<(f32, Stiffness)>,
    pub tension_only: bool,
    pub radius: f32,
    pub damping: f32,
    pub self_contacts: bool,
    pub member: u32,
    pub collides: u32,
    pub tear: Option<TearRule>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spring {
    pub a: u32,
    pub b: u32,
    pub rest: f32,
    pub k: f32,
    pub c: f32,
    pub kind: SpringKind,
    pub body: u32,
}

#[derive(Clone, Debug, PartialEq)]
struct Volume {
    inflate: f32,
    target: f32,
    k: f32,
    flats: Vec<[u32; 4]>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Body {
    pub first: u32,
    pub count: u32,
    pub springs: std::ops::Range<u32>,
    pub triangles: Vec<[u32; 3]>,
    volume: Option<Volume>,
    pub tension_only: bool,
    pub radius: f32,
    pub damping: f32,
    pub self_contacts: bool,
    pub member: u32,
    pub collides: u32,
    pub tear: Option<TearRule>,
    pub quarantined: bool,
}

impl Body {
    pub fn particles(&self) -> std::ops::Range<usize> {
        self.first as usize..(self.first + self.count) as usize
    }

    pub fn inflate(&self) -> Option<f32> {
        self.volume.as_ref().map(|v| v.inflate)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Anchor {
    pub particle: u32,
    pub from: V,
    pub to: V,
    pub mass: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Contact {
    pub particles: [u32; 3],
    pub weights: [f32; 3],
    pub point: V,
    pub normal: V,
    pub surface_velocity: V,
    pub friction: f32,
    pub mass: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Settings {
    pub h: f32,
    pub substeps: u32,
    pub iterations: u32,
    pub gravity: V,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Reactions {
    pub anchors: Vec<V>,
    pub contacts: Vec<V>,
    pub torn: Vec<u32>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct World {
    pub x: Vec<V>,
    pub v: Vec<V>,
    pub w: Vec<f32>,
    m: Vec<f32>,
    owner: Vec<u32>,
    pub springs: Vec<Spring>,
    pub stress: Vec<f32>,
    pub torn: Vec<bool>,
    pub bodies: Vec<Body>,
    around_at: Vec<u32>,
    around: Vec<u32>,
    faces_at: Vec<u32>,
    faces: Vec<(u32, u32)>,
    order: Vec<u32>,
    prev: Vec<V>,
    y: Vec<V>,
}

const TAU: f32 = 2.0 * std::f32::consts::PI;
const CONTACT_STIFFER: f32 = 4.0;
const RIGID_SHARE: f32 = 0.5;

fn stiffness(s: Stiffness, mass: f32) -> (f32, f32) {
    let omega = TAU * s.hz;
    (mass * omega * omega, 2.0 * s.damping_ratio * mass * omega)
}

fn tetra(a: V, b: V, c: V) -> f32 {
    dot(a, cross(b, c)) / 6.0
}

impl World {
    pub fn add(&mut self, spec: &BodySpec) -> usize {
        let first = self.x.len() as u32;
        let body = self.bodies.len() as u32;
        let n = spec.positions.len();
        for i in 0..n {
            let m = spec.masses.get(i).copied().unwrap_or(1.0);
            let fixed = spec.fixed.get(i).copied().unwrap_or(false) || m.is_nan() || m <= 0.0;
            self.x.push(spec.positions[i]);
            self.v.push(ZERO);
            self.m.push(m);
            self.w.push(if fixed { 0.0 } else { 1.0 / m });
            self.owner.push(body);
        }
        let start = self.springs.len() as u32;
        let kinds = [
            (&spec.stretch, spec.stretch_stiffness, SpringKind::Stretch),
            (&spec.shear, spec.shear_stiffness, SpringKind::Shear),
            (&spec.bend, spec.bend_stiffness, SpringKind::Bend),
        ];
        for (list, s, kind) in kinds {
            for [a, b] in list {
                let (a, b) = (first + a, first + b);
                let (wa, wb) = (self.w[a as usize], self.w[b as usize]);
                let (k, c) = if wa + wb > 0.0 {
                    stiffness(s, 1.0 / (wa + wb))
                } else {
                    (0.0, 0.0)
                };
                let rest = length(sub(self.x[a as usize], self.x[b as usize]));
                self.springs.push(Spring {
                    a,
                    b,
                    rest,
                    k,
                    c,
                    kind,
                    body,
                });
                self.stress.push(0.0);
                self.torn.push(false);
            }
        }
        let triangles: Vec<[u32; 3]> = spec
            .triangles
            .iter()
            .map(|t| t.map(|i| first + i))
            .collect();
        let volume = spec.volume.map(|(inflate, s)| {
            let rest = self.volume_of(&triangles);
            let mut spread = 0.0;
            for i in first..first + n as u32 {
                let g = self.gradient(&triangles, i);
                spread += self.w[i as usize] * dot(g, g);
            }
            let omega = TAU * s.hz;
            let k = if spread > 0.0 {
                omega * omega / spread
            } else {
                0.0
            };
            Volume {
                inflate,
                target: rest * inflate,
                k,
                flats: self.flats(&triangles),
            }
        });
        self.bodies.push(Body {
            first,
            count: n as u32,
            springs: start..self.springs.len() as u32,
            triangles,
            volume,
            tension_only: spec.tension_only,
            radius: spec.radius,
            damping: spec.damping,
            self_contacts: spec.self_contacts,
            member: spec.member,
            collides: spec.collides,
            tear: spec.tear,
            quarantined: false,
        });
        self.index();
        body as usize
    }

    fn index(&mut self) {
        let n = self.x.len();
        let mut count = vec![0u32; n + 1];
        for s in &self.springs {
            count[s.a as usize + 1] += 1;
            count[s.b as usize + 1] += 1;
        }
        for i in 0..n {
            count[i + 1] += count[i];
        }
        let mut fill = count.clone();
        let mut around = vec![0u32; count[n] as usize];
        for (k, s) in self.springs.iter().enumerate() {
            for p in [s.a, s.b] {
                around[fill[p as usize] as usize] = k as u32;
                fill[p as usize] += 1;
            }
        }
        self.around_at = count;
        self.around = around;
        let mut count = vec![0u32; n + 1];
        for b in &self.bodies {
            for t in &b.triangles {
                for p in t {
                    count[*p as usize + 1] += 1;
                }
            }
        }
        for i in 0..n {
            count[i + 1] += count[i];
        }
        let mut fill = count.clone();
        let mut faces = vec![(0u32, 0u32); count[n] as usize];
        for (bi, b) in self.bodies.iter().enumerate() {
            for (ti, t) in b.triangles.iter().enumerate() {
                for p in t {
                    faces[fill[*p as usize] as usize] = (bi as u32, ti as u32);
                    fill[*p as usize] += 1;
                }
            }
        }
        self.faces_at = count;
        self.faces = faces;
        self.order = self.colored();
    }

    fn neighbours(&self, i: u32) -> impl Iterator<Item = u32> + '_ {
        let (lo, hi) = (self.around_at[i as usize], self.around_at[i as usize + 1]);
        self.around[lo as usize..hi as usize].iter().map(move |k| {
            let s = &self.springs[*k as usize];
            if s.a == i {
                s.b
            } else {
                s.a
            }
        })
    }

    #[cfg(not(feature = "test-hashmap-order"))]
    fn colored(&self) -> Vec<u32> {
        let n = self.x.len();
        let mut color = vec![u32::MAX; n];
        let mut taken: Vec<u32> = Vec::new();
        for i in 0..n as u32 {
            taken.clear();
            taken.extend(
                self.neighbours(i)
                    .map(|j| color[j as usize])
                    .filter(|c| *c != u32::MAX),
            );
            taken.sort_unstable();
            taken.dedup();
            let mut c = 0;
            for t in &taken {
                if *t == c {
                    c += 1;
                } else if *t > c {
                    break;
                }
            }
            color[i as usize] = c;
        }
        let mut order: Vec<u32> = (0..n as u32).collect();
        order.sort_by_key(|i| (color[*i as usize], *i));
        order
    }

    #[cfg(feature = "test-hashmap-order")]
    fn colored(&self) -> Vec<u32> {
        let all: std::collections::HashMap<u32, ()> =
            (0..self.x.len() as u32).map(|i| (i, ())).collect();
        all.into_keys().collect()
    }

    fn flats(&self, triangles: &[[u32; 3]]) -> Vec<[u32; 4]> {
        let mut by_side: std::collections::BTreeMap<[u32; 2], usize> = Default::default();
        for (k, t) in triangles.iter().enumerate() {
            for e in 0..3 {
                by_side.insert([t[e], t[(e + 1) % 3]], k);
            }
        }
        let mut paired = vec![false; triangles.len()];
        let mut out = Vec::new();
        for (k, t) in triangles.iter().enumerate() {
            if paired[k] {
                continue;
            }
            let quad = (0..3).find_map(|e| {
                let (p, q, r) = (t[e], t[(e + 1) % 3], t[(e + 2) % 3]);
                let o = *by_side.get(&[q, p])?;
                if o <= k || paired[o] {
                    return None;
                }
                let s = triangles[o].into_iter().find(|v| *v != p && *v != q)?;
                let at = |i: u32| self.x[i as usize];
                let n = cross(sub(at(q), at(p)), sub(at(r), at(p)));
                let off = sub(at(s), at(p));
                let flat = dot(n, off).abs() <= 1e-4 * length(n) * length(off);
                flat.then_some((o, [p, q, r, s]))
            });
            if let Some((o, f)) = quad {
                paired[k] = true;
                paired[o] = true;
                out.push(f);
            }
        }
        out
    }

    fn flatten(&mut self, f: [u32; 4]) {
        let [a, b, c, d] = f.map(|i| self.x[i as usize]);
        let (ab, ac, ad) = (sub(b, a), sub(c, a), sub(d, a));
        let gb = cross(ac, ad);
        let gc = cross(ad, ab);
        let gd = cross(ab, ac);
        let ga = scale(add(add(gb, gc), gd), -1.0);
        let grads = [ga, gb, gc, gd];
        let spread: f32 = f
            .iter()
            .zip(&grads)
            .map(|(i, g)| self.w[*i as usize] * dot(*g, *g))
            .sum();
        if spread.is_nan() || spread <= 0.0 {
            return;
        }
        let lambda = dot(ab, gb) / spread;
        for (i, g) in f.iter().zip(grads) {
            let i = *i as usize;
            self.x[i] = madd(self.x[i], g, -self.w[i] * lambda);
        }
    }

    fn volume_of(&self, triangles: &[[u32; 3]]) -> f32 {
        triangles
            .iter()
            .map(|[a, b, c]| {
                tetra(
                    self.x[*a as usize],
                    self.x[*b as usize],
                    self.x[*c as usize],
                )
            })
            .sum()
    }

    fn gradient(&self, triangles: &[[u32; 3]], i: u32) -> V {
        let mut g = ZERO;
        for t in triangles {
            if let Some(at) = t.iter().position(|p| *p == i) {
                let (b, c) = (t[(at + 1) % 3], t[(at + 2) % 3]);
                g = add(g, cross(self.x[b as usize], self.x[c as usize]));
            }
        }
        scale(g, 1.0 / 6.0)
    }

    fn face_gradient(&self, i: u32) -> V {
        let (lo, hi) = (self.faces_at[i as usize], self.faces_at[i as usize + 1]);
        let mut g = ZERO;
        for (b, t) in &self.faces[lo as usize..hi as usize] {
            let t = self.bodies[*b as usize].triangles[*t as usize];
            let at = t.iter().position(|p| *p == i).unwrap_or(0);
            let (b, c) = (t[(at + 1) % 3], t[(at + 2) % 3]);
            g = add(g, cross(self.x[b as usize], self.x[c as usize]));
        }
        scale(g, 1.0 / 6.0)
    }

    pub fn volume(&self, body: usize) -> f32 {
        self.volume_of(&self.bodies[body].triangles)
    }

    pub fn particles(&self) -> usize {
        self.x.len()
    }

    pub fn pieces(&self, body: usize) -> usize {
        let b = &self.bodies[body];
        let first = b.first as usize;
        let mut root: Vec<usize> = (0..b.count as usize).collect();
        fn find(root: &mut [usize], mut i: usize) -> usize {
            while root[i] != i {
                root[i] = root[root[i]];
                i = root[i];
            }
            i
        }
        for k in b.springs.clone() {
            let s = &self.springs[k as usize];
            if self.torn[k as usize] || s.kind == SpringKind::Bend {
                continue;
            }
            let (x, y) = (
                find(&mut root, s.a as usize - first),
                find(&mut root, s.b as usize - first),
            );
            root[x.max(y)] = x.min(y);
        }
        (0..b.count as usize)
            .filter(|i| find(&mut root, *i) == *i)
            .count()
    }

    pub fn mass(&self, i: usize) -> f32 {
        self.m[i]
    }

    pub fn step(
        &mut self,
        s: &Settings,
        anchors: &[Anchor],
        contacts: &[Contact],
        accel: &[V],
    ) -> Reactions {
        let n = self.x.len();
        let mut out = Reactions {
            anchors: vec![ZERO; anchors.len()],
            contacts: vec![ZERO; contacts.len()],
            torn: Vec::new(),
        };
        if n == 0 {
            return out;
        }
        let subs = s.substeps.max(1);
        let hs = s.h / subs as f32;
        let held = Held::index(n, anchors, contacts);
        for pass in 0..subs {
            let reach = (pass + 1) as f32 / subs as f32;
            self.prev.clone_from(&self.x);
            self.y.clone_from(&self.x);
            for i in 0..n {
                if self.w[i] == 0.0 || self.bodies[self.owner[i] as usize].quarantined {
                    self.v[i] = ZERO;
                    continue;
                }
                let a = add(s.gravity, accel.get(i).copied().unwrap_or(ZERO));
                let y = madd(madd(self.x[i], self.v[i], hs), a, hs * hs);
                self.y[i] = y;
                self.x[i] = y;
            }
            for c in contacts {
                self.surface(c);
            }
            let near = pairs::near(self, hs);
            for _ in 0..s.iterations.max(1) {
                for k in 0..self.order.len() {
                    let i = self.order[k];
                    self.relax(i, hs, s.h, reach, &held, anchors, contacts, &near);
                }
                self.inflate(hs);
            }
            for i in 0..n {
                let b = &self.bodies[self.owner[i] as usize];
                if self.w[i] == 0.0 || b.quarantined {
                    continue;
                }
                let keep = 1.0 / (1.0 + hs * b.damping);
                self.v[i] = scale(sub(self.x[i], self.prev[i]), keep / hs);
            }
            for (a, j) in anchors.iter().zip(out.anchors.iter_mut()) {
                let i = a.particle as usize;
                if self.w[i] == 0.0 {
                    continue;
                }
                let at = madd(a.from, sub(a.to, a.from), reach);
                let k = self.anchor_stiffness(i, a.mass, hs, s.h);
                *j = madd(*j, sub(self.x[i], at), k * hs);
            }
            for (c, j) in contacts.iter().zip(out.contacts.iter_mut()) {
                if let Some((f, _)) = self.contact_force(c, hs, s.h) {
                    *j = madd(*j, f, -hs);
                }
            }
        }
        self.quarantine();
        self.tear(&mut out.torn);
        out
    }

    fn anchor_stiffness(&self, i: usize, mass: f32, hs: f32, h: f32) -> f32 {
        self.contact_stiffness(self.m[i], mass, hs, h)
    }

    fn contact_force(&self, c: &Contact, hs: f32, h: f32) -> Option<(V, Touch)> {
        let lead = c.particles[0] as usize;
        let r = self.bodies[self.owner[lead] as usize].radius;
        let mut at = ZERO;
        let mut moved = ZERO;
        let mut mass = f32::INFINITY;
        for (p, w) in c.particles.iter().zip(c.weights) {
            if w == 0.0 {
                continue;
            }
            let p = *p as usize;
            at = madd(at, self.x[p], w);
            moved = madd(moved, sub(self.x[p], self.prev[p]), w);
            if self.w[p] > 0.0 {
                mass = mass.min(self.m[p]);
            }
        }
        if !mass.is_finite() {
            return None;
        }
        let gap = dot(sub(at, c.point), c.normal) - r;
        if gap.is_nan() || gap >= 0.0 {
            return None;
        }
        let k = self.contact_stiffness(mass, c.mass, hs, h);
        let lambda = -k * gap;
        let moved = sub(moved, scale(c.surface_velocity, hs));
        let slip = madd(moved, c.normal, -dot(moved, c.normal));
        let grip = c.friction * lambda / length(slip).max(1e-4 * hs);
        Some((
            madd(scale(c.normal, lambda), slip, -grip),
            Touch { k, grip },
        ))
    }

    fn surface(&mut self, c: &Contact) {
        let r = self.bodies[self.owner[c.particles[0] as usize] as usize].radius;
        let (mut at, mut was, mut spread) = (ZERO, ZERO, 0.0);
        for (p, w) in c.particles.iter().zip(c.weights) {
            let p = *p as usize;
            at = madd(at, self.x[p], w);
            was = madd(was, self.prev[p], w);
            if self.w[p] > 0.0 {
                spread += w * w;
            }
        }
        let gap = dot(sub(at, c.point), c.normal) - r;
        let held = (dot(sub(was, c.point), c.normal) - r).min(0.0);
        if gap.is_nan() || held.is_nan() || gap >= held || spread <= 0.0 {
            return;
        }
        for (p, w) in c.particles.iter().zip(c.weights) {
            let p = *p as usize;
            if self.w[p] > 0.0 {
                self.x[p] = madd(self.x[p], c.normal, (held - gap) * w / spread);
            }
        }
    }

    fn contact_stiffness(&self, own: f32, rigid: f32, hs: f32, h: f32) -> f32 {
        let own = CONTACT_STIFFER * own / (hs * hs);
        if rigid.is_finite() {
            own.min(RIGID_SHARE * rigid / (h * h))
        } else {
            own * CONTACT_STIFFER
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn relax(
        &mut self,
        i: u32,
        hs: f32,
        h: f32,
        reach: f32,
        held: &Held,
        anchors: &[Anchor],
        contacts: &[Contact],
        near: &pairs::Near,
    ) {
        let iu = i as usize;
        if self.w[iu] == 0.0 {
            return;
        }
        let body = &self.bodies[self.owner[iu] as usize];
        if body.quarantined {
            return;
        }
        let xi = self.x[iu];
        let inertia = self.m[iu] / (hs * hs);
        let mut f = scale(sub(self.y[iu], xi), inertia);
        let mut hess = Sym::diagonal(inertia);
        let moved = sub(xi, self.prev[iu]);
        let (lo, hi) = (self.around_at[iu], self.around_at[iu + 1]);
        for k in &self.around[lo as usize..hi as usize] {
            let k = *k as usize;
            if self.torn[k] {
                continue;
            }
            let sp = self.springs[k];
            let j = if sp.a == i { sp.b } else { sp.a } as usize;
            let d = sub(xi, self.x[j]);
            let len = length(d);
            if len.is_nan() || len <= 1e-9 {
                continue;
            }
            let n = scale(d, 1.0 / len);
            let stretch = len - sp.rest;
            if body.tension_only && stretch < 0.0 {
                continue;
            }
            f = madd(f, n, -sp.k * stretch);
            hess.add_outer(n, sp.k);
            if stretch > 0.0 {
                hess.add_across(n, sp.k * stretch / len);
            }
            let rel = sub(moved, sub(self.x[j], self.prev[j]));
            let along = dot(n, rel);
            f = madd(f, n, -sp.c / hs * along);
            hess.add_outer(n, sp.c / hs);
        }
        for a in held.anchors_of(i) {
            let a = &anchors[a];
            let at = madd(a.from, sub(a.to, a.from), reach);
            let k = self.anchor_stiffness(iu, a.mass, hs, h);
            f = madd(f, sub(xi, at), -k);
            hess.add_diagonal(k);
        }
        for c in held.contacts_of(i) {
            let c = &contacts[c];
            let share = c
                .particles
                .iter()
                .zip(c.weights)
                .filter(|(p, _)| **p == i)
                .map(|(_, w)| w)
                .sum::<f32>();
            if let Some((fc, t)) = self.contact_force(c, hs, h) {
                f = madd(f, fc, share);
                hess.add_outer(c.normal, t.k * share * share);
                hess.add_across(c.normal, t.grip * share * share);
            }
        }
        let ri = body.radius;
        for (j, k) in near.of(i) {
            let ju = j as usize;
            let d = sub(xi, self.x[ju]);
            let len = length(d);
            let gap = len - ri - self.bodies[self.owner[ju] as usize].radius;
            if gap.is_nan() || gap >= 0.0 || len.is_nan() || len <= 1e-9 {
                continue;
            }
            let n = scale(d, 1.0 / len);
            f = madd(f, n, -k * gap);
            hess.add_outer(n, k);
        }
        if let Some(step) = hess.solve(f) {
            self.x[iu] = add(xi, step);
        }
    }

    fn inflate(&mut self, hs: f32) {
        for b in 0..self.bodies.len() {
            let body = &self.bodies[b];
            let Some(v) = &body.volume else {
                continue;
            };
            if body.quarantined || v.k <= 0.0 {
                continue;
            }
            let (target, k) = (v.target, v.k);
            let all = body.first..body.first + body.count;
            let grads: Vec<V> = all.clone().map(|i| self.face_gradient(i)).collect();
            let mut spread = 0.0;
            for (i, g) in all.clone().zip(&grads) {
                spread += self.w[i as usize] * dot(*g, *g);
            }
            if spread.is_nan() || spread <= 0.0 {
                continue;
            }
            let lambda = (self.volume(b) - target) / (spread + 1.0 / (k * hs * hs));
            for (i, g) in all.zip(grads) {
                let i = i as usize;
                self.x[i] = madd(self.x[i], g, -self.w[i] * lambda);
            }
            for f in 0..v.flats.len() {
                let quad = self.bodies[b].volume.as_ref().map(|v| v.flats[f]);
                quad.into_iter().for_each(|q| self.flatten(q));
            }
        }
    }

    fn quarantine(&mut self) {
        for b in &mut self.bodies {
            if b.quarantined {
                continue;
            }
            let bad = b
                .particles()
                .any(|i| !self.x[i].iter().chain(&self.v[i]).all(|c| c.is_finite()));
            b.quarantined = bad;
        }
    }

    fn tear(&mut self, torn: &mut Vec<u32>) {
        for (k, sp) in self.springs.iter().enumerate() {
            if self.torn[k] || sp.kind == SpringKind::Bend {
                continue;
            }
            let Some(rule) = self.bodies[sp.body as usize].tear else {
                continue;
            };
            let len = length(sub(self.x[sp.a as usize], self.x[sp.b as usize]));
            let mut load: f32 = 0.0;
            if let Some(t) = rule.strain {
                if sp.rest > 0.0 {
                    load = (len / sp.rest - 1.0).max(0.0) / t.max(f32::EPSILON);
                }
            }
            if let Some(t) = rule.force {
                load = load.max((sp.k * (len - sp.rest)).max(0.0) / t.max(f32::EPSILON));
            }
            let s = self.stress[k] + (load - self.stress[k]) * rule.blend;
            self.stress[k] = s;
            if s >= 1.0 {
                self.torn[k] = true;
                torn.push(k as u32);
            }
        }
    }
}

struct Touch {
    k: f32,
    grip: f32,
}

struct Held {
    anchors_at: Vec<u32>,
    anchors: Vec<u32>,
    contacts_at: Vec<u32>,
    contacts: Vec<u32>,
}

impl Held {
    fn index(n: usize, anchors: &[Anchor], contacts: &[Contact]) -> Held {
        fn by_particle(n: usize, of: impl Iterator<Item = u32> + Clone) -> (Vec<u32>, Vec<u32>) {
            let mut at = vec![0u32; n + 1];
            for p in of.clone() {
                if (p as usize) < n {
                    at[p as usize + 1] += 1;
                }
            }
            for i in 0..n {
                at[i + 1] += at[i];
            }
            let mut fill = at.clone();
            let mut list = vec![0u32; at[n] as usize];
            for (k, p) in of.enumerate() {
                if (p as usize) < n {
                    list[fill[p as usize] as usize] = k as u32;
                    fill[p as usize] += 1;
                }
            }
            (at, list)
        }
        let (anchors_at, anchors) = by_particle(n, anchors.iter().map(|a| a.particle));
        let mut touched: Vec<(u32, u32)> = Vec::new();
        for (k, c) in contacts.iter().enumerate() {
            let mut seen = [u32::MAX; 3];
            for (slot, (p, w)) in c.particles.iter().zip(c.weights).enumerate() {
                if w != 0.0 && !seen.contains(p) {
                    seen[slot] = *p;
                    touched.push((*p, k as u32));
                }
            }
        }
        let (contacts_at, list) = by_particle(n, touched.iter().map(|(p, _)| *p));
        let contacts = list.iter().map(|t| touched[*t as usize].1).collect();
        Held {
            anchors_at,
            anchors,
            contacts_at,
            contacts,
        }
    }

    fn anchors_of(&self, i: u32) -> impl Iterator<Item = usize> + '_ {
        let (lo, hi) = (self.anchors_at[i as usize], self.anchors_at[i as usize + 1]);
        self.anchors[lo as usize..hi as usize]
            .iter()
            .map(|k| *k as usize)
    }

    fn contacts_of(&self, i: u32) -> impl Iterator<Item = usize> + '_ {
        let (lo, hi) = (
            self.contacts_at[i as usize],
            self.contacts_at[i as usize + 1],
        );
        self.contacts[lo as usize..hi as usize]
            .iter()
            .map(|k| *k as usize)
    }
}
