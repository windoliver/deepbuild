use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_scene3d::gltf::decoded::{self, File};
use deep_canvas_scene3d::light::{self, Material};
use deep_canvas_scene3d::look::Look3;
use serde_json::{json, Value};

use super::material;
use super::plan::{ClipAsk, Plan, Source};
use super::trs::{self, Rows};

pub(super) const TOOL: &str = "deep-canvas-scene3d glTF import";

fn issue(code: &str, ids: &[&str], what: String, extra: Value) -> Value {
    let mut v = json!({"check": "asset.roundtrip", "code": code, "severity": "error", "ids": ids, "what": what});
    if let (Some(o), Some(e)) = (v.as_object_mut(), extra.as_object()) {
        o.extend(e.clone());
    }
    v
}

pub(super) fn worlds(doc: &Value) -> Vec<Rows> {
    let nodes = doc
        .get("nodes")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut parent = vec![None; nodes.len()];
    for (p, n) in nodes.iter().enumerate() {
        for c in n
            .get("children")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            if let Some(c) = c.as_u64().map(|c| c as usize).filter(|c| *c < nodes.len()) {
                parent[c] = Some(p);
            }
        }
    }
    (0..nodes.len())
        .map(|i| {
            let mut m = trs::node_local(&nodes[i]);
            let mut at = parent[i];
            let mut hops = 0;
            while let (Some(p), true) = (at, hops < nodes.len()) {
                m = trs::times(&trs::node_local(&nodes[p]), &m);
                at = parent[p];
                hops += 1;
            }
            m
        })
        .collect()
}

fn far(a: &Rows, b: &Rows, tolerance: f64) -> bool {
    (0..3).any(|r| (0..4).any(|c| (a[r][c] - b[r][c]).abs() > tolerance * b[r][c].abs().max(1.0)))
}

pub(super) struct Found {
    pub issues: Vec<Value>,
    pub primitives: Vec<Value>,
}

pub(super) struct Reading<'a> {
    pub plan: &'a Plan,
    pub doc: &'a Value,
    pub look: &'a Look3,
    pub expected_parts: &'a BTreeMap<String, usize>,
}

fn evaluated(params: &Value, look: &Look3) -> Option<Material> {
    let item = json!({"kind": "material@1", "params": params});
    let holder = json!({"material": "m"});
    light::material(&holder, |n| (n == "m").then_some(&item), look, "m")
        .ok()
        .flatten()
}

pub(super) fn geometry(file: &File, r: &Reading, found: &mut Found) {
    for (index, n) in r.plan.nodes.iter().enumerate() {
        let Some(mesh) = file
            .doc
            .pointer(&format!("/nodes/{index}/mesh"))
            .and_then(Value::as_u64)
        else {
            continue;
        };
        let mesh = mesh as usize;
        for (k, source) in n.prims.iter().enumerate() {
            let back = match file.primitive(mesh, k) {
                Ok(d) => d,
                Err(e) => {
                    found.issues.push(issue(
                        "roundtrip.geometry",
                        &[n.item.as_str()],
                        format!(
                            "node {} reads no primitive {k} from mesh {mesh}: {e}",
                            n.name
                        ),
                        json!({"mesh": mesh, "node": n.name, "attribute": "primitives"}),
                    ));
                    continue;
                }
            };
            let want = source.hash();
            let got = decoded::geometry_hash(&back, Some(&source.hashed));
            if want != got {
                let attribute = decoded::first_difference(&source.decoded(), &back, &source.hashed)
                    .unwrap_or_else(|| "indices".into());
                found.issues.push(issue("roundtrip.geometry", &[n.item.as_str()], format!("item {}'s primitive {k} re-imports from mesh {mesh} with {attribute} unlike its source", n.item), json!({"mesh": mesh, "node": n.name, "attribute": attribute})));
            }
            found.primitives.push(
                json!({"item": n.item, "node": index, "mesh": mesh, "primitive": k, "hash": got}),
            );
        }
        let held = file
            .doc
            .pointer(&format!("/meshes/{mesh}/primitives"))
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        if held != n.prims.len() {
            found.issues.push(issue(
                "roundtrip.geometry",
                &[n.item.as_str()],
                format!(
                    "mesh {mesh} holds {held} primitives, item {} draws {}",
                    n.item,
                    n.prims.len()
                ),
                json!({"mesh": mesh, "node": n.name, "attribute": "primitives"}),
            ));
        }
    }
}

