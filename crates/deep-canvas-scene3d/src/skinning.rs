use std::sync::{Arc, Mutex};

use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

use crate::gltf::skinned::{self, Play, Skeleton, M34};
use crate::scene::Assets;

#[derive(Clone, Debug)]
pub struct SolidSkin {
    pub item: String,
    pub skeleton: Arc<Skeleton>,
    pub node: usize,
    pub primitive: usize,
    pub palette: Arc<Vec<[[f64; 4]; 3]>>,
    pub bounds: [deep_canvas::camera::Vec3; 2],
}

impl PartialEq for SolidSkin {
    fn eq(&self, o: &SolidSkin) -> bool {
        self.item == o.item
            && Arc::ptr_eq(&self.skeleton, &o.skeleton)
            && self.node == o.node
            && self.primitive == o.primitive
            && self.palette == o.palette
            && self.bounds == o.bounds
    }
}

impl SolidSkin {
    pub fn influences(&self) -> &skinned::SkinnedPrimitive {
        &self.skeleton.skinned[self.node].primitives[self.primitive]
    }
}

pub mod bone_channels;
pub mod borrowed;
pub mod tracks;

const KEPT: usize = 64;

// cache: entries 64, bytes each skeleton about twice its file's skin and clip data
static SKELETONS: Mutex<Vec<(String, Arc<Skeleton>)>> = Mutex::new(Vec::new());

pub fn skeleton(read: Assets<'_>, sha: &str) -> Result<Arc<Skeleton>, String> {
    mapped_skeleton(read, sha, None)
}

pub fn mapped_skeleton(
    read: Assets<'_>,
    sha: &str,
    bone_map: Option<&str>,
) -> Result<Arc<Skeleton>, String> {
    let key = match bone_map {
        Some(map) => format!("{sha}+{map}"),
        None => sha.to_string(),
    };
    let kept = SKELETONS
        .lock()
        .ok()
        .and_then(|k| k.iter().find(|(s, _)| *s == key).map(|(_, sk)| sk.clone()));
    if let Some(sk) = kept {
        return Ok(sk);
    }
    let bytes = read(sha).ok_or_else(|| "asset_missing".to_string())?;
    let mut sk = skinned::read_skeleton(&bytes, sha, read)?;
    if let Some(map) = bone_map {
        let profile = read(map).ok_or_else(|| "asset_missing".to_string())?;
        let profile: Value = serde_json::from_slice(&profile)
            .map_err(|_| format!("params/sha256: bone_map {map} isn't JSON"))?;
        if profile
            .get("asset")
            .and_then(Value::as_str)
            .is_some_and(|a| a != sha)
        {
            return Err(format!("params/sha256: bone_map {map} maps another asset"));
        }
        if !crate::gltf::planted("bone_map_ignored") {
            profiled(&mut sk, &profile);
        }
    }
    let sk = Arc::new(sk);
    if let Ok(mut k) = SKELETONS.lock() {
        k.push((key, sk.clone()));
        let over = k.len().saturating_sub(KEPT);
        k.drain(..over);
    }
    Ok(sk)
}

fn profiled(sk: &mut Skeleton, profile: &Value) {
    let named: Vec<(usize, String)> = (profile.get("bones").and_then(Value::as_object))
        .into_iter()
        .flatten()
        .filter_map(|(id, b)| Some((b.get("node")?.as_u64()? as usize, id.clone())))
        .filter(|(n, _)| *n < sk.bones.len())
        .collect();
    let mut ids: Vec<String> = sk.bones.iter().map(|b| b.id.clone()).collect();
    for (n, id) in &named {
        ids[*n] = id.clone();
    }
    for n in 0..ids.len() {
        if named.iter().any(|(m, _)| *m == n) {
            continue;
        }
        while ids
            .iter()
            .enumerate()
            .any(|(k, id)| k != n && *id == ids[n])
        {
            ids[n] = format!("{}_{n}", ids[n]);
        }
    }
    for (bone, id) in sk.bones.iter_mut().zip(ids) {
        bone.id = id;
    }
}

pub fn bone_map_of<'a>(assets: Option<&'a Value>, sha: &str) -> Option<&'a str> {
    assets?
        .as_object()?
        .values()
        .find(|a| a.get("sha256").and_then(Value::as_str) == Some(sha))?
        .get("bone_map")?
        .as_str()
}

fn asset_sha<'a>(doc: &'a Map<String, Value>, name: &str) -> Option<&'a str> {
    doc.get("assets")?.get(name)?.get("sha256")?.as_str()
}

