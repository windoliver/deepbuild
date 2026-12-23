use std::collections::BTreeMap;

use deep_canvas::ops;
use serde_json::Value;

use super::morph::{self, Delta};
pub(crate) use super::mul;
use super::pointers::{self, Pointed, Target};
use super::{accessor_in, bad, local, primitive, probe, split, topology, Fault};
use crate::geom::{Mesh, V3};

pub type M34 = [[f64; 4]; 3];

pub const IDENTITY: M34 = [
    [1.0, 0.0, 0.0, 0.0],
    [0.0, 1.0, 0.0, 0.0],
    [0.0, 0.0, 1.0, 0.0],
];

pub const MAX_INFLUENCES: usize = 4;
pub const MAX_BONES: usize = 256;
pub const PALETTE_BYTES_PER_BONE: usize = 48;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Trs {
    pub t: [f64; 3],
    pub r: [f64; 4],
    pub s: [f64; 3],
}

const REST_TRS: Trs = Trs {
    t: [0.0; 3],
    r: [0.0, 0.0, 0.0, 1.0],
    s: [1.0; 3],
};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Local {
    Matrix(M34),
    Trs(Trs),
}

#[derive(Debug)]
pub struct Bone {
    pub id: String,
    pub node: usize,
    pub name: Option<String>,
    pub joint: bool,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Path {
    Translation,
    Rotation,
    Scale,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Interpolation {
    Step,
    Linear,
    Cubic,
}

#[derive(Debug)]
pub struct Sampler {
    pub input: Vec<f64>,
    pub output: Vec<f64>,
    pub interpolation: Interpolation,
}

#[derive(Debug)]
pub struct Channel {
    pub node: usize,
    pub path: Path,
    pub sampler: usize,
}

#[derive(Debug)]
pub struct PointerChannel {
    pub target: Pointed,
    pub sampler: usize,
}

#[derive(Debug)]
pub struct WeightChannel {
    pub node: usize,
    pub sampler: usize,
}

#[derive(Debug)]
pub struct Clip {
    pub name: String,
    pub samplers: Vec<Sampler>,
    pub channels: Vec<Channel>,
    pub pointed: Vec<PointerChannel>,
    pub weights: Vec<WeightChannel>,
    pub seconds: f64,
}

impl Clip {
    pub fn span(&self) -> i64 {
        (self.seconds * deep_canvas::grammar::FLICKS_PER_SECOND as f64).round() as i64
    }
}

#[derive(Debug)]
pub struct Skin {
    pub joints: Vec<usize>,
    pub inverse_bind: Vec<M34>,
    pub rigid: bool,
}

#[derive(Debug)]
pub struct SkinnedPrimitive {
    pub index: usize,
    pub mesh: Mesh,
    pub joints: Vec<[u32; 4]>,
    pub weights: Vec<[f64; 4]>,
    pub targets: Vec<Delta>,
}

#[derive(Debug)]
pub struct SkinnedNode {
    pub node: usize,
    pub skin: usize,
    pub primitives: Vec<SkinnedPrimitive>,
    pub names: Vec<String>,
    pub rest_weights: Vec<f64>,
}

#[derive(Debug)]
pub struct JointBox {
    pub skin: usize,
    pub slot: usize,
    pub node: usize,
    pub min: V3,
    pub max: V3,
    pub deltas: Vec<(usize, usize, V3, V3)>,
}

#[derive(Debug)]
pub struct Skeleton {
    pub bones: Vec<Bone>,
    pub parent: Vec<Option<usize>>,
    pub rest: Vec<Local>,
    pub order: Vec<usize>,
    pub skins: Vec<Skin>,
    pub skinned: Vec<SkinnedNode>,
    pub clips: Vec<Clip>,
    pub boxes: Vec<JointBox>,
    pub materials: Vec<Value>,
}

#[derive(Clone, Debug)]
pub struct Play {
    pub clip: usize,
    pub seconds: f64,
    pub weight: f64,
    pub add: bool,
    pub from: Option<std::sync::Arc<Borrowed>>,
    pub mask: Option<std::sync::Arc<Vec<bool>>>,
    pub mirror: Option<std::sync::Arc<Vec<usize>>>,
    pub lap: Option<(usize, [f64; 3])>,
    pub mix: bool,
}

#[derive(Debug)]
pub struct Borrowed {
    pub skeleton: std::sync::Arc<Skeleton>,
    pub nodes: Vec<Option<usize>>,
}

pub struct Refused {
    pub code: &'static str,
    pub path: String,
    pub what: String,
    pub count: Option<usize>,
}

impl From<Fault> for Refused {
    fn from(what: Fault) -> Self {
        Refused {
            code: super::code(&what),
            path: String::new(),
            what,
            count: None,
        }
    }
}

pub fn bone_ids(doc: &Value) -> Vec<String> {
    let nodes = doc
        .get("nodes")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let clean: Vec<String> = nodes
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let name = n.get("name").and_then(Value::as_str).unwrap_or("");
            let s: String = name
                .to_lowercase()
                .chars()
                .map(|c| match c {
                    'a'..='z' | '0'..='9' | '_' | '.' | '-' => c,
                    _ => '_',
                })
                .collect();
            match s.is_empty() {
                true => format!("node_{i}"),
                false => s,
            }
        })
        .collect();
    let mut shared: BTreeMap<&str, usize> = BTreeMap::new();
    for s in &clean {
        *shared.entry(s.as_str()).or_default() += 1;
    }
    clean
        .iter()
        .enumerate()
        .map(|(i, s)| match shared[s.as_str()] {
            1 => s.clone(),
            _ => format!("{s}_{i}"),
        })
        .collect()
}

