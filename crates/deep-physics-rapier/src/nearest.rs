use std::cell::RefCell;

use rapier3d::math::Pose;
use rapier3d::parry::partitioning::BvhNode;
use rapier3d::parry::query::RayCast as _;
use rapier3d::parry::shape::Shape;
use rapier3d::prelude::*;

use crate::exact_ray::Hulls;
use crate::hits::ray_meet;
use crate::{v3, Rapier, Twin};

#[derive(Clone, Copy)]
pub(crate) struct Slot {
    generation: u32,
    body: u32,
    rank: u32,
    index: u32,
    exact: bool,
    parted: bool,
}

pub(crate) struct Met {
    pub body: u32,
    pub rank: u32,
    pub index: u32,
    pub distance: f32,
    pub point: Vector,
    pub normal: Vector,
    pub collider: ColliderHandle,
}

impl Rapier {
    pub(crate) fn slots(&self, rank: impl Fn(&str) -> u32) -> Vec<Option<Slot>> {
        let named: std::collections::HashMap<&str, u32> = (self.bodies.iter().enumerate())
            .map(|(i, (b, _))| (b.as_str(), i as u32))
            .collect();
        let mut out = Vec::new();
        for (h, u) in &self.uses {
            let (i, generation) = h.into_raw_parts();
            let i = i as usize;
            if out.len() <= i {
                out.resize(i + 1, None);
            }
            out[i] = Some(Slot {
                generation,
                body: named.get(u.body.as_str()).copied().unwrap_or(u32::MAX),
                rank: rank(&u.body),
                index: u.index as u32,
                exact: self.exact.contains_key(h),
                parted: self.parts.contains_key(h),
            });
        }
        out
    }

    pub(crate) fn body_of(&self, m: &Met) -> &str {
        match self.bodies.get(m.body as usize) {
            Some((b, _)) => b,
            None => self.uses.get(&m.collider).map_or("", |u| u.body.as_str()),
        }
    }

    pub(crate) fn nearest_ray(
        &self,
        (from, dir, max): ([f64; 3], [f64; 3], f64),
        groups: u32,
        n: usize,
        slots: &[Option<Slot>],
    ) -> Option<Vec<Met>> {
        if self.step == 0 || self.lanes.is_some() || self.flat.is_some() || n == 0 {
            return None;
        }
        crate::tally("query.ray");
        let groups = match self.twin {
            Twin::QueryIgnoresGroups => u32::MAX,
            _ => groups,
        };
        let w = &self.world;
        let ray = Ray::new(v3(from), v3(dir).normalize());
        let max = max as f32;
        let member =
            |_: ColliderHandle, c: &Collider| c.collision_groups().memberships.bits() & groups != 0;
        let filter = QueryFilter::default().predicate(&member);
        let found = RefCell::new(Vec::<Met>::with_capacity(2 * n));
        let nearest = RefCell::new(Vec::<f32>::with_capacity(n + 1));
        let slab = Slab::of(&ray, max);
        w.query_pipeline().bvh.find_best(
            Real::MAX,
            |node, _| slab.enters(node),
            |leaf, _| {
                let (c, h) = w.colliders.get_unknown_gen(leaf)?;
                if !filter.test(&w.bodies, h, c) {
                    return None;
                }
                let met = c
                    .shape()
                    .cast_ray_and_get_normal(c.position(), &ray, max, true)?;
                let (i, generation) = h.into_raw_parts();
                let slot = slots
                    .get(i as usize)
                    .copied()
                    .flatten()
                    .filter(|s| s.generation == generation)?;
                let mut found = found.borrow_mut();
                let mut push = |index, exact: Option<&Hulls>, at: &Pose, shape: &dyn Shape, met| {
                    if let Some((distance, point, normal)) =
                        ray_meet(&ray, max, exact, at, shape, met)
                    {
                        let mut d = nearest.borrow_mut();
                        let at = d.partition_point(|x| x.total_cmp(&distance).is_le());
                        d.insert(at, distance);
                        d.truncate(n);
                        found.push(Met {
                            body: slot.body,
                            rank: slot.rank,
                            index,
                            distance,
                            point,
                            normal,
                            collider: h,
                        });
                    }
                };
                match slot.parted.then(|| self.parts_of(h, c)).flatten() {
                    Some(parts) => {
                        for (index, exact, at, shape) in parts {
                            push(index, exact, &at, shape, None);
                        }
                    }
                    None => {
                        let exact = slot.exact.then(|| self.exact_hulls(h, c)).flatten();
                        push(slot.index, exact, c.position(), c.shape(), Some(met));
                    }
                }
                let d = nearest.borrow();
                (d.len() == n).then(|| d[n - 1] + d[n - 1].abs() * 1e-4 + 1e-4)
            },
        );
        let mut found = found.into_inner();
        found.sort_by(|a, b| {
            a.distance
                .total_cmp(&b.distance)
                .then(a.rank.cmp(&b.rank))
                .then(a.index.cmp(&b.index))
                .then_with(|| self.body_of(a).cmp(self.body_of(b)))
        });
        found.truncate(n);
        Some(found)
    }
}

struct Slab<'a> {
    ray: &'a Ray,
    inv: Vector,
    flat: [bool; 3],
    max: f32,
}

impl<'a> Slab<'a> {
    fn of(ray: &'a Ray, max: f32) -> Slab<'a> {
        let d = ray.dir;
        let inv = |x: f32| if x == 0.0 { 0.0 } else { 1.0 / x };
        Slab {
            ray,
            inv: Vector::new(inv(d.x), inv(d.y), inv(d.z)),
            flat: [d.x == 0.0, d.y == 0.0, d.z == 0.0],
            max,
        }
    }

    fn enters(&self, node: &BvhNode) -> Real {
        let aabb = node.aabb();
        if node.is_leaf() {
            return aabb
                .cast_local_ray(self.ray, self.max, true)
                .unwrap_or(Real::MAX);
        }
        let o = self.ray.origin;
        let (mut a, mut b) = ((aabb.mins - o) * self.inv, (aabb.maxs - o) * self.inv);
        if self.flat.contains(&true) {
            for i in 0..3 {
                let slack = 1e-4 * (1.0 + o[i].abs());
                if self.flat[i] {
                    if o[i] < aabb.mins[i] - slack || o[i] > aabb.maxs[i] + slack {
                        return Real::MAX;
                    }
                    (a[i], b[i]) = (Real::NEG_INFINITY, Real::INFINITY);
                }
            }
        }
        let near = a.min(b).max_element().max(0.0);
        let far = a.max(b).min_element().min(self.max);
        let slack = 1e-4 * (1.0 + near.abs().max(far.abs()));
        if near - slack > far + slack {
            Real::MAX
        } else {
            (near - slack).max(0.0)
        }
    }
}
