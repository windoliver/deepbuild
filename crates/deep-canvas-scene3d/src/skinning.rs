use std::sync::{Arc, Mutex};

use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

use deep_canvas_motion::asset_plays::AssetPlay;

use crate::geom::{column_major, Mesh};
use crate::gltf::skinned::{self, Play, Skeleton, M34};
use crate::scene::{Assets, Shape};

#[derive(Clone, Debug)]
pub struct SolidSkin {
    pub item: String,
    pub shape: Shape,
    pub mesh: Arc<Mesh>,
    pub skeleton: Arc<Skeleton>,
    pub node: usize,
    pub primitive: usize,
    pub palette: Arc<Vec<[[f64; 4]; 3]>>,
    pub weights: Arc<Vec<f64>>,
    pub bounds: [deep_canvas::camera::Vec3; 2],
    pub bones: Arc<Vec<M34>>,
    pub reach: f64,
}

impl PartialEq for SolidSkin {
    fn eq(&self, o: &SolidSkin) -> bool {
        self.item == o.item
            && self.shape == o.shape
            && Arc::ptr_eq(&self.skeleton, &o.skeleton)
            && self.node == o.node
            && self.primitive == o.primitive
            && self.palette == o.palette
            && self.weights == o.weights
            && self.bounds == o.bounds
            && self.bones == o.bones
            && self.reach == o.reach
    }
}

impl SolidSkin {
    pub fn influences(&self) -> &skinned::SkinnedPrimitive {
        &self.skeleton.skinned[self.node].primitives[self.primitive]
    }

    pub fn scale(&self) -> f64 {
        let column = |m: &M34, c: usize| m.iter().map(|r| r[c] * r[c]).sum::<f64>();
        let columns = (self.palette.iter()).flat_map(|m| (0..3).map(|c| column(m, c)));
        deep_canvas::ops::sqrt(columns.fold(0.0, f64::max))
    }
}

pub mod bind;
pub mod bone_channels;
pub mod borrowed;
pub mod faces;
pub mod masks;
pub mod mirror;
pub mod placed;
pub mod pose;
pub mod props;
pub mod rig;
pub mod root;
pub mod solve;
pub mod tracks;

pub struct Around<'a, 'd> {
    pub doc: &'d Map<String, Value>,
    pub items: &'a dyn Fn(&str) -> Option<(M34, &'d Value)>,
    pub host: crate::contributed::Fills<'a>,
}

impl<'a, 'd> Around<'a, 'd> {
    pub fn new(
        doc: &'d Map<String, Value>,
        items: &'a dyn Fn(&str) -> Option<(M34, &'d Value)>,
        host: crate::contributed::Fills<'a>,
    ) -> Self {
        Around { doc, items, host }
    }
}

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
    let written = doc;
    let tabled =
        deep_canvas_motion::states::expanded(doc.as_object()?, crate::gltf::motion_planted());
    let tabled = tabled.ok().flatten().map(Value::Object);
    let doc = tabled.as_ref().unwrap_or(doc);
    let layered = deep_canvas_motion::doc::layers_expanded(doc.as_object()?);
    let layered = layered.ok().flatten().map(Value::Object);
    let doc = layered.as_ref().unwrap_or(doc);
    let mixed = deep_canvas_motion::blend2::expanded_with(doc.as_object()?, weighting());
    let expanded = mixed.ok().flatten().map(Value::Object);
    let doc = expanded.as_ref().unwrap_or(doc);
    let map = doc.as_object()?;
    let clips = map.get("clips")?.as_object()?;
    let speed_of = |sha: &str, animation: &str| {
        root::clip_speed(skeleton(read, sha).ok()?.as_ref(), animation)
    };
    let mut rates = root::rated(map, &speed_of);
    let span_of = |clip: &str| {
        let c = clips.get(clip)?;
        if let Some(span) = c.get("span").and_then(Value::as_i64) {
            return Some(span);
        }
        let from = c.get("from_asset")?;
        let sk = skeleton(read, asset_sha(map, from.get("asset")?.as_str()?)?).ok()?;
        Some(sk.clips[sk.clip_named(from.get("animation")?.as_str()?)?].span())
    };
    let original = tabled.as_ref().and_then(|_| written.as_object());
    rates.extend(
        original
            .map(|o| deep_canvas_motion::states::blend_rates(o, span_of))
            .unwrap_or_default(),
    );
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
    if unread.is_empty() && rates.is_empty() {
        return expanded.or(layered).or(tabled);
    }
    let mut out = doc.clone();
    for (id, span) in unread {
        out["clips"][id]["span"] = json!(span);
    }
    for (id, rate) in rates {
        out["placements"][&id]["rate"] = rate;
    }
    Some(out)
}

