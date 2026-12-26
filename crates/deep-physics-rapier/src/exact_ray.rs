use deep_canvas_physics::built::geom::{dot, V3};
use deep_canvas_physics::built::hull::{hull, planes};
use rapier3d::math::Pose;
use rapier3d::parry::shape::{FeatureId, Shape};
use rapier3d::prelude::*;

use crate::{v3, Rapier};

const FLAT: f64 = 1e-4;

pub(crate) type Facets = Vec<(V3, f64)>;
pub(crate) type Hulls = [Facets];

fn wide(v: Vector) -> V3 {
    [v.x, v.y, v.z].map(f64::from)
}

fn hulls_of(shape: &dyn Shape) -> Vec<Facets> {
    match shape.as_compound() {
        Some(c) => c.shapes().iter().map(|(_, s)| facets(&**s)).collect(),
        None => vec![facets(shape)],
    }
}

fn facets(shape: &dyn Shape) -> Facets {
    let Some(poly) = shape.as_convex_polyhedron() else {
        return Facets::new();
    };
    let points: Vec<V3> = poly.points().iter().map(|p| wide(*p)).collect();
    let mut on_a_rim = vec![false; points.len()];
    let mut flat = true;
    let mut faces = Facets::new();
    for face in poly.faces() {
        let first = face.first_vertex_or_edge as usize;
        let rim = &poly.vertices_adj_to_face()[first..][..face.num_vertices_or_edges as usize];
        let n = wide(face.normal);
        let d = dot(n, points[rim[0] as usize]);
        for q in rim.iter().map(|q| *q as usize) {
            on_a_rim[q] = true;
            flat &= (dot(n, points[q]) - d).abs() <= FLAT;
        }
        faces.push((n, d));
    }
    let bent = !flat || on_a_rim.contains(&false);
    let own = bent.then(|| hull(&points)).flatten();
    own.map_or(faces, |h| planes(&h))
}

impl Rapier {
    pub(crate) fn exact_hulls(&self, h: ColliderHandle, c: &Collider) -> Option<&Hulls> {
        let hulls = self.exact.get(&h)?;
        Some(hulls.get_or_init(|| hulls_of(c.shape())))
    }

    pub(crate) fn ray_hit(&self, from: [f64; 3], dir: [f64; 3], max: f64) -> Option<f64> {
        let ray = Ray::new(v3(from), v3(dir));
        self.world
            .colliders
            .iter()
            .filter_map(|(h, c)| match self.exact_hulls(h, c) {
                Some(hulls) => exact_ray(hulls, c.shape(), c.position(), &ray, max as f32)
                    .map(|i| i.time_of_impact),
                None => c.shape().cast_ray(c.position(), &ray, max as f32, true),
            })
            .min_by(f32::total_cmp)
            .map(f64::from)
    }
}

pub(crate) fn exact_ray(
    hulls: &Hulls,
    shape: &dyn Shape,
    at: &Pose,
    ray: &Ray,
    max: f32,
) -> Option<RayIntersection> {
    let Some(compound) = shape.as_compound() else {
        return meet(&hulls[0], shape, at, ray, max);
    };
    let parts = compound.shapes().iter().zip(hulls);
    parts
        .filter_map(|((p, s), hull)| meet(hull, &**s, &(*at * *p), ray, max))
        .min_by(|a, b| a.time_of_impact.total_cmp(&b.time_of_impact))
}

