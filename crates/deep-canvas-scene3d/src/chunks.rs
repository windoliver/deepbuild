use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, Mutex, PoisonError};

use deep_canvas::ops;
use serde_json::{json, Map, Value};

use crate::geom::{Mesh, V3};
use crate::memo::Stored;
use crate::scene::{apply, bad, Camera, Items, Layer3, Refused, Scene, Solid};

mod probe;
pub(crate) use probe::checked;
pub use probe::probe;

const LAYOUT: &str = "chunks@1";
const MOST_CHILDREN: usize = 8;
const MOST_POINTS: usize = 65_536;
pub(crate) const KEEPS_PREVIOUS: &str = "chunks_keep_previous_selection";
pub(crate) const TRUSTS_DECLARED: &str = "chunks_probe_trusts_declared";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Payload {
    Mesh,
    HeightTile,
    Points,
}

impl Payload {
    fn name(self) -> &'static str {
        match self {
            Payload::Mesh => "mesh",
            Payload::HeightTile => "height_tile",
            Payload::Points => "points",
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Chunk {
    id: u32,
    bounds: [V3; 2],
    error: f64,
    payload: Option<String>,
    children: Vec<Chunk>,
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Tree {
    payload: Payload,
    origin: V3,
    pub(crate) root: Chunk,
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Fault {
    code: &'static str,
    chunk: Option<u32>,
    declared: Option<f64>,
    measured: Option<f64>,
    what: String,
}

impl Fault {
    fn shape(what: impl Into<String>) -> Fault {
        Fault::at("out_of_range", None, what)
    }

    fn at(code: &'static str, chunk: Option<u32>, what: impl Into<String>) -> Fault {
        Fault {
            code,
            chunk,
            declared: None,
            measured: None,
            what: what.into(),
        }
    }

    fn entry(&self, sha: &str) -> Value {
        let mut out = Map::new();
        out.insert("sha256".into(), json!(sha));
        out.insert("layout".into(), json!(LAYOUT));
        out.insert("code".into(), json!(self.code));
        out.insert("path".into(), json!(""));
        if let Some(chunk) = self.chunk {
            out.insert("chunk".into(), json!(chunk));
        }
        if let Some(declared) = self.declared {
            out.insert("declared".into(), json!(declared));
        }
        if let Some(measured) = self.measured {
            out.insert("measured".into(), json!(measured));
        }
        out.insert("what".into(), json!(self.what));
        out.insert("errors".into(), json!([self.what]));
        Value::Object(out)
    }
}

pub fn is_tree(bytes: &[u8]) -> bool {
    serde_json::from_slice::<Value>(bytes).is_ok_and(|v| v["layout"] == LAYOUT)
}

fn v3(v: &Value) -> Option<V3> {
    let a = v.as_array().filter(|a| a.len() == 3)?;
    let n = |k: usize| a[k].as_f64().filter(|n| n.is_finite());
    Some([n(0)?, n(1)?, n(2)?])
}

fn is_sha(s: &str) -> bool {
    s.len() == 64
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn chunk_of(v: &Value, seen: &mut BTreeSet<u32>) -> Result<Chunk, Fault> {
    let id = (v["id"].as_u64())
        .and_then(|n| u32::try_from(n).ok())
        .ok_or_else(|| Fault::shape("a chunk's id is a u32"))?;
    let here = |what: &str| Fault::at("out_of_range", Some(id), format!("chunk {id}: {what}"));
    if !seen.insert(id) {
        return Err(here("its id is used twice"));
    }
    let bounds = (v["bounds"].as_array())
        .filter(|b| b.len() == 2)
        .and_then(|b| Some([v3(&b[0])?, v3(&b[1])?]))
        .filter(|[lo, hi]| (0..3).all(|k| lo[k] <= hi[k]))
        .ok_or_else(|| here("its bounds are [min, max], each three numbers"))?;
    let error = (v["error"].as_f64())
        .filter(|e| e.is_finite() && *e >= 0.0)
        .ok_or_else(|| here("its error is a length in m, 0 or more"))?;
    let payload = match &v["payload"] {
        Value::Null => None,
        Value::String(s) if is_sha(s) => Some(s.clone()),
        _ => return Err(here("its payload is a SHA-256 or null")),
    };
    let listed = match &v["children"] {
        Value::Null => &[][..],
        Value::Array(list) => &list[..],
        _ => return Err(here("its children are a list")),
    };
    if listed.len() > MOST_CHILDREN {
        return Err(here(&format!(
            "it has {} children, over {MOST_CHILDREN}",
            listed.len()
        )));
    }
    let mut children = Vec::with_capacity(listed.len());
    for child in listed {
        children.push(chunk_of(child, seen)?);
    }
    Ok(Chunk {
        id,
        bounds,
        error,
        payload,
        children,
    })
}

fn parse(bytes: &[u8]) -> Result<Tree, Fault> {
    let doc: Value =
        serde_json::from_slice(bytes).map_err(|_| Fault::shape("a chunk tree is JSON"))?;
    if doc["layout"] != LAYOUT {
        return Err(Fault::shape("its layout is chunks@1"));
    }
    let payload = match doc["payload"].as_str() {
        Some("mesh") => Payload::Mesh,
        Some("height_tile") => Payload::HeightTile,
        Some("points") => Payload::Points,
        Some("voxel_bricks") => {
            return Err(Fault::shape(
                "voxel bricks are read by voxels@1, not by this build",
            ))
        }
        _ => return Err(Fault::shape("its payload is mesh, height_tile or points")),
    };
    let origin = match &doc["origin"] {
        Value::Null => [0.0; 3],
        v => v3(v).ok_or_else(|| Fault::shape("its origin is three numbers"))?,
    };
    let root = chunk_of(&doc["root"], &mut BTreeSet::new())?;
    Ok(Tree {
        payload,
        origin,
        root,
    })
}

impl Chunk {
    pub(crate) fn each<'a>(&'a self, visit: &mut impl FnMut(&'a Chunk)) {
        visit(self);
        for child in &self.children {
            child.each(visit);
        }
    }

    fn holds(&self, ids: &BTreeSet<u32>) -> bool {
        self.children
            .iter()
            .any(|c| ids.contains(&c.id) || c.holds(ids))
    }
}

struct View {
    eye: V3,
    axes: V3,
    perspective: bool,
    scale: f64,
    lod_px: f64,
}

impl View {
    fn of(camera: &Camera, model: &crate::scene::Affine3, lod_px: f64) -> View {
        let flat = camera.flat();
        View::seen(camera.eye, (flat.perspective, flat.scale), model, lod_px)
    }

    fn seen(
        eye: V3,
        (perspective, scale): (bool, f64),
        model: &crate::scene::Affine3,
        lod_px: f64,
    ) -> View {
        let axes = [0, 1, 2].map(|c| ops::sqrt((0..3).map(|r| model[r][c] * model[r][c]).sum()));
        View {
            eye: apply(&crate::cut::inverse(model), eye),
            axes,
            perspective,
            scale: scale * axes.into_iter().fold(0.0, f64::max),
            lod_px,
        }
    }

    fn distance(&self, bounds: [V3; 2]) -> f64 {
        let gap = |k: usize| {
            (bounds[0][k] - self.eye[k])
                .max(0.0)
                .max(self.eye[k] - bounds[1][k])
                * self.axes[k]
        };
        ops::sqrt((0..3).map(|k| gap(k) * gap(k)).sum::<f64>())
    }

    fn projected(&self, chunk: &Chunk) -> f64 {
        match self.perspective {
            true => chunk.error * self.scale / self.distance(chunk.bounds),
            false => chunk.error * self.scale,
        }
    }
}

fn select<'a>(tree: &'a Tree, view: &View) -> Vec<&'a Chunk> {
    fn walk<'a>(chunk: &'a Chunk, view: &View, out: &mut Vec<&'a Chunk>) {
        if view.projected(chunk) <= view.lod_px || chunk.children.is_empty() {
            out.push(chunk);
        } else {
            for child in &chunk.children {
                walk(child, view, out);
            }
        }
    }
    let mut out = Vec::new();
    walk(&tree.root, view, &mut out);
    out
}

// cache: entries 64, bytes 1_048_576
static PREVIOUS: Mutex<BTreeMap<String, BTreeSet<u32>>> = Mutex::new(BTreeMap::new());

fn kept<'a>(item: &str, chosen: Vec<&'a Chunk>) -> Vec<&'a Chunk> {
    fn walk<'a>(chunk: &'a Chunk, before: &BTreeSet<u32>, out: &mut Vec<&'a Chunk>) {
        if before.contains(&chunk.id) || !chunk.holds(before) {
            out.push(chunk);
        } else {
            for child in &chunk.children {
                walk(child, before, out);
            }
        }
    }
    let mut previous = PREVIOUS.lock().unwrap_or_else(PoisonError::into_inner);
    let out = match previous.get(item) {
        Some(before) => {
            let mut out = Vec::new();
            for chunk in chosen {
                walk(chunk, before, &mut out);
            }
            out
        }
        None => chosen,
    };
    previous.insert(item.to_string(), out.iter().map(|c| c.id).collect());
    out
}

