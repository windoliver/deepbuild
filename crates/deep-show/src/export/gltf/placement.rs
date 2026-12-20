use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::ops::{acos, cos, rad, sin};
use deep_canvas_scene3d::cut::inverse;
use deep_canvas_scene3d::gltf::decoded::{self, File};
use serde_json::{json, Map, Value};

use super::physics::{child_of, push_node, scene_roots};
use super::plan::{pointer_escape, shown};
use super::profile::{Applied, Engine};
use super::roundtrip::worlds;
use super::trs::{self, Rows};
use super::write::Gltf;

const NOT_STATED: &str = "not stated";
const SOCKET_PREFIX: &str = "SOCKET_";
const INSTANCING: &str = "EXT_mesh_gpu_instancing";
const FLOAT: u64 = 5126;
const MOVES: [&str; 3] = ["translation", "rotation", "scale"];
const SOCKET_M: f64 = 1e-4;
const SOCKET_DEG: f64 = 0.01;

#[derive(Clone, Debug, PartialEq)]
pub(super) enum Pivot {
    Origin,
    BaseCenter,
    BoundsCenter,
    Anchor { item: String, name: String },
}

impl Pivot {
    fn named(&self) -> String {
        match self {
            Pivot::Origin => "origin".into(),
            Pivot::BaseCenter => "base_center".into(),
            Pivot::BoundsCenter => "bounds_center".into(),
            Pivot::Anchor { item, name } => format!("{item}#{name}"),
        }
    }
}

pub(super) struct Socket {
    pub name: String,
    pub item: String,
    pub pos: [f64; 3],
    pub rot: [f64; 3],
}

pub(super) struct Placement {
    pub pivot: Pivot,
    pub sockets: Vec<Socket>,
}

pub(super) struct Wrong {
    pub bounds_centre: bool,
    pub skips_units: bool,
}

pub(super) struct Reading<'a> {
    pub base: &'a File,
    pub doc: &'a Value,
    pub node_of: &'a BTreeMap<String, usize>,
    pub placement: &'a Placement,
}

pub(super) struct Placed {
    pivoted: BTreeSet<String>,
    sockets: Vec<(usize, usize, [f64; 3])>,
}

fn three(v: &Value) -> Option<[f64; 3]> {
    let a = v.as_array().filter(|a| a.len() == 3)?;
    Some([a[0].as_f64()?, a[1].as_f64()?, a[2].as_f64()?])
}

pub(super) fn asked(gltf: &Value) -> Result<Placement, String> {
    let pivot = match gltf.get("pivot").map(Value::as_str) {
        None | Some(Some("origin")) => Pivot::Origin,
        Some(Some("base_center")) => Pivot::BaseCenter,
        Some(Some("bounds_center")) => Pivot::BoundsCenter,
        Some(handle) => match handle.and_then(|h| h.split_once('#')) {
            Some((item, name)) if !item.is_empty() && !name.is_empty() => Pivot::Anchor {
                item: item.to_string(),
                name: name.to_string(),
            },
            _ => {
                return Err(format!(
                    "gltf.pivot {}: base_center, origin, bounds_center or an item's anchor ID#name",
                    handle.unwrap_or("isn't a word")
                ))
            }
        },
    };
    let empty = Map::new();
    let listed = match gltf.get("sockets") {
        None => &empty,
        Some(Value::Object(o)) => o,
        Some(_) => return Err("gltf.sockets is {name → {item, pos, rot}}".into()),
    };
    let mut sockets = Vec::new();
    for (name, s) in listed {
        let rot = match s.get("rot") {
            None => Some([0.0; 3]),
            Some(r) => three(r),
        };
        let (Some(item), Some(pos), Some(rot)) = (
            s.get("item").and_then(Value::as_str),
            s.get("pos").and_then(three),
            rot,
        ) else {
            return Err(format!(
                "gltf.sockets.{name} is {{item, pos: [x, y, z] m, rot: [x, y, z] degrees}}"
            ));
        };
        sockets.push(Socket {
            name: name.clone(),
            item: item.to_string(),
            pos,
            rot,
        });
    }
    Ok(Placement { pivot, sockets })
}

