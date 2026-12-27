use std::collections::HashMap;
use std::sync::OnceLock;

use deep_canvas_physics::backend::ShapeRef;
use deep_canvas_physics::doc::{Body, BodyKind, Shape, World};
use rapier3d::parry::shape::{Compound, CompoundFlags, HeightField, TriMeshFlags};
use rapier3d::prelude::*;

use crate::exact_ray::Hulls;
use crate::{Rapier, Refusal};

pub mod lint;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Seam {
    #[default]
    None,
    Apart,
    BoxParts,
    Untreated,
    FloorNormal,
    FirstPart,
    OneBody,
}

impl Seam {
    pub fn named(name: &str) -> Option<Seam> {
        Some(match name {
            "seam_separate_colliders" => Seam::Apart,
            "seam_compound_box_parts" => Seam::BoxParts,
            "seam_edges_untreated" | "active_edges_unclamped" => Seam::Untreated,
            "seam_up_normal_everywhere" => Seam::FloorNormal,
            "seam_contacts_name_first_part" => Seam::FirstPart,
            "seam_lint_one_body" => Seam::OneBody,
            _ => return None,
        })
    }
}

pub type Parts = HashMap<ColliderHandle, Vec<(u32, bool)>>;
pub(crate) type Part<'a> = (
    u32,
    Option<&'a Hulls>,
    Pose,
    &'a dyn rapier3d::parry::shape::Shape,
);

static PLANT: OnceLock<Seam> = OnceLock::new();

pub fn plant(seam: Seam) {
    let _ = PLANT.set(seam);
}

pub fn planted() -> Seam {
    PLANT.get().copied().unwrap_or_default()
}

pub(crate) fn mesh(points: Vec<Vector>, triangles: Vec<[u32; 3]>) -> Option<SharedShape> {
    let flags = match planted() {
        Seam::Untreated => TriMeshFlags::empty(),
        _ => TriMeshFlags::FIX_INTERNAL_EDGES,
    };
    SharedShape::trimesh_with_flags(points, triangles, flags).ok()
}

pub(crate) fn field(heights: Array2<f32>, scale: Vector) -> SharedShape {
    let field = HeightField::new(heights, scale);
    if planted() == Seam::Untreated {
        return SharedShape::new(field);
    }
    let corners: Vec<Vector> = field.triangles().flat_map(|t| [t.a, t.b, t.c]).collect();
    let triangles = (0..corners.len() as u32 / 3).map(|k| [3 * k, 3 * k + 1, 3 * k + 2]);
    let flags = TriMeshFlags::FIX_INTERNAL_EDGES;
    SharedShape::trimesh_with_flags(corners, triangles.collect(), flags)
        .unwrap_or_else(|_| SharedShape::new(field))
}

pub(crate) fn compound(parts: Vec<(Pose, SharedShape)>) -> SharedShape {
    let (flags, hulls) = match planted() {
        Seam::Untreated => (CompoundFlags::empty(), false),
        Seam::BoxParts => (CompoundFlags::FIX_INTERNAL_EDGES, false),
        _ => (CompoundFlags::FIX_INTERNAL_EDGES, true),
    };
    let parts = parts.into_iter().map(|(p, s)| match hulls {
        true => (p, hull_of_box(s)),
        false => (p, s),
    });
    SharedShape::new(Compound::with_flags(parts.collect(), flags, None))
}

fn treated(mut c: ColliderBuilder, b: &Body) -> ColliderBuilder {
    let parts = c.shape.as_compound().map(|k| k.shapes().to_vec());
    if let Some(parts) = parts.filter(|_| b.kind == BodyKind::Static) {
        c.shape = compound(parts);
    }
    c
}

fn hull_of_box(s: SharedShape) -> SharedShape {
    let Some(h) = s.as_cuboid().map(|c| c.half_extents) else {
        return s;
    };
    let sign = |i: usize, bit: usize| if i >> bit & 1 == 0 { -1.0 } else { 1.0 };
    let corners: Vec<Vector> = (0..8)
        .map(|i| Vector::new(sign(i, 0) * h.x, sign(i, 1) * h.y, sign(i, 2) * h.z))
        .collect();
    SharedShape::convex_hull(&corners).unwrap_or(s)
}

