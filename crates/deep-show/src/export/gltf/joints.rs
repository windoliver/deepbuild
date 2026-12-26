use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas_scene3d::cut::inverse;
use deep_canvas_scene3d::gltf::decoded::{self, File};
use deep_canvas_scene3d::memo::Files;
use serde_json::{json, Value};

use super::plan::{
    pointer_escape, typed_of, Channel, ClipAsk, ClipOut, Plan, Typed, IDENTITY_ROWS,
};
use super::trs::{self, Rows};
use crate::hub::Hub;

pub(super) struct Delivered {
    pub node: usize,
    pub path: String,
    pub interpolation: String,
    pub input: Typed,
    pub output: Typed,
}

const POSE_TWINS: [&str; 3] = [
    "bakes_without_constraints",
    "drops_look_limits",
    "bakes_before_limit",
];

fn each<'a>(v: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
    v.get(key).and_then(Value::as_array).into_iter().flatten()
}

fn fields<'a>(v: &'a Value, key: &str) -> impl Iterator<Item = (&'a String, &'a Value)> {
    v.get(key).and_then(Value::as_object).into_iter().flatten()
}

fn animation<'a>(doc: &'a Value, name: &str) -> Option<&'a Value> {
    each(doc, "animations").find(|a| a.get("name").and_then(Value::as_str) == Some(name))
}

fn placed_item(doc: &Value, clip: &str) -> Option<String> {
    let kind = |id: &str| {
        doc.pointer(&format!("/items/{}/kind", pointer_escape(id)))
            .and_then(Value::as_str)
    };
    fields(doc, "placements")
        .map(|(_, p)| p)
        .filter(|p| p.get("clip").and_then(Value::as_str) == Some(clip))
        .flat_map(|p| fields(p, "slots"))
        .flat_map(|(_, v)| match v {
            Value::Array(list) => list.iter().filter_map(Value::as_str).collect(),
            one => one.as_str().into_iter().collect::<Vec<_>>(),
        })
        .find(|id| kind(id) == Some("mesh.asset@1"))
        .map(str::to_string)
}

pub(super) fn node_ids(doc: &Value, ids: &[String]) -> Vec<String> {
    let bones = deep_canvas_scene3d::gltf::skinned::bone_ids(doc);
    let mut out = ids.to_vec();
    let joints = each(doc, "skins").flat_map(|s| each(s, "joints"));
    for j in joints.filter_map(Value::as_u64).map(|j| j as usize) {
        if let (Some(slot), Some(bone)) = (out.get_mut(j), bones.get(j)) {
            slot.clone_from(bone);
        }
    }
    out
}

fn owned_by(c: &Value, item: &str) -> bool {
    c.get("owner")
        .and_then(Value::as_str)
        .is_some_and(|o| o.strip_prefix(item).is_some_and(|b| b.starts_with('#')))
}

fn bone_constraints(doc: &Value, item: &str) -> Vec<String> {
    fields(doc, "constraints")
        .filter(|(_, c)| owned_by(c, item))
        .map(|(id, _)| format!("constraints/{id}"))
        .collect()
}