pub fn external(
    doc: &Value,
    sha: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Vec<Option<Vec<u8>>>, Fault> {
    doc.get("buffers")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|b| match b.get("uri").and_then(Value::as_str) {
            Some(uri) if !uri.starts_with("data:") => read(&format!("{sha}/{uri}"))
                .map(Some)
                .ok_or_else(|| format!("params/sha256: {uri} isn't resolved by hash")),
            _ => Ok(None),
        })
        .collect()
}

pub fn skeleton(
    bytes: &[u8],
    sha: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Skeleton, Refused> {
    let (doc, bin) = split(bytes)?;
    let ext = external(&doc, sha, read)?;
    skeleton_from(&doc, bin, &ext)
}

fn list<'a>(doc: &'a Value, k: &str) -> &'a [Value] {
    doc.get(k)
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice)
}

fn rest_of(n: &Value, i: usize) -> Result<Local, Fault> {
    let m = local(n, i)?;
    if n.get("matrix").is_some_and(Value::is_array) {
        return Ok(Local::Matrix(m));
    }
    let read = |k: &str, d: &[f64]| -> Vec<f64> {
        n.get(k)
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(Value::as_f64).collect::<Vec<_>>())
            .filter(|v| v.len() == d.len())
            .unwrap_or_else(|| d.to_vec())
    };
    let (t, r, s) = (
        read("translation", &REST_TRS.t),
        read("rotation", &REST_TRS.r),
        read("scale", &REST_TRS.s),
    );
    Ok(Local::Trs(Trs {
        t: [t[0], t[1], t[2]],
        r: [r[0], r[1], r[2], r[3]],
        s: [s[0], s[1], s[2]],
    }))
}

fn parents(nodes: &[Value]) -> Vec<Option<usize>> {
    let mut parent = vec![None; nodes.len()];
    for (p, n) in nodes.iter().enumerate() {
        for c in n
            .get("children")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
        {
            if let Some(slot) = parent.get_mut(c as usize) {
                slot.get_or_insert(p);
            }
        }
    }
    parent
}

fn parents_first(nodes: &[Value], parent: &[Option<usize>]) -> Vec<usize> {
    let mut order = Vec::with_capacity(nodes.len());
    let mut seen = vec![false; nodes.len()];
    let mut stack: Vec<usize> = (0..nodes.len())
        .rev()
        .filter(|i| parent[*i].is_none())
        .collect();
    while let Some(i) = stack.pop() {
        if std::mem::replace(&mut seen[i], true) {
            continue;
        }
        order.push(i);
        let children: Vec<usize> = nodes[i]
            .get("children")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
            .map(|c| c as usize)
            .filter(|c| *c < nodes.len() && parent[*c] == Some(i))
            .collect();
        stack.extend(children.into_iter().rev());
    }
    order
}

fn column_major(c: &[f64]) -> M34 {
    [0, 1, 2].map(|r| [c[r], c[4 + r], c[8 + r], c[12 + r]])
}

pub fn skeleton_from(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
) -> Result<Skeleton, Refused> {
    let nodes = list(doc, "nodes");
    let parent = parents(nodes);
    let order = parents_first(nodes, &parent);
    let rest = nodes
        .iter()
        .enumerate()
        .map(|(i, n)| rest_of(n, i))
        .collect::<Result<Vec<_>, _>>()?;
    let mut skins = Vec::new();
    for (k, s) in list(doc, "skins").iter().enumerate() {
        let joints: Vec<usize> = s
            .get("joints")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
            .map(|j| j as usize)
            .filter(|j| *j < nodes.len())
            .collect();
        if joints.len() > MAX_BONES {
            return Err(Refused {
                code: "skin_bones",
                path: format!("/skins/{k}/joints"),
                what: format!(
                    "skin {k} holds {} joints, past the {MAX_BONES} bones a skin may hold",
                    joints.len()
                ),
                count: Some(joints.len()),
            });
        }
        let inverse_bind = match s.get("inverseBindMatrices").and_then(Value::as_u64) {
            Some(a) => accessor_in(doc, bin, ext, a as usize, 16)?
                .iter()
                .map(column_major)
                .collect(),
            None => Vec::new(),
        };
        let inverse_bind = (0..joints.len())
            .map(|j| inverse_bind.get(j).copied().unwrap_or(IDENTITY))
            .collect();
        skins.push(Skin {
            joints,
            inverse_bind,
            rigid: false,
        });
    }
    let mut joint = vec![false; nodes.len()];
    for s in &skins {
        for j in &s.joints {
            joint[*j] = true;
        }
    }
    let ids = bone_ids(doc);
    let bones = nodes
        .iter()
        .enumerate()
        .map(|(i, n)| Bone {
            id: ids[i].clone(),
            node: i,
            name: n.get("name").and_then(Value::as_str).map(str::to_string),
            joint: joint[i],
        })
        .collect();
    morph_layouts(doc)?;
    let mut skinned = Vec::new();
    for (i, n) in nodes.iter().enumerate() {
        let Some(mesh_i) = n.get("mesh").and_then(Value::as_u64) else {
            continue;
        };
        let mesh_v = &doc["meshes"][mesh_i as usize];
        let morphs = morph::count(mesh_v);
        let skin = match n.get("skin").and_then(Value::as_u64) {
            Some(skin) if (skin as usize) < skins.len() => skin as usize,
            Some(_) => continue,
            None if morphs == 0 => continue,
            None => {
                skins.push(Skin {
                    joints: vec![i],
                    inverse_bind: vec![IDENTITY],
                    rigid: true,
                });
                skins.len() - 1
            }
        };
        let held = &skins[skin];
        let mut primitives = Vec::new();
        for (p, prim) in list(mesh_v, "primitives").iter().enumerate() {
            if topology::left_out(prim)?.is_some() {
                continue;
            }
            let mesh = primitive(doc, bin, ext, prim)?;
            let count = mesh.positions.len();
            let (joints, weights) = match held.rigid {
                true => (vec![[0; 4]; count], vec![[1.0, 0.0, 0.0, 0.0]; count]),
                false => influences(doc, bin, ext, prim, count, held.joints.len()).map_err(
                    |(count, what)| Refused {
                        code: if count > 0 {
                            "skin_influences"
                        } else {
                            "out_of_range"
                        },
                        path: format!("/meshes/{mesh_i}/primitives/{p}"),
                        what,
                        count: (count > 0).then_some(count),
                    },
                )?,
            };
            primitives.push(SkinnedPrimitive {
                index: p,
                mesh,
                joints,
                weights,
                targets: match prim.get("targets").is_none()
                    && probe::planted("untargeted_primitive_morphed")
                {
                    true => lent_targets(doc, bin, ext, mesh_v)?,
                    false => morph::deltas(doc, bin, ext, prim)?,
                },
            });
        }
        skinned.push(SkinnedNode {
            node: i,
            skin,
            primitives,
            names: morph::names(mesh_v, morphs),
            rest_weights: morph::rest_weights(n, mesh_v, morphs),
        });
    }
    let clips = list(doc, "animations")
        .iter()
        .enumerate()
        .map(|(a, anim)| clip(doc, bin, ext, a, anim))
        .collect::<Result<Vec<_>, _>>()?;
    let boxes = joint_boxes(&skins, &skinned);
    Ok(Skeleton {
        bones,
        parent,
        rest,
        order,
        skins,
        skinned,
        clips,
        boxes,
        materials: list(doc, "materials").to_vec(),
    })
}

