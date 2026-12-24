//! Emission on a mesh's surface (#449: `emit.shape: surface {of: item | collection}`). Particle
//! i's birth point is hash(seed, i) mapped to a triangle chosen by cumulative area, from a table
//! built at check (whole numbers, so the CPU and the GPU choose the same triangle among a million),
//! then to a uniform point on that triangle by the square-root map. The point rides on the named
//! items' evaluation at the particle's birth time (through the skin on a skinned item), its
//! velocity is its change over the step about the birth, and with `follow` the particle keeps its
//! triangle and its place on it and is placed on the surface as evaluated at t.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::document::entries_in;
use deep_canvas_physics::skin;
use deep_canvas_scene3d::contributed::names;
use deep_canvas_scene3d::label::Labels;
use deep_canvas_scene3d::logic_mesh::{skinned, skins_drawn, Folded, Skinned};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_beside, program_any, Beside, Outlines, Refused, Scene};
use deep_canvas_scene3d::shore;
use serde_json::{json, Value};

use super::spec::Refusal;
use super::{cross, len, sub, V3};
use crate::interp::{hash, hash1};

/// At most this many triangles a surface holds.
pub const MAX_TRIANGLES: usize = 1_048_576;
/// Flicks a second (Units and axes: time).
const FLICKS: f64 = 705_600_000.0;
const MOST_VERTICES_POSED: u64 = 1 << 21;
const FEWEST_COUNTED_A_POSE: u64 = 512;

/// A surface: the named items' triangles (vertex indices into a pose), the area table, and the
/// poses its particles read, each the vertices' world places at a time the bake evaluated.
#[derive(Clone, Debug, PartialEq)]
pub struct Surface {
    pub tris: Vec<[u32; 3]>,
    pub cdf: Vec<u32>,
    /// (time s, world vertices), by time.
    pub poses: Vec<(f64, Vec<V3>)>,
    /// Half the document's frame step, s.
    pub half_step: f64,
    /// The box every vertex reaches over the span, and the fastest a vertex moves, m/s.
    pub reach: [V3; 2],
    pub speed: f64,
    /// The box of the bind pose (the planted bounds), when asked.
    pub bind: Option<[V3; 2]>,
    /// The members in order: each item's ID and its first vertex's index.
    pub members: Vec<(String, u32)>,
}

fn area(t: &[V3; 3]) -> f64 {
    let (a, b) = (sub(t[1], t[0]), sub(t[2], t[0]));
    0.5 * len(cross(a, b))
}

/// The cumulative area table: entry i is ⌊(area of triangles 0 to i) ÷ total × 2³²⌋, the last
/// 2³² − 1, so a triangle's share of the hash's range is its share of the area.
pub fn table(triangles: &[[V3; 3]]) -> Vec<u32> {
    let total: f64 = triangles.iter().map(area).sum();
    let mut run = 0.0;
    let mut out: Vec<u32> = triangles
        .iter()
        .map(|t| {
            run += area(t);
            let x = if total > 0.0 { run / total } else { 1.0 };
            (x * 4_294_967_296.0).floor().min(4_294_967_295.0) as u32
        })
        .collect();
    if let Some(last) = out.last_mut() {
        *last = u32::MAX;
    }
    out
}

/// The triangle a particle of key `h` is born on: the first whose cumulative entry passes its
/// hash (or, planted, one chosen uniformly, whatever its area).
pub fn pick(cdf: &[u32], h: u32, uniform: bool) -> usize {
    let x = hash1(hash(&[h, 13]));
    if uniform {
        return x as usize % cdf.len().max(1);
    }
    cdf.partition_point(|c| *c < x)
        .min(cdf.len().saturating_sub(1))
}

/// A uniform point's weights on a triangle from two uniform draws (the square-root map).
pub fn weights(r5: f64, r6: f64) -> [f64; 3] {
    let s = deep_canvas::ops::sqrt(r5);
    [1.0 - s, s * (1.0 - r6), s * r6]
}