fn twin_doc(doc: &Value, item: &str, plant: &str) -> Value {
    let mut twin = doc.clone();
    let kind = |c: &Value| {
        c.get("kind")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    if let Some(list) = twin.get_mut("constraints").and_then(Value::as_object_mut) {
        list.retain(|_, c| {
            let dropped = match plant {
                "bakes_without_constraints" => true,
                "bakes_before_limit" => kind(c) == "limit",
                _ => false,
            };
            !(dropped && owned_by(c, item))
        });
        for c in list
            .values_mut()
            .filter(|c| owned_by(c, item) && kind(c) == "look_at")
        {
            if let Some(o) = c.as_object_mut().filter(|_| plant == "drops_look_limits") {
                o.remove("limits");
            }
        }
    }
    twin
}

fn delivered(doc: &Value, plan: &Plan, item: &str, clip: &str) -> Result<Vec<Delivered>, String> {
    let at = |p: String| doc.pointer(&p).and_then(Value::as_str);
    let from = format!("/clips/{}/from_asset", pointer_escape(clip));
    let (Some(asset), Some(wanted)) =
        (at(format!("{from}/asset")), at(format!("{from}/animation")))
    else {
        return Err(format!(
            "document clip {clip} has no from_asset, and only an asset's clip passes through"
        ));
    };
    let sha = at(format!("/assets/{}/sha256", pointer_escape(asset)));
    let own = at(format!("/items/{}/params/sha256", pointer_escape(item)));
    let Some(bytes) = sha
        .filter(|s| Some(*s) == own)
        .and_then(|s| plan.assets.get(s))
    else {
        return Err(format!("document clip {clip} plays another file than {item}'s, and only the item's own clip passes through"));
    };
    let file = decoded::open(bytes).map_err(|e| e.to_string())?;
    let anim =
        animation(&file.doc, wanted).ok_or(format!("{item}'s file has no animation {wanted}"))?;
    let node_of: BTreeMap<usize, usize> = (plan.nodes.iter().enumerate())
        .filter(|(_, n)| n.item == item)
        .filter_map(|(i, n)| Some((n.source?, i)))
        .collect();
    let mut out = Vec::new();
    for ch in each(anim, "channels") {
        let index = |p: &str| ch.pointer(p).and_then(Value::as_u64).map(|n| n as usize);
        let (Some(node), Some(path)) = (
            index("/target/node").and_then(|n| node_of.get(&n).copied()),
            ch.pointer("/target/path").and_then(Value::as_str),
        ) else {
            continue;
        };
        let sampler = index("/sampler").and_then(|s| anim.pointer(&format!("/samplers/{s}")));
        let accessor = |k: &str| sampler.and_then(|s| s.get(k)?.as_u64()).map(|a| a as usize);
        let (Some(input), Some(output)) = (accessor("input"), accessor("output")) else {
            continue;
        };
        out.push(Delivered {
            node,
            path: path.to_string(),
            interpolation: (sampler.and_then(|s| s.get("interpolation")?.as_str()))
                .unwrap_or("LINEAR")
                .to_string(),
            input: typed_of(&file, input, false)?,
            output: typed_of(&file, output, false)?,
        });
    }
    Ok(out)
}

fn parents(plan: &Plan) -> Vec<Option<usize>> {
    let mut parent = vec![None; plan.nodes.len()];
    for (p, n) in plan.nodes.iter().enumerate() {
        for c in &n.children {
            parent[*c] = Some(p);
        }
    }
    parent
}

fn joints_of(plan: &Plan, item: &str) -> Vec<usize> {
    let mut joints: Vec<usize> = (plan.skins.iter().flat_map(|k| &k.joints))
        .copied()
        .filter(|j| plan.nodes[*j].item == item && plan.nodes[*j].source.is_some())
        .collect();
    joints.sort_unstable();
    joints.dedup();
    joints
}

fn turned(a: [f64; 4], b: [f64; 4]) -> bool {
    trs::dot4(a, b).abs() < 1.0 - 1e-12
}

fn moved(a: [f64; 3], b: [f64; 3]) -> bool {
    (0..3).any(|i| (a[i] - b[i]).abs() > 1e-9)
}

impl Hub<'_> {
    fn joint_worlds(
        &self,
        (doc, files): (&Value, &Arc<Files>),
        item: &str,
        sources: &[usize],
        t: i64,
    ) -> Result<Vec<Rows>, Value> {
        let scene = self.scene_with_assets(doc, t, files)?;
        let posed = (scene.posed.iter().find(|p| p.item == item))
            .ok_or_else(|| super::refused(format!("{item} has no evaluated pose at {t} flicks")))?;
        Ok((sources.iter())
            .map(|s| trs::times(&posed.model, &posed.worlds[*s]))
            .collect())
    }

    pub(super) fn joints_clip(
        &self,
        doc: &Value,
        plan: &Plan,
        ask: &ClipAsk,
        clip: &str,
    ) -> Result<ClipOut, Value> {
        let named = |why: String| super::refused(format!("gltf.clips.{}: {why}", ask.name));
        let item = placed_item(doc, clip).ok_or_else(|| {
            named(format!(
                "document clip {clip} is placed on no mesh.asset@1 item"
            ))
        })?;
        let constraints = bone_constraints(doc, &item);
        let delivered = match constraints.is_empty() {
            true => delivered(doc, plan, &item, clip).map_err(named)?,
            false => Vec::new(),
        };
        let mut out = ClipOut {
            ask: ask.clone(),
            times: Vec::new(),
            channels: Vec::new(),
            grid: Vec::new(),
            truth: Vec::new(),
            delivered,
            baked: None,
        };
        if constraints.is_empty() && !self.gltf_planted("resamples_every_clip") {
            return Ok(out);
        }
        let joints = joints_of(plan, &item);
        if joints.is_empty() {
            return Err(named(format!(
                "{item} has no skin, so it has no joints to key"
            )));
        }
        let sources: Vec<usize> = joints
            .iter()
            .filter_map(|j| plan.nodes[*j].source)
            .collect();
        let seconds = |k: u64| k as f64 * ask.den as f64 / ask.num as f64;
        let mut keys = ask.keys(ask.num, ask.den);
        out.grid = keys.iter().map(|k| seconds(*k)).collect();
        if !ask.looping && self.gltf_planted("drops_closing_key") {
            keys.pop();
        }
        out.times = keys.iter().map(|k| seconds(*k)).collect();
        let twin = (POSE_TWINS.into_iter().find(|p| self.gltf_planted(p)))
            .map(|p| twin_doc(doc, &item, p));
        let parent = parents(plan);
        let mut truth = vec![Vec::new(); joints.len()];
        let mut locals = vec![Vec::new(); joints.len()];
        let files = Arc::default();
        for k in &keys {
            let at = i128::from(*k) * i128::from(ask.den) * i128::from(FLICKS_PER_SECOND);
            let t = (super::flicks(ask.from) + (at / i128::from(ask.num)) as i64)
                .min(super::flicks(ask.to) - 1);
            let real = self.joint_worlds((doc, &files), &item, &sources, t)?;
            let written = match &twin {
                Some(d) => self.joint_worlds((d, &files), &item, &sources, t)?,
                None => real.clone(),
            };
            for (j, node) in joints.iter().enumerate() {
                let above = match parent[*node] {
                    Some(p) => match joints.iter().position(|q| *q == p) {
                        Some(q) => written[q],
                        None => plan.nodes[p].world,
                    },
                    None => IDENTITY_ROWS,
                };
                locals[j].push(trs::times(&inverse(&above), &written[j]));
                truth[j].push(real[j]);
            }
        }
        let mut resampled: BTreeMap<usize, [bool; 3]> = BTreeMap::new();
        for d in &out.delivered {
            let paths = resampled.entry(d.node).or_default();
            if let Some(k) = ["translation", "rotation", "scale"]
                .iter()
                .position(|p| *p == d.path)
            {
                paths[k] = true;
            }
        }
        for (j, node) in joints.iter().enumerate() {
            let rest = plan.nodes[*node].trs;
            let keyed: Vec<trs::Trs> = locals[j].iter().map(|l| trs::decompose(l).0).collect();
            let moves = keyed.iter().any(|k| moved(k.t, rest.t));
            let paths = match resampled.get(node) {
                Some(paths) => *paths,
                None if moves || keyed.iter().any(|k| turned(k.r, rest.r)) => [moves, true, false],
                None => continue,
            };
            out.channels.push(Channel {
                node: *node,
                worlds: std::mem::take(&mut locals[j]),
                paths,
            });
        }
        out.truth = joints.into_iter().zip(truth).collect();
        out.baked = (!constraints.is_empty()).then_some(constraints);
        Ok(out)
    }
}