fn lent_targets(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    mesh: &Value,
) -> Result<Vec<Delta>, Fault> {
    match list(mesh, "primitives")
        .iter()
        .find(|p| p.get("targets").is_some())
    {
        Some(p) => morph::deltas(doc, bin, ext, p),
        None => Ok(Vec::new()),
    }
}

fn morph_layouts(doc: &Value) -> Result<(), Refused> {
    for (m, mesh) in list(doc, "meshes").iter().enumerate() {
        let named = match mesh.get("name").and_then(Value::as_str) {
            Some(n) => format!("mesh {m} ({n})"),
            None => format!("mesh {m}"),
        };
        let mut first: Option<(usize, usize)> = None;
        for (p, prim) in list(mesh, "primitives").iter().enumerate() {
            let Some(targets) = prim.get("targets").and_then(Value::as_array) else {
                continue;
            };
            match first {
                None => first = Some((p, targets.len())),
                Some(_) if probe::planted("unequal_targets_admitted") => {}
                Some((q, n)) if n != targets.len() => {
                    return Err(Refused {
                        code: "MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT",
                        path: format!("/meshes/{m}/primitives/{p}/targets"),
                        what: format!("{named}: primitive {p} has {} targets where primitive {q} has {n}, and every primitive with targets must have as many", targets.len()),
                        count: None,
                    })
                }
                Some(_) => {}
            }
            let base = prim.get("attributes");
            for (k, t) in targets.iter().enumerate() {
                for (a, _) in t.as_object().into_iter().flatten() {
                    if base.and_then(|b| b.get(a)).is_none() {
                        return Err(Refused {
                            code: "MESH_PRIMITIVE_MORPH_TARGET_NO_BASE_ACCESSOR",
                            path: format!("/meshes/{m}/primitives/{p}/targets/{k}/{a}"),
                            what: format!("{named}: target {k} of primitive {p} moves {a}, which the primitive doesn't have"),
                            count: None,
                        });
                    }
                }
            }
        }
    }
    Ok(())
}

type Influences = (Vec<[u32; 4]>, Vec<[f64; 4]>);

pub fn merged(slots: &[(u32, f64)]) -> Vec<(u32, f64)> {
    let mut out: Vec<(u32, f64)> = Vec::with_capacity(slots.len());
    for &(joint, weight) in slots.iter().filter(|(_, w)| *w != 0.0) {
        match out.iter_mut().find(|(held, _)| *held == joint) {
            Some((_, sum)) => *sum += weight,
            None => out.push((joint, weight)),
        }
    }
    out
}

