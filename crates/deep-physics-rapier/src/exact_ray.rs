use rapier3d::math::Pose;
use rapier3d::parry::shape::{FeatureId, Shape};
use rapier3d::prelude::*;

use crate::{v3, Rapier};

impl Rapier {
    pub(crate) fn ray_hit(&self, from: [f64; 3], dir: [f64; 3], max: f64) -> Option<f64> {
        let ray = Ray::new(v3(from), v3(dir));
        self.world
            .colliders
            .iter()
            .filter_map(|(h, c)| match self.exact.contains(&h) {
                true => {
                    exact_ray(c.shape(), c.position(), &ray, max as f32).map(|i| i.time_of_impact)
                }
                false => c.shape().cast_ray(c.position(), &ray, max as f32, true),
            })
            .min_by(f32::total_cmp)
            .map(f64::from)
    }
}

pub(crate) fn exact_ray(
    shape: &dyn Shape,
    at: &Pose,
    ray: &Ray,
    max: f32,
) -> Option<RayIntersection> {
    if let Some(parts) = shape.as_compound() {
        return parts
            .shapes()
            .iter()
            .filter_map(|(p, s)| exact_ray(s.as_ref(), &(*at * *p), ray, max))
            .min_by(|a, b| a.time_of_impact.total_cmp(&b.time_of_impact));
    }
    let Some(poly) = shape.as_convex_polyhedron() else {
        return shape.cast_ray_and_get_normal(at, ray, max, true);
    };
    let f = |v: Vector| [v.x, v.y, v.z].map(f64::from);
    let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let (o, d) = (
        f(at.inverse_transform_point(ray.origin)),
        f(at.inverse_transform_vector(ray.dir)),
    );
    let (mut enter, mut exit, mut normal) = (0.0, f64::from(max), Vector::ZERO);
    for face in poly.faces() {
        let n = f(face.normal);
        let corner =
            f(poly.points()
                [poly.vertices_adj_to_face()[face.first_vertex_or_edge as usize] as usize]);
        let (gap, along) = (dot(n, o) - dot(n, corner), dot(n, d));
        if along == 0.0 {
            if gap > 0.0 {
                return None;
            }
            continue;
        }
        let t = -gap / along;
        if along < 0.0 && t > enter {
            (enter, normal) = (t, at.rotation * face.normal);
        } else if along > 0.0 {
            exit = f64::min(exit, t);
        }
        if enter > exit {
            return None;
        }
    }
    Some(RayIntersection::new(
        enter as f32,
        normal,
        FeatureId::Unknown,
    ))
}
