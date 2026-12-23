use std::collections::BTreeMap;

use deep_canvas_physics::built::hull::hull;
use deep_canvas_physics::check::HULL_REFUSED;
use deep_canvas_physics::doc::{Refusal, Shape};
use rapier3d::prelude::*;
use serde_json::Value;

use crate::{pose, refusal, v3, Twin};

pub(crate) fn centred(shapes: MassProperties, at: Vector, twin: Twin) -> MassProperties {
    if twin != Twin::CentreParallelAxis {
        return MassProperties {
            local_com: at,
            ..shapes
        };
    }
    let d = at - shapes.local_com;
    let term = (Matrix::from_diagonal(Vector::splat(d.length_squared()))
        - Matrix::from_cols(d * d.x, d * d.y, d * d.z))
        * shapes.mass();
    MassProperties::with_inertia_matrix(
        at,
        shapes.mass(),
        shapes.reconstruct_inertia_matrix() + term,
    )
}

pub(crate) fn shared(shapes: &BTreeMap<String, Shape>, shape: &Shape) -> Option<SharedShape> {
    let pts = |p: &[[f64; 3]]| p.iter().map(|x| v3(*x)).collect::<Vec<_>>();
    Some(match shape {
        Shape::Sphere { radius } => SharedShape::ball(*radius as f32),
        Shape::Box { half } => SharedShape::cuboid(half[0] as f32, half[1] as f32, half[2] as f32),
        Shape::Capsule {
            half_height,
            radius,
        } => SharedShape::capsule_y(*half_height as f32, *radius as f32),
        Shape::Cylinder {
            half_height,
            radius,
        } => SharedShape::cylinder(*half_height as f32, *radius as f32),
        Shape::Plane { normal } => SharedShape::halfspace(v3(*normal).normalize()),
        Shape::Convex { points, radius } if *radius > 0.0 => {
            SharedShape::round_convex_hull(&pts(points), *radius as f32)?
        }
        Shape::Convex { points, .. } => SharedShape::convex_hull(&pts(points))?,
        Shape::Mesh {
            vertices,
            triangles,
        } => crate::seam::mesh(pts(vertices), crate::active_edges::canonical(triangles))?,
        Shape::Heightfield {
            cols,
            rows,
            heights,
            scale,
        } => {
            let mut zx = vec![0.0f32; rows * cols];
            for r in 0..*rows {
                for c in 0..*cols {
                    zx[r + c * rows] = heights[r * cols + c] as f32;
                }
            }
            crate::seam::field(Array2::new(*rows, *cols, zx), v3(*scale))
        }
        Shape::Compound { children } => SharedShape::compound(
            children
                .iter()
                .map(|(id, p)| Some((pose(p), shared(shapes, shapes.get(id)?)?)))
                .collect::<Option<Vec<_>>>()?,
        ),
    })
}

fn weightless(shape: &SharedShape) -> bool {
    match shape.as_compound() {
        Some(c) => c.shapes().iter().any(|(_, s)| weightless(s)),
        None => {
            let flat = matches!(
                shape.shape_type(),
                ShapeType::ConvexPolyhedron | ShapeType::RoundConvexPolyhedron
            );
            flat && shape.mass_properties(1.0).inv_mass == 0.0
        }
    }
}

pub(crate) fn solid(
    shapes: &BTreeMap<String, Shape>,
    shape: &Shape,
    weighed: bool,
) -> Option<SharedShape> {
    shared(shapes, shape).filter(|s| !weighed || !weightless(s))
}

type Hulls<'a> = Vec<(&'a str, &'a Shape, &'a [[f64; 3]])>;

fn hulls<'a>(shapes: &'a BTreeMap<String, Shape>, id: &'a str) -> Hulls<'a> {
    match shapes.get(id) {
        Some(Shape::Compound { children }) => children
            .iter()
            .flat_map(|(child, _)| hulls(shapes, child))
            .collect(),
        Some(shape @ Shape::Convex { points, .. }) => vec![(id, shape, points)],
        _ => Vec::new(),
    }
}

pub(crate) fn unbuilt(shapes: &BTreeMap<String, Shape>, id: &str, weighed: bool) -> Vec<Refusal> {
    let refuse = |code, what| refusal(code, format!("shapes/{id}"), Value::Null, what);
    let refused: Vec<Refusal> = hulls(shapes, id)
        .into_iter()
        .filter(|(_, s, _)| solid(shapes, s, weighed).is_none())
        .map(|(child, _, points)| {
            let thick = hull(points).map_or(0.0, |h| h.thickness());
            refuse(
                HULL_REFUSED,
                format!(
                    "shape {id}: the backend makes no solid of the hull {child}, which is {:.3} mm thick at its thinnest",
                    1e3 * thick
                ),
            )
        })
        .collect();
    match refused.is_empty() {
        true => vec![refuse(
            "out_of_range",
            format!("{id} builds no shape: its points are flat or its triangles degenerate"),
        )],
        false => refused,
    }
}