fn influences(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    prim: &Value,
    count: usize,
    joints: usize,
) -> Result<Influences, (usize, String)> {
    let mut sets = Vec::new();
    for k in 0.. {
        let (Some(j), Some(w)) = (
            prim.pointer(&format!("/attributes/JOINTS_{k}"))
                .and_then(Value::as_u64),
            prim.pointer(&format!("/attributes/WEIGHTS_{k}"))
                .and_then(Value::as_u64),
        ) else {
            break;
        };
        let read =
            |a: u64| accessor_in(doc, bin, ext, a as usize, 4).map_err(|f| (0, f.to_string()));
        sets.push((read(j)?, read(w)?));
    }
    let mut out_j = Vec::with_capacity(count);
    let mut out_w = Vec::with_capacity(count);
    for v in 0..count {
        let mut held: Vec<(u32, f64)> = Vec::new();
        for (js, ws) in &sets {
            let (Some(j), Some(w)) = (js.get(v), ws.get(v)) else {
                return Err((
                    0,
                    format!("joints or weights that don't match its {count} positions"),
                ));
            };
            for c in 0..4 {
                if w[c] != 0.0 {
                    held.push((j[c] as u32, w[c]));
                }
            }
        }
        if held.len() > MAX_INFLUENCES {
            held = merged(&held);
        }
        if held.len() > MAX_INFLUENCES {
            return Err((
                held.len(),
                format!(
                    "vertex {v} has {} nonzero influences, past the {MAX_INFLUENCES} a skinned vertex may carry",
                    held.len()
                ),
            ));
        }
        held.truncate(MAX_INFLUENCES);
        if let Some((j, _)) = held.iter().find(|(j, _)| *j as usize >= joints) {
            return Err((
                0,
                format!("vertex {v} names joint {j} of a skin of {joints} joints"),
            ));
        }
        let sum: f64 = held.iter().map(|(_, w)| w).sum();
        let mut js = [0u32; 4];
        let mut wsum = [0.0; 4];
        match sum > 0.0 {
            true => {
                for (k, (j, w)) in held.iter().enumerate() {
                    js[k] = *j;
                    wsum[k] = w / sum;
                }
            }
            false => wsum[0] = 1.0,
        }
        out_j.push(js);
        out_w.push(wsum);
    }
    Ok((out_j, out_w))
}

fn clip(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    a: usize,
    anim: &Value,
) -> Result<Clip, Fault> {
    let name = anim
        .get("name")
        .and_then(Value::as_str)
        .map_or_else(|| a.to_string(), str::to_string);
    let mut samplers = Vec::new();
    for s in list(anim, "samplers") {
        let rows = |k: &str| -> Result<Vec<f64>, Fault> {
            let Some(i) = s.get(k).and_then(Value::as_u64) else {
                return Ok(Vec::new());
            };
            let width = match doc
                .pointer(&format!("/accessors/{i}/type"))
                .and_then(Value::as_str)
            {
                Some("VEC3") => 3,
                Some("VEC4") => 4,
                _ => 1,
            };
            Ok(accessor_in(doc, bin, ext, i as usize, width)?
                .iter()
                .flatten()
                .copied()
                .collect())
        };
        let interpolation = match s.get("interpolation").and_then(Value::as_str) {
            Some("STEP") => Interpolation::Step,
            Some("CUBICSPLINE") => Interpolation::Cubic,
            _ => Interpolation::Linear,
        };
        samplers.push(Sampler {
            input: rows("input")?,
            output: rows("output")?,
            interpolation,
        });
    }
    let mut channels = Vec::new();
    let mut pointed = Vec::new();
    let mut weights = Vec::new();
    for c in list(anim, "channels") {
        let keyed = c.pointer("/target/node").and_then(Value::as_u64);
        let sampler = c.get("sampler").and_then(Value::as_u64);
        if let (Some("weights"), Some(node), Some(sampler)) = (
            c.pointer("/target/path").and_then(Value::as_str),
            keyed,
            sampler.filter(|s| (*s as usize) < samplers.len()),
        ) {
            weights.push(WeightChannel {
                node: node as usize,
                sampler: sampler as usize,
            });
            continue;
        }
        let pointer = c.pointer("/target/extensions/KHR_animation_pointer/pointer");
        let target = match (c.pointer("/target/path").and_then(Value::as_str), pointer) {
            (Some("pointer"), Some(p)) => match p.as_str().and_then(pointers::target) {
                Some(t) => t,
                None => continue,
            },
            (Some(path), _) => {
                let path = match path {
                    "translation" => Path::Translation,
                    "rotation" => Path::Rotation,
                    "scale" => Path::Scale,
                    _ => continue,
                };
                match c.pointer("/target/node").and_then(Value::as_u64) {
                    Some(node) => Target::Node(node as usize, path),
                    None => continue,
                }
            }
            (None, _) => continue,
        };
        let Some(sampler) = c.get("sampler").and_then(Value::as_u64) else {
            continue;
        };
        if samplers.get(sampler as usize).is_none() {
            return Err(bad(&format!(
                "animation {a}'s channel names a missing sampler"
            )));
        }
        let sampler = sampler as usize;
        match target {
            Target::Node(node, path) => channels.push(Channel {
                node,
                path,
                sampler,
            }),
            Target::Other(target) => pointed.push(PointerChannel { target, sampler }),
        }
    }
    let seconds = (channels.iter().map(|c| c.sampler))
        .chain(pointed.iter().map(|c| c.sampler))
        .chain(weights.iter().map(|c| c.sampler))
        .filter_map(|s| samplers[s].input.last().copied())
        .fold(0.0, f64::max);
    Ok(Clip {
        name,
        samplers,
        channels,
        pointed,
        weights,
        seconds,
    })
}

type Extent = (V3, V3);

fn widened(b: &mut Extent, p: &V3) {
    for (a, x) in p.iter().enumerate() {
        b.0[a] = b.0[a].min(*x);
        b.1[a] = b.1[a].max(*x);
    }
}

const EMPTY: Extent = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);

type Held = (Extent, BTreeMap<(usize, usize), Extent>);

