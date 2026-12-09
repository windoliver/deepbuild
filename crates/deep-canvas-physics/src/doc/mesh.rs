use serde_json::{Map, Value};

use super::{join, Reader, Shape};

impl Reader {
    pub(super) fn mesh(&mut self, s: &Map<String, Value>, p: &str) -> Option<Shape> {
        let vertices = self.points(s, "vertices", p)?;
        let tp = join(p, "triangles");
        let triangles = s
            .get("triangles")
            .and_then(Value::as_array)
            .and_then(|a| {
                a.iter()
                    .map(|t| {
                        let t = t.as_array().filter(|t| t.len() == 3)?;
                        let i = |k: usize| {
                            t[k].as_u64()
                                .filter(|&i| (i as usize) < vertices.len())
                                .map(|i| i as u32)
                        };
                        Some([i(0)?, i(1)?, i(2)?])
                    })
                    .collect::<Option<Vec<_>>>()
            })
            .filter(|t| !t.is_empty());
        let Some(triangles) = triangles else {
            self.refuse(
                "out_of_range",
                tp,
                s.get("triangles").unwrap_or(&Value::Null),
                "a mesh's triangles must be a list of three indices into its vertices".into(),
            );
            return None;
        };
        Some(Shape::Mesh {
            vertices,
            triangles,
        })
    }
}
