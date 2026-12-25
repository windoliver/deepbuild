use std::collections::BTreeSet;
use std::sync::Arc;

use deep_canvas::registry::Raised;
use serde_json::{Map, Value};

use crate::inset::{kept, names};
use crate::scene::{holds_nothing_3d, Camera, Layer3, Reach, Refused, Scene, Solid};

impl Camera {
    pub fn draws(&self, id: &str) -> bool {
        self.leaves_out.as_ref().is_none_or(|left| {
            let owner = id.split_once('#').map_or(id, |(owner, _)| owner);
            !left.contains(owner)
        })
    }

    pub fn draws_solid(&self, s: &Solid) -> bool {
        !s.cast_only && self.draws(&s.id)
    }

    pub fn drawn_solids<'a>(&'a self, layers: &'a [Layer3]) -> impl Iterator<Item = &'a Solid> {
        (layers.iter().flat_map(|l| &l.solids)).filter(|s| self.draws_solid(s))
    }
}

impl Scene {
    pub fn drawn_solids(&self) -> impl Iterator<Item = &Solid> {
        self.camera.drawn_solids(&self.layers)
    }
}

fn unresolved<'a>(doc: &Map<String, Value>, named: &[&'a str]) -> Option<&'a str> {
    let holds = |map: &str, id: &str| doc.get(map).is_some_and(|m| m.get(id).is_some());
    (named.iter().copied()).find(|id| !holds("items", id) && !holds("collections", id))
}

fn items(
    doc: &Map<String, Value>,
    params: &Map<String, Value>,
    path: &str,
) -> Result<Option<Arc<BTreeSet<String>>>, Refused> {
    let named = names(params.get("leaves_out"));
    if unresolved(doc, &named).is_some() {
        return Err(Refused {
            code: "ref_unresolved",
            path: format!("{path}/leaves_out"),
        });
    }
    Ok((!named.is_empty()).then(|| Arc::new(kept(doc, &named))))
}

pub(crate) fn camera(
    doc: &Map<String, Value>,
    params: &Map<String, Value>,
    size: [u32; 2],
    bounds: Reach<'_>,
    path: &str,
) -> Result<Camera, Refused> {
    Ok(Camera {
        leaves_out: items(doc, params, path)?,
        ..crate::scene::camera(params, size.map(f64::from), bounds, path)?
    })
}

pub(crate) fn refusals(doc: &Value, id: &str, camera: &Value) -> Vec<Raised> {
    let named = names(camera.pointer("/params/leaves_out"));
    let Some(map) = doc.as_object().filter(|_| !named.is_empty()) else {
        return Vec::new();
    };
    let (code, actual, what) = if holds_nothing_3d(doc) {
        let what = "leaves_out is a 3D camera's, and this document is 2D".to_string();
        ("out_of_range", None, what)
    } else if let Some(name) = unresolved(map, &named) {
        let what = format!("leaves_out names {name}, which is no item or collection");
        ("ref_unresolved", Some(Value::from(name)), what)
    } else {
        return Vec::new();
    };
    vec![Raised {
        actual,
        code,
        severity: "error",
        path: format!("items/{id}/params/leaves_out"),
        what,
        fix_ops: None,
    }]
}