fn meet(
    hull: &[(V3, f64)],
    shape: &dyn Shape,
    at: &Pose,
    ray: &Ray,
    max: f32,
) -> Option<RayIntersection> {
    if hull.is_empty() {
        return shape.cast_ray_and_get_normal(at, ray, max, true);
    }
    let (from, dir) = (
        wide(at.inverse_transform_point(ray.origin)),
        wide(at.inverse_transform_vector(ray.dir)),
    );
    let (mut enter, mut exit, mut normal) = (0.0, f64::from(max), Vector::ZERO);
    for (n, d) in hull {
        let (gap, along) = (dot(*n, from) - d, dot(*n, dir));
        if along == 0.0 {
            if gap > 0.0 {
                return None;
            }
            continue;
        }
        let t = -gap / along;
        if along < 0.0 && t > enter {
            (enter, normal) = (t, at.rotation * v3(*n));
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

#[cfg(test)]
mod tests {
    use deep_canvas_physics::backend::rotate;
    use deep_canvas_physics::built::hull::outer;

    use super::*;

    fn plate([wide, long]: [f64; 2], crown: f64) -> Vec<V3> {
        let top = (0..25).map(|k| [k % 5, k / 5].map(|i| f64::from(i) / 2.0 - 1.0));
        let crowned = top.map(|[u, v]| [wide * u, crown * (1.0 - 0.5 * (u * u + v * v)), long * v]);
        let corners = [[1.0, 1.0], [1.0, -1.0], [-1.0, 1.0], [-1.0, -1.0]];
        let below = corners.map(|[u, v]| [wide * u, -0.3, long * v]);
        crowned.chain(below).collect()
    }

    fn farthest_miss(drawn: &[V3], of: impl Fn(&V3) -> bool, by: [f64; 4]) -> f64 {
        let turned: Vec<V3> = drawn
            .iter()
            .map(|q| rotate(by, *q).map(|c| f64::from(c as f32)))
            .collect();
        let corners = outer(&turned).expect("corners");
        let built: Vec<Vector> = corners.iter().map(|p| v3(*p)).collect();
        let hull = SharedShape::convex_hull(&built).expect("a hull");
        let hulls = hulls_of(&*hull);
        let down = v3(rotate(by, [0.0, -1.0, 0.0]));
        let misses = drawn.iter().filter(|q| of(q)).map(|q| {
            let above = v3(rotate(by, [q[0] * 0.999, q[1] + 1.0, q[2] * 0.999]));
            let ray = Ray::new(above, down);
            exact_ray(&hulls, &*hull, &Pose::IDENTITY, &ray, 2.0)
                .map_or(1.0, |met| (f64::from(met.time_of_impact) - 1.0).abs())
        });
        misses.fold(0.0, f64::max)
    }

    fn turns() -> impl Iterator<Item = [f64; 4]> {
        (0..=24).map(|turn| {
            let by = [f64::from(turn) / 10.0, 0.3, -0.2, 1.0];
            let size = by.iter().map(|c| c * c).sum::<f64>().sqrt();
            by.map(|c| c / size)
        })
    }

    #[test]
    fn a_turned_box_of_small_faces_is_met_where_it_is_drawn() {
        let drawn: Vec<V3> = (0..125)
            .map(|c| [c % 5, c / 5 % 5, c / 25])
            .filter(|at| at.iter().any(|i| i % 4 == 0))
            .map(|at| [0, 1, 2].map(|k| [1.6, 0.4, 0.8][k] * (f64::from(at[k]) / 2.0 - 1.0)))
            .collect();
        for by in turns() {
            let off = farthest_miss(&drawn, |q| q[1] == 0.4, by);
            assert!(
                off < 1e-4,
                "turned by {by:?}, a ray meets the box {off} m off"
            );
        }
    }

    #[test]
    fn a_block_with_more_corners_than_a_hull_holds_is_met_within_a_millimetre() {
        let lid = (0..64).map(|k| [k % 8, k / 8].map(|i| f64::from(i) / 3.5 - 1.0));
        let crown = |c: f64| 0.0187 * (0.5 - 0.5 * c.powi(4));
        let lid = lid.map(|[u, v]| [0.9546 * u, crown(u) + crown(v), 2.8694 * v]);
        let corners = [[1.0, 1.0], [1.0, -1.0], [-1.0, 1.0], [-1.0, -1.0]];
        let below = corners.map(|[u, v]| [0.9546 * u, -0.4, 2.8694 * v]);
        let drawn: Vec<V3> = lid.chain(below).collect();
        for by in turns() {
            let off = farthest_miss(&drawn, |q| q[1] >= 0.0, by);
            assert!(
                off < 1e-3,
                "turned by {by:?}, a ray meets the lid {off} m off"
            );
        }
    }

    #[test]
    fn a_gently_crowned_hull_is_met_where_its_points_are() {
        let small = [0.0, 0.0004, 0.004, 0.012, 0.03].map(|crown| ([0.8, 0.6], crown));
        for (half, crown) in small.into_iter().chain([([1.2, 6.0], 0.0004)]) {
            for by in turns() {
                let off = farthest_miss(&plate(half, crown), |q| q[1] >= 0.0, by);
                assert!(off < 3e-4, "a {crown} m crown is met {off} m off");
            }
        }
    }
}
