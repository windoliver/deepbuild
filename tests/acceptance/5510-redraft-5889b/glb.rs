#![allow(dead_code)]

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels, Refused};
use serde_json::{json, Value};

pub const SHA: &str = "5510551055105510551055105510551055105510551055105510551055105510";
pub const TOLERANCE_SQUARED: f64 = 1e-10;
pub const FLICKS: i64 = deep_canvas::camera::FLICKS_PER_SECOND;

pub fn sequence(frames: &[Vec<(&str, f32)>]) -> Vec<u8> {
    let mut bin: Vec<u8> = [0u32, 1, 2].iter().flat_map(|i| i.to_le_bytes()).collect();
    let mut views = vec![json!({"buffer": 0, "byteOffset": 0, "byteLength": 12})];
    let mut accessors =
        vec![json!({"bufferView": 0, "componentType": 5125, "count": 3, "type": "SCALAR"})];
    let (mut nodes, mut meshes, mut roots) = (Vec::new(), Vec::new(), Vec::new());
    for (f, parts) in frames.iter().enumerate() {
        let mut children = Vec::new();
        for &(name, x) in parts.iter() {
            let points = [[x - 1.0, -1.0, 0.0], [x + 1.0, -1.0, 0.0], [x, 2.0, 0.0]];
            views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": 36}));
            bin.extend(points.iter().flatten().flat_map(|v: &f32| v.to_le_bytes()));
            let (lo, hi) = ([x - 1.0, -1.0, 0.0], [x + 1.0, 2.0, 0.0]);
            accessors.push(json!({"bufferView": views.len() - 1, "componentType": 5126,
                "count": 3, "type": "VEC3", "min": lo, "max": hi}));
            let position = accessors.len() - 1;
            meshes.push(json!({"primitives": [{"attributes": {"POSITION": position}, "indices": 0}]}));
            nodes.push(json!({"name": name, "mesh": meshes.len() - 1}));
            children.push(nodes.len() - 1);
        }
        nodes.push(json!({"name": format!("frame {f}"), "children": children}));
        roots.push(nodes.len() - 1);
    }
    let doc = json!({
        "asset": {"version": "2.0"},
        "extras": {"sequence": {"frame_rate": 2, "start": 0, "frames": frames.len()}},
        "scene": 0, "scenes": [{"nodes": roots}], "nodes": nodes, "meshes": meshes,
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": bin.len()}],
    });
    glb(&doc, &bin)
}

pub fn glb(doc: &Value, bin: &[u8]) -> Vec<u8> {
    let mut text = serde_json::to_vec(doc).unwrap();
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let mut out = b"glTF".to_vec();
    out.extend(2u32.to_le_bytes());
    out.extend(((12 + 8 + text.len() + 8 + bin.len()) as u32).to_le_bytes());
    out.extend((text.len() as u32).to_le_bytes());
    out.extend(0x4E4F_534Au32.to_le_bytes());
    out.extend(text);
    out.extend((bin.len() as u32).to_le_bytes());
    out.extend(0x004E_4942u32.to_le_bytes());
    out.extend(bin);
    out
}

pub fn split(file: &[u8]) -> Option<(Value, Vec<u8>)> {
    if !file.starts_with(b"glTF") {
        return None;
    }
    let len = u32::from_le_bytes(file.get(12..16)?.try_into().ok()?) as usize;
    let doc = serde_json::from_slice(file.get(20..20 + len)?).ok()?;
    let at = 20 + len;
    let bin = match file.get(at..at + 4) {
        Some(b) => {
            let n = u32::from_le_bytes(b.try_into().ok()?) as usize;
            file.get(at + 8..at + 8 + n)?.to_vec()
        }
        None => Vec::new(),
    };
    Some((doc, bin))
}

pub fn edited(file: &[u8], edit: impl Fn(&mut Value)) -> Vec<u8> {
    let (mut doc, bin) = split(file).expect("a .glb this test wrote");
    edit(&mut doc);
    glb(&doc, &bin)
}