fn bounding(bounds: [V3; 2]) -> Mesh {
    let [lo, hi] = bounds;
    let mut mesh = Mesh::default();
    let corner = |k: u32| {
        [0, 1, 2].map(|axis| match k >> axis & 1 {
            0 => lo[axis],
            _ => hi[axis],
        })
    };
    let ids: Vec<u32> = (0..8)
        .map(|k| mesh.vertex(corner(k), [0.0, 1.0, 0.0]))
        .collect();
    let faces = [
        [0, 2, 3, 1],
        [4, 5, 7, 6],
        [0, 1, 5, 4],
        [2, 6, 7, 3],
        [0, 4, 6, 2],
        [1, 3, 7, 5],
    ];
    for (face, [a, b, c, d]) in faces.into_iter().enumerate() {
        mesh.quad(ids[a], ids[b], ids[c], ids[d], face as u32);
    }
    mesh
}

fn tree_of((read, files): Stored<'_>, sha: &str, path: &str) -> Result<Arc<Tree>, Refused> {
    files.tree(sha.to_string(), || {
        let bytes = read(sha).ok_or_else(|| bad("asset_missing", path.to_string()))?;
        checked(&bytes, read).map_err(|fault| {
            let at = fault
                .chunk
                .map_or(path.to_string(), |c| format!("{path}/{c}"));
            bad(fault.code, at)
        })
    })
}