fn joint_boxes(skins: &[Skin], skinned: &[SkinnedNode]) -> Vec<JointBox> {
    let mut boxes: BTreeMap<(usize, usize), Held> = BTreeMap::new();
    for (n, node) in skinned.iter().enumerate() {
        for prim in &node.primitives {
            for (v, p) in prim.mesh.positions.iter().enumerate() {
                for k in 0..4 {
                    if prim.weights[v][k] == 0.0 {
                        continue;
                    }
                    let (b, deltas) = boxes
                        .entry((node.skin, prim.joints[v][k] as usize))
                        .or_insert((EMPTY, BTreeMap::new()));
                    widened(b, p);
                    for (i, d) in prim.targets.iter().enumerate() {
                        let moved = d.positions.get(v).copied().unwrap_or([0.0; 3]);
                        widened(deltas.entry((n, i)).or_insert(EMPTY), &moved);
                    }
                }
            }
        }
    }
    boxes
        .into_iter()
        .map(|((skin, slot), ((min, max), deltas))| JointBox {
            skin,
            slot,
            node: skins[skin].joints[slot],
            min,
            max,
            deltas: (deltas.into_iter())
                .map(|((n, i), (lo, hi))| (n, i, lo, hi))
                .collect(),
        })
        .collect()
}

fn find_key(input: &[f64], t: f64) -> usize {
    match input.partition_point(|k| *k <= t) {
        0 => 0,
        n => n - 1,
    }
}

fn normalized(q: [f64; 4]) -> [f64; 4] {
    let len = ops::sqrt(q.iter().map(|x| x * x).sum());
    match len > 0.0 {
        true => q.map(|x| x / len),
        false => [0.0, 0.0, 0.0, 1.0],
    }
}

pub fn slerp(a: [f64; 4], b: [f64; 4], s: f64) -> [f64; 4] {
    let dot: f64 = (0..4).map(|k| a[k] * b[k]).sum();
    let b = match dot < 0.0 {
        true => b.map(|x| -x),
        false => b,
    };
    if dot.abs() > 1.0 - 1e-12 {
        return [0, 1, 2, 3].map(|k| a[k] + (b[k] - a[k]) * s);
    }
    let theta = ops::acos(dot.abs());
    let sin = ops::sin(theta);
    let (wa, wb) = (ops::sin((1.0 - s) * theta) / sin, ops::sin(s * theta) / sin);
    [0, 1, 2, 3].map(|k| a[k] * wa + b[k] * wb)
}

impl Sampler {
    fn width(&self) -> usize {
        let keys = self.input.len().max(1);
        let per = match self.interpolation {
            Interpolation::Cubic => 3,
            _ => 1,
        };
        self.output.len() / (keys * per)
    }

    fn value(&self, k: usize, w: usize) -> &[f64] {
        let at = match self.interpolation {
            Interpolation::Cubic => (3 * k + 1) * w,
            _ => k * w,
        };
        self.output.get(at..at + w).unwrap_or(&[])
    }

    pub fn sample(&self, t: f64, rotation: bool) -> Option<Vec<f64>> {
        let w = self.width();
        let n = self.input.len();
        if n == 0 || w == 0 || self.value(n - 1, w).len() != w {
            return None;
        }
        if t <= self.input[0] {
            return Some(self.value(0, w).to_vec());
        }
        if t >= self.input[n - 1] {
            return Some(self.value(n - 1, w).to_vec());
        }
        let k = find_key(&self.input, t);
        let (t0, t1) = (self.input[k], self.input[k + 1]);
        let dt = t1 - t0;
        if dt <= 0.0 {
            return Some(self.value(k + 1, w).to_vec());
        }
        let s = (t - t0) / dt;
        let (v0, v1) = (self.value(k, w), self.value(k + 1, w));
        Some(match self.interpolation {
            Interpolation::Step => v0.to_vec(),
            Interpolation::Linear if rotation && w == 4 => slerp(
                [v0[0], v0[1], v0[2], v0[3]],
                [v1[0], v1[1], v1[2], v1[3]],
                s,
            )
            .to_vec(),
            Interpolation::Linear => (0..w).map(|c| v0[c] + (v1[c] - v0[c]) * s).collect(),
            Interpolation::Cubic => {
                let out_tangent = &self.output[(3 * k + 2) * w..(3 * k + 3) * w];
                let in_tangent = &self.output[(3 * (k + 1)) * w..(3 * (k + 1) + 1) * w];
                let (s2, s3) = (s * s, s * s * s);
                let h00 = 2.0 * s3 - 3.0 * s2 + 1.0;
                let h10 = s3 - 2.0 * s2 + s;
                let h01 = -2.0 * s3 + 3.0 * s2;
                let h11 = s3 - s2;
                let v: Vec<f64> = (0..w)
                    .map(|c| {
                        h00 * v0[c]
                            + h10 * dt * out_tangent[c]
                            + h01 * v1[c]
                            + h11 * dt * in_tangent[c]
                    })
                    .collect();
                match rotation && w == 4 {
                    true => normalized([v[0], v[1], v[2], v[3]]).to_vec(),
                    false => v,
                }
            }
        })
    }

    pub fn first(&self) -> Option<Vec<f64>> {
        let w = self.width();
        (w > 0 && self.value(0, w).len() == w).then(|| self.value(0, w).to_vec())
    }
}

fn reflected(path: Path, v: Vec<f64>) -> Vec<f64> {
    match (path, probe::planted("mirror_without_reflected_rotations")) {
        (Path::Translation, _) if v.len() == 3 => vec![-v[0], v[1], v[2]],
        (Path::Rotation, false) if v.len() == 4 => vec![v[0], -v[1], -v[2], v[3]],
        _ => v,
    }
}

pub fn quat_mul(a: [f64; 4], b: [f64; 4]) -> [f64; 4] {
    let [ax, ay, az, aw] = a;
    let [bx, by, bz, bw] = b;
    [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ]
}

fn conjugate(q: [f64; 4]) -> [f64; 4] {
    [-q[0], -q[1], -q[2], q[3]]
}

pub fn trs_matrix(l: &Trs) -> M34 {
    super::trs(&l.t, &l.r, &l.s)
}

