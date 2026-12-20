use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use super::physics::{self, Physics, Rule};
use super::write::Gltf;

pub(super) const REGISTRY: &str = "profile.engine@1";
const INSTANCING: &str = "EXT_mesh_gpu_instancing";
const ASSUMED: [(&str, &str); 3] = [("up", "+Y"), ("front", "+Z"), ("units", "m")];

pub(super) struct Engine {
    pub name: String,
    pub row: Value,
}

impl Engine {
    pub fn word(&self, path: &str) -> Option<&str> {
        path.split('.')
            .try_fold(&self.row, |v, k| v.get(k))
            .and_then(Value::as_str)
    }

    fn flag(&self, path: &str) -> bool {
        path.split('.')
            .try_fold(&self.row, |v, k| v.get(k))
            .and_then(Value::as_bool)
            .unwrap_or(false)
    }

    pub fn refuses(&self) -> Vec<String> {
        self.row
            .pointer("/geometry/refuses")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect()
    }

    pub fn omi(&self) -> Option<Rule> {
        (self.word("collision") == Some("omi_physics")).then(|| Rule {
            radius: self.flag("omi.radius"),
            full_height: self.word("omi.capsule_height") == Some("full"),
        })
    }

    pub fn axes(&self) -> Value {
        let mut out = Map::new();
        let mut assumed = Map::new();
        for (k, fallback) in ASSUMED {
            match self.word(k) {
                Some(w) => {
                    out.insert(k.into(), json!(w));
                }
                None => {
                    out.insert(k.into(), json!("not stated"));
                    assumed.insert(k.into(), json!(fallback));
                }
            }
        }
        if !assumed.is_empty() {
            out.insert("assumed".into(), Value::Object(assumed));
        }
        Value::Object(out)
    }
}

pub(super) fn engine(sealed: &deep_canvas::registry::Sealed, name: &str) -> Option<Engine> {
    let row = sealed.registry(REGISTRY)?.entry(name)?.value.clone();
    Some(Engine {
        name: name.to_string(),
        row,
    })
}

fn floats(g: &Gltf, accessor: usize) -> Vec<f64> {
    let Some(view) = g.views.iter().find(|v| v.accessor == accessor) else {
        return Vec::new();
    };
    view.bytes
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| f64::from(f32::from_le_bytes(*b)))
        .collect()
}

fn flatten_instances(g: &mut Gltf) -> Vec<String> {
    let count = g
        .json
        .get("nodes")
        .and_then(Value::as_array)
        .map_or(0, Vec::len);
    let mut flattened = Vec::new();
    for n in 0..count {
        let attrs = g.json["nodes"][n]["extensions"][INSTANCING]["attributes"].clone();
        if attrs.is_null() {
            continue;
        }
        let read = |k: &str| {
            attrs[k]
                .as_u64()
                .map(|a| floats(g, a as usize))
                .unwrap_or_default()
        };
        let (t, r, s) = (read("TRANSLATION"), read("ROTATION"), read("SCALE"));
        let node = g.json["nodes"][n]
            .as_object_mut()
            .expect("a node is an object");
        let mesh = node.remove("mesh");
        if let Some(e) = node.get_mut("extensions").and_then(Value::as_object_mut) {
            e.remove(INSTANCING);
            if e.is_empty() {
                node.remove("extensions");
            }
        }
        let name = node
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("instance")
            .to_string();
        let copies = t.len() / 3;
        let mut kids = Vec::new();
        for k in 0..copies {
            let mut child = json!({"name": format!("{name}_{k}"), "mesh": mesh,
                "translation": &t[3 * k..3 * k + 3]});
            if r.len() >= 4 * (k + 1) {
                child["rotation"] = json!(&r[4 * k..4 * k + 4]);
            }
            if s.len() >= 3 * (k + 1) {
                child["scale"] = json!(&s[3 * k..3 * k + 3]);
            }
            let nodes = g.json["nodes"].as_array_mut().expect("nodes is an array");
            nodes.push(child);
            kids.push(json!(nodes.len() - 1));
        }
        let node = g.json["nodes"][n]
            .as_object_mut()
            .expect("a node is an object");
        node.entry("children")
            .or_insert_with(|| json!([]))
            .as_array_mut()
            .expect("children is an array")
            .extend(kids);
        flattened.push(name);
    }
    flattened
}