type Tracks = BTreeMap<(usize, String), (Vec<f64>, Vec<f64>)>;

fn tracks(file: &File, clip: &str) -> Tracks {
    let mut out = Tracks::new();
    let Some(anim) = animation(&file.doc, clip) else {
        return out;
    };
    for ch in each(anim, "channels") {
        let (Some(node), Some(path)) = (
            ch.pointer("/target/node").and_then(Value::as_u64),
            ch.pointer("/target/path").and_then(Value::as_str),
        ) else {
            continue;
        };
        let sampler = (ch.get("sampler").and_then(Value::as_u64))
            .and_then(|s| anim.pointer(&format!("/samplers/{s}")));
        let read = |k: &str| {
            (sampler.and_then(|s| s.get(k)?.as_u64()))
                .and_then(|a| file.accessor(a as usize).ok())
                .map(|a| a.values)
                .unwrap_or_default()
        };
        out.insert(
            (node as usize, path.to_string()),
            (read("input"), read("output")),
        );
    }
    out
}

fn keyed_local(node: &Value, i: usize, k: usize, tracks: &Tracks) -> Rows {
    if node.get("matrix").is_some() {
        return trs::node_local(node);
    }
    let read = |path: &str, width: usize, default: &[f64]| -> Vec<f64> {
        let keyed = (tracks.get(&(i, path.to_string())))
            .and_then(|(_, values)| values.get(width * k..width * k + width));
        let own = node.get(path).and_then(Value::as_array).map(|a| {
            a.iter()
                .map(|x| x.as_f64().unwrap_or(0.0))
                .collect::<Vec<f64>>()
        });
        (keyed.map(<[f64]>::to_vec).or(own)).unwrap_or_else(|| default.to_vec())
    };
    let (t, r, s) = (
        read("translation", 3, &[0.0; 3]),
        read("rotation", 4, &[0.0, 0.0, 0.0, 1.0]),
        read("scale", 3, &[1.0; 3]),
    );
    trs::compose(
        [t[0], t[1], t[2]],
        [r[0], r[1], r[2], r[3]],
        [s[0], s[1], s[2]],
    )
}

