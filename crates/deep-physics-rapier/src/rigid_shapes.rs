use std::collections::BTreeMap;

use deep_canvas_physics::doc::Shape;
use rapier3d::prelude::*;

use crate::{pose, v3, Twin};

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
        } => {
            let (points, triangles) = crate::active_edges::canonical(&pts(vertices), triangles);
            SharedShape::trimesh(points, triangles).ok()?
        }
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
            SharedShape::heightfield(Array2::new(*rows, *cols, zx), v3(*scale))
        }
        Shape::Compound { children } => SharedShape::compound(
            children
                .iter()
                .map(|(id, p)| Some((pose(p), shared(shapes, shapes.get(id)?)?)))
                .collect::<Option<Vec<_>>>()?,
        ),
    })
}