pub(super) fn transforms(file: &File, r: &Reading, found: &mut Found) {
    let w = worlds(&file.doc);
    for (index, n) in r.plan.nodes.iter().enumerate() {
        let Some(back) = w.get(index) else {
            found.issues.push(issue(
                "roundtrip.transform",
                &[n.item.as_str()],
                format!("the file holds no node {index} for {}", n.name),
                json!({"node": n.name}),
            ));
            continue;
        };
        let placed = trs::with_residual(back, &n.residual);
        if n.rows.is_empty() && far(&placed, &n.world, 1e-5) {
            found.issues.push(issue(
                "roundtrip.transform",
                &[n.item.as_str()],
                format!(
                    "node {} re-imports at {placed:?}, the document puts it at {:?}",
                    n.name, n.world
                ),
                json!({"node": n.name}),
            ));
        }
    }
}

fn instance_rows(file: &File, node: &Value) -> Option<Vec<Rows>> {
    let at = node.pointer("/extensions/EXT_mesh_gpu_instancing/attributes")?;
    let read = |k: &str| -> Option<Vec<f64>> {
        let i = at.get(k)?.as_u64()? as usize;
        file.accessor(i).ok().map(|a| a.values)
    };
    let (t, q, s) = (read("TRANSLATION")?, read("ROTATION")?, read("SCALE")?);
    let n = t.len() / 3;
    Some(
        (0..n)
            .map(|k| {
                trs::compose(
                    [t[3 * k], t[3 * k + 1], t[3 * k + 2]],
                    [q[4 * k], q[4 * k + 1], q[4 * k + 2], q[4 * k + 3]],
                    [s[3 * k], s[3 * k + 1], s[3 * k + 2]],
                )
            })
            .collect(),
    )
}

pub(super) fn instances(
    file: &File,
    r: &Reading,
    sources: &BTreeMap<String, Vec<Vec<Rows>>>,
    found: &mut Found,
) {
    let nodes = file
        .doc
        .get("nodes")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let w = worlds(&file.doc);
    for (inst, parts) in r.expected_parts {
        let mine: Vec<(usize, &Value)> = nodes
            .iter()
            .enumerate()
            .filter(|(_, n)| n.pointer("/extras/id").and_then(Value::as_str) == Some(inst))
            .collect();
        let meshes: BTreeSet<u64> = mine
            .iter()
            .filter_map(|(_, n)| n.get("mesh").and_then(Value::as_u64))
            .collect();
        let instanced = mine
            .iter()
            .all(|(_, n)| n.pointer("/extensions/EXT_mesh_gpu_instancing").is_some());
        if meshes.len() != *parts || !instanced {
            found.issues.push(issue("roundtrip.instances", &[inst.as_str()], format!(
                "instancer {inst} written as {} mesh node(s) over {} mesh(es), not {parts} mesh(es) with EXT_mesh_gpu_instancing", mine.len(), meshes.len()),
                json!({"meshes": meshes.len(), "nodes": mine.len()})));
            continue;
        }
        let want = sources.get(inst).cloned().unwrap_or_default();
        for (part, (index, node)) in mine.iter().enumerate() {
            let Some(rows) = instance_rows(file, node) else {
                continue;
            };
            let Some(want) = want.get(part) else {
                continue;
            };
            if rows.len() != want.len() {
                found.issues.push(issue(
                    "roundtrip.instances",
                    &[inst.as_str()],
                    format!(
                        "instancer {inst} writes {} rows, the document {}",
                        rows.len(),
                        want.len()
                    ),
                    json!({"meshes": meshes.len(), "rows": rows.len()}),
                ));
                continue;
            }
            let parent = w.get(*index).copied().unwrap_or(trs::compose(
                [0.0; 3],
                [0.0, 0.0, 0.0, 1.0],
                [1.0; 3],
            ));
            let Some(local) = r.plan.nodes.get(*index).map(|n| n.local) else {
                continue;
            };
            if let Some(k) = (0..rows.len()).find(|k| {
                far(
                    &trs::times(&trs::times(&parent, &rows[*k]), &local),
                    &want[*k],
                    1e-5,
                )
            }) {
                found.issues.push(issue("roundtrip.transform", &[inst.as_str()], format!("instancer {inst}'s row {k} re-imports away from where the document puts it"), json!({"node": node.get("name"), "row": k})));
            }
        }
    }
}

