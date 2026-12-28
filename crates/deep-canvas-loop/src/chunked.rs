use deep_canvas_scene3d::logic_mesh;
use serde_json::{json, Value};

use crate::count::{self, Opts, Prim};

fn sampled(input: &Value) -> i64 {
    let first = input.get("at_times").and_then(|t| t.get(0));
    first.and_then(Value::as_i64).unwrap_or(0)
}

pub(crate) fn result(lowered: &Value, input: &Value, id: &str, item: &Value, o: &Opts) -> Value {
    let prims: Vec<Prim> = (logic_mesh::drawn_at(lowered, id, item, sampled(input)).into_iter())
        .map(|(_, positions, indices)| Prim {
            positions,
            normals: None,
            indices,
        })
        .collect();
    let c = count::count(&prims.iter().collect::<Vec<_>>(), o);
    json!({
        "item": id,
        "welded_vertices": c.welded,
        "triangles": c.triangles,
        "non_manifold_edges": c.non_manifold_edges.len(),
        "non_manifold_vertices": c.non_manifold_vertices.len(),
        "inconsistent_edges": c.inconsistent_edges.len(),
        "flipped_faces": c.flipped_faces.len(),
        "degenerate_faces": c.degenerate_faces.len(),
        "boundary_edges": c.boundary_edges.len(),
    })
}