pub fn with_spans(doc: &Value, read: Assets<'_>) -> Option<Value> {
    let map = doc.as_object()?;
    let clips = map.get("clips")?.as_object()?;
    let unread: Vec<(&String, i64)> = clips
        .iter()
        .filter(|(_, c)| c.get("span").is_none())
        .filter_map(|(id, c)| {
            let from = c.get("from_asset")?;
            let sha = asset_sha(map, from.get("asset")?.as_str()?)?;
            let sk = skeleton(read, sha).ok()?;
            let clip = sk.clip_named(from.get("animation")?.as_str()?)?;
            Some((id, sk.clips[clip].span().max(1)))
        })
        .collect();
    if unread.is_empty() {
        return None;
    }
    let mut out = doc.clone();
    for (id, span) in unread {
        out["clips"][id]["span"] = json!(span);
    }
    Some(out)
}

#[derive(Clone, Debug)]
pub struct Posed {
    pub item: String,
    pub skeleton: Arc<Skeleton>,
    pub worlds: Vec<M34>,
    pub palettes: Vec<Arc<Vec<M34>>>,
    pub model: M34,
    pub drawn: Vec<usize>,
    pub moves: bool,
    pub cpu_us: Option<f64>,
    pub pointed: Vec<(crate::gltf::pointers::Pointed, Vec<f64>)>,
    pub materials: Vec<Value>,
}

impl PartialEq for Posed {
    fn eq(&self, o: &Posed) -> bool {
        self.item == o.item
            && Arc::ptr_eq(&self.skeleton, &o.skeleton)
            && self.worlds == o.worlds
            && self.model == o.model
            && self.drawn == o.drawn
            && self.materials == o.materials
    }
}

pub fn posed(
    read: Assets<'_>,
    (sha, assets, params): (&str, Option<&Value>, &Value),
    item: &str,
    model: &M34,
    (program, t): (&Program, i64),
    clock_ms: Option<crate::shore::ClockMs<'_>>,
) -> Result<Option<Posed>, String> {
    let skeleton = mapped_skeleton(read, sha, bone_map_of(assets, sha))?;
    bone_channels::resolved(program, item, &skeleton)?;
    sources_agree(read, program, item, (sha, assets, &skeleton))?;
    if skeleton.skinned.is_empty() && skeleton.clips.is_empty() {
        return Ok(None);
    }
    let bind = match params.pointer("/skin/pose").and_then(Value::as_str) {
        Some("bind") => !crate::gltf::planted("skin_pose_ignored"),
        None | Some("clips") => crate::gltf::planted("skin_pose_always_bind"),
        Some(_) => return Err("skin/pose".to_string()),
    };
    let started = clock_ms.map(|now| now());
    let plays = match bind {
        true => Vec::new(),
        false => plays_of(read, (program, t), item, (sha, assets, &skeleton))?,
    };
    let mut locals = skeleton.locals(&plays);
    bone_channels::apply(program, t, item, &skeleton, &mut locals);
    let moves = !plays.is_empty() || skeleton.locals(&[]) != locals;
    if skeleton.skinned.is_empty() && !moves {
        return Ok(None);
    }
    let worlds = skeleton.worlds_of(&locals);
    let pointed = skeleton.pointed(&plays);
    let palettes = skeleton
        .skinned
        .iter()
        .map(|n| Arc::new(skeleton.palette(n.skin, &worlds)))
        .collect();
    let cpu_us = clock_ms
        .zip(started)
        .map(|(now, start)| (now() - start) * 1e3);
    Ok(Some(Posed {
        item: item.to_string(),
        skeleton,
        worlds,
        palettes,
        model: *model,
        drawn: Vec::new(),
        moves,
        cpu_us,
        pointed,
        materials: Vec::new(),
    }))
}

fn sources_agree(
    read: Assets<'_>,
    program: &Program,
    item: &str,
    (sha, assets, skeleton): (&str, Option<&Value>, &Arc<Skeleton>),
) -> Result<(), String> {
    let motion = &program.motion;
    let bound = (motion.placements.iter())
        .filter(|p| p.bindings.iter().any(|b| b.item == item))
        .filter_map(|p| motion.clip(&p.clip)?.sha.as_deref());
    for other in bound.filter(|other| *other != sha) {
        let source = mapped_skeleton(read, other, bone_map_of(assets, other))?;
        borrowed::borrowed(skeleton, source)
            .map_err(|bone| format!("skeleton_mismatch: {bone}"))?;
    }
    Ok(())
}

