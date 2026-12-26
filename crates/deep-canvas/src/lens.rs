use serde_json::Value;

use crate::camera::{deg, rad};
use crate::ops::{self, atan, sqrt, tan};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Mapping {
    #[default]
    Rectilinear,
    Stereographic,
    Equidistant,
}

pub const WIDEST_CORNER: f64 = 65.0;
pub const WGSL: &str = include_str!("lens.wgsl");

pub fn sets_focal_length(lens: Option<&Value>) -> bool {
    lens.and_then(|lens| lens.get("focal_length"))
        .is_some_and(|mm| !mm.is_null())
}

fn scaled(p: [f64; 2], k: f64) -> [f64; 2] {
    [p[0] * k, p[1] * k]
}

fn reach(p: [f64; 2]) -> f64 {
    sqrt(p[0] * p[0] + p[1] * p[1])
}

impl Mapping {
    pub const NAMES: [&'static str; 3] = ["rectilinear", "stereographic", "equidistant"];

    pub fn named(name: &str) -> Option<Mapping> {
        Some(match name {
            "rectilinear" => Mapping::Rectilinear,
            "stereographic" => Mapping::Stereographic,
            "equidistant" => Mapping::Equidistant,
            _ => return None,
        })
    }

    pub fn name(self) -> &'static str {
        Mapping::NAMES[self as usize]
    }

    pub fn bends(self) -> bool {
        self != Mapping::Rectilinear
    }

    pub fn radius(self, angle: f64) -> f64 {
        match self {
            Mapping::Rectilinear => tan(angle),
            Mapping::Stereographic => 2.0 * tan(angle / 2.0),
            Mapping::Equidistant => angle,
        }
    }

    pub fn angle(self, radius: f64) -> f64 {
        match self {
            Mapping::Rectilinear => atan(radius),
            Mapping::Stereographic => 2.0 * atan(radius / 2.0),
            Mapping::Equidistant => radius,
        }
    }

    pub fn corner(self, fov: f64, frame: [f64; 2]) -> f64 {
        let focal = frame[0].max(frame[1]) / 2.0 / self.radius(rad(fov) / 2.0);
        deg(self.angle(reach(frame) / 2.0 / focal))
    }

    pub fn focal_px(self, fov: f64, frame: [f64; 2]) -> f64 {
        let focal = (frame[0].max(frame[1]) / 2.0) / self.radius(rad(fov) / 2.0);
        if self.bends() {
            focal.max(reach(frame) / 2.0 / self.radius(rad(WIDEST_CORNER)))
        } else {
            focal
        }
    }

    pub fn bent(self, flat: [f64; 2], focal: f64) -> [f64; 2] {
        let slope = reach(flat) / focal;
        match self {
            Mapping::Rectilinear => flat,
            _ if slope < 1e-12 => flat,
            Mapping::Stereographic => scaled(flat, 2.0 / (1.0 + sqrt(1.0 + slope * slope))),
            Mapping::Equidistant => scaled(flat, atan(slope) / slope),
        }
    }

    pub fn flat(self, bent: [f64; 2], focal: f64) -> [f64; 2] {
        let radius = reach(bent) / focal;
        match self {
            Mapping::Rectilinear => bent,
            _ if radius < 1e-12 => bent,
            _ => scaled(bent, tan(self.angle(radius)) / radius),
        }
    }

    pub fn widening(self) -> f64 {
        if self.bends() {
            1.0 / ops::powi(ops::cos(rad(WIDEST_CORNER)), 2)
        } else {
            1.0
        }
    }

    pub fn flat_size(self, frame: [f64; 2], focal: f64) -> [f64; 2] {
        if !self.bends() {
            return frame;
        }
        let corner = self.flat(scaled(frame, 0.5), focal);
        [0, 1].map(|k| 2.0 * (corner[k] - frame[k] / 2.0).ceil() + frame[k])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FRAME: [f64; 2] = [1920.0, 1080.0];

    #[test]
    fn each_mapping_lands_an_angle_at_its_own_radius_and_reads_it_back() {
        for (mapping, fov, at_30) in [
            (Mapping::Rectilinear, 96.0, 499.05),
            (Mapping::Stereographic, 96.0, 577.75),
            (Mapping::Equidistant, 96.0, 600.0),
        ] {
            let focal = mapping.focal_px(fov, FRAME);
            let flat = [tan(rad(30.0)) * focal, 0.0];
            let [x, _] = mapping.bent(flat, focal);
            assert!((x - at_30).abs() < 0.01, "{mapping:?} lands 30° at {x}");
            let [back, _] = mapping.flat([x, 0.0], focal);
            assert!((back - flat[0]).abs() < 1e-9, "{mapping:?} reads {back}");
        }
    }

    #[test]
    fn a_flat_view_covers_the_frame_and_keeps_its_parity() {
        let mapping = Mapping::Stereographic;
        let focal = mapping.focal_px(96.0, FRAME);
        assert_eq!(mapping.flat_size(FRAME, focal), [2598.0, 1462.0]);
        assert_eq!(Mapping::Rectilinear.flat_size(FRAME, focal), FRAME);
    }

    #[test]
    fn a_corner_past_the_widest_holds_there() {
        let corner = Mapping::Equidistant.corner(120.0, FRAME);
        assert!((corner - 68.8).abs() < 0.1, "{corner}");
        let focal = Mapping::Equidistant.focal_px(120.0, FRAME);
        let held = deg(reach(FRAME) / 2.0 / focal);
        assert!((held - WIDEST_CORNER).abs() < 1e-9, "{held}");
    }
}