fn unit_of(engine: &Engine) -> &str {
    engine.word("units").unwrap_or("m")
}

fn per_metre(unit: &str) -> f64 {
    match unit {
        "cm" => 100.0,
        "mm" => 1000.0,
        _ => 1.0,
    }
}

pub(super) fn axes(declared: Option<(&str, &str)>, engine: Option<&Engine>) -> Map<String, Value> {
    let mut row = Map::new();
    let (up, unit) = declared.unwrap_or((NOT_STATED, NOT_STATED));
    row.insert("up".into(), json!(up));
    row.insert("unit".into(), json!(unit));
    if declared.is_none() {
        let assumed = |k: &str, fallback: &str| {
            engine
                .and_then(|e| e.word(k))
                .unwrap_or(fallback)
                .to_string()
        };
        row.insert(
            "assumed".into(),
            json!({"up": assumed("up", "+Y"), "unit": assumed("units", "m")}),
        );
    }
    row
}

pub(super) fn gltf_axes() -> Map<String, Value> {
    let mut row = axes(Some(("+Y", "m")), None);
    row.insert("front".into(), json!("+Z"));
    row
}

fn word(v: &Value) -> Option<&str> {
    v.as_str().map(str::trim).filter(|w| !w.is_empty())
}

fn axes_gap(row: &Value) -> Option<String> {
    let (up, unit) = (word(&row["up"]), word(&row["unit"]));
    let assumed = (word(&row["assumed"]["up"]), word(&row["assumed"]["unit"]));
    match (up, unit) {
        (None, _) => Some("no up axis".into()),
        (_, None) => Some("no unit".into()),
        (Some(NOT_STATED), Some(NOT_STATED)) => match assumed {
            (Some(_), Some(_)) => None,
            _ => Some(format!("\"{NOT_STATED}\" with no assumed up axis and unit")),
        },
        (Some(NOT_STATED), _) | (_, Some(NOT_STATED)) => Some(format!(
            "one of its up axis and unit \"{NOT_STATED}\" and the other stated"
        )),
        _ => None,
    }
}

pub(super) fn axes_missing(
    rows: &Map<String, Value>,
    files: &BTreeMap<String, String>,
) -> Vec<Value> {
    rows.iter()
        .filter_map(|(name, row)| {
            let gap = axes_gap(row)?;
            let file = files.get(name).unwrap_or(name);
            Some(json!({"check": "asset.receipt", "code": "receipt.axes", "severity": "error", "output": name, "file": file,
                "what": format!("{file}'s receipt row names {gap}: each output names the up axis and unit its file declares, or \"{NOT_STATED}\" with the profile's assumed ones")}))
        })
        .collect()
}