pub fn plays_of(
    read: Assets<'_>,
    (program, t): (&Program, i64),
    item: &str,
    (sha, assets, skeleton): (&str, Option<&Value>, &Arc<Skeleton>),
) -> Result<Vec<Play>, String> {
    let mut out = Vec::new();
    for p in program
        .asset_plays(t)
        .into_iter()
        .filter(|p| p.item == item)
    {
        let from = match p.sha.as_deref() {
            Some(other) if other != sha => {
                let source = mapped_skeleton(read, other, bone_map_of(assets, other))?;
                let lent = borrowed::borrowed(skeleton, source)
                    .map_err(|bone| format!("skeleton_mismatch: {bone}"))?;
                Some(Arc::new(lent))
            }
            _ => None,
        };
        let clips = from.as_ref().map_or(&skeleton.clips, |b| &b.skeleton.clips);
        let Some(clip) = clips.iter().position(|c| c.name == p.animation) else {
            continue;
        };
        out.push(Play {
            clip,
            seconds: p.local as f64 / deep_canvas::grammar::FLICKS_PER_SECOND as f64,
            weight: p.weight,
            add: p.add,
            from,
        });
    }
    Ok(out)
}

fn column_major(m: &M34) -> Value {
    json!([
        m[0][0], m[1][0], m[2][0], 0.0, m[0][1], m[1][1], m[2][1], 0.0, m[0][2], m[1][2], m[2][2],
        0.0, m[0][3], m[1][3], m[2][3], 1.0
    ])
}

impl Posed {
    pub fn world_of(&self, bone: &str) -> Option<M34> {
        let n = self.skeleton.bone(bone)?;
        Some(crate::gltf::skinned::mul(&self.model, &self.worlds[n]))
    }

    pub fn bounds(&self) -> Option<[[f64; 3]; 2]> {
        self.skeleton.bounds(&self.worlds, &self.model, None)
    }

    pub fn solid_skin(&self, k: usize, primitive: usize) -> Arc<SolidSkin> {
        let skin = self.skeleton.skinned[k].skin;
        let bounds = self
            .skeleton
            .bounds(&self.worlds, &skinned::IDENTITY, Some(skin))
            .unwrap_or([[0.0; 3]; 2]);
        Arc::new(SolidSkin {
            item: self.item.clone(),
            skeleton: self.skeleton.clone(),
            node: k,
            primitive,
            palette: self.palettes[k].clone(),
            bounds,
        })
    }

    pub fn skinned(&self) -> Value {
        let mut out = Vec::new();
        for (k, node) in self.skeleton.skinned.iter().enumerate() {
            if !self.drawn.contains(&node.node) {
                continue;
            }
            for prim in &node.primitives {
                let v = skinned::skin_primitive(prim, &self.palettes[k], &self.model);
                out.push(json!({
                    "node": self.skeleton.bones[node.node].id,
                    "primitive": prim.index,
                    "positions": v.positions,
                    "normals": v.normals,
                    "tangents": v.tangents,
                }));
            }
        }
        Value::Array(out)
    }

    pub fn reading(&self, bone: Option<&str>, field: &str) -> Option<Value> {
        match (bone, field) {
            (Some(b), "world") => self.world_of(b).map(|m| column_major(&m)),
            (None, "bounds") => self.bounds().map(|b| json!(b)),
            (None, "skinned") => Some(self.skinned()),
            (None, f) => {
                let (k, rest) = f.strip_prefix("materials/")?.split_once("/params/")?;
                let m = self.materials.get(k.parse::<usize>().ok()?)?;
                m.pointer(&format!("/{rest}")).cloned()
            }
            _ => None,
        }
    }
}

pub fn reading(scene: &crate::scene::Scene, id: &str, field: &str) -> Option<Value> {
    let (item, bone) = match id.split_once('#') {
        Some((i, b)) => (i, Some(b)),
        None => (id, None),
    };
    scene
        .posed
        .iter()
        .find(|p| p.item == item)
        .and_then(|p| p.reading(bone, field))
}

pub fn skinned_node(read: Assets<'_>, params: &Value) -> bool {
    let (Some(sha), Some(node)) = (
        params.get("sha256").and_then(Value::as_str),
        params.get("node").filter(|n| n.get("scene").is_none()),
    ) else {
        return false;
    };
    let Ok(sk) = skeleton(read, sha) else {
        return false;
    };
    sk.skinned.iter().any(|s| match node {
        Value::Number(n) => n.as_u64() == Some(s.node as u64),
        Value::String(name) => sk.bones[s.node].name.as_deref() == Some(name.as_str()),
        _ => false,
    })
}
