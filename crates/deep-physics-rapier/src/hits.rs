use deep_canvas_physics::backend::{Hit, Query};
use deep_canvas_physics::doc::{Pose as DocPose, Shape};
use rapier3d::math::Pose;
use rapier3d::parry::query::{self as parry_query, ShapeCastOptions};
use rapier3d::prelude::*;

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
        let meet = |h: ColliderHandle,
                    c: &Collider,
                    met: Option<RayIntersection>|
         -> Option<(f32, Vector, Vector)> {
            match &cast {
                Err((ray, max)) => {
                    let i = match met {
                        _ if !self.exact.is_empty() && self.exact.contains(&h) => {
                            crate::exact_ray::exact_ray(c.shape(), c.position(), ray, *max)?
                        }
                        Some(i) => i,
                        None => c
                            .shape()
                            .cast_ray_and_get_normal(c.position(), ray, *max, true)?,
                    };
                    let toi = if i.time_of_impact.is_sign_negative() && i.time_of_impact == 0.0 {
                        c.shape().cast_ray(c.position(), ray, *max, true)?
                    } else {
                        i.time_of_impact
                    };
                    Some((toi, ray.point_at(toi), i.normal))
                }
                Ok((s, at, motion)) if *motion == Vector::ZERO => {
                    parry_query::intersection_test(at, s.as_ref(), c.position(), c.shape())
                        .ok()?
                        .intersecting
                        .then_some((0.0, Vector::ZERO, Vector::ZERO))
                }
                Ok((s, at, motion)) => {
                    let hit = parry_query::cast_shapes(
                        at,
                        *motion,
                        s.as_ref(),
                        c.position(),
                        Vector::ZERO,
                        c.shape(),
                        ShapeCastOptions::with_max_time_of_impact(1.0),
                    )
                    .ok()??;
                    let (p, n) = (c.position(), c.position().rotation * hit.normal2);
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
        let mut hits: Vec<Hit> = candidates
            .into_iter()
            .filter_map(|(h, c, met)| {
                let (distance, point, normal) = meet(h, c, met)?;
                let f = |v: Vector| [v.x, v.y, v.z].map(f64::from);
                Some(Hit {
                    shape: self.uses.get(&h)?.clone(),
                    distance: f64::from(distance),
                    point: f(point),
                    normal: f(normal),
                })
            })
            .collect();
        hits.sort_by(|a, b| {
            a.distance
                .total_cmp(&b.distance)
                .then_with(|| a.shape.cmp(&b.shape))
        });
        hits
    }
}