#[derive(Clone, Debug)]
pub struct Posed {
    pub item: String,
    pub skeleton: Arc<Skeleton>,
    pub worlds: Vec<M34>,
    pub palettes: Vec<Arc<Vec<M34>>>,
    pub weights: Vec<Arc<Vec<f64>>>,
    pub visemes: std::collections::BTreeMap<String, f64>,
    pub model: M34,
    pub drawn: Vec<usize>,
    pub moves: bool,
    pub cpu_us: Option<f64>,
    pub pointed: Vec<(crate::gltf::pointers::Pointed, Vec<f64>)>,
    pub materials: Vec<Value>,
    pub notices: Vec<Value>,
    pub held: Vec<(String, M34)>,
    pub at: Option<[f64; 3]>,
    pub clips: Vec<Value>,
    pub reach: f64,
}

impl PartialEq for Posed {
    fn eq(&self, o: &Posed) -> bool {
        self.item == o.item
            && Arc::ptr_eq(&self.skeleton, &o.skeleton)
            && self.worlds == o.worlds
            && self.weights == o.weights
            && self.model == o.model
            && self.drawn == o.drawn
            && self.materials == o.materials
    }
}

pub fn posed(
    read: Assets<'_>,
    (sha, around, params): (&str, &Around<'_, '_>, &Value),
    item: &str,
    model: &M34,
    (program, t): (&Program, i64),
) -> Result<Option<Posed>, String> {
    let (assets, clock_ms) = (around.doc.get("assets"), around.host.clock_ms);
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
    let listed = match bind {
        true => Vec::new(),
        false => plays_of(read, (program, t), item, (sha, around, &skeleton))?,
    };
    let plays: Vec<Play> = listed.iter().map(|(_, _, play)| play.clone()).collect();
    let (p, mut notices) = (program.timeline(program.position(t).0), Vec::new());
    let first = crate::gltf::planted("limit_before_add");
    let (base, adds): (Vec<Play>, Vec<Play>) =
        plays.iter().cloned().partition(|pl| !(first && pl.add));
    let mut locals = skeleton.locals(&base);
    let pass = match first {
        true => {
            let on = (rig::Pass::Limits, &mut notices);
            rig::rigged(around, (item, &skeleton), (model, p, t), &mut locals, on)?;
            locals = skeleton.played(locals, &adds);
            rig::Pass::Rest
        }
        false => rig::Pass::All,
    };
    let host = (
        around.doc,
        around.host.bake.or(around.host.logic),
        around.host.logic.is_some(),
    );
    let posing = (item, params);
    let applied = match crate::gltf::planted("clip_after_pose") {
        true => {
            let mut rested = skeleton.rest.clone();
            let applied = pose::apply(host, posing, &skeleton, t, &mut rested)?;
            locals = skeleton.played(rested, &base);
            applied
        }
        false => pose::apply(host, posing, &skeleton, t, &mut locals)?,
    };
    notices.extend(applied.notices);
    bone_channels::apply(program, t, item, &skeleton, &mut locals);
    let roots: Vec<(placed::Placed, Play)> = listed
        .iter()
        .map(|(_, pd, pl)| (pd.clone(), pl.clone()))
        .collect();
    root::held_in_place(&skeleton, &roots, &mut locals);
    let moved = root::moved((program, t), around, item, &skeleton, &mut notices)?;
    let model = &moved.as_ref().map_or(*model, |m| m.model);
    rig::rigged(
        around,
        (item, &skeleton),
        (model, p, t),
        &mut locals,
        (pass, &mut notices),
    )?;
    let moves = !plays.is_empty() || skeleton.locals(&[]) != locals || moved.is_some();
    if skeleton.skinned.is_empty() && !moves {
        return Ok(None);
    }
    let worlds = skeleton.worlds_of(&locals);
    let stack = {
        let plays: Vec<(&placed::Placed, &Play)> =
            listed.iter().map(|(_, pd, pl)| (pd, pl)).collect();
        faces::stacked(&skeleton, &plays, (around.doc, item, params), (program, t))?
    };
    let held = props::held(around, (item, &skeleton), (&locals, &worlds, model))?;
    let pointed = skeleton.pointed(&plays);
    let clips = clips_of(&listed, sha);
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
        weights: match crate::gltf::planted("morph_weights_kept_between_frames") {
            true => faces::kept(around.host.memo, item, stack.weights),
            false => stack.weights,
        }
        .into_iter()
        .map(Arc::new)
        .collect(),
        visemes: stack.visemes,
        model: *model,
        drawn: Vec::new(),
        moves,
        cpu_us,
        pointed,
        materials: Vec::new(),
        notices,
        held,
        at: moved.map(|m| m.at),
        clips,
        reach: 0.0,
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

fn clips_of(listed: &[(AssetPlay, placed::Placed, Play)], sha: &str) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    for (p, placed, _) in listed {
        let mut key = deep_canvas_marks::key::KeyBuilder::new("clip@scene3d.1");
        key.text(p.sha.as_deref().unwrap_or(sha)).text(&p.animation);
        if placed.mirror && crate::gltf::planted("mirror_writes_second_clip") {
            key.text("mirror");
        }
        let row = json!({"clip": p.clip, "key": key.finish().hex()});
        if !out.contains(&row) {
            out.push(row);
        }
    }
    out
}

