use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::camera::Vec3;
use serde_json::Value;

use super::{apply, Layer3, Point, Refused, Scene};

pub(crate) type Of = (String, Option<String>);

pub(crate) fn named(params: &Value, path: &str) -> Result<Option<Of>, Refused> {
    let Some(v) = params.get("vertices").filter(|v| !v.is_null()) else {
        return Ok(None);
    };
    let of = (v.as_object().filter(|o| o.len() == 1))
        .and_then(|o| o.get("of")?.as_str())
        .filter(|s| !s.is_empty() && !s.ends_with('#'));
    let Some(of) = of else {
        return Err(Refused {
            code: "out_of_range",
            path: format!("{path}/vertices"),
        });
    };
    Ok(Some(match of.split_once('#') {
        Some((item, part)) => (item.to_string(), Some(part.to_string())),
        None => (of.to_string(), None),
    }))
}

fn key(p: Vec3) -> [i64; 3] {
    p.map(|x| (x / 1e-6).round() as i64)
}

fn positions(
    layers: &[Layer3],
    posed: &[Arc<crate::skinning::Posed>],
    (item, part): &Of,
) -> Vec<Vec3> {
    let (mut seen, mut out) = (BTreeSet::new(), Vec::new());
    for ps in posed.iter().filter(|p| p.item == *item) {
        let s = &ps.skeleton;
        for (k, node) in s.skinned.iter().enumerate() {
            let own = part.as_ref().is_none_or(|p| s.bones[node.node].id == *p);
            if !own || !ps.drawn.contains(&node.node) {
                continue;
            }
            for prim in &node.primitives {
                let skinned = crate::gltf::skinned::skin_primitive(
                    prim,
                    (&ps.palettes[k], &ps.weights[k]),
                    &ps.model,
                );
                for (rest, at) in prim.mesh.positions.iter().zip(skinned.positions) {
                    if seen.insert(key(*rest)) {
                        out.push(at);
                    }
                }
            }
        }
    }
    let under = match part {
        Some(p) => format!("{item}#{p}"),
        None => format!("{item}#"),
    };
    let named = |id: &str| match part {
        Some(_) => id == under || id.starts_with(&format!("{under}.")),
        None => id == item || id.starts_with(&under),
    };
    let solids = layers.iter().flat_map(|l| &l.solids);
    let mut seen = BTreeSet::new();
    for s in solids.filter(|s| s.skin.is_none() && named(&s.id)) {
        let drawn = match &s.mesh {
            Some(m) => m.positions.iter().map(|p| apply(&s.model, *p)).collect(),
            None => crate::shade::triangles(s).into_flattened(),
        };
        out.extend(drawn.into_iter().filter(|at| seen.insert(key(*at))));
    }
    out
}

pub(crate) fn expand(
    layers: &mut [Layer3],
    posed: &[Arc<crate::skinning::Posed>],
    wanted: &BTreeMap<String, Of>,
    bounds: &mut Vec<Vec3>,
) {
    if wanted.is_empty() {
        return;
    }
    let all: BTreeMap<&String, Vec<Vec3>> = (wanted.iter())
        .map(|(id, of)| (id, positions(layers, posed, of)))
        .collect();
    for l in layers.iter_mut() {
        let points = std::mem::take(&mut l.points);
        for p in points {
            let Some(at) = all.get(&p.id) else {
                l.points.push(p);
                continue;
            };
            bounds.extend(at);
            l.points
                .extend(at.iter().map(|&pos| Point { pos, ..p.clone() }));
        }
    }
}

pub fn reading(scene: &Scene, id: &str, field: &str) -> Option<Value> {
    if field != "points" {
        return None;
    }
    let points =
        (scene.layers.iter().flat_map(|l| &l.points)).filter(|p| p.id == id && p.cloud.is_none());
    let at: Vec<Vec3> = points.map(|p| p.pos).collect();
    (!at.is_empty()).then(|| serde_json::json!(at))
}