fn worlds_at(nodes: &[Value], k: usize, tracks: &Tracks) -> Vec<Rows> {
    let mut parent = vec![None; nodes.len()];
    for (p, n) in nodes.iter().enumerate() {
        for c in each(n, "children") {
            if let Some(slot) = c.as_u64().and_then(|c| parent.get_mut(c as usize)) {
                *slot = Some(p);
            }
        }
    }
    let locals: Vec<Rows> = (nodes.iter().enumerate())
        .map(|(i, n)| keyed_local(n, i, k, tracks))
        .collect();
    (0..nodes.len())
        .map(|i| {
            let (mut world, mut at) = (locals[i], parent[i]);
            for _ in 0..nodes.len() {
                let Some(p) = at else { break };
                world = trs::times(&locals[p], &world);
                at = parent[p];
            }
            world
        })
        .collect()
}

fn off(file: &Rows, want: &Rows) -> (f64, f64) {
    let (a, b) = (trs::decompose(file).0, trs::decompose(want).0);
    let degrees = 2.0 * trs::dot4(a.r, b.r).abs().min(1.0).acos().to_degrees();
    let meters = (0..3)
        .map(|i| (a.t[i] - b.t[i]).powi(2))
        .sum::<f64>()
        .sqrt();
    ((degrees * 1e3).round() / 1e3, (meters * 1e6).round() / 1e6)
}

pub(super) fn poses(file: &File, plan: &Plan, issues: &mut Vec<Value>) {
    let nodes = file
        .doc
        .get("nodes")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    for clip in plan.clips.iter().filter(|c| !c.truth.is_empty()) {
        let name = &clip.ask.name;
        let tracks = tracks(file, name);
        let keyed = tracks.values().map(|(t, _)| t.len()).min().unwrap_or(0);
        let mut named = vec![false; clip.truth.len()];
        for k in 0..clip.grid.len().min(keyed) {
            let worlds = worlds_at(nodes, k, &tracks);
            for (j, (node, truth)) in clip.truth.iter().enumerate() {
                let (Some(have), Some(want)) = (worlds.get(*node), truth.get(k)) else {
                    continue;
                };
                let (degrees, meters) = off(have, want);
                if named[j] || (degrees <= 1e-3 && meters <= 1e-5) {
                    continue;
                }
                named[j] = true;
                let n = &plan.nodes[*node];
                let joint = n.name.split_once('#').map_or(n.name.as_str(), |(_, b)| b);
                issues.push(json!({"check": "asset.roundtrip", "code": "roundtrip.pose", "severity": "error",
                    "ids": [n.item], "node": n.name, "joint": joint, "key": k, "frame": k, "clip": name,
                    "degrees": degrees, "meters": meters,
                    "what": format!("joint {} at key {k} of clip {name} re-imports {degrees}° and {meters} m off its evaluated pose", n.name)}));
            }
        }
    }
}

pub(super) fn passed(file: &File, plan: &Plan, issues: &mut Vec<Value>) {
    for clip in plan.clips.iter().filter(|c| !c.delivered.is_empty()) {
        let name = &clip.ask.name;
        let tracks = tracks(file, name);
        for d in &clip.delivered {
            let n = &plan.nodes[d.node];
            let (times, values) = tracks
                .get(&(d.node, d.path.clone()))
                .cloned()
                .unwrap_or_default();
            if times == d.input.values && values == d.output.values {
                continue;
            }
            let code = match times.len() == d.input.rows() {
                true => "roundtrip.delivered",
                false => "roundtrip.keys",
            };
            let what = format!(
                "node {}'s {} in clip {name} holds {} keys unlike its asset's clip, which holds {}",
                n.name,
                d.path,
                times.len(),
                d.input.rows()
            );
            issues.push(json!({"check": "asset.roundtrip", "code": code, "severity": "error", "ids": [n.item],
                "node": n.name, "clip": name, "keys": times.len(), "expected": d.input.rows(), "what": what}));
            break;
        }
    }
}
