use serde_json::{json, Value};

use super::{join, ForceKind, Reader, Refusal, Shape, World};

#[derive(Clone, Debug, PartialEq)]
pub struct Buoyancy {
    pub point: [f64; 3],
    pub normal: [f64; 3],
    pub fluid_density: f64,
    pub linear_drag: f64,
    pub angular_drag: f64,
    pub flow: [f64; 3],
}

impl Reader {
    pub(super) fn buoyancy(&mut self, fields: &Value, p: &str) -> ForceKind {
        let keys = [
            "fluid_plane",
            "fluid_density",
            "linear_drag",
            "angular_drag",
            "flow",
        ];
        let m = &self.obj(fields, p, &keys);
        let pp = join(p, "fluid_plane");
        let plane = &self.obj(
            m.get("fluid_plane").unwrap_or(&Value::Null),
            &pp,
            &["point", "normal"],
        );
        let up = [0.0, 1.0, 0.0];
        let n = self.vec3(plane, "normal", &pp, up);
        let size = deep_canvas::ops::sqrt(n.iter().map(|x| x * x).sum());
        let normal = if size > 0.0 && size.is_finite() {
            n.map(|x| x / size)
        } else {
            let at = join(&pp, "normal");
            let what = format!("{at} is {n:?}; a fluid plane's normal is a direction, not zero");
            self.refuse("out_of_range", at, &json!(n), what);
            up
        };
        ForceKind::Buoyancy(Buoyancy {
            point: self.vec3(plane, "point", &pp, [0.0; 3]),
            normal,
            fluid_density: self.num(m, "fluid_density", p, 1000.0, 0.0, f64::MAX),
            linear_drag: self.num(m, "linear_drag", p, 0.0, 0.0, f64::MAX),
            angular_drag: self.num(m, "angular_drag", p, 0.0, 0.0, f64::MAX),
            flow: self.vec3(m, "flow", p, [0.0; 3]),
        })
    }
}

pub fn floats(w: &World) -> Vec<Refusal> {
    let mut out = Vec::new();
    for (id, f) in &w.forces {
        if !matches!(f.kind, ForceKind::Buoyancy(_)) {
            continue;
        }
        for body in &f.applies_to {
            let solid = w.bodies[body].shapes.iter().filter(|u| !u.sensor);
            let mut kinds = solid.map(|u| w.shapes.get(&u.shape));
            let spheres = kinds.all(|s| matches!(s, Some(Shape::Sphere { .. })));
            let any = w.bodies[body].shapes.iter().any(|u| !u.sensor);
            if spheres && any {
                continue;
            }
            out.push(Refusal {
                code: "physics.unsupported",
                path: format!("forces/{id}/applies_to"),
                actual: json!(body),
                what: format!("force {id} is buoyancy, which this backend interface works exactly for bodies of spheres only, and body {body} holds another shape or none"),
            });
        }
    }
    out
}
