use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use super::physics::{self, Physics, Rule};
use super::write::Gltf;

pub(super) const REGISTRY: &str = "profile.engine@1";
const INSTANCING: &str = "EXT_mesh_gpu_instancing";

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

    pub fn reads_levels(&self) -> bool {
        self.word("lods") == Some("as_objects")
    }

    pub fn levels_left_out(&self, item: &str) -> Value {
        json!({"item": item, "what": format!("its levels after LOD0 left out of the {} file: no source says its importer reads levels as objects", self.name)})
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

    pub fn physics(&self) -> Option<Rule> {
        match self.word("collision") {
            Some("omi_physics") => Some(Rule {
                radius: self.flag("omi.radius"),
                full_height: self.word("omi.capsule_height") == Some("full"),
            }),
            Some("extras") => Some(Rule {
                radius: false,
                full_height: false,
            }),
            _ => None,
        }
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
            let mut child = json!({"name": format!("{name}#{k}"), "mesh": mesh,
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
    pub joint_names: &'a BTreeMap<usize, String>,
}

pub(super) fn apply(base: &Gltf, engine: &Engine, asks: &Asks) -> Applied {
    let mut gltf = base.clone();
    for (n, name) in asks.joint_names {
        gltf.json["nodes"][*n]["name"] = json!(name);
    }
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
    let mut warnings = Vec::new();
    let lods = match engine.reads_levels() {
        true => lod_objects(&mut gltf, asks.lods),
        false => {
            warnings.extend(asks.lods.keys().map(|item| engine.levels_left_out(item)));
            Map::new()
        }
    };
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
    if let Some(p) = asks.physics {
        match engine.word("collision") {
            Some("omi_physics") => {
                physics::write(&mut gltf.json, p, asks.node_of, asks.material_on_collider)
            }
            _ => physics::extras(&mut gltf.json, p, asks.node_of),
        }
        warnings.extend(p.unwritten.iter().cloned());
    }
    if let Some(cap) = engine
        .row
        .pointer("/geometry/max_triangles")
        .and_then(Value::as_u64)
    {
        warnings.extend(capped(&mut gltf, cap as usize, &engine.name));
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

fn sloppy(positions: &[f64], indices: &[u32], triangles: usize) -> Vec<u32> {
    let bytes: Vec<u8> = positions
        .iter()
        .flat_map(|x| (*x as f32).to_le_bytes())
        .collect();
    let Ok(adapter) = meshopt::VertexDataAdapter::new(&bytes, 12, 0) else {
        return indices.to_vec();
    };
    meshopt::simplify_sloppy(
        indices,
        &adapter,
        (triangles * 3).min(indices.len()),
        1.0,
        None,
    )
}

pub(super) fn push_indices(g: &mut Gltf, indices: Vec<u32>, mesh: usize) -> usize {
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
        let mut meshes = Vec::new();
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
            meshes.push(at);
            counts.push(triangles);
        }
        levels_beside(g, n, &name, &meshes);
        rows.insert(item.clone(), json!(counts));
    }
    rows
}

pub(super) fn levels_beside(g: &mut Gltf, n: usize, name: &str, meshes: &[usize]) {
    let node = g.json["nodes"][n]
        .as_object_mut()
        .expect("a node is an object");
    let drawn: Map<String, Value> = ["mesh", "skin", "weights"]
        .into_iter()
        .filter_map(|k| Some((k.to_string(), node.remove(k)?)))
        .collect();
    let Some(first) = drawn.get("mesh").cloned() else {
        return;
    };
    let levels = std::iter::once(first).chain(meshes.iter().map(|m| json!(m)));
    for (k, mesh) in levels.enumerate() {
        let mut level = drawn.clone();
        level.insert("name".into(), json!(format!("{name}_LOD{k}")));
        level.insert("mesh".into(), mesh);
        let at = physics::push_node(&mut g.json, Value::Object(level));
        physics::child_of(&mut g.json, n, at);
    }
}

fn capped(g: &mut Gltf, cap: usize, profile: &str) -> Vec<Value> {
    let mut cut = Vec::new();
    let count = g
        .json
        .get("meshes")
        .and_then(Value::as_array)
        .map_or(0, Vec::len);
    for m in 0..count {
        let prims = g.json["meshes"][m]["primitives"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        let sizes: Vec<usize> = prims
            .iter()
            .map(|p| {
                p["indices"]
                    .as_u64()
                    .map_or(0, |a| indices_of(g, a as usize).len() / 3)
            })
            .collect();
        let total: usize = sizes.iter().sum();
        if total <= cap {
            continue;
        }
        let mut left = 0;
        for (i, p) in prims.iter().enumerate() {
            let (Some(ia), Some(pa)) =
                (p["indices"].as_u64(), p["attributes"]["POSITION"].as_u64())
            else {
                continue;
            };
            let target = (cap * sizes[i] / total).max(1);
            let positions = floats(g, pa as usize);
            let mut fewer = simplified(&positions, &indices_of(g, ia as usize), target);
            if fewer.len() / 3 > target {
                fewer = sloppy(&positions, &fewer, target);
            }
            left += fewer.len() / 3;
            g.json["meshes"][m]["primitives"][i]["indices"] = json!(push_indices(g, fewer, m));
        }
        let name = g.json["meshes"][m]["name"].as_str().unwrap_or("a mesh");
        cut.push(json!({"item": name, "what": format!("its {total} triangles cut to {left}: the {profile} profile holds a mesh to {cap}")}));
    }
    cut
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::export::gltf::write::{Role, View};

    fn grid(side: usize) -> Gltf {
        let mut positions = Vec::new();
        for y in 0..=side {
            for x in 0..=side {
                positions.extend([x as f32, y as f32, 0.0]);
            }
        }
        let mut indices = Vec::new();
        for y in 0..side {
            for x in 0..side {
                let at = (y * (side + 1) + x) as u32;
                let up = at + side as u32 + 1;
                indices.extend([at, at + 1, up, at + 1, up + 1, up]);
            }
        }
        let count = positions.len() / 3;
        let mut g = Gltf {
            json: json!({"accessors": [{"bufferView": 0, "componentType": 5126, "count": count, "type": "VEC3"}],
                "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}], "nodes": [{"mesh": 0}]})
            .as_object()
            .cloned()
            .unwrap_or_default(),
            views: vec![View {
                bytes: positions.iter().flat_map(|p| p.to_le_bytes()).collect(),
                role: Role::Vertex { position: true },
                stride: 12,
                count,
                mesh: Some(0),
                accessor: 0,
            }],
        };
        let at = push_indices(&mut g, indices, 0);
        g.json["meshes"][0]["primitives"][0]["indices"] = json!(at);
        g
    }

    #[test]
    fn a_profile_with_a_triangle_cap_writes_no_mesh_past_it() {
        let engine = Engine {
            name: "planted".into(),
            row: json!({"geometry": {"max_triangles": 10}}),
        };
        let none = BTreeMap::new();
        let asks = Asks {
            physics: None,
            node_of: &none,
            material_on_collider: false,
            lods: &BTreeMap::new(),
            looping: &[],
            joint_names: &BTreeMap::new(),
        };
        let applied = apply(&grid(6), &engine, &asks);
        let out = &applied.gltf;
        let triangles = indices_of(
            out,
            out.json["meshes"][0]["primitives"][0]["indices"]
                .as_u64()
                .unwrap_or(0) as usize,
        )
        .len()
            / 3;
        assert!(
            (1..=10).contains(&triangles),
            "the capped mesh holds {triangles} triangles"
        );
        assert_eq!(applied.warnings.len(), 1, "{:?}", applied.warnings);
    }

    #[test]
    fn levels_of_detail_hang_under_the_item_node_and_each_draws_a_mesh() {
        let mut g = grid(6);
        g.json["nodes"][0]["name"] = json!("chest");
        let wanted = BTreeMap::from([("chest".to_string(), (0, vec![0.5, 0.25]))]);
        lod_objects(&mut g, &wanted);
        let nodes = g.json["nodes"].as_array().cloned().unwrap_or_default();
        let under: Vec<(String, bool)> = nodes[0]["children"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|c| {
                let n = &nodes[c.as_u64()? as usize];
                Some((n["name"].as_str()?.to_string(), n["mesh"].is_u64()))
            })
            .collect();
        assert_eq!(
            (nodes[0]["name"].as_str(), nodes[0].get("mesh"), under),
            (
                Some("chest"),
                None,
                vec![
                    ("chest_LOD0".to_string(), true),
                    ("chest_LOD1".to_string(), true),
                    ("chest_LOD2".to_string(), true)
                ]
            )
        );
    }
}