fn joins(w: &World, shape: &str, material: &Option<String>) -> bool {
    let belt = material
        .as_ref()
        .and_then(|m| w.contact_materials.get(m))
        .is_some_and(|m| m.tangent_speed != 0.0);
    let convex = matches!(
        w.shapes.get(shape),
        Some(
            Shape::Sphere { .. }
                | Shape::Box { .. }
                | Shape::Capsule { .. }
                | Shape::Cylinder { .. }
                | Shape::Convex { .. }
        )
    );
    convex && !belt
}

type JoinKey = (Option<String>, u32, u32, bool);

pub(crate) fn joined(w: &World, b: &Body) -> Vec<Vec<usize>> {
    let mut groups: Vec<(Option<JoinKey>, Vec<usize>)> = Vec::new();
    let one_surface = b.kind == BodyKind::Static && planted() != Seam::Apart;
    for (i, u) in b.shapes.iter().enumerate() {
        let key = (one_surface && joins(w, &u.shape, &u.material))
            .then(|| (u.material.clone(), u.member, u.collides, u.sensor));
        match groups.iter_mut().find(|g| key.is_some() && g.0 == key) {
            Some(g) => g.1.push(i),
            None => groups.push((key, vec![i])),
        }
    }
    groups.into_iter().map(|g| g.1).collect()
}

impl Rapier {
    pub(crate) fn colliders(
        &self,
        w: &World,
        id: &str,
        b: &Body,
        out: &mut Vec<Refusal>,
    ) -> Vec<(Vec<usize>, ColliderBuilder)> {
        let mut all = Vec::new();
        for group in joined(w, b) {
            let mut built: Vec<(usize, ColliderBuilder)> = group
                .iter()
                .filter_map(|i| Some((*i, self.collider(w, id, b, *i, out)?)))
                .collect();
            if built.len() < 2 {
                let one = built.pop().map(|(i, c)| (vec![i], treated(c, b)));
                all.extend(one);
                continue;
            }
            let uses = built.iter().map(|(i, _)| *i).collect();
            let parts = built.iter().map(|(_, c)| (c.position, c.shape.clone()));
            let shape = compound(parts.collect());
            let mut c = built.swap_remove(0).1;
            c.shape = shape;
            c.position = Pose::IDENTITY;
            if planted() == Seam::FloorNormal {
                c.active_hooks = ActiveHooks::MODIFY_SOLVER_CONTACTS;
            }
            all.push((uses, c));
        }
        all
    }

    pub(crate) fn part_uses(
        &mut self,
        c: ColliderHandle,
        w: &World,
        (id, b): (&str, &Body),
        uses: &[usize],
    ) {
        let exact = |i: &usize| w.sourced.contains(&b.shapes[*i].shape);
        self.exact
            .extend(uses.iter().any(exact).then(|| (c, OnceLock::new())));
        let body = id.to_string();
        self.uses.insert(
            c,
            ShapeRef {
                body,
                index: uses[0],
            },
        );
        if uses.len() > 1 {
            let parts = uses.iter().map(|i| (*i as u32, exact(i))).collect();
            self.parts.insert(c, parts);
        }
    }

    pub(crate) fn part_use(&self, c: ColliderHandle, part: u32) -> Option<u32> {
        let parts = self.parts.get(&c)?;
        match planted() {
            Seam::FirstPart => parts.first().map(|p| p.0),
            _ => parts.get(part as usize).map(|p| p.0),
        }
    }

    pub(crate) fn parts_of<'a>(
        &'a self,
        h: ColliderHandle,
        c: &'a Collider,
    ) -> Option<Vec<Part<'a>>> {
        let (uses, hulls) = (self.parts.get(&h)?, self.exact_hulls(h, c));
        let compound = c.shape().as_compound()?;
        let each = compound.shapes().iter().enumerate().zip(uses);
        let parts = each.map(|((i, (p, s)), (_, exact))| {
            let u = self.part_use(h, i as u32).unwrap_or_default();
            let exact = hulls.filter(|_| *exact).map(|hulls| &hulls[i..=i]);
            (u, exact, *c.position() * *p, s.as_ref())
        });
        Some(parts.collect())
    }
}

pub(crate) fn floor_normal(c: &mut ContactModificationContext, up: Vector) {
    let floor = |h: ColliderHandle| {
        c.colliders[h].active_hooks() == ActiveHooks::MODIFY_SOLVER_CONTACTS
            && c.colliders[h].shape().as_compound().is_some()
    };
    let normal = match (floor(c.collider1), floor(c.collider2)) {
        (true, _) => up,
        (_, true) => -up,
        _ => return,
    };
    if let Some(m) = c.rigid_mut() {
        *m.normal = normal;
    }
}