impl Skeleton {
    pub fn target(&self, node: usize) -> usize {
        match probe::planted("channels_by_position") {
            true => self
                .skins
                .first()
                .and_then(|s| s.joints.get(node).copied())
                .unwrap_or(node),
            false => node,
        }
    }

    pub fn clip_named(&self, name: &str) -> Option<usize> {
        self.clips.iter().position(|c| c.name == name)
    }

    pub fn locals(&self, plays: &[Play]) -> Vec<Local> {
        self.played(self.rest.clone(), plays)
    }

    pub fn played(&self, mut locals: Vec<Local>, plays: &[Play]) -> Vec<Local> {
        let mixes = plays.iter().filter(|p| p.mix).count() > 1;
        let mut mixed = false;
        for play in plays {
            if mixes && play.mix {
                if !mixed {
                    self.mixed(&mut locals, plays);
                    mixed = true;
                }
                continue;
            }
            if probe::planted("unkeyed_joints_identity") {
                let (clips, nodes) = match &play.from {
                    Some(b) => (&b.skeleton.clips, Some(&b.nodes)),
                    None => (&self.clips, None),
                };
                let target = |n: usize| match nodes {
                    Some(map) => map.get(n).copied().flatten(),
                    None => Some(self.target(n)),
                };
                let channels = clips.get(play.clip).map_or(&[][..], |c| &c.channels[..]);
                let keyed: Vec<usize> = channels.iter().filter_map(|c| target(c.node)).collect();
                for (n, bone) in self.bones.iter().enumerate() {
                    if bone.joint && !keyed.contains(&n) {
                        locals[n] = Local::Trs(REST_TRS);
                    }
                }
            }
            let w = play.weight;
            for (node, path, v, first) in self.sampled(play) {
                let Some(Local::Trs(trs)) = locals.get_mut(node) else {
                    continue;
                };
                match (path, play.add) {
                    (Path::Translation, false) => {
                        trs.t = [0, 1, 2].map(|k| trs.t[k] + (v[k] - trs.t[k]) * w)
                    }
                    (Path::Translation, true) => {
                        trs.t = [0, 1, 2].map(|k| trs.t[k] + (v[k] - first[k]) * w)
                    }
                    (Path::Scale, false) => {
                        trs.s = [0, 1, 2].map(|k| trs.s[k] + (v[k] - trs.s[k]) * w)
                    }
                    (Path::Scale, true) => {
                        trs.s = [0, 1, 2].map(|k| {
                            let ratio = match first[k] {
                                f if f != 0.0 => v[k] / f,
                                _ => 1.0,
                            };
                            trs.s[k] * (1.0 + (ratio - 1.0) * w)
                        })
                    }
                    (Path::Rotation, false) => {
                        let q = [v[0], v[1], v[2], v[3]];
                        trs.r = match w >= 1.0 {
                            true => q,
                            false => slerp(normalized(trs.r), normalized(q), w),
                        };
                    }
                    (Path::Rotation, true) => {
                        let q = normalized([v[0], v[1], v[2], v[3]]);
                        let q0 = normalized([first[0], first[1], first[2], first[3]]);
                        let delta = slerp([0.0, 0.0, 0.0, 1.0], quat_mul(q, conjugate(q0)), w);
                        trs.r = normalized(quat_mul(delta, normalized(trs.r)));
                    }
                }
            }
        }
        locals
    }

    fn sampled(&self, play: &Play) -> Vec<(usize, Path, Vec<f64>, Vec<f64>)> {
        let (clips, nodes) = match &play.from {
            Some(b) => (&b.skeleton.clips, Some(&b.nodes)),
            None => (&self.clips, None),
        };
        let Some(clip) = clips.get(play.clip) else {
            return Vec::new();
        };
        let target = |n: usize| match nodes {
            Some(map) => map.get(n).copied().flatten(),
            None => Some(self.target(n)),
        };
        let mut out = Vec::with_capacity(clip.channels.len());
        for c in &clip.channels {
            let Some(node) = target(c.node) else {
                continue;
            };
            let node = play.mirror.as_ref().map_or(node, |m| m[node]);
            let masked = play.mask.as_ref().is_some_and(|m| !m[node]);
            if masked && !(play.add && probe::planted("add_ignores_only")) {
                continue;
            }
            let sampler = &clip.samplers[c.sampler];
            let rotation = c.path == Path::Rotation;
            let Some(v) = sampler.sample(play.seconds, rotation) else {
                continue;
            };
            let first = sampler.first().unwrap_or_else(|| v.clone());
            let (mut v, first) = match play.mirror.is_some() {
                true => (reflected(c.path, v), reflected(c.path, first)),
                false => (v, first),
            };
            if let Some((_, lap)) = play
                .lap
                .filter(|(r, _)| *r == node && c.path == Path::Translation)
            {
                v.iter_mut().zip(lap).for_each(|(x, d)| *x += d);
            }
            out.push((node, c.path, v, first));
        }
        out
    }

