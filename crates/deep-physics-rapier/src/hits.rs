use deep_canvas_physics::backend::{Hit, Query, ShapeRef};
use deep_canvas_physics::doc::{Pose as DocPose, Shape};
use rapier3d::math::Pose;
use rapier3d::parry::query::{self as parry_query, ShapeCastOptions};
use rapier3d::parry::shape::Shape as Solid;
use rapier3d::prelude::*;

use crate::exact_ray::{exact_ray, Hulls};
use crate::{pose, shared, v3, Rapier};

impl Rapier {
    pub fn hits(&self, q: &Query, groups: u32) -> Vec<Hit> {
        let w = &self.world;
        let probe = |shape: &Shape, at: &DocPose, to: [f64; 3]| {
            let (at, s) = (pose(at), shared(&self.shapes, shape)?);
            let motion = v3(to) - at.translation;
            let aabb = s.compute_aabb(&at);
            let end = s.compute_aabb(&Pose::from_parts(v3(to), at.rotation));
            Some((s, at, motion, aabb.merged(&end)))
        };
        let (cast, aabb) = match q {
            Query::Ray { from, dir, max } => {
                let ray = Ray::new(v3(*from), v3(*dir).normalize());
                let max = *max as f32;
                let aabb = Aabb::from_points([ray.origin, ray.point_at(max)]);
                (Err((ray, max)), aabb)
            }
            Query::Sweep { shape, from, to } => match probe(shape, from, to.pos) {
                Some((s, at, motion, aabb)) => (Ok((s, at, motion)), aabb),
                None => return Vec::new(),
            },
            Query::Overlap { shape, at } => match probe(shape, at, at.pos) {
                Some((s, at, motion, aabb)) => (Ok((s, at, motion)), aabb),
                None => return Vec::new(),
            },
        };
        let meet = |exact: Option<&Hulls>,
                    at: &Pose,
                    shape: &dyn Solid,
                    met: Option<RayIntersection>|
         -> Option<(f32, Vector, Vector)> {
            match &cast {
                Err((ray, max)) => ray_meet(ray, *max, exact, at, shape, met),
                Ok((s, probe, motion)) if *motion == Vector::ZERO => {
                    parry_query::intersection_test(probe, s.as_ref(), at, shape)
                        .ok()?
                        .intersecting
                        .then_some((0.0, Vector::ZERO, Vector::ZERO))
                }
                Ok((s, probe, motion)) => {
                    let hit = parry_query::cast_shapes(
                        probe,
                        *motion,
                        s.as_ref(),
                        at,
                        Vector::ZERO,
                        shape,
                        ShapeCastOptions::with_max_time_of_impact(1.0),
                    )
                    .ok()??;
                    let (p, n) = (at, at.rotation * hit.normal2);
                    Some((
                        hit.time_of_impact * motion.length(),
                        p.transform_point(hit.witness2),
                        n,
                    ))
                }
            }
        };
        let member =
            |_: ColliderHandle, c: &Collider| c.collision_groups().memberships.bits() & groups != 0;
        let filter = QueryFilter::default().predicate(&member);
        let never_stepped = self.step == 0;
        let candidates: Vec<(ColliderHandle, &Collider, Option<RayIntersection>)> = if never_stepped
        {
            w.all_colliders()
                .filter(|(h, c)| c.is_enabled() && member(*h, c))
                .map(|(h, c)| (h, c, None))
                .collect()
        } else if let Err((ray, max)) = &cast {
            w.intersect_ray(*ray, *max, true, filter)
                .map(|(h, c, i)| (h, c, Some(i)))
                .collect()
        } else {
            w.intersect_aabb_conservative(aabb, filter)
                .map(|(h, c)| (h, c, None))
                .collect()
        };
        let mut hits: Vec<Hit> = Vec::new();
        for (h, c, met) in candidates {
            let Some(u) = self.uses.get(&h) else { continue };
            let exact = self.exact_hulls(h, c);
            let whole = || vec![(u.index as u32, exact, *c.position(), c.shape())];
            let (parts, met) = match self.parts_of(h, c) {
                Some(parts) => (parts, None),
                None => (whole(), met),
            };
            for (index, exact, at, shape) in parts {
                let Some((distance, point, normal)) = meet(exact, &at, shape, met) else {
                    continue;
                };
                let f = |v: Vector| [v.x, v.y, v.z].map(f64::from);
                hits.push(Hit {
                    shape: ShapeRef {
                        body: u.body.clone(),
                        index: index as usize,
                    },
                    distance: f64::from(distance),
                    point: f(point),
                    normal: f(normal),
                });
            }
        }
        hits.sort_by(|a, b| {
            a.distance
                .total_cmp(&b.distance)
                .then_with(|| a.shape.cmp(&b.shape))
        });
        hits
    }
}

pub(crate) fn ray_meet(
    ray: &Ray,
    max: f32,
    exact: Option<&Hulls>,
    at: &Pose,
    shape: &dyn Solid,
    met: Option<RayIntersection>,
) -> Option<(f32, Vector, Vector)> {
    let i = match (exact, met) {
        (Some(hulls), _) => exact_ray(hulls, shape, at, ray, max)?,
        (None, Some(i)) => i,
        (None, None) => shape.cast_ray_and_get_normal(at, ray, max, true)?,
    };
    let toi = if i.time_of_impact.is_sign_negative() && i.time_of_impact == 0.0 {
        shape.cast_ray(at, ray, max, true)?
    } else {
        i.time_of_impact
    };
    Some((toi, ray.point_at(toi), i.normal))
}
