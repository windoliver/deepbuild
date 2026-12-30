use deep_canvas::camera::Vec3;

use super::{corners, Material, Shape, Solid};

impl Solid {
    pub fn material(&self) -> Option<&Material> {
        self.material.as_deref()
    }

    pub fn points(&self) -> Vec<Vec3> {
        match &self.mesh {
            Some(m) => crate::cycle::points(m, &self.model),
            None => corners(&self.model),
        }
    }

    pub fn opaque(&self) -> bool {
        let m = self.material.as_ref();
        !(self.alpha < 1.0
            || self.per_pixel
            || m.is_some_and(|m| m.alpha_mode.see_through() || m.lobes.transmission > 0.0))
    }
}

pub(super) fn primitive(kind: &str) -> Option<Shape> {
    match kind {
        "mark.box@1" => Some(Shape::Box),
        "mark.cylinder@1" => Some(Shape::Cylinder),
        "mark.sphere@1" => Some(Shape::Sphere),
        _ => None,
    }
}