pub(crate) fn template(
    stored: Stored<'_>,
    id: &str,
    sha: &str,
) -> Result<(Arc<Mesh>, Option<String>), Refused> {
    let path = format!("items/{id}/params/chunks");
    let tree = tree_of(stored, sha, &path)?;
    if tree.payload != Payload::Mesh {
        return Err(bad("out_of_range", path));
    }
    let name = format!("{sha}#bounds");
    let mesh = (stored.1).mesh(name.clone(), || {
        Ok::<_, Refused>(bounding(tree.root.bounds))
    })?;
    Ok((mesh, Some(name)))
}

fn payload_mesh(
    (read, files): Stored<'_>,
    chunk: &Chunk,
    payload: &str,
    path: &str,
) -> Result<(Arc<Mesh>, String), Refused> {
    let name = format!("{payload}#0");
    let mesh = files.mesh(name.clone(), || {
        let at = || format!("{path}/{}", chunk.id);
        let bytes = read(payload).ok_or_else(|| bad("chunk_missing", at()))?;
        crate::gltf::mesh(&bytes, &json!(0)).map_err(|_| bad("out_of_range", at()))
    })?;
    Ok((mesh, name))
}

pub(crate) fn draw(
    layers: &mut [Layer3],
    camera: &Camera,
    (doc, items, stored): (&Map<String, Value>, &Items<'_>, Option<Stored<'_>>),
) -> Result<(), Refused> {
    let Some(stored) = stored else {
        return Ok(());
    };
    let of = |id: &str| {
        let item = items.get(id)?;
        (item["kind"] == "mesh.asset@1").then_some(())?;
        item.pointer("/params/chunks")?.as_str()
    };
    for layer in layers {
        if !layer.solids.iter().any(|s| of(&s.id).is_some()) {
            continue;
        }
        let mut out = Vec::with_capacity(layer.solids.len());
        for solid in std::mem::take(&mut layer.solids) {
            let Some(sha) = of(&solid.id) else {
                out.push(solid);
                continue;
            };
            let path = format!("items/{}/params/chunks", solid.id);
            let tree = tree_of(stored, sha, &path)?;
            let view = View::of(camera, &solid.model, crate::lod::lod_px(doc));
            out.extend(chunked(stored, &solid, &tree, &view, &path)?);
        }
        layer.solids = out;
    }
    Ok(())
}

fn chunked(
    stored: Stored<'_>,
    solid: &Solid,
    tree: &Tree,
    view: &View,
    path: &str,
) -> Result<Vec<Solid>, Refused> {
    let mut chosen = select(tree, view);
    if crate::gltf::planted(KEEPS_PREVIOUS) {
        chosen = kept(&solid.id, chosen);
    }
    let mut out = Vec::with_capacity(chosen.len());
    for chunk in chosen {
        let mut drawn = solid.clone();
        drawn.id = format!("{}#{}", solid.id, chunk.id);
        drawn.lod = None;
        match &chunk.payload {
            Some(payload) => {
                let (mesh, name) = payload_mesh(stored, chunk, payload, path)?;
                drawn.shape = crate::contributed::asset_shape(&name);
                drawn.mesh = Some(mesh);
            }
            None => (drawn.cast_only, drawn.cast_shadow) = (true, false),
        }
        out.push(drawn);
    }
    Ok(out)
}

pub fn rows(doc: &Value, scene: &Scene) -> Value {
    let mut rows = Vec::new();
    for (id, item) in doc["items"].as_object().into_iter().flatten() {
        if !item.pointer("/params/chunks").is_some_and(Value::is_string) {
            continue;
        }
        let solids = scene.layers.iter().flat_map(|l| &l.solids);
        let (selected, drawn) = listed(id, solids);
        rows.push(json!({"item": id, "selected": selected, "drawn": drawn}));
    }
    Value::Array(rows)
}

fn listed<'a>(
    item: &str,
    solids: impl Iterator<Item = &'a Solid>,
) -> (BTreeSet<u32>, BTreeSet<u32>) {
    let prefix = format!("{item}#");
    let (mut selected, mut drawn) = (BTreeSet::new(), BTreeSet::new());
    for solid in solids {
        let Some(chunk) = (solid.id.strip_prefix(&prefix)).and_then(|c| c.parse::<u32>().ok())
        else {
            continue;
        };
        selected.insert(chunk);
        if !solid.cast_only {
            drawn.insert(chunk);
        }
    }
    (selected, drawn)
}

#[cfg(test)]
mod tests;
