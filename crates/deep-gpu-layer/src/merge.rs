use std::collections::BTreeMap;

use deep_canvas_scene3d::geom::{Mesh, V2, V3};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{self, Affine3, Labels, Solid};
use serde_json::{json, Value};

use crate::frames::hex;
use crate::{refused, Planted};

#[derive(Default)]
struct Part {
    positions: Vec<V3>,
    normals: Vec<V3>,
    uv0: Vec<V2>,
    colors: Vec<[f64; 4]>,
    indices: Vec<u32>,
    local: Vec<u64>,
}

pub fn call(out: &str, call: &Value, planted: Option<Planted>) -> Value {
    match run(out, call, planted) {
        Ok(v) | Err(v) => v,
    }
}

pub fn content_key(item: &Value) -> String {
    hex(&serde_json::to_vec(item).unwrap_or_default())
}

fn run(out: &str, call: &Value, planted: Option<Planted>) -> Result<Value, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let path = call["doc"].as_str().ok_or_else(|| bad("doc is a path"))?;
    let text = std::fs::read_to_string(path).map_err(|e| bad(&format!("doc: {e}")))?;
    let doc: Value = serde_json::from_str(&text).map_err(|e| bad(&format!("doc: {e}")))?;
    let name = call["collection"]
        .as_str()
        .ok_or_else(|| bad("collection is a name"))?;
    let id = call["id"].as_str().ok_or_else(|| bad("id is a job ID"))?;
    let members: Vec<&str> = doc
        .pointer(&format!("/collections/{name}/members"))
        .and_then(Value::as_array)
        .ok_or_else(|| refused("ref_unresolved", format!("collections/{name}")))?
        .iter()
        .filter_map(Value::as_str)
        .collect();
    let store = std::path::Path::new(path)
        .parent()
        .map(std::path::Path::to_path_buf)
        .unwrap_or_default();
    let read = |sha: &str| -> Option<Vec<u8>> {
        std::fs::read_dir(&store)
            .ok()?
            .filter_map(|e| std::fs::read(e.ok()?.path()).ok())
            .find(|bytes| hex(bytes) == sha)
    };
    let look = Look3::read(&json!({})).map_err(|e| bad(&format!("look: {e}")))?;
    let scene = scene::evaluate_with(&doc, 0, &look, &mut Labels::new(), &read)
        .map_err(|r| refused(r.code, r.path))?;
    let mut parts: Vec<(&str, Part)> = Vec::new();
    for member in &members {
        let solids: Vec<&Solid> = scene
            .layers
            .iter()
            .flat_map(|l| &l.solids)
            .filter(|s| s.id == *member)
            .collect();
        if solids.is_empty() {
            return Err(refused(
                "ref_unresolved",
                format!("collections/{name}/members/{member}"),
            ));
        }
        let mut part = Part::default();
        for s in solids {
            add(&mut part, s);
        }
        parts.push((member, part));
    }
    if planted == Some(Planted::MergeSharesByPositions) {
        share_by_positions(&mut parts);
    }
    let keys: BTreeMap<&str, String> = members
        .iter()
        .map(|m| (*m, content_key(&doc["items"][*m])))
        .collect();
    let gltf = gltf_of(&parts, &keys, name, id);
    let written = serde_json::to_vec(&gltf).map_err(|e| refused("not_written", e.to_string()))?;
    let sha = hex(&written);
    std::fs::write(
        std::path::Path::new(out).join(format!("{sha}.gltf")),
        &written,
    )
    .map_err(|e| refused("not_written", e.to_string()))?;
    let triangles: usize = parts.iter().map(|(_, p)| p.indices.len() / 3).sum();
    Ok(json!({"sha256": sha, "triangles": triangles, "members": members}))
}

fn add(part: &mut Part, s: &Solid) {
    let (positions, normals, uv0, colors, indices) = match (&s.mesh, s.shape) {
        (Some(m), _) => {
            let colors = colors_of(m);
            (
                m.positions.clone(),
                m.normals.clone(),
                m.uv0.clone(),
                colors,
                m.indices.clone(),
            )
        }
        (None, shape) => {
            let (v, i) = deep_scene3d_render::geometry(shape);
            let at = |k: usize, n: usize| -> Vec<[f64; 3]> {
                v.chunks(15)
                    .map(|r| [0, 1, 2].map(|c| if c < n { f64::from(r[k + c]) } else { 0.0 }))
                    .collect()
            };
            let uv = at(7, 2).into_iter().map(|p| [p[0], p[1]]).collect();
            (at(0, 3), at(3, 3), uv, Vec::new(), i)
        }
    };
    let base = part.positions.len() as u32;
    let normal = normal_matrix(&s.model);
    part.local.extend(
        positions
            .iter()
            .flat_map(|p| p.map(f64::to_bits))
            .chain(indices.iter().map(|i| u64::from(*i))),
    );
    part.positions
        .extend(positions.iter().map(|p| place(&s.model, *p)));
    part.normals
        .extend(normals.iter().map(|n| unit(mul(&normal, *n))));
    part.uv0.extend(uv0);
    part.colors.extend(colors);
    part.indices.extend(indices.iter().map(|i| base + i));
}

