use std::collections::BTreeMap;

use serde_json::{Map, Value};

use super::{Material, Reader};

impl Reader {
    pub(super) fn defaults(&mut self, m: &Map<String, Value>) -> (Material, f64) {
        let d = &self.obj(
            m.get("defaults").unwrap_or(&Value::Null),
            "defaults",
            &["friction", "restitution", "damping"],
        );
        let defaults = Material {
            friction: self.num(d, "friction", "defaults", 0.5, 0.0, f64::MAX),
            friction_static: None,
            restitution: self.num(d, "restitution", "defaults", 0.0, 0.0, f64::MAX),
            density: None,
            rolling_resistance: 0.0,
            tangent_speed: 0.0,
            tag: None,
            strength: None,
        };
        (
            defaults,
            self.num(d, "damping", "defaults", 0.0, 0.0, f64::MAX),
        )
    }

    pub(super) fn materials(
        &mut self,
        m: &Map<String, Value>,
        defaults: &Material,
    ) -> BTreeMap<String, Material> {
        let mut materials = BTreeMap::new();
        for (id, v) in self.map(m, "contact_materials") {
            let p = format!("contact_materials/{id}");
            let c = &self.obj(
                v,
                &p,
                &[
                    "friction",
                    "friction_static",
                    "restitution",
                    "density",
                    "rolling_resistance",
                    "tangent_speed",
                    "tag",
                    "strength",
                ],
            );
            let strength = self.bond_modes(c, &p);
            materials.insert(
                id.clone(),
                Material {
                    friction: self.num(c, "friction", &p, defaults.friction, 0.0, f64::MAX),
                    friction_static: self.opt_num(c, "friction_static", &p, 0.0),
                    restitution: self.num(
                        c,
                        "restitution",
                        &p,
                        defaults.restitution,
                        0.0,
                        f64::MAX,
                    ),
                    density: self.opt_num(c, "density", &p, 0.0),
                    rolling_resistance: self.num(c, "rolling_resistance", &p, 0.0, 0.0, f64::MAX),
                    tangent_speed: self.num(c, "tangent_speed", &p, 0.0, f64::MIN, f64::MAX),
                    tag: self.text(c, "tag", &p),
                    strength,
                },
            );
            self.held_still(id, &materials[id]);
        }
        materials
    }

    fn held_still(&mut self, id: &str, m: &Material) {
        let Some(s) = m.friction_static.filter(|s| *s < m.friction) else {
            return;
        };
        let f = m.friction;
        self.refuse(
            "out_of_range",
            format!("contact_materials/{id}/friction_static"),
            &Value::from(s),
            format!("contact material {id}'s friction_static {s} is below its friction {f}; a pair at rest holds at least as hard as one that slides, so set friction_static at or above {f}"),
        );
    }
}