fn by_joint_index(skeleton: &Skeleton, bits: Vec<bool>) -> Vec<bool> {
    let mut out = vec![false; bits.len()];
    let joints = skeleton.skins.first().map_or(&[][..], |s| &s.joints[..]);
    for (k, j) in joints.iter().enumerate().filter(|(k, _)| *k < bits.len()) {
        out[*j] = bits[k];
    }
    out
}

fn listed_at(program: &Program, t: i64, host: &crate::contributed::Fills<'_>) -> Vec<AssetPlay> {
    let mut listed = match host.memo {
        Some(memo) => program.asset_plays_asked(t, Some(&mut memo.borrow_mut().asked)),
        None => program.asset_plays(t),
    };
    if crate::gltf::planted("span_includes_end") {
        let at: Vec<String> = listed.iter().map(|p| p.placement.clone()).collect();
        listed.extend(
            (program.asset_plays(t - 1).into_iter()).filter(|p| !at.contains(&p.placement)),
        );
        let order = |id: &str| program.motion.placements.iter().position(|p| p.id == id);
        listed.sort_by_key(|p| order(&p.placement));
    }
    listed
}

pub fn plays_of(
    read: Assets<'_>,
    (program, t): (&Program, i64),
    item: &str,
    (sha, around, skeleton): (&str, &Around<'_, '_>, &Arc<Skeleton>),
) -> Result<Vec<(AssetPlay, placed::Placed, Play)>, String> {
    let assets = around.doc.get("assets");
    let mut out = Vec::new();
    for p in listed_at(program, t, &around.host)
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
        let span = clips[clip].seconds;
        let placed = placed::placed(around.doc, &p.placement, item)?;
        let mask = masks::compiled(skeleton, &placed)
            .map_err(|bone| format!("ref_unresolved: {bone}"))?
            .map(
                |bits| match crate::gltf::planted("mask_bits_by_joint_index") {
                    true => by_joint_index(skeleton, bits),
                    false => bits,
                },
            );
        let mirror = match placed.mirror {
            true => Some(Arc::new(mirror::pairs(skeleton)?)),
            false => None,
        };
        let mut play = Play {
            clip,
            seconds: p.local as f64 / deep_canvas::grammar::FLICKS_PER_SECOND as f64,
            weight: p.weight,
            add: p.add,
            from,
            mask: mask.map(Arc::new),
            mirror,
            lap: None,
            mix: p.mix,
        };
        if let Some(phase) = p.phase {
            let flicks = deep_canvas::grammar::FLICKS_PER_SECOND as f64;
            let own = program.timeline(program.position(t).0) as f64 / flicks / span;
            let own_clock = p.mix && crate::gltf::planted(BLEND2_OWN_PHASES);
            let phase = match own_clock || crate::gltf::planted(T_BASED_LOCAL_TIME) {
                true => own,
                false => phase,
            };
            phased(
                skeleton,
                &mut play,
                phase,
                placed.root == placed::Root::Keep,
            );
        }
        out.push((p, placed, play));
    }
    let unread = |(p, _, play): &(AssetPlay, placed::Placed, Play)| {
        !(p.weight.is_finite() && play.seconds.is_finite())
    };
    if out.iter().any(unread) {
        return Ok(Vec::new());
    }
    Ok(out)
}