pub fn second_root(doc: &Value) -> Option<usize> {
    let scene = doc["scene"].as_u64().unwrap_or(0) as usize;
    Some(doc["scenes"][scene]["nodes"].get(1)?.as_u64()? as usize)
}

pub fn reversed_second(file: &[u8]) -> Vec<u8> {
    edited(file, |doc| {
        let root = second_root(doc).expect("a second frame");
        if let Some(children) = doc["nodes"][root]["children"].as_array_mut() {
            children.reverse();
        }
    })
}

pub fn only_second_children_differ(original: &[u8], copy: &[u8]) -> Result<(), String> {
    let (a, abin) = split(original).ok_or("the original is no .glb")?;
    let (mut b, bbin) = split(copy).ok_or("the copy is no .glb")?;
    if abin != bbin {
        return Err("the copy's binary chunk differs from the original's".into());
    }
    let root = second_root(&b).ok_or("the copy has no second frame")?;
    let children = b["nodes"][root]["children"].clone();
    if children == a["nodes"][root]["children"] {
        return Err("the copy's second frame lists its children in the original's order".into());
    }
    b["nodes"][root]["children"] = a["nodes"][root]["children"].clone();
    if a != b {
        return Err("the copy differs beyond the second frame's child list".into());
    }
    let mut x: Vec<Value> = children.as_array().cloned().unwrap_or_default();
    let mut y: Vec<Value> = a["nodes"][root]["children"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    x.sort_by_key(|v| v.as_u64());
    y.sort_by_key(|v| v.as_u64());
    if x != y {
        return Err("the copy's second frame lists other children than the original's".into());
    }
    Ok(())
}

pub struct Part {
    pub name: String,
    pub triangles: Vec<[f64; 3]>,
}

fn floats(doc: &Value, bin: &[u8], accessor: usize) -> Option<Vec<[f64; 3]>> {
    let a = &doc["accessors"][accessor];
    if a["componentType"].as_u64()? != 5126 || a["type"].as_str()? != "VEC3" {
        return None;
    }
    let view = &doc["bufferViews"][a["bufferView"].as_u64()? as usize];
    let start = view["byteOffset"].as_u64().unwrap_or(0) + a["byteOffset"].as_u64().unwrap_or(0);
    let stride = view["byteStride"].as_u64().unwrap_or(12);
    let mut out = Vec::new();
    for i in 0..a["count"].as_u64()? {
        let at = (start + i * stride) as usize;
        let mut p = [0.0; 3];
        for (k, v) in p.iter_mut().enumerate() {
            let b = bin.get(at + 4 * k..at + 4 * k + 4)?;
            *v = f32::from_le_bytes(b.try_into().ok()?) as f64;
        }
        out.push(p);
    }
    Some(out)
}

fn indices(doc: &Value, bin: &[u8], accessor: usize) -> Option<Vec<usize>> {
    let a = &doc["accessors"][accessor];
    let size = match a["componentType"].as_u64()? {
        5121 => 1,
        5123 => 2,
        5125 => 4,
        _ => return None,
    };
    let view = &doc["bufferViews"][a["bufferView"].as_u64()? as usize];
    let start = view["byteOffset"].as_u64().unwrap_or(0) + a["byteOffset"].as_u64().unwrap_or(0);
    let stride = view["byteStride"].as_u64().unwrap_or(size);
    let mut out = Vec::new();
    for i in 0..a["count"].as_u64()? {
        let at = (start + i * stride) as usize;
        let b = bin.get(at..at + size as usize)?;
        out.push(b.iter().rev().fold(0usize, |n, byte| n * 256 + *byte as usize));
    }
    Some(out)
}

fn centroid(a: [f64; 3], b: [f64; 3], c: [f64; 3]) -> [f64; 3] {
    [0, 1, 2].map(|k| (a[k] + b[k] + c[k]) / 3.0)
}

pub fn decoded(file: &[u8]) -> Option<Vec<Vec<Part>>> {
    let (doc, bin) = split(file)?;
    let scene = doc["scene"].as_u64().unwrap_or(0) as usize;
    let mut frames = Vec::new();
    for root in doc["scenes"][scene]["nodes"].as_array()? {
        let mut parts = Vec::new();
        let children = doc["nodes"][root.as_u64()? as usize]["children"].clone();
        for child in children.as_array().cloned().unwrap_or_default() {
            let node = &doc["nodes"][child.as_u64()? as usize];
            let Some(mesh) = node["mesh"].as_u64() else {
                continue;
            };
            let mut triangles = Vec::new();
            for prim in doc["meshes"][mesh as usize]["primitives"].as_array()? {
                if prim["mode"].as_u64().unwrap_or(4) != 4 {
                    return None;
                }
                let p = floats(&doc, &bin, prim["attributes"]["POSITION"].as_u64()? as usize)?;
                let list = match prim["indices"].as_u64() {
                    Some(i) => indices(&doc, &bin, i as usize)?,
                    None => (0..p.len()).collect(),
                };
                for t in list.chunks(3) {
                    if t.len() != 3 {
                        return None;
                    }
                    triangles.push(centroid(*p.get(t[0])?, *p.get(t[1])?, *p.get(t[2])?));
                }
            }
            parts.push(Part {
                name: node["name"].as_str().unwrap_or("").to_string(),
                triangles,
            });
        }
        frames.push(parts);
    }
    Some(frames)
}

pub fn part_centre(part: &Part) -> [f64; 3] {
    let n = part.triangles.len().max(1) as f64;
    [0, 1, 2].map(|k| part.triangles.iter().map(|c| c[k]).sum::<f64>() / n)
}

pub fn sorted(mut centres: Vec<[f64; 3]>) -> Vec<[f64; 3]> {
    centres.sort_by(|a, b| {
        a[0].total_cmp(&b[0])
            .then(a[1].total_cmp(&b[1]))
            .then(a[2].total_cmp(&b[2]))
    });
    centres
}

pub fn close(a: [f64; 3], b: [f64; 3]) -> bool {
    let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    d[0] * d[0] + d[1] * d[1] + d[2] * d[2] <= TOLERANCE_SQUARED
}

pub fn all_close(a: &[[f64; 3]], b: &[[f64; 3]]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(p, q)| close(*p, *q))
}