fn strip_key(v: &mut Value, ext: &str, removed: &mut usize) {
    match v {
        Value::Object(o) => {
            if let Some(e) = o.get_mut("extensions").and_then(Value::as_object_mut) {
                if e.remove(ext).is_some() {
                    *removed += 1;
                }
                if e.is_empty() {
                    o.remove("extensions");
                }
            }
            for child in o.values_mut() {
                strip_key(child, ext, removed);
            }
        }
        Value::Array(a) => {
            for child in a {
                strip_key(child, ext, removed);
            }
        }
        _ => {}
    }
}

fn unlist(json: &mut Map<String, Value>, ext: &str) {
    for list in ["extensionsUsed", "extensionsRequired"] {
        if let Some(a) = json.get_mut(list).and_then(Value::as_array_mut) {
            a.retain(|e| e != ext);
            if a.is_empty() {
                json.remove(list);
            }
        }
    }
}

pub(super) fn extensions(json: &Map<String, Value>) -> Vec<String> {
    json.get("extensionsUsed")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect()
}

pub(super) struct Applied {
    pub gltf: Gltf,
    pub warnings: Vec<Value>,
    pub flattened: Vec<String>,
    pub lods: Map<String, Value>,
}

pub(super) struct Asks<'a> {
    pub physics: Option<&'a Physics>,
    pub node_of: &'a BTreeMap<String, usize>,
    pub material_on_collider: bool,
    pub lods: &'a BTreeMap<String, (usize, Vec<f64>)>,
    pub looping: &'a [String],
}

pub(super) fn apply(base: &Gltf, engine: &Engine, asks: &Asks) -> Applied {
    let mut gltf = base.clone();
    if engine.word("clips") == Some("loop_suffix") {
        for a in gltf
            .json
            .get_mut("animations")
            .and_then(Value::as_array_mut)
            .into_iter()
            .flatten()
        {
            let name = a["name"].as_str().unwrap_or_default().to_string();
            if asks.looping.contains(&name) {
                a["name"] = json!(format!("{name}-loop"));
            }
        }
    }
    let lods = match engine.word("lods") {
        Some("lod0_only") => Map::new(),
        _ => lod_objects(&mut gltf, asks.lods),
    };
    let mut warnings = Vec::new();
    let refused = engine.refuses();
    let mut flattened = Vec::new();
    if refused.iter().any(|e| e == INSTANCING) {
        flattened = flatten_instances(&mut gltf);
        unlist(&mut gltf.json, INSTANCING);
    }
    for ext in extensions(&gltf.json) {
        if !refused.contains(&ext) {
            continue;
        }
        let mut removed = 0;
        let mut whole = Value::Object(std::mem::take(&mut gltf.json));
        strip_key(&mut whole, &ext, &mut removed);
        gltf.json = whole.as_object().cloned().unwrap_or_default();
        unlist(&mut gltf.json, &ext);
        warnings.push(json!({"item": engine.name, "what": format!("{ext} left out of the {} file: its importer refuses it", engine.name)}));
    }
    if let (Some(p), Some(_)) = (asks.physics, engine.omi()) {
        physics::write(&mut gltf.json, p, asks.node_of, asks.material_on_collider);
        warnings.extend(p.unwritten.iter().cloned());
    }
    Applied {
        gltf,
        warnings,
        flattened,
        lods,
    }
}

fn indices_of(g: &Gltf, accessor: usize) -> Vec<u32> {
    let Some(view) = g.views.iter().find(|v| v.accessor == accessor) else {
        return Vec::new();
    };
    view.bytes
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| u32::from_le_bytes(*b))
        .collect()
}

fn simplified(positions: &[f64], indices: &[u32], triangles: usize) -> Vec<u32> {
    let flat: Vec<f32> = positions.iter().map(|x| *x as f32).collect();
    let bytes: Vec<u8> = flat.iter().flat_map(|x| x.to_le_bytes()).collect();
    let Ok(adapter) = meshopt::VertexDataAdapter::new(&bytes, 12, 0) else {
        return indices.to_vec();
    };
    meshopt::simplify(
        indices,
        &adapter,
        (triangles * 3).min(indices.len()),
        1.0,
        meshopt::SimplifyOptions::empty(),
        None,
    )
}

