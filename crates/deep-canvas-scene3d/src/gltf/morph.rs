use serde_json::Value;

use super::{fixed, Fault};
use crate::geom::V3;

pub const APPLIED: [&str; 3] = ["POSITION", "NORMAL", "TANGENT"];

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Delta {
    pub positions: Vec<V3>,
    pub normals: Vec<V3>,
    pub tangents: Vec<V3>,
}

fn targets(prim: &Value) -> &[Value] {
    prim.get("targets")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice)
}

pub fn count(mesh: &Value) -> usize {
    let prims = mesh.get("primitives").and_then(Value::as_array);
    (prims.into_iter().flatten())
        .map(|p| targets(p).len())
        .max()
        .unwrap_or(0)
}

pub fn deltas(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    prim: &Value,
) -> Result<Vec<Delta>, Fault> {
    let read = |t: &Value, k: &str| -> Result<Vec<V3>, Fault> {
        match t.get(k).and_then(Value::as_u64) {
            Some(a) => fixed::<3>(doc, bin, ext, a as usize),
            None => Ok(Vec::new()),
        }
    };
    targets(prim)
        .iter()
        .map(|t| {
            Ok(Delta {
                positions: read(t, "POSITION")?,
                normals: read(t, "NORMAL")?,
                tangents: read(t, "TANGENT")?,
            })
        })
        .collect()
}

pub fn names(mesh: &Value, count: usize) -> Vec<String> {
    let given = mesh
        .pointer("/extras/targetNames")
        .and_then(Value::as_array);
    (0..count)
        .map(|i| {
            given
                .and_then(|g| g.get(i)?.as_str())
                .map_or_else(|| i.to_string(), str::to_string)
        })
        .collect()
}

pub fn rest_weights(node: &Value, mesh: &Value, count: usize) -> Vec<f64> {
    let given = [node.get("weights"), mesh.get("weights")]
        .into_iter()
        .flatten()
        .find_map(Value::as_array);
    (0..count)
        .map(|i| given.and_then(|g| g.get(i)?.as_f64()).unwrap_or(0.0))
        .collect()
}

pub fn dropped(prim: &Value) -> Vec<(usize, String)> {
    let mut out = Vec::new();
    for (k, t) in targets(prim).iter().enumerate() {
        for name in t.as_object().into_iter().flatten().map(|(n, _)| n) {
            if !APPLIED.contains(&name.as_str()) {
                out.push((k, name.clone()));
            }
        }
    }
    out
}

pub fn probed(doc: &Value) -> Vec<Value> {
    let meshes = doc.get("meshes").and_then(Value::as_array);
    let mut out = Vec::new();
    for (m, mesh) in meshes.into_iter().flatten().enumerate() {
        let count = count(mesh);
        if count == 0 {
            continue;
        }
        let mut dropped: Vec<String> = Vec::new();
        let prims = mesh.get("primitives").and_then(Value::as_array);
        for (_, name) in prims.into_iter().flatten().flat_map(self::dropped) {
            if !dropped.contains(&name) {
                dropped.push(name);
            }
        }
        out.push(serde_json::json!({
            "mesh": m,
            "names": names(mesh, count),
            "count": count,
            "dropped": dropped,
        }));
    }
    out
}

pub fn morphed(
    base: (&[V3], &[V3], &[[f64; 4]]),
    targets: &[Delta],
    weights: &[f64],
) -> (Vec<V3>, Vec<V3>, Vec<[f64; 4]>) {
    let (mut p, mut n, mut t) = (base.0.to_vec(), base.1.to_vec(), base.2.to_vec());
    for (d, w) in targets.iter().zip(weights).filter(|(_, w)| **w != 0.0) {
        for (v, x) in p.iter_mut().zip(&d.positions) {
            *v = [0, 1, 2].map(|a| v[a] + w * x[a]);
        }
        for (v, x) in n.iter_mut().zip(&d.normals) {
            *v = [0, 1, 2].map(|a| v[a] + w * x[a]);
        }
        for (v, x) in t.iter_mut().zip(&d.tangents) {
            *v = [v[0] + w * x[0], v[1] + w * x[1], v[2] + w * x[2], v[3]];
        }
    }
    (p, n, t)
}