    fn mixed(&self, locals: &mut [Local], plays: &[Play]) {
        let n = locals.len();
        let (mut t, mut s) = (vec![[0.0; 3]; n], vec![[0.0; 3]; n]);
        let (mut r, mut wr) = (vec![[0.0; 4]; n], vec![0.0; n]);
        for play in plays.iter().filter(|p| p.mix) {
            let w = play.weight;
            for (node, path, v, _) in self.sampled(play) {
                let Some(Local::Trs(base)) = locals.get(node) else {
                    continue;
                };
                match path {
                    Path::Translation => (0..3).for_each(|k| t[node][k] += (v[k] - base.t[k]) * w),
                    Path::Scale => (0..3).for_each(|k| s[node][k] += (v[k] - base.s[k]) * w),
                    Path::Rotation => {
                        let q = normalized([v[0], v[1], v[2], v[3]]);
                        let b = normalized(base.r);
                        let sign = match (0..4).map(|k| q[k] * b[k]).sum::<f64>() < 0.0 {
                            true => -1.0,
                            false => 1.0,
                        };
                        (0..4).for_each(|k| r[node][k] += sign * q[k] * w);
                        wr[node] += w;
                    }
                }
            }
        }
        for (node, local) in locals.iter_mut().enumerate() {
            let Local::Trs(trs) = local else {
                continue;
            };
            trs.t = [0, 1, 2].map(|k| trs.t[k] + t[node][k]);
            trs.s = [0, 1, 2].map(|k| trs.s[k] + s[node][k]);
            if wr[node] > 0.0 {
                let (b, rest) = (normalized(trs.r), (1.0 - wr[node]).max(0.0));
                trs.r = normalized([0, 1, 2, 3].map(|k| b[k] * rest + r[node][k]));
            }
        }
    }

    pub fn pointed(&self, plays: &[Play]) -> Vec<(Pointed, Vec<f64>)> {
        let mut out: Vec<(Pointed, Vec<f64>)> = Vec::new();
        for play in plays {
            let Some(clip) = self.clips.get(play.clip) else {
                continue;
            };
            for c in &clip.pointed {
                let sampler = &clip.samplers[c.sampler];
                let Some(v) = sampler.sample(play.seconds, false) else {
                    continue;
                };
                let first = sampler.first().unwrap_or_else(|| v.clone());
                let held = out.iter().position(|(t, _)| *t == c.target);
                let base = match (held, &c.target) {
                    (Some(i), _) => Some(out[i].1.clone()),
                    (None, Pointed::Material(m, rest)) => (self.materials.get(*m))
                        .and_then(|f| f.pointer(&format!("/{rest}")))
                        .and_then(pointers::numbers),
                    (None, Pointed::Light(_)) => None,
                };
                let base = base
                    .filter(|b| b.len() == v.len())
                    .unwrap_or_else(|| v.clone());
                let w = play.weight;
                let mixed: Vec<f64> = (0..v.len())
                    .map(|k| match play.add {
                        true => base[k] + (v[k] - first.get(k).copied().unwrap_or(v[k])) * w,
                        false if w >= 1.0 => v[k],
                        false => base[k] + (v[k] - base[k]) * w,
                    })
                    .collect();
                match held {
                    Some(i) => out[i].1 = mixed,
                    None => out.push((c.target.clone(), mixed)),
                }
            }
        }
        out
    }

    pub fn worlds(&self, plays: &[Play]) -> Vec<M34> {
        self.worlds_of(&self.locals(plays))
    }

    pub fn worlds_of(&self, locals: &[Local]) -> Vec<M34> {
        let mut worlds = vec![IDENTITY; self.rest.len()];
        for &n in &self.order {
            let own = match &locals[n] {
                Local::Matrix(m) => *m,
                Local::Trs(l) => trs_matrix(l),
            };
            worlds[n] = match self.parent[n] {
                Some(p) => mul(&worlds[p], &own),
                None => own,
            };
        }
        worlds
    }

    pub fn palette(&self, skin: usize, worlds: &[M34]) -> Vec<M34> {
        let s = &self.skins[skin];
        s.joints
            .iter()
            .zip(&s.inverse_bind)
            .map(|(j, ibm)| mul(&worlds[*j], ibm))
            .collect()
    }

    pub fn bounds(
        &self,
        (worlds, weights): (&[M34], &[Vec<f64>]),
        model: &M34,
        (skin, reach): (Option<usize>, f64),
    ) -> Option<[V3; 2]> {
        let mut out: Option<[V3; 2]> = None;
        for b in self
            .boxes
            .iter()
            .filter(|b| skin.is_none_or(|s| s == b.skin))
        {
            let joint = mul(&worlds[b.node], &self.skins[b.skin].inverse_bind[b.slot]);
            let m = mul(model, &joint);
            let (mut min, mut max) = (b.min, b.max);
            if !probe::planted("morph_bounds_bind_pose") {
                for (n, i, lo, hi) in &b.deltas {
                    let w = weights.get(*n).and_then(|w| w.get(*i)).copied();
                    let w = w.unwrap_or(0.0);
                    for a in 0..3 {
                        let (x, y) = (w * lo[a], w * hi[a]);
                        min[a] += x.min(y);
                        max[a] += x.max(y);
                    }
                }
            }
            for a in 0..3 {
                min[a] -= reach;
                max[a] += reach;
            }
            let [lo, hi] = transformed_box(&m, min, max);
            let o = out.get_or_insert([lo, hi]);
            for a in 0..3 {
                o[0][a] = o[0][a].min(lo[a]);
                o[1][a] = o[1][a].max(hi[a]);
            }
        }
        out
    }

    pub fn bone(&self, id: &str) -> Option<usize> {
        self.bones.iter().position(|b| b.id == id)
    }

    pub fn root_joint(&self, skin: usize) -> Option<usize> {
        let joints = &self.skins.get(skin)?.joints;
        joints.iter().copied().find(|j| {
            let mut at = self.parent[*j];
            while let Some(p) = at {
                if joints.contains(&p) {
                    return false;
                }
                at = self.parent[p];
            }
            true
        })
    }
}

