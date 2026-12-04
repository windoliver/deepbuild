use super::{Law, Wind};

#[derive(Clone, Debug, PartialEq)]
pub enum ForceKind {
    Uniform {
        accel: [f64; 3],
    },
    Drag {
        linear: f64,
        quadratic: f64,
        medium: [f64; 3],
    },
    SpringToPoint {
        point: [f64; 3],
        hz: f64,
        damping_ratio: f64,
        max_force: Option<f64>,
    },
    Wind(Wind),
    Law(Law),
}

#[derive(Clone, Debug, PartialEq)]
pub enum Region {
    Box { center: [f64; 3], half: [f64; 3] },
    Sphere { center: [f64; 3], radius: f64 },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Force {
    pub kind: ForceKind,
    pub region: Option<Region>,
    pub applies_to: Vec<String>,
    pub strength: f64,
    pub channel: Option<String>,
    pub set_by: Option<String>,
}
