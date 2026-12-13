use std::collections::BTreeMap;

use serde_json::{Map, Value};

use super::{join, Reader, Shape};

pub const EDGE_FIELDS: [&str; 2] = ["active_edge_angle_deg", "enhanced_internal_edge_removal"];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct EdgeRule {
    pub angle_deg: f64,
    pub enhanced: bool,
}

impl Default for EdgeRule {
    fn default() -> Self {
        EdgeRule {
            angle_deg: 5.0,
            enhanced: true,
        }
    }
}

impl Reader {
    pub(super) fn edges(
        &mut self,
        m: &Map<String, Value>,
        shapes: &BTreeMap<String, Shape>,
    ) -> BTreeMap<String, EdgeRule> {
        let written = m.get("shapes").and_then(Value::as_object);
        let mut out = BTreeMap::new();
        for (id, v) in written.into_iter().flatten() {
            let (Some(s), Some(shape)) = (v.as_object(), shapes.get(id)) else {
                continue;
            };
            if let Some(rule) = self.edge_rule(s, &format!("shapes/{id}"), shape) {
                out.insert(id.clone(), rule);
            }
        }
        out
    }

    fn edge_rule(&mut self, s: &Map<String, Value>, p: &str, shape: &Shape) -> Option<EdgeRule> {
        if !matches!(shape, Shape::Mesh { .. } | Shape::Heightfield { .. }) {
            for key in EDGE_FIELDS.into_iter().filter(|k| s.contains_key(*k)) {
                self.refuse(
                    "unknown_field",
                    join(p, key),
                    &s[key],
                    format!("{key} is a field of a mesh or a heightfield shape only"),
                );
            }
            return None;
        }
        let d = EdgeRule::default();
        Some(EdgeRule {
            angle_deg: self.num(s, EDGE_FIELDS[0], p, d.angle_deg, 0.0, 90.0),
            enhanced: self.flag(s, EDGE_FIELDS[1], p, d.enhanced),
        })
    }
}