pub const T_BASED_LOCAL_TIME: &str = "t_based_local_time";

pub const BLEND2_OWN_PHASES: &str = "blend2_own_phases";

pub const CONTACTS_PLANTED: [&str; 2] = [T_BASED_LOCAL_TIME, BLEND2_OWN_PHASES];

fn weighting() -> deep_canvas_motion::blend2::Weighting {
    use deep_canvas_motion::blend2::Weighting;
    match () {
        _ if crate::gltf::planted("blend2_inverse_distance") => Weighting::InverseDistance,
        _ if crate::gltf::planted("blend2_extrapolates") => Weighting::Extrapolates,
        _ => Weighting::Barycentric,
    }
}

fn phased(skeleton: &Skeleton, play: &mut Play, phase: f64, keep: bool) {
    let clips = play
        .from
        .as_ref()
        .map_or(&skeleton.clips, |b| &b.skeleton.clips);
    let span = clips.get(play.clip).map_or(0.0, |c| c.seconds);
    play.seconds = phase.rem_euclid(1.0) * span;
    if !phase.is_finite() {
        play.seconds = f64::NAN;
    }
    let Some(root) = root::root_bone(skeleton).filter(|_| keep && phase.is_finite()) else {
        return;
    };
    let (a, b) = (
        root::root_at(skeleton, play, 0.0, root),
        root::root_at(skeleton, play, span, root),
    );
    let laps = phase.div_euclid(1.0);
    play.lap = Some((root, [(b[0] - a[0]) * laps, 0.0, (b[2] - a[2]) * laps]));
}

impl Posed {
    pub fn world_of(&self, bone: &str) -> Option<M34> {
        let n = self.skeleton.bone(bone)?;
        Some(crate::gltf::skinned::mul(&self.model, &self.worlds[n]))
    }

    pub fn worlds_at(&self, bind: bool) -> Vec<M34> {
        let sk = &self.skeleton;
        let worlds = match bind {
            true => sk.worlds_of(&sk.locals(&[])),
            false => self.worlds.clone(),
        };
        (worlds.iter())
            .map(|w| crate::gltf::skinned::mul(&self.model, w))
            .collect()
    }

    fn weight_lists(&self) -> Vec<Vec<f64>> {
        self.weights.iter().map(|w| w.to_vec()).collect()
    }

    pub fn bounds(&self) -> Option<[[f64; 3]; 2]> {
        let weights = self.weight_lists();
        self.skeleton
            .bounds((&self.worlds, &weights), &self.model, (None, self.reach))
    }