#[cfg(test)]
mod tests {
    use deep_canvas_physics::backend::{rotate, Backend, Targets};
    use deep_canvas_physics::built::{geom::length, hull::outer};
    use deep_canvas_physics::caps::RAPIER3D;
    use deep_canvas_physics::roles::TABLE;
    use rapier3d::prelude::*;
    use serde_json::json;

    use crate::exact_ray::exact_ray;
    use crate::{v3, Rapier};

    fn plate(crown: f64) -> Vec<[f64; 3]> {
        let top = (0..25).map(|k| [k % 5, k / 5].map(|i| f64::from(i) / 2.0 - 1.0));
        let crowned = top.map(|[u, v]| [0.8 * u, crown * (1.0 - 0.5 * (u * u + v * v)), 0.6 * v]);
        let corners = [[0.8, 0.6], [0.8, -0.6], [-0.8, 0.6], [-0.8, -0.6]];
        let below = corners.map(|[x, z]| [x, -0.3, z]);
        crowned.chain(below).collect()
    }

    #[test]
    fn a_turned_box_of_small_faces_is_met_where_it_is_drawn() {
        for turn in 1..=24 {
            let by = [f64::from(turn) / 10.0, 0.3, -0.2, 1.0];
            let size = by.iter().map(|c| c * c).sum::<f64>().sqrt();
            let drawn: Vec<[f64; 3]> = (0..125)
                .map(|c| [c % 5, c / 5 % 5, c / 25])
                .filter(|at| at.iter().any(|i| i % 4 == 0))
                .map(|at| [0, 1, 2].map(|k| [1.6, 0.4, 0.8][k] * (f64::from(at[k]) / 2.0 - 1.0)))
                .map(|q| rotate(by.map(|c| c / size), q).map(|c| f64::from(c as f32)))
                .collect();
            let corners = outer(&drawn).expect("corners");
            let built: Vec<Vector> = corners.iter().map(|p| v3(*p)).collect();
            let hull = SharedShape::convex_hull(&built).expect("a hull");
            for q in &drawn {
                let far = length(*q);
                let inwards = Ray::new(v3(q.map(|c| 2.0 * c)), v3(q.map(|c| -c / far)));
                let met = exact_ray(&*hull, &Pose::IDENTITY, &inwards, 9.0);
                let at = met.map(|i| f64::from(i.time_of_impact));
                assert!(
                    at.is_some_and(|t| (t - far).abs() < 1e-4),
                    "turn {turn}: a ray meets the box at {at:?} m, and {q:?} is at {far} m"
                );
            }
        }
    }

    #[test]
    fn a_gently_crowned_hull_is_met_and_lain_on_where_its_points_are() {
        for crown in [0.0, 0.004, 0.008, 0.012, 0.03] {
            let points = plate(crown);
            let built: Vec<Vector> = points.iter().map(|p| v3(*p)).collect();
            let hull = SharedShape::convex_hull(&built).expect("a hull");
            for p in points.iter().filter(|p| p[1] >= 0.0) {
                let down = Ray::new(v3([p[0] * 0.999, 1.0, p[2] * 0.999]), v3([0.0, -1.0, 0.0]));
                let met = exact_ray(&*hull, &Pose::IDENTITY, &down, 2.0).expect("a hit");
                let off = 1.0 - f64::from(met.time_of_impact) - p[1];
                assert!(
                    off.abs() < 3e-4,
                    "a {crown} m crown is met {off} m above {p:?}"
                );
            }
            let doc = json!({
                "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
                "gravity": [0, -9.81, 0], "mode": "dynamic",
                "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 64, "particles": 0},
                "contact_materials": {"m": {"friction": 0.8, "restitution": 0, "density": 1000}},
                "shapes": {"floor": {"kind": "box", "half": [5, 0.1, 5]}, "plate": {"kind": "convex", "points": points}},
                "bodies": {
                    "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}},
                    "plate": {"kind": "dynamic", "sleep": false, "shapes": [{"shape": "plate", "contact_material": "m"}],
                              "pose": {"pos": [0, crown + 0.01, 0], "rot": [1, 0, 0, 0]}}}
            });
            let w = deep_canvas_physics::check::check(&doc, &RAPIER3D, &TABLE)
                .unwrap_or_else(|e| panic!("{e:?}"));
            let mut b = Rapier::default();
            b.build(&w).unwrap();
            for _ in 0..480 {
                b.step(&[], &Targets::default()).unwrap();
            }
            let lies = b
                .read()
                .bodies
                .into_iter()
                .find(|x| x.id == "plate")
                .expect("the plate");
            let height = |p: &[f64; 3]| rotate(lies.rot, *p)[1] + lies.pos[1];
            let lowest = points.iter().map(height).fold(f64::INFINITY, f64::min);
            assert!(
                lowest.abs() < 1e-3,
                "a {crown} m crown lies {lowest} m into the floor"
            );
        }
    }
}