impl Surface {
    /// Triangle `tri`'s corners in `pose`.
    fn corners(&self, tri: usize, pose: &[V3]) -> [V3; 3] {
        self.tris[tri].map(|i| pose[i as usize])
    }

    /// The point of `w` on triangle `tri` of the vertices `pose`.
    pub fn point_in(&self, tri: usize, w: [f64; 3], pose: &[V3]) -> V3 {
        let c = self.corners(tri, pose);
        [0, 1, 2].map(|k| w[0] * c[0][k] + w[1] * c[1][k] + w[2] * c[2][k])
    }

    /// The point of `w` on triangle `tri` at time `tau`: exact at a pose's time, linear between
    /// the poses about it, held past the first and the last.
    pub fn point_at(&self, tri: usize, w: [f64; 3], tau: f64) -> V3 {
        let (a, b, f) = self.about(tau);
        toward(self.point_in(tri, w, a), self.point_in(tri, w, b), f)
    }

    fn about(&self, tau: f64) -> (&[V3], &[V3], f64) {
        let i = self.poses.partition_point(|(t, _)| *t <= tau).max(1) - 1;
        let (t0, a) = &self.poses[i];
        match self.poses.get(i + 1) {
            Some((t1, b)) => (a, b, ((tau - t0) / (t1 - t0)).clamp(0.0, 1.0)),
            None => (a, a, 0.0),
        }
    }

    /// Triangle `tri`'s unit normal at `tau` (counterclockwise front).
    pub fn normal_at(&self, tri: usize, tau: f64) -> V3 {
        let i = self.poses.partition_point(|(t, _)| *t <= tau).max(1) - 1;
        let c = self.corners(tri, &self.poses[i].1);
        let n = cross(sub(c[1], c[0]), sub(c[2], c[0]));
        let l = len(n);
        if l > 0.0 {
            n.map(|x| x / l)
        } else {
            [0.0, 1.0, 0.0]
        }
    }

    pub fn now(&self, scene: &Scene, t: f64) -> Vec<V3> {
        let (a, b, f) = self.about(t);
        let mut out: Vec<V3> = a.iter().zip(b).map(|(a, b)| toward(*a, *b, f)).collect();
        let mut end = out.len();
        for (member, start) in self.members.iter().rev() {
            let held = &mut out[*start as usize..end];
            if let Some(seen) = world(scene, member).0.get(..held.len()) {
                held.copy_from_slice(seen);
            }
            end = *start as usize;
        }
        out
    }
}

fn toward(a: V3, b: V3, f: f64) -> V3 {
    if f == 0.0 {
        return a;
    }
    [0, 1, 2].map(|k| a[k] + (b[k] - a[k]) * f)
}

pub type When<'a> = &'a dyn Fn(&str, &Value) -> Option<i64>;

pub fn scenes<'d>(
    doc: &'d Value,
    only: Option<BTreeSet<String>>,
    look: &'d Look3,
    labels: &'d mut Labels,
) -> Result<impl FnMut(i64, When<'_>) -> Result<Scene, Refused> + 'd, Refused> {
    let motion = program_any(doc, None)?;
    let mut folded = Folded::new();
    let mut beside = Beside {
        only,
        ..Beside::default()
    };
    Ok(move |t: i64, when: When<'_>| {
        beside.items = skin::drawn(doc, when);
        let by_programs = skins_drawn(doc, None, when, &mut folded);
        beside.items.extend(by_programs);
        let none = Outlines::default();
        evaluate_beside(doc, &beside, Some(&motion), t, look, labels, None, none)
    })
}