    pub fn solid_skin(
        &self,
        (k, primitive): (usize, usize),
        (bones, reach): (Vec<M34>, f64),
        (shape, mesh): (Shape, &Arc<Mesh>),
    ) -> Arc<SolidSkin> {
        let skin = self.skeleton.skinned[k].skin;
        let weights = self.weight_lists();
        let bounds = self
            .skeleton
            .bounds(
                (&self.worlds, &weights),
                &skinned::IDENTITY,
                (Some(skin), reach),
            )
            .unwrap_or([[0.0; 3]; 2]);
        Arc::new(SolidSkin {
            item: self.item.clone(),
            shape,
            mesh: mesh.clone(),
            skeleton: self.skeleton.clone(),
            node: k,
            primitive,
            palette: self.palettes[k].clone(),
            weights: self.weights[k].clone(),
            bounds,
            bones: Arc::new(bones),
            reach,
        })
    }

    pub fn named_weights(&self) -> std::collections::BTreeMap<String, f64> {
        let mut out = std::collections::BTreeMap::new();
        for (k, node) in self.skeleton.skinned.iter().enumerate() {
            for (name, w) in node.names.iter().zip(self.weights[k].iter()) {
                out.entry(name.clone()).or_insert(*w);
            }
        }
        out
    }

    pub fn skinned(&self) -> Value {
        let mut out = Vec::new();
        for (k, node) in self.skeleton.skinned.iter().enumerate() {
            if !self.drawn.contains(&node.node) {
                continue;
            }
            for prim in &node.primitives {
                let v = skinned::skin_primitive(
                    prim,
                    (&self.palettes[k], &self.weights[k]),
                    &self.model,
                );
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
            (None, "at/pos") => self.at.map(|a| json!(a)),
            (None, "clips") => Some(Value::Array(self.clips.clone())),
            (None, "bounds") => self.bounds().map(|b| json!(b)),
            (None, "skinned") => Some(self.skinned()),
            (None, "weights") => Some(json!(self.named_weights())),
            (None, "visemes") => Some(json!(self.visemes)),
            (None, f) if f.starts_with("weights/") => self
                .named_weights()
                .get(&f["weights/".len()..])
                .map(|w| json!(w)),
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
    let held = |p: &Posed| {
        p.held
            .iter()
            .find(|(id, _)| id == item)
            .map(|(_, m)| column_major(m))
    };
    let mut posed = scene.posed.iter().chain(&scene.unseen);
    match (bone, field) {
        (None, "world") => posed.find_map(|p| held(p)),
        _ => posed
            .find(|p| p.item == item)
            .and_then(|p| p.reading(bone, field)),
    }
}

pub fn deforms(read: Assets<'_>, item: &Value) -> bool {
    let params = &item["params"];
    let Some(sha) = params.get("sha256").and_then(Value::as_str) else {
        return false;
    };
    let Some(bytes) = read(sha) else {
        return false;
    };
    let its_own = || crate::gltf::node_materials(&bytes, &Value::from(0));
    let scene = match params.get("node").map(|n| n.get("scene")) {
        Some(Some(scene)) => scene.as_u64().unwrap_or(0),
        None if item.get("material").is_none() && its_own() => 0,
        _ => return skinned_node(read, params),
    };
    let Ok(sk) = skeleton(read, sha) else {
        return false;
    };
    crate::gltf::import(&bytes, sha, scene as usize, read).is_ok_and(|file| {
        let mut drawn = file.nodes.iter();
        drawn.any(|n| sk.skinned.iter().any(|s| s.node == n.index))
    })
}

pub(crate) fn has_skins(read: Assets<'_>, item: &Value) -> bool {
    let sha = item.pointer("/params/sha256").and_then(Value::as_str);
    sha.is_some_and(|sha| skeleton(read, sha).is_ok_and(|k| !k.skinned.is_empty()))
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
