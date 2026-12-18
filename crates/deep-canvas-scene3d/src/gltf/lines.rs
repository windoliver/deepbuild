use serde_json::Value;

use super::accessor::{fixed, index_rows};
use super::{admits_required_extensions, bad, data_uri, import_ids, split, world, Fault};
use crate::geom::V3;

pub struct Part {
    pub node: usize,
    pub world: [[f64; 4]; 3],
    pub skinned: bool,
}

pub struct Lines {
    pub part: Part,
    pub strands: Vec<Vec<V3>>,
    pub sources: Vec<usize>,
    pub material: Option<usize>,
}

pub struct Triangles {
    pub part: Part,
    pub primitive: usize,
    pub positions: Vec<V3>,
    pub indices: Vec<u32>,
}

fn buffers(
    doc: &Value,
    sha: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Vec<Option<Vec<u8>>>, Fault> {
    let list = doc.get("buffers").and_then(Value::as_array);
    list.map_or(&[][..], Vec::as_slice)
        .iter()
        .map(|b| match b.get("uri").and_then(Value::as_str) {
            Some(uri) if uri.starts_with("data:") => Ok(data_uri(uri)),
            Some(uri) => read(&format!("{sha}/{uri}"))
                .map(Some)
                .ok_or_else(|| format!("params/sha256: {uri} isn't resolved by hash")),
            None => Ok(None),
        })
        .collect()
}

fn part(doc: &Value, name: &str) -> Result<Part, Fault> {
    let ids = import_ids(doc)?;
    let nodes = doc.get("nodes").and_then(Value::as_array);
    let by_name = |n: &Value| n.get("name").and_then(Value::as_str) == Some(name);
    let node = ids
        .iter()
        .position(|id| id == name)
        .or_else(|| nodes.and_then(|n| n.iter().position(by_name)))
        .or_else(|| name.parse::<usize>().ok().filter(|i| *i < ids.len()))
        .ok_or_else(|| format!("named part {name}, which the asset doesn't hold"))?;
    Ok(Part {
        node,
        world: world(doc, node)?,
        skinned: doc.pointer(&format!("/nodes/{node}/skin")).is_some(),
    })
}

fn primitives<'a>(doc: &'a Value, p: &Part) -> &'a [Value] {
    doc.pointer(&format!("/nodes/{}/mesh", p.node))
        .and_then(Value::as_u64)
        .and_then(|m| doc.pointer(&format!("/meshes/{m}/primitives")))
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice)
}

fn mode(prim: &Value) -> u64 {
    prim.get("mode").and_then(Value::as_u64).unwrap_or(4)
}