pub(super) fn shaping(doc: &Value) -> BTreeMap<String, Vec<&Value>> {
    let mut by_item: BTreeMap<String, Vec<&Value>> = BTreeMap::new();
    for (_, array) in entries_in(doc.get("arrays")) {
        if let Some(on) = array["skin"]["item"].as_str() {
            by_item.entry(on.into()).or_default().push(array);
        }
    }
    for skin in skinned(doc) {
        let array = doc["arrays"].get(&skin.form);
        by_item.entry(skin.on).or_default().extend(array);
    }
    by_item
}

pub fn as_written<'d>(doc: &'d Value, written: &Value) -> Cow<'d, Value> {
    let mut own = Cow::Borrowed(doc);
    for id in shaping(doc).into_keys() {
        let item = written["items"].get(&id);
        if item == doc["items"].get(&id) {
            continue;
        }
        if let Some(items) = own.to_mut()["items"].as_object_mut() {
            match item {
                Some(item) => items.insert(id, item.clone()),
                None => items.remove(&id),
            };
        }
    }
    own
}

fn written<'d>(doc: &'d Value, members: &[&'d str]) -> Option<&'d str> {
    shore::moving_member(doc.as_object()?, members.iter().copied())
}

pub(super) fn moving_member<'d>(doc: &'d Value, members: &[&'d str]) -> Option<&'d str> {
    written(doc, members).or_else(|| {
        let shaped = shaping(doc);
        members.iter().copied().find(|m| shaped.contains_key(*m))
    })
}

pub fn moves(doc: &Value, of: &str) -> bool {
    let members = members(doc, of);
    let named: Vec<&str> = members.iter().map(String::as_str).collect();
    moving_member(doc, &named).is_some()
}

pub(super) fn is_camera(item: &Value) -> bool {
    item["kind"] == "camera@1"
}

pub(super) fn item_of(name: &str) -> &str {
    let mut sections = ["items/", "assemblies/", "data/", "placements/"].into_iter();
    let own = sections.find_map(|section| name.strip_prefix(section));
    let own = own.unwrap_or(name);
    let own = own.split(['#', '/', '[']).next().unwrap_or(own);
    match own.rsplit_once('.') {
        Some((layer, _)) if name.starts_with("placements/") => layer,
        _ => own,
    }
}

pub(super) const MOVERS: [(&str, &[&str]); 4] = [
    ("constraints", &["owner", "chain"]),
    ("drivers", &["target"]),
    ("placements", &["slots"]),
    ("time_remaps", &["target"]),
];

fn moved_by(doc: &Value) -> BTreeMap<&str, Vec<&str>> {
    let sections = MOVERS.iter().flat_map(|(section, moved)| {
        entries_in(doc.get(section)).flat_map(|(name, by)| {
            let moved = moved.iter().flat_map(|field| names(&by[field]));
            moved.map(|on| (name.as_str(), on))
        })
    });
    let layers = doc["items"].as_object().map(shore::layers);
    let layers = layers.into_iter().flatten().flat_map(|layer| {
        let placed = layer.placements.iter();
        let placed = placed.flat_map(|placed| names(&placed["slots"]));
        placed.chain([layer.target]).map(move |on| (layer.id, on))
    });
    let mut by_moved: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    for (name, on) in sections.chain(layers) {
        by_moved.entry(item_of(on)).or_default().push(name);
    }
    by_moved
}

#[derive(Default)]
pub(super) struct Named<'a> {
    pub ids: BTreeSet<&'a str>,
    pub writers_of_arrays: BTreeSet<&'a str>,
}

pub(super) fn named<'a>(doc: &'a Value, mut left: Vec<&'a str>) -> Named<'a> {
    let skinned: Vec<Skinned> = skinned(doc).collect();
    let moved_by = moved_by(doc);
    left.push("document");
    let marked_at = entries_in(doc.get("markers")).map(|(_, marker)| &marker["t"]);
    left.extend(marked_at.flat_map(names));
    let mut seen = Named::default();
    while let Some(id) = left.pop().map(item_of) {
        if !seen.ids.insert(id) {
            continue;
        }
        match id.rsplit_once('.') {
            None | Some((_, "occurrences")) => {}
            Some((writer, _)) if doc["arrays"].get(id).is_none() => left.push(writer),
            Some((writer, _)) => {
                if seen.writers_of_arrays.insert(writer) {
                    left.extend(names(&doc["items"][writer]));
                }
            }
        }
        left.extend(names(&doc["collections"][id]["members"]));
        for section in ["assemblies", "clips"]
            .into_iter()
            .chain(MOVERS.map(|m| m.0))
        {
            left.extend(names(&doc[section][id]));
        }
        let own = doc["items"].get(id).filter(|item| !is_camera(item));
        left.extend(own.into_iter().flat_map(names));
        let shaping = skinned.iter().filter(|skin| skin.on == id);
        left.extend(shaping.map(|skin| skin.by));
        left.extend(moved_by.get(id).into_iter().flatten());
    }
    seen
}

pub(super) fn drawn_for(doc: &Value, of: &str) -> BTreeSet<String> {
    let owner = |part: &str| part.split('#').next().unwrap_or(part).to_string();
    let mut drawn: BTreeSet<String> = members(doc, of).iter().map(|m| owner(m)).collect();
    let items = entries_in(doc.get("items"));
    let insets: Vec<_> = items.filter(|(_, i)| i["kind"] == "inset@1").collect();
    loop {
        let known = drawn.len();
        for (id, item) in &insets {
            let face = item["params"]["face"].as_str().map(owner);
            if drawn.contains(*id) || face.as_ref().is_some_and(|on| drawn.contains(on)) {
                drawn.insert(id.to_string());
                drawn.extend(face);
                drawn.extend(item["params"]["view"]["through"].as_str().map(owner));
            }
        }
        if drawn.len() == known {
            return drawn;
        }
    }
}

type Part = (Vec<V3>, Vec<[u32; 3]>);

/// The named item's world vertices and triangles in `scene`.
fn world(scene: &Scene, member: &str) -> Part {
    let (mut verts, mut tris) = (Vec::new(), Vec::new());
    let drawn = scene.layers.iter().flat_map(|l| &l.solids);
    for s in drawn.filter(|s| s.id == member) {
        let base = verts.len() as u32;
        // A mesh keeps its own indices, so corners stay shared; a unit primitive is placed
        // triangle by triangle.
        match &s.mesh {
            Some(mesh) => {
                let mm = &s.model;
                verts.extend(mesh.positions.iter().map(|q| {
                    std::array::from_fn(|r| {
                        mm[r][0] * q[0] + mm[r][1] * q[1] + mm[r][2] * q[2] + mm[r][3]
                    })
                }));
                tris.extend(
                    mesh.indices
                        .as_chunks::<3>()
                        .0
                        .iter()
                        .map(|t| [base + t[0], base + t[1], base + t[2]]),
                );
            }
            None => {
                for (k, t) in shore::triangles(s).iter().enumerate() {
                    verts.extend(t.iter().copied());
                    let b = base + 3 * k as u32;
                    tris.push([b, b + 1, b + 2]);
                }
            }
        }
    }
    (verts, tris)
}

#[derive(Default)]
struct Piece {
    tris: Vec<[u32; 3]>,
    poses: Vec<Vec<V3>>,
}

impl Piece {
    fn hold(&mut self, (mut verts, tris): Part) {
        if self.tris.is_empty() {
            self.tris = tris;
            self.poses.fill(verts.clone());
        }
        if let Some(last) = self.poses.last() {
            match verts.len() < last.len() {
                true => verts.clone_from(last),
                false => verts.truncate(last.len()),
            }
        }
        self.poses.push(verts);
    }
}

/// The members `of` names: a collection's, in order, or the item itself.
pub fn members(doc: &Value, of: &str) -> Vec<String> {
    match doc["collections"][of]["members"].as_array() {
        Some(m) => m
            .iter()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect(),
        None => vec![of.to_string()],
    }
}

/// The refusal of a surface past the cap: the count read from the document where its items hold
/// their triangles, else from the evaluated scene; naming the mesh and the particles item.
pub fn over_cap(doc: &Value, id: &str, of: &str, scene: Option<&Scene>) -> Option<Refusal> {
    let mut total = 0usize;
    let mut largest: Option<(usize, String)> = None;
    for m in members(doc, of) {
        let item = &doc["items"][&m];
        let n = match item["params"]["triangles"].as_array() {
            Some(t) if item["kind"] == "fixture.skin@1" => t.len(),
            _ => scene.map_or(0, |s| world(s, &m).1.len()),
        };
        total += n;
        if largest.as_ref().is_none_or(|(l, _)| n > *l) {
            largest = Some((n, m));
        }
    }
    let (_, mesh) = largest?;
    (total > MAX_TRIANGLES).then(|| {
        Refusal::new(
            "out_of_range",
            format!("items/{id}/params/emit/shape/surface/of"),
            format!(
                "{id}: its surface {of} holds {total} triangles, past the cap of {MAX_TRIANGLES}"
            ),
        )
        .with(json!({"triangles": total, "cap": MAX_TRIANGLES}))
        .naming(&mesh)
    })
}

/// The document as its bind pose: every bone of the members at rest and nothing keying them.
fn bind_pose(doc: &Value, members: &[String]) -> Value {
    let mut d = doc.clone();
    let touches = |target: &str| {
        members
            .iter()
            .any(|m| target.starts_with(&format!("items/{m}/params/bones")))
    };
    for key in ["channels", "drivers"] {
        if let Some(map) = d.get_mut(key).and_then(Value::as_object_mut) {
            map.retain(|_, c| !touches(c["target"].as_str().unwrap_or("")));
        }
    }
    for m in members {
        if let Some(bones) = d
            .pointer_mut(&format!("/items/{m}/params/bones"))
            .and_then(Value::as_array_mut)
        {
            for b in bones {
                b["rot"] = json!([0.0, 0.0, 0.0]);
            }
        }
    }
    d
}

fn flicks(t: f64) -> i64 {
    (t * FLICKS).round() as i64
}

fn shown(t: f64, array: &Value) -> i64 {
    flicks(t).max(skin::begins(array))
}

fn posed_at(times: &Times, keyed: bool, arrays: &[&Value], vertices: u64) -> Vec<f64> {
    let until = if keyed { f64::MAX } else { times.until };
    let until = until.min(times.span);
    let mut bursts: Vec<f64> = times.at.iter().map(|t| t.max(0.0)).collect();
    let jumps_after = |a_rest: i64| -> Vec<f64> {
        let at = arrays.iter().flat_map(|array| skin::jumps(array, a_rest));
        let sides = at.flat_map(|t| [t - 1, t]).map(|t| t as f64 / FLICKS);
        sides.filter(|t| (0.0..=until).contains(t)).collect()
    };
    let wanted = |jumps: &[f64]| -> Vec<f64> {
        let mut wanted = vec![0.0];
        if keyed || !arrays.is_empty() {
            let frames = (until / times.step).ceil().min(1e5) as usize;
            wanted.extend((0..=frames).map(|k| k as f64 * times.step));
            wanted.extend(bursts.iter().chain(jumps));
        }
        wanted.sort_by(f64::total_cmp);
        wanted.dedup();
        if keyed || arrays.is_empty() {
            return wanted;
        }
        let shape = |t: &f64| -> Vec<(usize, i64)> {
            let state = |a: &&Value| skin::state(a, shown(*t, a));
            arrays.iter().map(state).collect()
        };
        let shapes: Vec<_> = wanted.iter().map(shape).collect();
        let turns = |k: &usize| {
            let next = shapes.get(k + 1).unwrap_or(&shapes[*k]);
            *k == 0 || shapes[k - 1] != shapes[*k] || *next != shapes[*k]
        };
        let turning = (0..wanted.len()).filter(turns);
        turning.map(|k| wanted[k]).collect()
    };
    let every = wanted(&jumps_after(flicks(times.step)));
    let room = (MOST_VERTICES_POSED / vertices.max(FEWEST_COUNTED_A_POSE)).max(1) as usize;
    if arrays.is_empty() || every.len() <= room {
        return every;
    }
    let mut jumps = jumps_after(i64::MAX);
    let wanted = wanted(&jumps);
    if bursts.len() > room / 2 {
        bursts.clear();
    }
    if bursts.len() + jumps.len() > room / 2 {
        jumps.clear();
    }
    let kept = [bursts, jumps].concat();
    let apart = wanted.len().div_ceil(room - kept.len());
    let last = wanted.len() - 1;
    let stays = |(k, t): &(usize, f64)| k % apart == 0 || *k == last || kept.contains(t);
    let spread = wanted.into_iter().enumerate().filter(stays);
    spread.map(|(_, t)| t).collect()
}

/// What a surface bake reads: the times its bursts are born and inherit at, how long the film is
/// and until when its particles read their place on it, s.
pub struct Times {
    pub at: Vec<f64>,
    pub span: f64,
    pub until: f64,
    pub step: f64,
}

/// The surface `of` names, baked: posed over the span if keys move it, else where arrays shape it
/// anew; its area table as it is written, or a rope's first pose if longer; and its reach.
pub fn bake(
    doc: &Value,
    id: &str,
    of: &str,
    times: &Times,
    bind: bool,
    bind_box: bool,
) -> Result<Surface, Refusal> {
    let members = members(doc, of);
    let own: Vec<&str> = members.iter().map(String::as_str).collect();
    let posed = if bind {
        Cow::Owned(bind_pose(doc, &members))
    } else {
        Cow::Borrowed(doc)
    };
    let look = super::look_for_places(doc);
    let unseen = |r: Refused| {
        let why = format!("{id}: its surface {of} doesn't evaluate");
        Refusal::new(r.code, r.path, why)
    };
    let mut labels = Labels::new();
    let keyed = written(doc, &own).is_some();
    let shaping = shaping(doc);
    let shaped = own.iter().filter_map(|m| shaping.get(*m));
    let arrays: Vec<&Value> = shaped.flatten().copied().collect();
    let only = drawn_for(doc, of);
    let read = named(doc, own).ids;
    let mut at = scenes(&posed, Some(only.clone()), &look, &mut labels).map_err(unseen)?;
    let as_written = if arrays.is_empty() {
        None
    } else {
        at(0, &|_: &str, _: &Value| None).ok()
    };
    let mut pose = |t: f64| {
        let when = |on: &str, array: &Value| read.contains(on).then(|| shown(t, array));
        at(flicks(t), &when).map_err(unseen)
    };
    let first = pose(0.0)?;
    if let Some(r) = over_cap(doc, id, of, Some(&first)) {
        return Err(r);
    }
    let vertices = members.iter().map(|m| world(&first, m).0.len() as u64);
    let wanted = posed_at(times, keyed, &arrays, vertices.sum());
    let mut pieces: Vec<Piece> = members.iter().map(|_| Piece::default()).collect();
    let mut hold = |scene: Scene| {
        for (piece, member) in pieces.iter_mut().zip(&members) {
            piece.hold(world(&scene, member));
        }
    };
    hold(first);
    for t in &wanted[1..] {
        hold(pose(*t)?);
    }
    let (mut tris, mut shares, mut starts) = (Vec::new(), Vec::new(), Vec::new());
    let mut poses: Vec<(f64, Vec<V3>)> = wanted.iter().map(|t| (*t, Vec::new())).collect();
    for (member, piece) in members.iter().zip(pieces) {
        let base = poses[0].1.len() as u32;
        starts.push((member.clone(), base));
        let placed = |shape: &[V3]| -> Vec<[V3; 3]> {
            let corners = |t: &[u32; 3]| t.map(|i| shape[i as usize]);
            piece.tris.iter().map(corners).collect()
        };
        let total = |placed: &[[V3; 3]]| placed.iter().map(area).sum::<f64>();
        let mut share = placed(&piece.poses[0]);
        if let Some(scene) = &as_written {
            let (corners, faces) = world(scene, member);
            let least = match doc["items"][member]["kind"] == "tube@1" {
                true => total(&share),
                false => 0.0,
            };
            if faces == piece.tris && total(&placed(&corners)) > least {
                share = placed(&corners);
            }
        }
        shares.extend(share);
        tris.extend(piece.tris.iter().map(|t| t.map(|i| base + i)));
        for ((_, all), own) in poses.iter_mut().zip(piece.poses) {
            all.extend(own);
        }
    }
    if tris.is_empty() {
        return Err(Refusal::new(
            "ref_unresolved",
            format!("items/{id}/params/emit/shape/surface/of"),
            format!("{id}: {of} holds no mesh to emit on"),
        ));
    }
    let cdf = table(&shares);
    // The reach over the span, padded by the farthest a vertex moves between two poses.
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    let (mut speed, mut leaps) = (0.0_f64, Vec::new());
    for (k, (t, p)) in poses.iter().enumerate() {
        for v in p {
            for i in 0..3 {
                lo[i] = lo[i].min(v[i]);
                hi[i] = hi[i].max(v[i]);
            }
        }
        if let Some((t0, p0)) = k.checked_sub(1).map(|j| &poses[j]) {
            let moved = p0.iter().zip(p).map(|(a, b)| len(sub(*b, *a)));
            let farthest = moved.fold(0.0, f64::max);
            match flicks(*t) - flicks(*t0) {
                1 => leaps.push((*t, farthest)),
                _ => speed = speed.max(farthest / (t - t0)),
            }
        }
    }
    let within_a_step = |(from, _): &(f64, f64)| -> f64 {
        let near = leaps
            .iter()
            .filter(|(t, _)| (0.0..=times.step).contains(&(t - from)));
        near.map(|(_, far)| far).sum()
    };
    let leap = leaps.iter().map(within_a_step).fold(0.0, f64::max);
    let pad = speed * times.step;
    let reach = [lo.map(|x| x - pad), hi.map(|x| x + pad)];
    let bind = if bind_box {
        let resting = bind_pose(doc, &members);
        let scene = scenes(&resting, Some(only), &look, &mut Labels::new())
            .and_then(|mut at| at(0, &|_: &str, _: &Value| None))
            .map_err(unseen)?;
        let verts = members.iter().flat_map(|m| world(&scene, m).0);
        Some(deep_canvas::geometry_shape::bounds(
            &verts.collect::<Vec<_>>(),
        ))
    } else {
        None
    };
    Ok(Surface {
        tris,
        cdf,
        poses,
        half_step: 0.5 * times.step,
        reach,
        speed: speed + leap / times.step,
        bind,
        members: starts,
    })
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    use super::{posed_at, Times, FEWEST_COUNTED_A_POSE, FLICKS, MOST_VERTICES_POSED};

    #[test]
    fn a_sheet_that_never_stops_changing_is_posed_at_each_frame_until_its_poses_fill_their_room() {
        let bursts = [10.0, 45.005];
        let posed = |seconds: u32, vertices: u64, keyed: bool| {
            let changes: Vec<Value> = (0..60 * seconds).map(|k| json!({"step": k})).collect();
            let sheet = json!({"every": 11_760_000, "steps": changes});
            let film = f64::from(seconds);
            let times = Times {
                at: bursts.to_vec(),
                span: film,
                until: film,
                step: 1.0 / 60.0,
            };
            posed_at(&times, keyed, &[&sheet], vertices)
        };
        for keyed in [false, true] {
            assert!(posed(60, 4, keyed).len() > 3600, "a minute, keyed {keyed}");
            for (seconds, vertices, apart) in [(300, 4, 5.0), (90, 10_000, 27.0)] {
                let posed = posed(seconds, vertices, keyed);
                let counted = (posed.len() as u64 - 1) * vertices.max(FEWEST_COUNTED_A_POSE);
                assert!(counted <= MOST_VERTICES_POSED, "{seconds} s: {counted}");
                assert!(bursts.iter().all(|t| posed.contains(t)), "{seconds} s");
                assert!(posed.last().is_some_and(|t| f64::from(seconds) - t < 0.02));
                let wide = |two: &[f64]| (two[1] - two[0]) * 60.0 > apart + 1e-6;
                assert!(!posed.windows(2).any(wide), "{seconds} s, keyed {keyed}");
            }
        }
    }

    const A_STEP: i64 = 11_760_000;
    const BURSTS: [f64; 2] = [10.0, 45.005];

    fn posed(sheet: &Value, keyed: bool, seconds: f64, vertices: u64) -> Vec<f64> {
        let times = Times {
            at: BURSTS.to_vec(),
            span: seconds,
            until: seconds,
            step: 1.0 / 60.0,
        };
        let posed = posed_at(&times, keyed, &[sheet], vertices);
        assert!(posed.len() as u64 * vertices <= MOST_VERTICES_POSED + vertices);
        posed
    }

    fn sides(jumps: std::ops::Range<i64>) -> impl Iterator<Item = f64> {
        let sides = jumps.flat_map(|k| [k * A_STEP - 1, k * A_STEP]);
        sides.map(|t| t as f64 / FLICKS)
    }

    #[test]
    fn a_long_sheet_keeps_both_sides_of_a_few_jumps_and_is_posed_evenly_where_all_of_it_jumps() {
        let posed = |jumps: std::ops::Range<i64>| {
            let step = |k: i64| match jumps.contains(&k) {
                true => json!({"step": k, "cut": [[0, 4]]}),
                false => json!({"step": k}),
            };
            let steps: Vec<Value> = (1..60 * 90).map(step).collect();
            let sheet = json!({"every": A_STEP, "linear": true, "steps": steps});
            let posed = posed(&sheet, false, 90.0, 10_000);
            assert!(BURSTS.iter().all(|t| posed.contains(t)));
            posed
        };
        let few = posed(1_000..1_020);
        assert!(sides(1_000..1_020).all(|t| few.contains(&t)));
        let many = posed(1..60 * 90);
        let apart = many.windows(2).map(|two| two[1] - two[0]);
        assert!(apart.fold(0.0, f64::max) < 1.5 * 90.0 / many.len() as f64);
    }

    #[test]
    fn what_a_held_sheet_is_rewritten_with_pushes_out_no_real_jump_and_no_film_frame() {
        let rewritten = |every: usize, seconds: i64| {
            let steps = (0..60 * seconds).step_by(every);
            let steps: Vec<Value> = steps.map(|k| json!({"step": k})).collect();
            json!({"every": A_STEP, "steps": steps})
        };
        let mut jumps_once = rewritten(3, 90);
        jumps_once["steps"][400]["cut"] = json!([[0, 4]]);
        let on_its_own = posed(&jumps_once, false, 90.0, 10_000);
        assert!(sides(1_200..1_201).all(|t| on_its_own.contains(&t)));
        let beside_keys = posed(&rewritten(6, 60), true, 60.0, 1);
        let mut film_frames = (0..=3_600).map(|k| f64::from(k) * (1.0 / 60.0));
        assert!(film_frames.all(|t| beside_keys.contains(&t)));
    }
}