pub(super) fn materials(
    bytes: &[u8],
    r: &Reading,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    found: &mut Found,
) {
    let imported = match deep_canvas_scene3d::gltf::import(bytes, "", 0, read) {
        Ok(i) => i,
        Err(e) => {
            found.issues.push(issue(
                "roundtrip.material",
                &[],
                format!("the file doesn't re-import: {e}"),
                json!({}),
            ));
            return;
        }
    };
    let mut assets: BTreeMap<&str, Vec<Value>> = BTreeMap::new();
    for (i, m) in r.plan.materials.iter().enumerate() {
        let back = imported
            .materials
            .get(i)
            .and_then(|b| evaluated(&b.params, r.look));
        let want = match &m.source {
            Source::Evaluated { material, .. } => Some(**material),
            Source::Asset { sha, index } => {
                let list = assets.entry(sha.as_str()).or_insert_with(|| {
                    r.plan
                        .assets
                        .get(sha.as_str())
                        .and_then(|b| deep_canvas_scene3d::gltf::import(b, sha, 0, read).ok())
                        .map(|i| i.materials.into_iter().map(|m| m.params).collect())
                        .unwrap_or_default()
                });
                list.get(*index).and_then(|p| evaluated(p, r.look))
            }
            Source::Paint => evaluated(
                &json!({"base_color": m.json.pointer("/pbrMetallicRoughness/baseColorFactor")}),
                r.look,
            ),
        };
        let unwritten: &[&str] = match &m.source {
            Source::Evaluated { unwritten, .. } => unwritten,
            _ => &[],
        };
        let field = match (want, back) {
            (Some(a), Some(b)) => material::first_difference(&a, &b, unwritten),
            (_, None) => Some("material"),
            (None, _) => None,
        };
        if let Some(field) = field {
            found.issues.push(issue(
                "roundtrip.material",
                &[m.name.as_str()],
                format!(
                    "material {} re-imports with {field} unlike its source",
                    m.name
                ),
                json!({"material": m.name, "field": field}),
            ));
        }
    }
    for (m, input) in &imported.dropped {
        let name = r.plan.materials.get(*m).map_or("", |x| x.name.as_str());
        found.issues.push(issue(
            "roundtrip.material",
            &[name],
            format!("material {name}'s {input} is dropped on re-import"),
            json!({"material": name, "field": input}),
        ));
    }
}

pub(super) fn extras(file: &File, r: &Reading, found: &mut Found) {
    for (index, n) in r.plan.nodes.iter().enumerate() {
        let back = file.doc.pointer(&format!("/nodes/{index}/extras"));
        let kept = back
            .and_then(Value::as_object)
            .is_some_and(|b| n.extras.iter().all(|(k, v)| b.get(k) == Some(v)));
        if !kept {
            found.issues.push(issue(
                "roundtrip.extras",
                &[n.item.as_str()],
                format!(
                    "node {}'s extras re-import as {}",
                    n.name,
                    back.cloned().unwrap_or(Value::Null)
                ),
                json!({"node": n.name}),
            ));
        }
    }
    for (index, m) in r.plan.meshes.iter().enumerate() {
        if let Some(e) = &m.extras {
            if file.doc.pointer(&format!("/meshes/{index}/extras")) != Some(e) {
                found.issues.push(issue(
                    "roundtrip.extras",
                    &[m.item.as_str()],
                    format!("mesh {index}'s extras don't re-import as delivered"),
                    json!({"mesh": index}),
                ));
            }
        }
    }
    for (index, m) in r.plan.materials.iter().enumerate() {
        if let Some(e) = m.json.get("extras") {
            if file.doc.pointer(&format!("/materials/{index}/extras")) != Some(e) {
                found.issues.push(issue(
                    "roundtrip.extras",
                    &[m.name.as_str()],
                    format!("material {}'s extras don't re-import as delivered", m.name),
                    json!({"material": m.name}),
                ));
            }
        }
    }
}

pub(super) fn unlisted(file: &File, r: &Reading, found: &mut Found) {
    let mut held: BTreeSet<String> = BTreeSet::new();
    for n in file
        .doc
        .get("nodes")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        if let Some(id) = n.pointer("/extras/id").and_then(Value::as_str) {
            held.insert(id.to_string());
        }
        for of in n
            .pointer("/extras/of")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            if let Some(id) = of.as_str() {
                held.insert(id.to_string());
            }
        }
    }
    for m in file
        .doc
        .get("materials")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        if let Some(name) = m.get("name").and_then(Value::as_str) {
            held.insert(name.to_string());
        }
    }
    let listed: BTreeSet<&str> = r
        .plan
        .warnings
        .iter()
        .filter_map(|w| w.get("item").and_then(Value::as_str))
        .collect();
    for (id, item) in r
        .doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let kind = item.get("kind").and_then(Value::as_str).unwrap_or("item");
        let hidden = item.get("visible").and_then(Value::as_bool) == Some(false);
        if hidden || kind == "group@1" || held.contains(id) || listed.contains(id.as_str()) {
            continue;
        }
        found.issues.push(issue(
            "roundtrip.unlisted",
            &[id.as_str()],
            format!(
                "item {id} ({kind}) is neither in the file nor listed in the receipt's warnings"
            ),
            json!({}),
        ));
    }
}

