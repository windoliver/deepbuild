use super::{apply, boundary_edges, geometry, seat_of, Affine3, Seat, V3};
use deep_canvas::schedule::Key;
use deep_canvas_scene3d::geom::Mesh;
use serde_json::Value;
use std::collections::BTreeMap;

pub(super) struct Built {
    params: Option<Value>,
    kind: String,
    pub mesh: Mesh,
    geometry: Key,
    bounds: [V3; 2],
    edges: Vec<[V3; 2]>,
}

impl Built {
    pub(super) fn seat(&self, item: &Value, m: &Affine3) -> Seat {
        let edges = self
            .edges
            .iter()
            .map(|edge| edge.map(|p| apply(m, p)))
            .collect();
        seat_of(item, self.geometry, m, self.bounds, edges)
    }
}

pub(super) struct Meshes {
    kept: BTreeMap<String, Built>,
    run: deep_canvas_scene3d::stack::Run,
}

impl Meshes {
    pub(super) fn new(planted: Option<&str>) -> Meshes {
        Meshes {
            kept: BTreeMap::new(),
            run: deep_canvas_scene3d::stack::Run {
                planted: planted.map(str::to_string),
                ..Default::default()
            },
        }
    }

    pub(super) fn get(
        &mut self,
        doc: &Value,
        id: &str,
        item: &Value,
        secs: f64,
    ) -> Result<Option<&Built>, String> {
        let kind = item["kind"].as_str().unwrap_or("");
        let reusable = matches!(kind, "slab@1" | "lathe@1" | "ball@1" | "coil@1" | "tube@1")
            && item.get("modifiers").is_none()
            && item.get("skin").is_none();
        if !reusable
            || !self.kept.get(id).is_some_and(|last| {
                last.kind == kind && last.params.as_ref() == Some(&item["params"])
            })
        {
            let built = deep_canvas_scene3d::build::built(doc, id, item, &self.run, secs)
                .map_err(|p| format!("out_of_range at items/{id}/{p}"))?;
            let Some(mesh) = built.mesh.filter(|m| m.triangles() > 0) else {
                return Ok(None);
            };
            let numbers = mesh
                .positions
                .iter()
                .flatten()
                .copied()
                .chain(mesh.indices.iter().map(|i| f64::from(*i)));
            let identity = [[1., 0., 0., 0.], [0., 1., 0., 0.], [0., 0., 1., 0.]];
            let value = Built {
                kind: kind.to_string(),
                params: reusable.then(|| item["params"].clone()),
                geometry: geometry(item, numbers),
                bounds: mesh.bounds(),
                edges: boundary_edges(&mesh, &identity),
                mesh,
            };
            self.kept.insert(id.to_string(), value);
        }
        Ok(self.kept.get(id))
    }
}