pub fn transformed_box(m: &M34, lo: V3, hi: V3) -> [V3; 2] {
    let mut out = [[0.0; 3]; 2];
    for r in 0..3 {
        let (mut a, mut b) = (m[r][3], m[r][3]);
        for c in 0..3 {
            let (x, y) = (m[r][c] * lo[c], m[r][c] * hi[c]);
            a += x.min(y);
            b += x.max(y);
        }
        out[0][r] = a;
        out[1][r] = b;
    }
    out
}

pub fn blended(palette: &[M34], joints: &[u32; 4], weights: &[f64; 4]) -> M34 {
    let mut m = [[0.0; 4]; 3];
    for k in 0..4 {
        let w = weights[k];
        if w == 0.0 {
            continue;
        }
        let Some(j) = palette.get(joints[k] as usize) else {
            continue;
        };
        for r in 0..3 {
            for c in 0..4 {
                m[r][c] += w * j[r][c];
            }
        }
    }
    m
}

fn cofactor(m: &M34) -> [[f64; 3]; 3] {
    let a = |r: usize, c: usize| m[r][c];
    [
        [
            a(1, 1) * a(2, 2) - a(1, 2) * a(2, 1),
            a(1, 2) * a(2, 0) - a(1, 0) * a(2, 2),
            a(1, 0) * a(2, 1) - a(1, 1) * a(2, 0),
        ],
        [
            a(0, 2) * a(2, 1) - a(0, 1) * a(2, 2),
            a(0, 0) * a(2, 2) - a(0, 2) * a(2, 0),
            a(0, 1) * a(2, 0) - a(0, 0) * a(2, 1),
        ],
        [
            a(0, 1) * a(1, 2) - a(0, 2) * a(1, 1),
            a(0, 2) * a(1, 0) - a(0, 0) * a(1, 2),
            a(0, 0) * a(1, 1) - a(0, 1) * a(1, 0),
        ],
    ]
}

fn unit3(v: V3) -> V3 {
    let len = ops::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    match len > 0.0 {
        true => v.map(|x| x / len),
        false => v,
    }
}

pub struct SkinnedVertices {
    pub positions: Vec<V3>,
    pub normals: Vec<V3>,
    pub tangents: Option<Vec<[f64; 4]>>,
}

pub fn skin_vertex(m: &M34, p: V3, n: V3, t: Option<[f64; 4]>) -> (V3, V3, Option<[f64; 4]>) {
    let pos = [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3]);
    let cof = cofactor(m);
    let det = m[0][0] * cof[0][0] + m[0][1] * cof[0][1] + m[0][2] * cof[0][2];
    let sign = if det < 0.0 { -1.0 } else { 1.0 };
    let normal =
        unit3([0, 1, 2].map(|r| sign * (cof[r][0] * n[0] + cof[r][1] * n[1] + cof[r][2] * n[2])));
    let tangent = t.map(|t| {
        let x = [0, 1, 2].map(|r| m[r][0] * t[0] + m[r][1] * t[1] + m[r][2] * t[2]);
        let along = x[0] * normal[0] + x[1] * normal[1] + x[2] * normal[2];
        let x = unit3([0, 1, 2].map(|k| x[k] - normal[k] * along));
        [x[0], x[1], x[2], t[3]]
    });
    (pos, normal, tangent)
}

pub fn skin_primitive(
    prim: &SkinnedPrimitive,
    (palette, weights): (&[M34], &[f64]),
    model: &M34,
) -> SkinnedVertices {
    let n = prim.mesh.positions.len();
    let base = (&prim.mesh.positions[..], &prim.mesh.normals[..]);
    let moved = (!prim.targets.is_empty() && weights.iter().any(|w| *w != 0.0)).then(|| {
        morph::morphed(
            (base.0, base.1, &prim.mesh.tangents),
            &prim.targets,
            weights,
        )
    });
    let (positions, normals, tangents) = match &moved {
        Some((p, nn, t)) => (&p[..], &nn[..], &t[..]),
        None => (base.0, base.1, &prim.mesh.tangents[..]),
    };
    let tangents = (tangents.len() == n).then_some(tangents);
    let mut out = SkinnedVertices {
        positions: Vec::with_capacity(n),
        normals: Vec::with_capacity(n),
        tangents: tangents.map(|_| Vec::with_capacity(n)),
    };
    for v in 0..n {
        let m = mul(model, &blended(palette, &prim.joints[v], &prim.weights[v]));
        let (p, nn, t) = skin_vertex(&m, positions[v], normals[v], tangents.map(|t| t[v]));
        out.positions.push(p);
        out.normals.push(nn);
        if let (Some(list), Some(t)) = (out.tangents.as_mut(), t) {
            list.push(t);
        }
    }
    out
}

pub fn rotation_of(m: &M34) -> [[f64; 3]; 3] {
    let col = |c: usize| unit3([m[0][c], m[1][c], m[2][c]]);
    let (x, y, z) = (col(0), col(1), col(2));
    [0, 1, 2].map(|r| [x[r], y[r], z[r]])
}

pub fn angle_between(a: &M34, b: &M34) -> f64 {
    let (ra, rb) = (rotation_of(a), rotation_of(b));
    let trace: f64 = (0..3)
        .map(|i| (0..3).map(|k| ra[k][i] * rb[k][i]).sum::<f64>())
        .sum();
    ops::deg(ops::acos(((trace - 1.0) / 2.0).clamp(-1.0, 1.0)))
}

pub fn read_skeleton(
    bytes: &[u8],
    sha: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Skeleton, Fault> {
    skeleton(bytes, sha, read).map_err(|r| match r.path.is_empty() {
        true => r.what,
        false => format!("params/sha256: {}: {}", r.code, r.what),
    })
}