fn shown_times(times: &[f64]) -> String {
    let first = times.first().copied().unwrap_or(0.0);
    let last = times.last().copied().unwrap_or(0.0);
    let step = if times.len() > 1 {
        times[1] - times[0]
    } else {
        0.0
    };
    format!(
        "{} keys from {first} s to {last} s, {step} s apart",
        times.len()
    )
}

type Track = (Vec<f64>, Vec<f64>);

pub(super) fn clips(file: &File, r: &Reading, found: &mut Found) {
    let animations = file
        .doc
        .get("animations")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let names: Vec<String> = file
        .doc
        .get("nodes")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|n| {
            n.get("name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string()
        })
        .collect();
    for clip in &r.plan.clips {
        let ask: &ClipAsk = &clip.ask;
        let Some(anim) = animations
            .iter()
            .find(|a| a.get("name").and_then(Value::as_str) == Some(&ask.name))
        else {
            if !clip.channels.is_empty() {
                found.issues.push(issue(
                    "roundtrip.keys",
                    &[],
                    format!("clip {} isn't in the file", ask.name),
                    json!({"clip": ask.name, "what": "no animation"}),
                ));
            }
            continue;
        };
        let samplers = anim
            .get("samplers")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let read = |s: &Value, k: &str| -> Vec<f64> {
            s.get(k)
                .and_then(Value::as_u64)
                .and_then(|i| file.accessor(i as usize).ok())
                .map(|a| a.values)
                .unwrap_or_default()
        };
        let mut by_node: BTreeMap<usize, BTreeMap<String, Track>> = BTreeMap::new();
        for ch in anim
            .get("channels")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let node = ch
                .pointer("/target/node")
                .and_then(Value::as_u64)
                .unwrap_or(0) as usize;
            let path = ch
                .pointer("/target/path")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let Some(s) = ch
                .get("sampler")
                .and_then(Value::as_u64)
                .and_then(|i| samplers.get(i as usize))
            else {
                continue;
            };
            by_node
                .entry(node)
                .or_default()
                .insert(path, (read(s, "input"), read(s, "output")));
        }
        let grid: Vec<f64> = clip.grid.iter().map(|t| f64::from(*t as f32)).collect();
        for ch in &clip.channels {
            let n = &r.plan.nodes[ch.node];
            let name = names.get(ch.node).cloned().unwrap_or_default();
            let ids = [n.item.as_str()];
            let Some(paths) = by_node.get(&ch.node) else {
                found.issues.push(issue(
                    "roundtrip.keys",
                    &ids,
                    format!("node {name} moves in clip {} and has no keys", ask.name),
                    json!({"node": name, "clip": ask.name, "what": "no keys"}),
                ));
                continue;
            };
            let mut keyed = true;
            for (path, (times, _)) in paths {
                if *times != grid {
                    keyed = false;
                    found.issues.push(issue("roundtrip.keys", &ids, format!("node {name}'s {path} in clip {} holds {}, the clip's rate gives {}", ask.name, shown_times(times), shown_times(&grid)), json!({"node": name, "clip": ask.name, "keys": times.len(), "expected": grid.len(), "what": shown_times(times)})));
                    break;
                }
            }
            if !keyed {
                continue;
            }
            let get = |p: &str, w: usize, k: usize, d: &[f64]| -> Vec<f64> {
                paths
                    .get(p)
                    .map(|(_, o)| {
                        o.get(w * k..w * k + w)
                            .map(<[f64]>::to_vec)
                            .unwrap_or_else(|| d.to_vec())
                    })
                    .unwrap_or_else(|| d.to_vec())
            };
            let mut prev: Option<[f64; 4]> = None;
            for k in 0..grid.len() {
                let t = get("translation", 3, k, &[0.0; 3]);
                let q = get("rotation", 4, k, &[0.0, 0.0, 0.0, 1.0]);
                let s = get("scale", 3, k, &[1.0; 3]);
                let q = [q[0], q[1], q[2], q[3]];
                if let Some(p) = prev {
                    if trs::dot4(p, q) < 0.0 {
                        found.issues.push(issue("roundtrip.continuity", &ids, format!("node {name}'s rotation flips sign between frames {} and {k} of clip {}", k - 1, ask.name), json!({"node": name, "frame": k, "clip": ask.name})));
                        break;
                    }
                }
                prev = Some(q);
                let placed = trs::with_residual(
                    &trs::compose([t[0], t[1], t[2]], q, [s[0], s[1], s[2]]),
                    &n.residual,
                );
                if let Some(want) = ch.worlds.get(k) {
                    if far(&placed, want, 1e-5) {
                        found.issues.push(issue("roundtrip.transform", &ids, format!("node {name} at frame {k} of clip {} re-imports away from the evaluated item", ask.name), json!({"node": name, "frame": k, "clip": ask.name})));
                        break;
                    }
                }
            }
        }
    }
}