fn listed(doc: &Value) -> &[Value] {
    doc.get("nodes")
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

fn children(node: &Value) -> Vec<usize> {
    node["children"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_u64)
        .map(|c| c as usize)
        .collect()
}

fn origin(m: &Rows) -> [f64; 3] {
    [m[0][3], m[1][3], m[2][3]]
}

fn distance(a: [f64; 3], b: [f64; 3]) -> f64 {
    ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt()
}

fn drawn(doc: &Value, n: usize) -> Vec<usize> {
    let nodes = listed(doc);
    let Some(node) = nodes.get(n) else {
        return Vec::new();
    };
    if node.get("skin").is_some() || node.pointer(&format!("/extensions/{INSTANCING}")).is_some() {
        return Vec::new();
    }
    if node.get("mesh").is_some() {
        return vec![n];
    }
    let holder = format!("{}_mesh", node["name"].as_str().unwrap_or_default());
    children(node)
        .into_iter()
        .filter(|c| {
            nodes
                .get(*c)
                .is_some_and(|k| k["name"] == holder.as_str() && k.get("mesh").is_some())
        })
        .collect()
}

fn bounds(file: &File, worlds: &[Rows], at: &[usize]) -> Option<([f64; 3], [f64; 3])> {
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    for &n in at {
        let Some(mesh) = file.doc["nodes"][n]["mesh"].as_u64() else {
            continue;
        };
        let prims = file.doc["meshes"][mesh as usize]["primitives"].as_array();
        for a in prims
            .into_iter()
            .flatten()
            .filter_map(|p| p["attributes"]["POSITION"].as_u64())
        {
            let Ok(positions) = file.accessor(a as usize) else {
                continue;
            };
            for v in positions.values.as_chunks::<3>().0 {
                let w = trs::point(&worlds[n], [v[0], v[1], v[2]]);
                for k in 0..3 {
                    lo[k] = lo[k].min(w[k]);
                    hi[k] = hi[k].max(w[k]);
                }
            }
        }
    }
    (lo[0] <= hi[0]).then_some((lo, hi))
}

fn pivot_world(
    pivot: &Pivot,
    item: &str,
    r: &Reading,
    worlds: &[Rows],
    n: usize,
) -> Result<Option<[f64; 3]>, String> {
    let measured = || {
        bounds(r.base, worlds, &drawn(&r.base.doc, n))
            .ok_or_else(|| "a skinned or instanced mesh keeps its own origin".to_string())
    };
    match pivot {
        Pivot::Origin => Ok(None),
        Pivot::BaseCenter => {
            let (lo, hi) = measured()?;
            Ok(Some([(lo[0] + hi[0]) / 2.0, lo[1], (lo[2] + hi[2]) / 2.0]))
        }
        Pivot::BoundsCenter => {
            let (lo, hi) = measured()?;
            Ok(Some([0, 1, 2].map(|k| (lo[k] + hi[k]) / 2.0)))
        }
        Pivot::Anchor { item: of, name } if of == item => {
            let at = format!(
                "/items/{}/anchors/{}/pos",
                pointer_escape(item),
                pointer_escape(name)
            );
            let pos = r
                .doc
                .pointer(&at)
                .and_then(three)
                .ok_or_else(|| format!("it has no anchor {name} with a pos"))?;
            Ok(Some(trs::point(&worlds[n], pos)))
        }
        Pivot::Anchor { .. } => Ok(None),
    }
}

fn pivot_local(
    pivot: &Pivot,
    item: &str,
    r: &Reading,
    worlds: &[Rows],
    n: usize,
) -> Result<Option<[f64; 3]>, String> {
    let world = pivot_world(pivot, item, r, worlds, n)?;
    Ok(world.map(|p| trs::point(&inverse(&worlds[n]), p)))
}

fn turned(rot: [f64; 3]) -> [f64; 4] {
    let (cx, sx) = (cos(rad(rot[0])), sin(rad(rot[0])));
    let (cy, sy) = (cos(rad(rot[1])), sin(rad(rot[1])));
    let (cz, sz) = (cos(rad(rot[2])), sin(rad(rot[2])));
    let rows: Rows = [
        [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx, 0.0],
        [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx, 0.0],
        [-sy, cy * sx, cy * cx, 0.0],
    ];
    trs::decompose(&rows).0.r
}

fn turn_between(a: &Rows, b: &Rows) -> f64 {
    let axis = |m: &Rows, c: usize| trs::unit([m[0][c], m[1][c], m[2][c]]);
    let trace: f64 = (0..3)
        .map(|c| {
            let (x, y) = (axis(a, c), axis(b, c));
            x[0] * y[0] + x[1] * y[1] + x[2] * y[2]
        })
        .sum();
    acos(((trace - 1.0) / 2.0).clamp(-1.0, 1.0)).to_degrees()
}

fn node_trs(node: &Value) -> ([f64; 3], [f64; 4], [f64; 3]) {
    let read = |k: &str, d: &[f64]| -> Vec<f64> {
        node.get(k)
            .and_then(Value::as_array)
            .map(|a| a.iter().map(|x| x.as_f64().unwrap_or(0.0)).collect())
            .unwrap_or_else(|| d.to_vec())
    };
    let (t, r, s) = (
        read("translation", &[0.0; 3]),
        read("rotation", &[0.0, 0.0, 0.0, 1.0]),
        read("scale", &[1.0; 3]),
    );
    (
        [t[0], t[1], t[2]],
        [r[0], r[1], r[2], r[3]],
        [s[0], s[1], s[2]],
    )
}

fn positions_of(meshes: &[Value], mesh: usize) -> Vec<u64> {
    meshes
        .get(mesh)
        .and_then(|m| m["primitives"].as_array())
        .into_iter()
        .flatten()
        .filter_map(|p| p["attributes"]["POSITION"].as_u64())
        .collect()
}

fn lod_kin(nodes: &[Value], n: usize) -> Vec<usize> {
    let name = nodes[n]["name"].as_str().unwrap_or_default();
    let Some(stem) = name.strip_suffix("_LOD0") else {
        return Vec::new();
    };
    let parent = |j: usize| nodes.iter().position(|p| children(p).contains(&j));
    let level = format!("{stem}_LOD");
    (0..nodes.len())
        .filter(|&j| j != n && parent(j) == parent(n))
        .filter(|&j| {
            nodes[j]["name"]
                .as_str()
                .and_then(|s| s.strip_prefix(level.as_str()))
                .is_some_and(|k| k.parse::<u32>().is_ok_and(|k| k > 0))
        })
        .collect()
}

fn moved_positions(g: &mut Gltf, accessor: usize, d: [f64; 3]) {
    let Some(view) = g.views.iter_mut().find(|v| v.accessor == accessor) else {
        return;
    };
    let stride = view.stride.max(12);
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    for i in 0..view.count {
        for k in 0..3 {
            let at = i * stride + 4 * k;
            let Some(b) = view.bytes.get_mut(at..at + 4) else {
                continue;
            };
            let v = (f64::from(f32::from_le_bytes([b[0], b[1], b[2], b[3]])) - d[k]) as f32;
            b.copy_from_slice(&v.to_le_bytes());
            lo[k] = lo[k].min(f64::from(v));
            hi[k] = hi[k].max(f64::from(v));
        }
    }
    g.json["accessors"][accessor]["min"] = json!(lo);
    g.json["accessors"][accessor]["max"] = json!(hi);
}

fn shift(g: &mut Gltf, n: usize, d: [f64; 3]) -> Result<(), String> {
    let nodes = listed(&Value::Object(g.json.clone())).to_vec();
    let mut movers = vec![n];
    movers.extend(lod_kin(&nodes, n));
    let holder = format!("{}_mesh", nodes[n]["name"].as_str().unwrap_or_default());
    let (held, others): (Vec<usize>, Vec<usize>) = children(&nodes[n])
        .into_iter()
        .partition(|&c| nodes[c]["name"] == holder.as_str() && nodes[c].get("mesh").is_some());
    let reshaped: Vec<usize> = movers
        .iter()
        .copied()
        .filter(|&m| nodes[m].get("mesh").is_some())
        .chain(held.iter().copied())
        .collect();
    let keyed: BTreeSet<usize> = g
        .json
        .get("animations")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .flat_map(|a| a["channels"].as_array().cloned().unwrap_or_default())
        .filter(|c| {
            c["target"]["path"]
                .as_str()
                .is_some_and(|p| MOVES.contains(&p))
        })
        .filter_map(|c| c["target"]["node"].as_u64().map(|x| x as usize))
        .collect();
    let touched: Vec<usize> = movers.iter().chain(&held).chain(&others).copied().collect();
    if touched.iter().any(|x| keyed.contains(x)) {
        return Err("it or a node under it moves in a clip".into());
    }
    if touched.iter().any(|&x| nodes[x].get("matrix").is_some()) {
        return Err("it or a node under it is written as a matrix".into());
    }
    if reshaped.iter().any(|&x| {
        nodes[x].get("skin").is_some()
            || nodes[x]
                .pointer(&format!("/extensions/{INSTANCING}"))
                .is_some()
    }) {
        return Err("a skinned or instanced mesh keeps its own origin".into());
    }
    let meshes: BTreeSet<usize> = reshaped
        .iter()
        .filter_map(|&x| nodes[x]["mesh"].as_u64().map(|m| m as usize))
        .collect();
    if let Some(j) = (0..nodes.len()).find(|j| {
        !reshaped.contains(j)
            && nodes[*j]["mesh"]
                .as_u64()
                .is_some_and(|m| meshes.contains(&(m as usize)))
    }) {
        return Err(format!(
            "its mesh is shared with node {}",
            nodes[j]["name"].as_str().unwrap_or_default()
        ));
    }
    let all = g
        .json
        .get("meshes")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let accessors: BTreeSet<u64> = meshes.iter().flat_map(|&m| positions_of(&all, m)).collect();
    if (0..all.len()).any(|m| {
        !meshes.contains(&m) && positions_of(&all, m).iter().any(|a| accessors.contains(a))
    }) {
        return Err("its positions are shared with another mesh".into());
    }
    let floats = |a: &u64| {
        let acc = &g.json["accessors"][*a as usize];
        acc["componentType"].as_u64() == Some(FLOAT)
            && acc["type"] == "VEC3"
            && g.views.iter().any(|v| v.accessor == *a as usize)
    };
    if !accessors.iter().all(floats) {
        return Err("its positions aren't plain 32-bit floats".into());
    }
    for a in accessors {
        moved_positions(g, a as usize, d);
    }
    for &m in &movers {
        let (t, r, s) = node_trs(&nodes[m]);
        let k = trs::apply(&trs::rotation(r), [s[0] * d[0], s[1] * d[1], s[2] * d[2]]);
        g.json["nodes"][m]["translation"] = json!([t[0] + k[0], t[1] + k[1], t[2] + k[2]]);
    }
    for &c in &others {
        let (t, _, _) = node_trs(&nodes[c]);
        g.json["nodes"][c]["translation"] = json!([t[0] - d[0], t[1] - d[1], t[2] - d[2]]);
    }
    Ok(())
}

pub(super) fn place(
    a: &mut Applied,
    r: &Reading,
    e: &Engine,
    wrong: &Wrong,
    in_unit: bool,
) -> Placed {
    let was = worlds(&r.base.doc);
    let mut placed = Placed {
        pivoted: BTreeSet::new(),
        sockets: Vec::new(),
    };
    let used = match wrong.bounds_centre {
        true => Pivot::BoundsCenter,
        false => r.placement.pivot.clone(),
    };
    let mut declared: BTreeMap<String, [f64; 3]> = BTreeMap::new();
    let mut moved: BTreeMap<String, [f64; 3]> = BTreeMap::new();
    for (item, &n) in r.node_of {
        let meshless = listed(&r.base.doc)
            .get(n)
            .is_none_or(|x| x.get("mesh").is_none());
        if r.placement.pivot == Pivot::Origin || meshless {
            continue;
        }
        match pivot_local(&r.placement.pivot, item, r, &was, n) {
            Ok(Some(d)) => {
                declared.insert(item.clone(), d);
            }
            Ok(None) => {}
            Err(why) => a.warnings.push(
                json!({"item": item, "what": format!("its pivot stays at its origin: {why}")}),
            ),
        }
        if let Ok(Some(d)) = pivot_local(&used, item, r, &was, n) {
            moved.insert(item.clone(), d);
        }
    }
    for (k, s) in r.placement.sockets.iter().enumerate() {
        let Some(&n) = r.node_of.get(&s.item) else {
            a.warnings.push(json!({"item": s.item, "what": format!("socket {} not written: {} isn't written as a node", s.name, s.item)}));
            continue;
        };
        let name = match e.word("sockets") {
            Some("empty_nodes") => s.name.clone(),
            Some("prefix") => format!("{SOCKET_PREFIX}{}", s.name),
            _ => {
                a.warnings.push(json!({"item": s.item, "what": format!("socket {} not written: the {} profile's sources state no socket form", s.name, e.name)}));
                continue;
            }
        };
        let d = declared.get(&s.item).copied().unwrap_or([0.0; 3]);
        let at = [0, 1, 2].map(|i| d[i] + s.pos[i]);
        let child = push_node(
            &mut a.gltf.json,
            json!({"name": name, "translation": at, "rotation": turned(s.rot)}),
        );
        child_of(&mut a.gltf.json, n, child);
        placed.sockets.push((k, child, d));
    }
    for (item, &n) in r.node_of {
        let (Some(d), true) = (moved.get(item), declared.contains_key(item)) else {
            continue;
        };
        if d.iter().all(|x| x.abs() < 1e-12) {
            placed.pivoted.insert(item.clone());
            continue;
        }
        match shift(&mut a.gltf, n, *d) {
            Ok(()) => {
                placed.pivoted.insert(item.clone());
            }
            Err(why) => a.warnings.push(
                json!({"item": item, "what": format!("its pivot stays at its origin: {why}")}),
            ),
        }
    }
    let unit = unit_of(e);
    let f = per_metre(unit);
    if f != 1.0 && in_unit && !wrong.skips_units {
        let roots = std::mem::take(scene_roots(&mut a.gltf.json));
        let root = push_node(
            &mut a.gltf.json,
            json!({"name": format!("to_{unit}"), "scale": [f, f, f], "children": roots}),
        );
        scene_roots(&mut a.gltf.json).push(json!(root));
    }
    placed
}

pub(super) fn read_back(
    out: &[u8],
    r: &Reading,
    placed: &Placed,
    e: &Engine,
    output: &str,
    file: &str,
) -> Vec<Value> {
    let issue = |code: &str, item: &str, what: String| {
        json!({"check": "asset.roundtrip", "code": code, "severity": "error", "ids": [item], "output": output,
            "profile": e.name, "file": file, "what": what})
    };
    let back = match decoded::open(out) {
        Ok(b) => b,
        Err(why) => {
            return vec![
                json!({"check": "asset.roundtrip", "code": "roundtrip.units", "severity": "error", "ids": [],
                "output": output, "profile": e.name, "file": file, "what": format!("{file} doesn't read back: {why}")}),
            ]
        }
    };
    let (was, now) = (worlds(&r.base.doc), worlds(&back.doc));
    let unit = unit_of(e);
    let f = per_metre(unit);
    let mut found = Vec::new();
    for (item, &n) in r.node_of {
        let Some((lo, hi)) = bounds(r.base, &was, &drawn(&r.base.doc, n)) else {
            continue;
        };
        let height = hi[1] - lo[1];
        let held = bounds(&back, &now, &drawn(&back.doc, n)).map(|(l, h)| h[1] - l[1]);
        if held.is_none_or(|h| (h - height * f).abs() > 1e-5 * (height * f).abs().max(1e-6)) {
            found.push(issue("roundtrip.units", item, format!(
                "{file} holds {item} {} units tall along its up axis, where the {} profile's {unit} want {}: its height is {} m",
                held.map_or("no".into(), |h| shown(h).to_string()), e.name, shown(height * f), shown(height))));
        }
        if !placed.pivoted.contains(item) {
            continue;
        }
        let (Ok(Some(want)), Some(at)) = (
            pivot_world(&r.placement.pivot, item, r, &was, n),
            now.get(n),
        ) else {
            continue;
        };
        let off = distance(origin(at).map(|x| x / f), want);
        if off > 1e-6 {
            found.push(issue(
                "roundtrip.pivot",
                item,
                format!(
                    "{item}'s node origin sits {} m from its declared pivot {} at {:?} m in {file}",
                    shown(off),
                    r.placement.pivot.named(),
                    want.map(shown)
                ),
            ));
        }
    }
    for &(k, node, d) in &placed.sockets {
        let s = &r.placement.sockets[k];
        let Some(&n) = r.node_of.get(&s.item) else {
            continue;
        };
        let want = trs::times(
            &was[n],
            &trs::compose([0, 1, 2].map(|i| d[i] + s.pos[i]), turned(s.rot), [1.0; 3]),
        );
        let Some(got) = now.get(node) else {
            continue;
        };
        let (off, turn) = (
            distance(origin(got).map(|x| x / f), origin(&want)),
            turn_between(got, &want),
        );
        if off > SOCKET_M || turn > SOCKET_DEG {
            found.push(issue(
                "roundtrip.socket",
                &s.item,
                format!(
                    "socket {} sits {} m and {}° from its declared frame on {} in {file}",
                    s.name,
                    shown(off),
                    shown(turn),
                    s.item
                ),
            ));
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_row_missing_its_unit_or_its_assumed_values_names_its_file() {
        let rows: Map<String, Value> = serde_json::from_value(json!({
            "engine": {"up": "+Y", "front": "+Z", "unit": "cm"},
            "plain": {"up": "+Y", "front": "+Z"},
            "mesh": {"up": NOT_STATED, "unit": NOT_STATED, "assumed": {"up": "+Z"}},
            "points": {"up": NOT_STATED, "unit": NOT_STATED, "assumed": {"up": "+Y", "unit": "m"}},
            "half": {"up": NOT_STATED, "unit": "mm"},
        }))
        .expect("rows");
        let files = BTreeMap::from(
            [
                ("plain", "door.glb"),
                ("mesh", "cube.stl"),
                ("half", "cube.3mf"),
            ]
            .map(|(k, v)| (k.to_string(), v.to_string())),
        );
        let mut named: Vec<String> = axes_missing(&rows, &files)
            .iter()
            .map(|i| i["file"].as_str().unwrap_or_default().to_string())
            .collect();
        named.sort();
        assert_eq!(named, ["cube.3mf", "cube.stl", "door.glb"]);
    }

    #[test]
    fn a_format_that_states_nothing_assumes_its_profiles_up_axis_and_unit() {
        let print = Engine {
            name: "print".into(),
            row: json!({"up": "+Z", "units": "mm"}),
        };
        let row = Value::Object(axes(None, Some(&print)));
        assert_eq!(
            row,
            json!({"up": NOT_STATED, "unit": NOT_STATED, "assumed": {"up": "+Z", "unit": "mm"}})
        );
        assert_eq!(axes_gap(&row), None);
        assert_eq!(
            Value::Object(gltf_axes()),
            json!({"up": "+Y", "front": "+Z", "unit": "m"})
        );
    }

    #[test]
    fn a_turn_of_ninety_degrees_about_up_is_a_quarter_turn_about_y() {
        let q = turned([0.0, 90.0, 0.0]);
        let half = std::f64::consts::FRAC_1_SQRT_2;
        assert!(
            (q[1] - half).abs() < 1e-12 && (q[3] - half).abs() < 1e-12,
            "{q:?}"
        );
        let a = trs::compose([0.0; 3], q, [1.0; 3]);
        let b = trs::compose([0.0; 3], turned([0.0, 89.0, 0.0]), [1.0; 3]);
        assert!((turn_between(&a, &b) - 1.0).abs() < 1e-9);
    }
}