fn placed(m: &[[f64; 4]; 3], p: V3) -> V3 {
    [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}

fn chained(pairs: &[u32]) -> Vec<Vec<u32>> {
    let mut out: Vec<Vec<u32>> = Vec::new();
    for seg in pairs.as_chunks::<2>().0 {
        match out.last_mut() {
            Some(strand) if strand.last() == Some(&seg[0]) => strand.push(seg[1]),
            _ => out.push(seg.to_vec()),
        }
    }
    out
}

pub fn lines(
    bytes: &[u8],
    sha: &str,
    from: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Lines, Fault> {
    let (doc, bin) = split(bytes)?;
    admits_required_extensions(&doc)?;
    let ext = buffers(&doc, sha, read)?;
    let part = part(&doc, from)?;
    let mut strands = Vec::new();
    let mut sources = Vec::new();
    let mut material = None;
    for (index, prim) in primitives(&doc, &part).iter().enumerate() {
        if !(1..=3).contains(&mode(prim)) {
            continue;
        }
        let pos = prim
            .pointer("/attributes/POSITION")
            .and_then(Value::as_u64)
            .ok_or_else(|| bad("a line primitive without positions"))?;
        let positions: Vec<V3> = fixed(&doc, bin, &ext, pos as usize)?;
        let indices: Vec<u32> = match prim.get("indices").and_then(Value::as_u64) {
            Some(i) => index_rows(&doc, bin, &ext, i as usize)?,
            None => (0..positions.len() as u32).collect(),
        };
        if indices.iter().any(|i| *i as usize >= positions.len()) {
            return Err(bad("a line primitive's index past its positions"));
        }
        let runs = match mode(prim) {
            1 => chained(&indices),
            _ => vec![indices],
        };
        material = material.or(prim
            .get("material")
            .and_then(Value::as_u64)
            .map(|m| m as usize));
        for run in runs.into_iter().filter(|r| r.len() >= 2) {
            strands.push(
                run.iter()
                    .map(|i| placed(&part.world, positions[*i as usize]))
                    .collect(),
            );
            sources.push(index);
        }
    }
    if strands.is_empty() {
        return Err(format!("named part {from} holds no line primitives"));
    }
    Ok(Lines {
        part,
        strands,
        sources,
        material,
    })
}

pub fn triangles(
    bytes: &[u8],
    sha: &str,
    root: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Triangles, Fault> {
    let (doc, bin) = split(bytes)?;
    admits_required_extensions(&doc)?;
    let ext = buffers(&doc, sha, read)?;
    let part = part(&doc, root)?;
    let found = primitives(&doc, &part)
        .iter()
        .enumerate()
        .find(|(_, p)| mode(p) == 4);
    let Some((primitive, prim)) = found else {
        return Err(format!("named part {root} holds no triangles"));
    };
    let pos = prim
        .pointer("/attributes/POSITION")
        .and_then(Value::as_u64)
        .ok_or_else(|| bad("a primitive without positions"))?;
    let local: Vec<V3> = fixed(&doc, bin, &ext, pos as usize)?;
    let indices: Vec<u32> = match prim.get("indices").and_then(Value::as_u64) {
        Some(i) => index_rows(&doc, bin, &ext, i as usize)?,
        None => (0..local.len() as u32).collect(),
    };
    if indices.iter().any(|i| *i as usize >= local.len()) {
        return Err(bad("an index past its positions"));
    }
    let positions = match part.skinned {
        true => local,
        false => local.into_iter().map(|p| placed(&part.world, p)).collect(),
    };
    Ok(Triangles {
        part,
        primitive,
        positions,
        indices,
    })
}

pub fn vertex_regions(
    bytes: &[u8],
    sha: &str,
    t: &Triangles,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Vec<String>, Fault> {
    let (doc, bin) = split(bytes)?;
    let Some(prim) = primitives(&doc, &t.part).get(t.primitive) else {
        return Ok(Vec::new());
    };
    let attribute = |k: &str| {
        prim.pointer(&format!("/attributes/{k}"))
            .and_then(Value::as_u64)
    };
    let (Some(j), Some(w), true) = (
        attribute("JOINTS_0"),
        attribute("WEIGHTS_0"),
        t.part.skinned,
    ) else {
        return Ok(Vec::new());
    };
    let ext = buffers(&doc, sha, read)?;
    let joints: Vec<[f64; 4]> = fixed(&doc, bin, &ext, j as usize)?;
    let weights: Vec<[f64; 4]> = fixed(&doc, bin, &ext, w as usize)?;
    let skin = doc
        .pointer(&format!("/nodes/{}/skin", t.part.node))
        .and_then(Value::as_u64);
    let listed = skin
        .and_then(|s| doc.pointer(&format!("/skins/{s}/joints")))
        .and_then(Value::as_array);
    let ids = import_ids(&doc)?;
    Ok(joints
        .iter()
        .zip(&weights)
        .map(|(j, w)| {
            let k = (0..4).max_by(|a, b| w[*a].total_cmp(&w[*b])).unwrap_or(0);
            let node = listed
                .and_then(|l| l.get(j[k] as usize))
                .and_then(Value::as_u64);
            node.and_then(|n| ids.get(n as usize))
                .cloned()
                .unwrap_or_default()
        })
        .collect())
}