fn push_indices(g: &mut Gltf, indices: Vec<u32>, mesh: usize) -> usize {
    let accessors = g
        .json
        .entry("accessors")
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .expect("accessors is an array");
    let accessor = accessors.len();
    accessors.push(json!({"bufferView": g.views.len(), "componentType": 5125, "count": indices.len(), "type": "SCALAR"}));
    g.views.push(super::write::View {
        count: indices.len(),
        bytes: indices.iter().flat_map(|x| x.to_le_bytes()).collect(),
        role: super::write::Role::Index,
        stride: 4,
        mesh: Some(mesh),
        accessor,
    });
    accessor
}

fn parent_of(json: &Map<String, Value>, node: usize) -> Option<usize> {
    json.get("nodes")?.as_array()?.iter().position(|n| {
        n["children"]
            .as_array()
            .is_some_and(|c| c.iter().any(|k| k.as_u64() == Some(node as u64)))
    })
}

pub(super) fn band_ratios(doc: &Value, item: &str) -> Vec<f64> {
    let mut bands: Vec<(f64, f64)> = doc
        .pointer(&format!("/items/{item}/lod/bands"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|b| b["show"] == "proxy")
        .filter_map(|b| {
            Some((
                b["below_px"].as_f64()?,
                b.pointer("/params/ratio")?.as_f64()?,
            ))
        })
        .collect();
    bands.sort_by(|a, b| b.0.total_cmp(&a.0));
    bands.into_iter().map(|(_, r)| r).collect()
}

pub(super) fn lod_objects(
    g: &mut Gltf,
    wanted: &BTreeMap<String, (usize, Vec<f64>)>,
) -> Map<String, Value> {
    let mut rows = Map::new();
    for (item, (n, ratios)) in wanted {
        let n = *n;
        let node = g.json["nodes"][n].clone();
        let Some(mesh) = node["mesh"].as_u64().map(|m| m as usize) else {
            continue;
        };
        let name = node["name"].as_str().unwrap_or(item).to_string();
        let prims = g.json["meshes"][mesh]["primitives"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        let full: usize = prims
            .iter()
            .filter_map(|p| p["indices"].as_u64())
            .map(|a| indices_of(g, a as usize).len() / 3)
            .sum();
        let mut counts = vec![full];
        let mut siblings = Vec::new();
        for (k, ratio) in ratios.iter().enumerate() {
            let at = g.json["meshes"].as_array().map_or(0, Vec::len);
            let mut out = g.json["meshes"][mesh].clone();
            let mut triangles = 0;
            for (i, p) in prims.iter().enumerate() {
                let (Some(ia), Some(pa)) =
                    (p["indices"].as_u64(), p["attributes"]["POSITION"].as_u64())
                else {
                    continue;
                };
                let indices = indices_of(g, ia as usize);
                let target = ((indices.len() / 3) as f64 * ratio).round().max(1.0) as usize;
                let fewer = simplified(&floats(g, pa as usize), &indices, target);
                triangles += fewer.len() / 3;
                out["primitives"][i]["indices"] = json!(push_indices(g, fewer, at));
            }
            out["name"] = json!(format!("{name}_LOD{}", k + 1));
            g.json["meshes"]
                .as_array_mut()
                .expect("meshes is an array")
                .push(out);
            let mut sibling = node.clone();
            if let Some(o) = sibling.as_object_mut() {
                o.remove("children");
                o.remove("extensions");
            }
            sibling["name"] = json!(format!("{name}_LOD{}", k + 1));
            sibling["mesh"] = json!(at);
            siblings.push(sibling);
            counts.push(triangles);
        }
        g.json["nodes"][n]["name"] = json!(format!("{name}_LOD0"));
        let parent = parent_of(&g.json, n);
        for s in siblings {
            let nodes = g.json["nodes"].as_array_mut().expect("nodes is an array");
            nodes.push(s);
            let at = nodes.len() - 1;
            match parent {
                Some(p) => g.json["nodes"][p]["children"]
                    .as_array_mut()
                    .expect("children is an array")
                    .push(json!(at)),
                None => physics::scene_roots(&mut g.json).push(json!(at)),
            }
        }
        rows.insert(item.clone(), json!(counts));
    }
    rows
}