pub fn on_x(xs: &[f64]) -> Vec<[f64; 3]> {
    xs.iter().map(|x| [*x, 0.0, 0.0]).collect()
}

pub fn document(timing: Option<(f64, f64)>) -> Value {
    let mut params = json!({"asset": SHA, "interpolate": "linear",
        "paint": {"fill": {"role": "block"}}});
    if let Some((rate, start)) = timing {
        params["frame_rate"] = json!(rate);
        params["start"] = json!(start);
    }
    json!({
        "size": [64, 64],
        "camera": "cam",
        "seed": 7,
        "items": {
            "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                "position": [5, 0, 40], "target": [5, 0, 0], "fov": 40}},
            "seq": {"kind": "mesh.sequence@1", "params": params},
        },
    })
}

pub fn triangle_centres(
    doc: &Value,
    file: &[u8],
    t: i64,
    labels: &mut Labels,
) -> Result<Vec<[f64; 3]>, Refused> {
    let look = Look3::read(&json!({"roles": {"block": "#808080"}})).expect("a look");
    let read = |sha: &str| (sha == SHA).then(|| file.to_vec());
    let scene = evaluate_with(doc, t, &look, labels, &read)?;
    let mut out = Vec::new();
    for solid in scene.layers.iter().flat_map(|l| &l.solids) {
        if solid.id != "seq" {
            continue;
        }
        let Some(mesh) = &solid.mesh else {
            continue;
        };
        let m = solid.model;
        let world: Vec<[f64; 3]> = mesh
            .positions
            .iter()
            .map(|p| [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3]))
            .collect();
        for tri in mesh.indices.chunks(3) {
            if tri.len() == 3 {
                let at = |k: usize| world[tri[k] as usize];
                out.push(centroid(at(0), at(1), at(2)));
            }
        }
    }
    Ok(sorted(out))
}

pub fn flicks(numerator: i64, denominator: i64) -> i64 {
    FLICKS * numerator / denominator
}