fn colors_of(m: &Mesh) -> Vec<[f64; 4]> {
    let channel = |k: &str| m.attributes.get(k).filter(|c| c.len() == m.positions.len());
    let (Some(r), Some(g), Some(b)) = (channel("color.r"), channel("color.g"), channel("color.b"))
    else {
        return Vec::new();
    };
    let a = channel("color.a");
    let linear = deep_canvas::color::srgb_decode;
    (0..r.len())
        .map(|i| {
            [
                linear(r[i]),
                linear(g[i]),
                linear(b[i]),
                a.map_or(1.0, |a| a[i]),
            ]
        })
        .collect()
}

fn share_by_positions(parts: &mut [(&str, Part)]) {
    for k in 1..parts.len() {
        let (earlier, rest) = parts.split_at_mut(k);
        let part = &mut rest[0].1;
        if let Some((_, first)) = earlier.iter().find(|(_, p)| p.local == part.local) {
            part.uv0.clone_from(&first.uv0);
            part.colors.clone_from(&first.colors);
        }
    }
}

fn normal_matrix(m: &Affine3) -> [[f64; 3]; 3] {
    let c = |r: usize, k: usize| {
        let (r1, r2, k1, k2) = ((r + 1) % 3, (r + 2) % 3, (k + 1) % 3, (k + 2) % 3);
        m[r1][k1] * m[r2][k2] - m[r1][k2] * m[r2][k1]
    };
    [
        [c(0, 0), c(0, 1), c(0, 2)],
        [c(1, 0), c(1, 1), c(1, 2)],
        [c(2, 0), c(2, 1), c(2, 2)],
    ]
}

pub(crate) fn place(m: &Affine3, p: V3) -> V3 {
    [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}

fn mul(m: &[[f64; 3]; 3], v: V3) -> V3 {
    [0, 1, 2].map(|r| m[r][0] * v[0] + m[r][1] * v[1] + m[r][2] * v[2])
}

fn unit(v: V3) -> V3 {
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if l > 0.0 {
        v.map(|x| x / l)
    } else {
        v
    }
}

fn gltf_of(parts: &[(&str, Part)], keys: &BTreeMap<&str, String>, name: &str, id: &str) -> Value {
    let mut bytes: Vec<u8> = Vec::new();
    let mut views = Vec::new();
    let mut accessors = Vec::new();
    let mut push = |rows: Vec<Vec<f32>>, kind: &str, bounds: bool| -> usize {
        let offset = bytes.len();
        let mut lo = [f32::INFINITY; 3];
        let mut hi = [f32::NEG_INFINITY; 3];
        for r in &rows {
            for (c, v) in r.iter().enumerate() {
                if c < 3 {
                    lo[c] = lo[c].min(*v);
                    hi[c] = hi[c].max(*v);
                }
                bytes.extend(v.to_le_bytes());
            }
        }
        views.push(json!({"buffer": 0, "byteOffset": offset, "byteLength": bytes.len() - offset}));
        let mut a = json!({"bufferView": views.len() - 1, "componentType": 5126,
                           "count": rows.len(), "type": kind});
        if bounds {
            a["min"] = json!(lo);
            a["max"] = json!(hi);
        }
        accessors.push(a);
        accessors.len() - 1
    };
    let f = |v: &[f64]| v.iter().map(|x| *x as f32).collect::<Vec<f32>>();
    let all =
        |pick: &dyn Fn(&Part) -> Vec<Vec<f32>>| parts.iter().flat_map(|(_, p)| pick(p)).collect();
    let mut attributes = serde_json::Map::new();
    attributes.insert(
        "POSITION".into(),
        json!(push(
            all(&|p| p.positions.iter().map(|v| f(v)).collect()),
            "VEC3",
            true
        )),
    );
    attributes.insert(
        "NORMAL".into(),
        json!(push(
            all(&|p| p.normals.iter().map(|v| f(v)).collect()),
            "VEC3",
            false
        )),
    );
    if parts.iter().any(|(_, p)| !p.uv0.is_empty()) {
        let uv = all(&|p| match p.uv0.len() == p.positions.len() {
            true => p.uv0.iter().map(|v| f(v)).collect(),
            false => vec![vec![0.0; 2]; p.positions.len()],
        });
        attributes.insert("TEXCOORD_0".into(), json!(push(uv, "VEC2", false)));
    }
    if parts.iter().any(|(_, p)| !p.colors.is_empty()) {
        let colors = all(&|p| match p.colors.len() == p.positions.len() {
            true => p.colors.iter().map(|v| f(v)).collect(),
            false => vec![vec![1.0; 4]; p.positions.len()],
        });
        attributes.insert("COLOR_0".into(), json!(push(colors, "VEC4", false)));
    }
    let offset = bytes.len();
    let mut ranges = Vec::new();
    let (mut base, mut first) = (0u32, 0usize);
    for (member, p) in parts {
        bytes.extend(p.indices.iter().flat_map(|i| (base + i).to_le_bytes()));
        ranges.push(
            json!({"item": member, "first": first, "count": p.indices.len(),
                           "key": keys.get(member)}),
        );
        base += p.positions.len() as u32;
        first += p.indices.len();
    }
    views.push(json!({"buffer": 0, "byteOffset": offset, "byteLength": bytes.len() - offset}));
    accessors.push(json!({"bufferView": views.len() - 1, "componentType": 5125,
                          "count": first, "type": "SCALAR"}));
    let uri = format!(
        "data:application/octet-stream;base64,{}",
        crate::simplify::base64(&bytes)
    );
    json!({
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": attributes, "indices": accessors.len() - 1,
                                    "mode": 4,
                                    "extras": {"collection": name, "job": id, "members": ranges}}]}],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": bytes.len(), "uri": uri}],
    })
}
