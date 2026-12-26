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
