//! Look regions (#462; tests/acceptance/462/README.md, The surface under test; canvas primitives:
//! Look `look@1`: regions and edges). One look per shot, the document's by default; a shot's
//! regions give what each one's mask (in 3D a box, cylinder or sphere item at its evaluated pose,
//! in 2D a rect or circle item's shape in page u) holds another look. Each look renders the whole
//! frame, then one composite pass on the device ([`Composite`], `regions.wgsl`) mixes them per
//! pixel by coverage that sums to one: a region's coverage passes from the outer look to its own
//! along the mask's boundary as seen, shaped by the edge (straight, torn, pixel or brush, the
//! incoming look's own by default) and seeded from the region, never from playback. Inside a
//! transition window both sides draw, each with its own looks, mixed by the transition's
//! progress. Status draws in every render from the document's status map after tone mapping, so
//! it is the same in each, and the mix leaves it exact. Outside a transition window at most two
//! looks draw in one frame: the check refuses a shot where a third would, naming the shot and the
//! time. `view3d` mixes its read-back renders, the live and canonical views their renders on the
//! device, and `film2d` its looks' 2D frames.

use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_motion::program::Program;
use deep_canvas_motion::shots::{Edge, Region, Transition};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Camera, Shape};
use deep_gpu::counted::CountedView as _;
use deep_gpu::counted::{Queue, Wgpu};
use deep_gpu::stamps::resolve_after_passes;
use serde_json::{json, Map, Value};

use crate::refused;

const FLICKS_PER_SECOND: i64 = 705_600_000;

/// A look the call names for shots and regions, as `view3d` reads its own `look`.
#[derive(Clone)]
pub struct Named {
    pub look: Look3,
    pub json: Value,
}

/// The call's `looks`, by name, each in `theme` where the call resolves its own look in one.
pub fn looks_of(call: &Value, theme: Option<&str>) -> Result<BTreeMap<String, Named>, Value> {
    let mut out = BTreeMap::new();
    let Some(all) = call.get("looks").filter(|l| !l.is_null()) else {
        return Ok(out);
    };
    let Some(all) = all.as_object() else {
        return Err(refused("bad_input", "looks maps names to look@1s"));
    };
    // #463: a name may give a pack look by its ID, from the call's packs.
    let manifests = crate::op_transition::manifests(call)?;
    let assets = crate::color_transform::assets_of(call);
    for (name, def) in all {
        let def = &match def {
            Value::String(id) => crate::look_ops::pack_look(id, &manifests).ok_or_else(|| {
                refused(
                    "look_unknown",
                    format!("looks/{name}: {id} isn't a look of the call's packs"),
                )
            })?,
            _ => def.clone(),
        };
        let json = theme.map_or_else(|| def.clone(), |t| crate::status::themed(def, t));
        let look = crate::color_transform::look_of(&json, &assets, &format!("looks/{name}"), None)?;
        out.insert(name.clone(), Named { look, json });
    }
    Ok(out)
}

/// A shot's looks: its own (`None`, the document's) and its regions.
struct ShotLooks {
    id: String,
    start: i64,
    end: i64,
    look: Option<String>,
    regions: Vec<Region>,
}

/// The document's shots and transition windows, as the motion program compiles them.
pub struct Timeline {
    shots: Vec<ShotLooks>,
    windows: Vec<Transition>,
    /// Each region's edge where it names none: the incoming look's own.
    edges: BTreeMap<String, Edge>,
    /// The document's frame rate, the frames the check reads.
    rate: (u32, u32),
}

/// One side of a frame: a shot's looks and its share of the frame.
pub struct Side<'a> {
    pub weight: f64,
    /// Its shot's ID; empty outside every shot.
    pub shot: &'a str,
    pub look: Option<&'a str>,
    pub regions: &'a [Region],
}

/// A mask's volume: its shape and world matrix (its size applied).
pub type Volume = (Shape, [[f64; 4]; 3]);

/// A look's own edge, from its definition: the edge it names (#463: an art@1 look's edge style),
/// else a pixel look's steps, a stroke look's brush, a physical look's straight line, and a
/// drawing's torn paper.
fn own_edge(def: &Value) -> Edge {
    if let Some(e) = def
        .get("edge")
        .and_then(Value::as_str)
        .and_then(Edge::named)
    {
        return e;
    }
    match def.get("basis").and_then(Value::as_str) {
        Some("indexed") => Edge::Pixel,
        _ if def.get("strokes").is_some_and(|s| !s.is_null()) => Edge::Brush,
        Some("physical") => Edge::Straight,
        _ => Edge::Torn,
    }
}

/// The document with each look's signature transition (`transition: {kind, span}`, Look
/// `look@1`) joining two shots where one ends as the next starts and they change look, no
/// transition of the document's joins them, and the incoming look names one that isn't a cut; or
/// `None` when no pair takes one.
fn signature_transitions<'a>(
    doc: &Map<String, Value>,
    def: &impl Fn(&str) -> Option<&'a Value>,
) -> Option<Map<String, Value>> {
    let shots = doc.get("shots")?.as_object()?;
    let joined = |a: &str, b: &str| {
        doc.get("transitions")
            .and_then(Value::as_object)
            .is_some_and(|t| t.values().any(|t| t["from"] == a && t["to"] == b))
    };
    let mut added = Map::new();
    for (a, sa) in shots {
        for (b, sb) in shots {
            let (Some(la), Some(lb)) = (sa["look"].as_str(), sb["look"].as_str()) else {
                continue;
            };
            if a == b || la == lb || sa["end"] != sb["start"] || joined(a, b) {
                continue;
            }
            let Some(tr) = def(lb).map(|d| &d["transition"]).filter(|t| t.is_object()) else {
                continue;
            };
            if tr["kind"] == "cut" {
                continue;
            }
            added.insert(
                format!("look_{a}_{b}"),
                json!({"from": a, "to": b, "kind": tr["kind"], "span": tr["span"]}),
            );
        }
    }
    if added.is_empty() {
        return None;
    }
    let mut out = doc.clone();
    let all = out
        .entry("transitions")
        .or_insert_with(|| Value::Object(Map::new()));
    all.as_object_mut()?.extend(added);
    Some(out)
}

impl Timeline {
    /// The document's timeline, or `None` when no shot names a look or a region. `def` gives a
    /// named look's definition; a look it doesn't know is refused, naming where.
    pub fn of<'a>(
        doc: &Value,
        def: impl Fn(&str) -> Option<&'a Value>,
    ) -> Result<Option<Timeline>, Value> {
        let names = |s: &Value| s.get("look").is_some() || s.get("regions").is_some();
        if !doc["shots"]
            .as_object()
            .is_some_and(|shots| shots.values().any(names))
        {
            return Ok(None);
        }
        let map = doc.as_object().expect("an object: it has shots");
        // #463: a look's signature transition joins two shots that meet and change look where no
        // transition of the document's does; one that doesn't fit its shots leaves the cut.
        let signed = signature_transitions(map, &def);
        let program = match signed.as_ref().map(Program::compile) {
            Some(Ok(p)) => p,
            _ => Program::compile(map).map_err(|r| refused(r.code, r.path))?,
        };
        let Some(plan) = program.shots.as_ref() else {
            return Ok(None);
        };
        let mut edges = BTreeMap::new();
        let mut shots = Vec::new();
        for s in &plan.shots {
            let known = |name: &str, path: String| -> Result<&Value, Value> {
                def(name).ok_or_else(|| refused("look_unknown", format!("{path}: {name}")))
            };
            if let Some(l) = &s.look {
                known(l, format!("shots/{}/look", s.id))?;
            }
            for (k, r) in s.regions.iter().enumerate() {
                let d = known(&r.look, format!("shots/{}/regions/{k}/look", s.id))?;
                edges.insert(r.look.clone(), own_edge(d));
            }
            shots.push(ShotLooks {
                id: s.id.clone(),
                start: s.start,
                end: s.end,
                look: s.look.clone(),
                regions: s.regions.clone(),
            });
        }
        Ok(Some(Timeline {
            shots,
            windows: plan
                .transitions
                .iter()
                .filter(|w| w.end > w.start)
                .cloned()
                .collect(),
            edges,
            rate: program.motion.frame_rate,
        }))
    }

    /// #466: the transition windows, in the plan's order.
    pub fn windows(&self) -> &[Transition] {
        &self.windows
    }

    /// The document's frame rate.
    pub fn rate(&self) -> (u32, u32) {
        self.rate
    }

    /// #466: window `i` placed so the frame `reveal` flicks into it lands on its cut.
    pub fn place(&mut self, i: usize, reveal: i64) {
        deep_canvas_motion::shots::placed(&mut self.windows[i], reveal);
    }

    /// #466: the operator transition whose window holds `t`, and its progress.
    pub fn operator_at(&self, t: i64) -> Option<(&Transition, f64)> {
        self.windows
            .iter()
            .find(|w| w.start <= t && t < w.end)
            .filter(|w| matches!(w.kind, deep_canvas_motion::shots::Kind::Operator(_)))
            .map(|w| (w, w.progress(t).clamp(0.0, 1.0)))
    }

    fn shot(&self, i: usize) -> Side<'_> {
        let s = &self.shots[i];
        Side {
            weight: 1.0,
            shot: &s.id,
            look: s.look.as_deref(),
            regions: &s.regions,
        }
    }

    /// What the frame at `t` draws: inside a transition window both its shots, by the
    /// transition's progress; else the shot whose span holds `t`; else the document's look.
    pub fn sides(&self, t: i64) -> Vec<Side<'_>> {
        if let Some(w) = self.windows.iter().find(|w| w.start <= t && t < w.end) {
            let p = w.progress(t).clamp(0.0, 1.0);
            let (mut a, mut b) = (self.shot(w.from), self.shot(w.to));
            a.weight = 1.0 - p;
            b.weight = p;
            return vec![a, b];
        }
        match self.shots.iter().rposition(|s| s.start <= t && t < s.end) {
            Some(i) => vec![self.shot(i)],
            None => vec![Side {
                weight: 1.0,
                shot: "",
                look: None,
                regions: &[],
            }],
        }
    }

    /// Whether a shot or a region names the look `name`.
    pub fn names(&self, name: &str) -> bool {
        self.shots
            .iter()
            .any(|s| s.look.as_deref() == Some(name) || s.regions.iter().any(|r| r.look == name))
    }

    /// The edge a region draws.
    pub fn edge(&self, r: &Region) -> Edge {
        r.edge
            .or_else(|| self.edges.get(&r.look).copied())
            .unwrap_or(Edge::Straight)
    }

    /// The check: at each frame of each shot outside every transition window, at the document's
    /// frame rate, the looks that draw (the shot's and each region's whose mask is in view) are
    /// at most two; a third is refused, naming the shot and the time. `at` evaluates how the
    /// frame sees and the volumes at a time.
    pub fn check(
        &self,
        mut at: impl FnMut(i64) -> Result<(Seen, BTreeMap<String, Volume>), Value>,
    ) -> Result<(), Value> {
        let rate = self.rate;
        for s in &self.shots {
            if s.regions.is_empty() {
                continue;
            }
            let mut k: i64 = 0;
            loop {
                let t = s.start
                    + (i128::from(k) * i128::from(FLICKS_PER_SECOND) * i128::from(rate.1)
                        / i128::from(rate.0.max(1))) as i64;
                if t >= s.end {
                    break;
                }
                k += 1;
                if self.windows.iter().any(|w| w.start <= t && t < w.end) {
                    continue;
                }
                let (seen, volumes) = at(t)?;
                let mut drawing: BTreeSet<Option<&str>> = BTreeSet::from([s.look.as_deref()]);
                for r in &s.regions {
                    let v = volume(&volumes, &r.mask, &s.id)?;
                    if in_view(&seen, &v) {
                        drawing.insert(Some(r.look.as_str()));
                    }
                }
                if drawing.len() > 2 {
                    let names: Vec<String> = drawing
                        .iter()
                        .map(|l| l.map_or_else(|| "document".to_string(), str::to_string))
                        .collect();
                    return Err(json!({
                        "code": "too_many_looks",
                        "issues": [{
                            "code": "look.three_in_frame",
                            "path": format!("shots/{}/regions", s.id),
                            "shot": s.id,
                            "t": t,
                            "looks": names,
                            "why": "at most two looks draw in one frame outside a transition window",
                        }],
                    }));
                }
            }
        }
        Ok(())
    }
}

/// A region's mask volume, refused when it names no box, cylinder or sphere (in 2D, no rect or
/// circle).
pub fn volume(volumes: &BTreeMap<String, Volume>, mask: &str, shot: &str) -> Result<Volume, Value> {
    volumes.get(mask).copied().ok_or_else(|| {
        refused(
            "mask_unresolved",
            format!(
                "shots/{shot}/regions: {mask} is no box, cylinder, sphere, rect or circle item"
            ),
        )
    })
}

/// How a frame sees its masks: through a 3D camera, or as a 2D film's page, where
/// `u = px ÷ k + offset` (`drawn::View::to_world`) on a frame of `size` px.
#[derive(Clone)]
pub enum Seen {
    Camera(Camera),
    Page {
        k: f64,
        offset: [f64; 2],
        size: [u32; 2],
    },
}

impl Seen {
    fn size(&self) -> [f64; 2] {
        match self {
            Seen::Camera(c) => c.size,
            Seen::Page { size, .. } => size.map(f64::from),
        }
    }

    /// Where the frame draws `p`, px; `None` at or behind a 3D camera's near plane.
    fn project(&self, p: [f64; 3]) -> Option<[f64; 2]> {
        match self {
            Seen::Camera(c) => c.project(p).filter(|q| q[2] > c.near).map(|q| [q[0], q[1]]),
            Seen::Page { k, offset, .. } => Some([(p[0] - offset[0]) * k, (p[1] - offset[1]) * k]),
        }
    }
}

/// A 2D film's evaluated masks in page u, by item ID: each rect and circle as a volume, its shape
/// lying in z = 0 with a depth no page point reaches the end of.
pub fn volumes_2d(items: &Map<String, Value>) -> BTreeMap<String, Volume> {
    const DEEP: f64 = 1e6;
    let num = |v: Option<&Value>, i: usize, d: f64| {
        v.and_then(|v| v.get(i))
            .and_then(Value::as_f64)
            .unwrap_or(d)
    };
    let mut out = BTreeMap::new();
    for (id, item) in items {
        let at = item.get("at");
        let (pos, rot, scale) = (
            at.and_then(|a| a.get("pos")),
            at.and_then(|a| a.get("rot")),
            at.and_then(|a| a.get("scale")),
        );
        let p = item.get("params");
        let (shape, centre, half) = match item.get("kind").and_then(Value::as_str) {
            Some("rect@1") => {
                let b = p.and_then(|p| p.get("box"));
                let [x, y, w, h] = [0, 1, 2, 3].map(|i| num(b, i, 0.0));
                (Shape::Box, [x + w / 2.0, y + h / 2.0], [w, h])
            }
            Some("circle@1") => {
                let c = p.and_then(|p| p.get("center"));
                let r = p
                    .and_then(|p| p.get("r"))
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0);
                (
                    Shape::Cylinder,
                    [num(c, 0, 0.0), num(c, 1, 0.0)],
                    [2.0 * r, 2.0 * r],
                )
            }
            _ => continue,
        };
        let (sx, sy) = (num(scale, 0, 1.0), num(scale, 1, 1.0));
        let a = num(rot, 2, 0.0).to_radians();
        let (c, sn) = (a.cos(), a.sin());
        let turn = |x: f64, y: f64| [x * c - y * sn, x * sn + y * c];
        let o = turn(centre[0] * sx, centre[1] * sy);
        let ex = turn(half[0] * sx, 0.0);
        let ey = turn(0.0, half[1] * sy);
        let t = [num(pos, 0, 0.0) + o[0], num(pos, 1, 0.0) + o[1]];
        // A circle is a cylinder whose axis (its local y) points out of the page.
        let m = match shape {
            Shape::Cylinder => [
                [ex[0], 0.0, ey[0], t[0]],
                [ex[1], 0.0, ey[1], t[1]],
                [0.0, DEEP, 0.0, 0.0],
            ],
            _ => [
                [ex[0], ey[0], 0.0, t[0]],
                [ex[1], ey[1], 0.0, t[1]],
                [0.0, 0.0, DEEP, 0.0],
            ],
        };
        out.insert(id.clone(), (shape, m));
    }
    out
}

fn inverse(m: &[[f64; 4]; 3]) -> Option<[[f64; 4]; 3]> {
    let a = |r: usize, c: usize| m[r][c];
    let det = a(0, 0) * (a(1, 1) * a(2, 2) - a(1, 2) * a(2, 1))
        - a(0, 1) * (a(1, 0) * a(2, 2) - a(1, 2) * a(2, 0))
        + a(0, 2) * (a(1, 0) * a(2, 1) - a(1, 1) * a(2, 0));
    if det.abs() < 1e-18 {
        return None;
    }
    let inv = |r: usize, c: usize| {
        let (r1, r2) = ((c + 1) % 3, (c + 2) % 3);
        let (c1, c2) = ((r + 1) % 3, (r + 2) % 3);
        (a(r1, c1) * a(r2, c2) - a(r1, c2) * a(r2, c1)) / det
    };
    let mut out = [[0.0; 4]; 3];
    for (r, row) in out.iter_mut().enumerate() {
        for (c, x) in row.iter_mut().take(3).enumerate() {
            *x = inv(r, c);
        }
        row[3] = -(0..3).map(|c| row[c] * m[c][3]).sum::<f64>();
    }
    Some(out)
}

fn apply(m: &[[f64; 4]; 3], p: [f64; 3]) -> [f64; 3] {
    std::array::from_fn(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}

fn axis_len(m: &[[f64; 4]; 3], c: usize) -> f64 {
    (m[0][c] * m[0][c] + m[1][c] * m[1][c] + m[2][c] * m[2][c]).sqrt()
}

/// The signed distance from `p` to the volume's surface, world m, negative inside.
fn signed_distance(v: &Volume, inv: &[[f64; 4]; 3], p: [f64; 3]) -> f64 {
    let (shape, m) = v;
    let q = apply(inv, p);
    let l = [axis_len(m, 0), axis_len(m, 1), axis_len(m, 2)];
    let boxed = |d: &[f64]| {
        let inside = d.iter().copied().fold(f64::MIN, f64::max);
        if inside <= 0.0 {
            inside
        } else {
            d.iter().map(|x| x.max(0.0).powi(2)).sum::<f64>().sqrt()
        }
    };
    match shape {
        Shape::Sphere => {
            (q[0] * q[0] + q[1] * q[1] + q[2] * q[2]).sqrt() * (l[0] + l[1] + l[2]) / 3.0
                - 0.5 * (l[0] + l[1] + l[2]) / 3.0
        }
        Shape::Cylinder => {
            let r = (q[0] * q[0] + q[2] * q[2]).sqrt();
            boxed(&[(r - 0.5) * (l[0] + l[2]) / 2.0, (q[1].abs() - 0.5) * l[1]])
        }
        _ => boxed(&[
            (q[0].abs() - 0.5) * l[0],
            (q[1].abs() - 0.5) * l[1],
            (q[2].abs() - 0.5) * l[2],
        ]),
    }
}

/// Whether any of the volume is in the frame.
pub fn in_view(seen: &Seen, v: &Volume) -> bool {
    let Some(inv) = inverse(&v.1) else {
        return false;
    };
    if let Seen::Camera(c) = seen {
        if signed_distance(v, &inv, c.eye) <= 0.0 {
            return true;
        }
    }
    let mut lo = [f64::INFINITY; 2];
    let mut hi = [f64::NEG_INFINITY; 2];
    let mut any = false;
    for c in 0..8 {
        let corner = [
            if c & 1 == 0 { -0.5 } else { 0.5 },
            if c & 2 == 0 { -0.5 } else { 0.5 },
            if c & 4 == 0 { -0.5 } else { 0.5 },
        ];
        let Some(p) = seen.project(apply(&v.1, corner)) else {
            continue;
        };
        any = true;
        for a in 0..2 {
            lo[a] = lo[a].min(p[a]);
            hi[a] = hi[a].max(p[a]);
        }
    }
    let size = seen.size();
    any && hi[0] >= 0.0 && lo[0] <= size[0] && hi[1] >= 0.0 && lo[1] <= size[1]
}

/// A look's key in a frame: `None` is the document's own.
pub type Key = Option<String>;

/// The looks a frame's sides draw: each side's own and each region's whose mask is in view.
pub fn keys_in_view(
    sides: &[Side<'_>],
    seen: &Seen,
    volumes: &BTreeMap<String, Volume>,
) -> Result<Vec<Key>, Value> {
    let mut keys: Vec<Key> = Vec::new();
    for side in sides {
        let base = side.look.map(str::to_string);
        if !keys.contains(&base) {
            keys.push(base);
        }
        for r in side.regions {
            let k = Some(r.look.clone());
            if !keys.contains(&k) && in_view(seen, &volume(volumes, &r.mask, side.shot)?) {
                keys.push(k);
            }
        }
    }
    Ok(keys)
}

/// The most looks one frame mixes: a transition window's two sides, each with a region in view.
const MOST_LOOKS: usize = 4;

deep_gpu::paired! { frame_u: "regions.wgsl", Frame;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct FrameU {
    eye: [f32; 4],
    right: [f32; 4],
    up: [f32; 4],
    forward: [f32; 4],
    view: [f32; 4],
    page: [f32; 4],
    size: [f32; 4],
    sides: [f32; 4],
    counts: [u32; 4],
    /// #463: where each look's render starts in the frame, px: looks 0 and 1, then 2 and 3.
    origins: [[f32; 4]; 2],
}
}

deep_gpu::paired! { region_u: "regions.wgsl", Region;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct RegionU {
    inv0: [f32; 4],
    inv1: [f32; 4],
    inv2: [f32; 4],
    lens: [f32; 4],
    centre: [f32; 4],
    tag: [u32; 4],
    seed_hi: [u32; 4],
    params: [f32; 4],
}
}

/// A frame's mix as the composite pass reads it: the looks it mixes, by key, in the order their
/// renders bind (the first side's own first), and each side's and region's share of the pass.
#[derive(Clone)]
pub struct Mix {
    pub keys: Vec<Key>,
    frame: FrameU,
    regions: Vec<RegionU>,
}

/// The frame at `t`'s mix: its sides and their regions in view as `seen` sees `volumes`. A
/// planted wrong program clips the outer look by its own copy of the edge, moved half the edge's
/// width outward.
pub fn mix(
    timeline: &Timeline,
    sides: &[Side<'_>],
    seen: &Seen,
    volumes: &BTreeMap<String, Volume>,
    t: i64,
    independent: bool,
) -> Result<Mix, Value> {
    let mut keys: Vec<Key> = Vec::new();
    let key_of = |keys: &mut Vec<Key>, k: Key| -> usize {
        match keys.iter().position(|x| *x == k) {
            Some(i) => i,
            None => {
                keys.push(k);
                keys.len() - 1
            }
        }
    };
    let f = |x: f64| x as f32;
    let mut regions = Vec::new();
    let mut bases = [0.0f32; 4];
    for (s, side) in sides.iter().enumerate().take(2) {
        bases[2 * s] = key_of(&mut keys, side.look.map(str::to_string)) as f32;
        bases[2 * s + 1] = f(side.weight);
        for r in side.regions {
            let v = volume(volumes, &r.mask, side.shot)?;
            if !in_view(seen, &v) {
                continue;
            }
            let Some(inv) = inverse(&v.1) else { continue };
            let key = key_of(&mut keys, Some(r.look.clone()));
            let edge = match timeline.edge(r) {
                Edge::Straight => 0,
                Edge::Torn => 1,
                Edge::Pixel => 2,
                Edge::Brush => 3,
            };
            let shape = match v.0 {
                Shape::Cylinder => 1.0,
                Shape::Sphere => 2.0,
                _ => 0.0,
            };
            let [inv0, inv1, inv2] = inv.map(|row| row.map(f));
            regions.push(RegionU {
                inv0,
                inv1,
                inv2,
                lens: [
                    f(axis_len(&v.1, 0)),
                    f(axis_len(&v.1, 1)),
                    f(axis_len(&v.1, 2)),
                    shape,
                ],
                centre: [f(v.1[0][3]), f(v.1[1][3]), f(v.1[2][3]), 0.0],
                tag: [edge, key as u32, s as u32, r.seed as u32],
                seed_hi: [(r.seed >> 32) as u32, 0, 0, 0],
                params: [f(r.width), 0.0, 0.0, 0.0],
            });
        }
    }
    if keys.len() > MOST_LOOKS {
        return Err(json!({
            "code": "too_many_looks",
            "issues": [{
                "code": "look.too_many_in_frame",
                "path": format!("shots/{}/regions", sides[0].shot),
                "shot": sides[0].shot,
                "t": t,
                "why": "a frame mixes at most four looks, two a side of a transition window",
            }],
        }));
    }
    let size = seen.size();
    let mut frame = FrameU {
        eye: [0.0; 4],
        right: [0.0; 4],
        up: [0.0; 4],
        forward: [0.0; 4],
        view: [0.0; 4],
        page: [0.0; 4],
        size: [f(size[0]), f(size[1]), 1.0, 1.0],
        sides: bases,
        counts: [
            0,
            regions.len() as u32,
            sides.len().min(2) as u32,
            u32::from(independent),
        ],
        origins: [[0.0; 4]; 2],
    };
    match seen {
        Seen::Camera(c) => {
            let v4 = |v: [f64; 3], w: f64| [f(v[0]), f(v[1]), f(v[2]), f(w)];
            frame.eye = v4(c.eye, if c.perspective { 1.0 } else { 0.0 });
            frame.right = v4(c.right, c.scale);
            frame.up = v4(c.up, c.near);
            let mapping = f64::from(c.mapping as u8);
            frame.forward = v4(c.forward, if c.perspective { mapping } else { c.far });
            frame.view = [f(c.centre[0]), f(c.centre[1]), f(c.roll[0]), f(c.roll[1])];
        }
        Seen::Page { k, offset, .. } => {
            frame.page = [f(1.0 / k), f(offset[0]), f(offset[1]), f(*k)];
            frame.counts[0] = 1;
        }
    }
    Ok(Mix {
        keys,
        frame,
        regions,
    })
}

impl Mix {
    /// #463: the look of index `j` was drawn from frame px `origin` on, at its crop's size.
    pub fn set_origin(&mut self, j: usize, origin: [u32; 2]) {
        if j < MOST_LOOKS {
            self.frame.origins[j / 2][2 * (j % 2)] = origin[0] as f32;
            self.frame.origins[j / 2][2 * (j % 2) + 1] = origin[1] as f32;
        }
    }
}

/// How far past where a 2D region's look can show its frame still draws, px: what its media and
/// paper read around a pixel (#463).
const CROP_MARGIN_2D: f64 = 48.0;
/// The grid a 2D crop's corner lies on, px (#463).
const CROP_GRID: f64 = 64.0;

/// #463: the px rectangle `[x, y, w, h]` of a 2D frame of `size` that the look `key` draws in:
/// the screen bounds of the masks of the regions that draw it, grown by each edge's width and
/// [`CROP_MARGIN_2D`]. A 2D region covers only pixels whose page point is within its edge of its
/// mask, so nothing outside shows the look. `None` where it can show anywhere: a side's own look,
/// or a 3D view.
pub fn crop_2d(
    sides: &[Side<'_>],
    seen: &Seen,
    volumes: &BTreeMap<String, Volume>,
    key: &Key,
) -> Result<Option<[u32; 4]>, Value> {
    let (Some(name), Seen::Page { size, .. }) = (key, seen) else {
        return Ok(None);
    };
    if sides.iter().any(|s| s.look == Some(name.as_str())) {
        return Ok(None);
    }
    let (mut lo, mut hi) = ([f64::INFINITY; 2], [f64::NEG_INFINITY; 2]);
    for side in sides {
        for r in side.regions.iter().filter(|r| &r.look == name) {
            let v = volume(volumes, &r.mask, side.shot)?;
            let grow = r.width + CROP_MARGIN_2D;
            for c in 0..8 {
                let corner = [0, 1, 2].map(|a| if c >> a & 1 == 0 { -0.5 } else { 0.5 });
                let Some(q) = seen.project(apply(&v.1, corner)) else {
                    return Ok(None);
                };
                for a in 0..2 {
                    lo[a] = lo[a].min(q[a] - grow);
                    hi[a] = hi[a].max(q[a] + grow);
                }
            }
        }
    }
    let at = |v: f64, n: u32| v.clamp(0.0, f64::from(n));
    // The corner on a 64 px grid, so the passes that read a look's coverage at reduced sizes
    // sample it at the same pixels as the whole frame does.
    let grid = |v: f64| (v / CROP_GRID).floor() * CROP_GRID;
    let (x0, y0) = (grid(at(lo[0], size[0])), grid(at(lo[1], size[1])));
    let (x1, y1) = (at(hi[0], size[0]).ceil(), at(hi[1], size[1]).ceil());
    if !(x0 < x1 && y0 < y1) {
        return Ok(None);
    }
    Ok(Some([
        x0 as u32,
        y0 as u32,
        (x1 - x0) as u32,
        (y1 - y0) as u32,
    ]))
}

/// What the composite reads a frame's view depths from.
pub enum Depth<'a> {
    /// A renderer's own depth target, reversed Z, and its size.
    Target(&'a wgpu::TextureView, [u32; 2]),
    /// View depths in m read back, `R32Float`, 0 where nothing drew, and their size.
    ViewZ(&'a wgpu::TextureView, [u32; 2]),
    /// A 2D frame's: none.
    None,
}

/// The composite pass on one device: its pipelines by how they read depth, made once each.
#[derive(Default)]
pub struct Composite {
    target: Option<(wgpu::BindGroupLayout, wgpu::RenderPipeline)>,
    view_z: Option<(wgpu::BindGroupLayout, wgpu::RenderPipeline)>,
    blank: Option<wgpu::TextureView>,
    /// #463: the bounds pass's layout and pipeline, built the first frame a region needs it.
    bounds: Option<(wgpu::BindGroupLayout, wgpu::ComputePipeline)>,
}

const SOURCE: &str = include_str!("regions.wgsl");
/// #463: the bounds pass, appended to the composite's own shader so it reads coverage as the
/// composite does.
const BOUNDS_SOURCE: &str = include_str!("regions_bounds.wgsl");
pub const PASS: &str = "look.regions";

/// The composite's shader over the depth it binds: the core's raw depth, or view z.
pub(crate) fn source(raw: bool) -> String {
    let depth = if raw {
        "texture_depth_2d;\nfn view_z(at: vec2<i32>) -> f32 { return from_depth(textureLoad(depth, at, 0)); }"
    } else {
        "texture_2d<f32>;\nfn view_z(at: vec2<i32>) -> f32 { return textureLoad(depth, at, 0).r; }"
    };
    SOURCE.replace("DEPTH;", depth) + deep_canvas::lens::WGSL
}

fn pipeline(device: &Wgpu, raw: bool) -> (wgpu::BindGroupLayout, wgpu::RenderPipeline) {
    let fs = wgpu::ShaderStages::FRAGMENT;
    let texture = |binding, sample_type| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: fs,
        ty: wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    };
    let float = wgpu::TextureSampleType::Float { filterable: false };
    let buffer = |binding, ty| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: fs,
        ty: wgpu::BindingType::Buffer {
            ty,
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    };
    let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(PASS),
        entries: &[
            buffer(0, wgpu::BufferBindingType::Uniform),
            buffer(1, wgpu::BufferBindingType::Storage { read_only: true }),
            texture(2, float),
            texture(3, float),
            texture(4, float),
            texture(5, float),
            texture(
                6,
                if raw {
                    wgpu::TextureSampleType::Depth
                } else {
                    float
                },
            ),
        ],
    });
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(PASS),
        source: wgpu::ShaderSource::Wgsl(source(raw).into()),
    });
    let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some(PASS),
        bind_group_layouts: &[Some(&layout)],
        immediate_size: 0,
    });
    let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(PASS),
        layout: Some(&pipeline_layout),
        vertex: wgpu::VertexState {
            module: &module,
            entry_point: Some("vs"),
            compilation_options: Default::default(),
            buffers: &[],
        },
        fragment: Some(wgpu::FragmentState {
            module: &module,
            entry_point: Some("fs"),
            compilation_options: Default::default(),
            targets: &[Some(deep_gpu::surface::FORMAT.into())],
        }),
        primitive: Default::default(),
        depth_stencil: None,
        multisample: Default::default(),
        multiview_mask: None,
        cache: None,
    });
    (layout, pipeline)
}

impl Composite {
    /// Records the mix of `renders` (one per key of `mix`, in its order, each the target's size
    /// and format) into `target`, reading view depths from `depth`.
    #[allow(clippy::too_many_arguments)]
    pub fn record(
        &mut self,
        device: &Wgpu,
        encoder: &mut wgpu::CommandEncoder,
        mix: &Mix,
        renders: &[&wgpu::TextureView],
        depth: Depth<'_>,
        target: &wgpu::TextureView,
        timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
    ) {
        self.record_within(
            device, encoder, mix, renders, depth, target, timestamps, None,
        );
    }

    /// [`Composite::record`] inside `within` (px `[x, y, w, h]`) alone, over what `target`
    /// already holds outside it (#463).
    #[allow(clippy::too_many_arguments)]
    pub fn record_within(
        &mut self,
        device: &Wgpu,
        encoder: &mut wgpu::CommandEncoder,
        mix: &Mix,
        renders: &[&wgpu::TextureView],
        depth: Depth<'_>,
        target: &wgpu::TextureView,
        timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
        within: Option<[u32; 4]>,
    ) {
        let mut frame = mix.frame;
        let (view, at) = match depth {
            Depth::Target(v, at) => (Some(v), at),
            Depth::ViewZ(v, at) => (Some(v), at),
            Depth::None => (None, [1, 1]),
        };
        if view.is_some() {
            frame.size[2] = at[0] as f32 / frame.size[0];
            frame.size[3] = at[1] as f32 / frame.size[1];
        }
        let raw = matches!(depth, Depth::Target(..));
        let slot = if raw {
            &mut self.target
        } else {
            &mut self.view_z
        };
        let (layout, pipeline) = slot.get_or_insert_with(|| pipeline(device, raw)).clone();
        let blank = self
            .blank
            .get_or_insert_with(|| {
                device
                    .create_texture(&wgpu::TextureDescriptor {
                        label: Some("look.regions no depth"),
                        size: wgpu::Extent3d {
                            width: 1,
                            height: 1,
                            depth_or_array_layers: 1,
                        },
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format: wgpu::TextureFormat::R32Float,
                        usage: wgpu::TextureUsages::TEXTURE_BINDING,
                        view_formats: &[],
                    })
                    .counted_view(&Default::default())
            })
            .clone();
        let init = |label, contents: &[u8], usage| {
            device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(label),
                contents,
                usage,
            })
        };
        let uniform = init(
            "look.regions frame",
            bytemuck::bytes_of(&frame),
            wgpu::BufferUsages::UNIFORM,
        );
        let none = [<RegionU as bytemuck::Zeroable>::zeroed()];
        let regions = init(
            "look.regions regions",
            bytemuck::cast_slice(if mix.regions.is_empty() {
                &none
            } else {
                &mix.regions
            }),
            wgpu::BufferUsages::STORAGE,
        );
        let look = |j: usize| renders.get(j).unwrap_or(&renders[0]);
        let depth_view = view.unwrap_or(&blank);
        let bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(PASS),
            layout: &layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: uniform.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: regions.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::TextureView(look(0)),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: wgpu::BindingResource::TextureView(look(1)),
                },
                wgpu::BindGroupEntry {
                    binding: 4,
                    resource: wgpu::BindingResource::TextureView(look(2)),
                },
                wgpu::BindGroupEntry {
                    binding: 5,
                    resource: wgpu::BindingResource::TextureView(look(3)),
                },
                wgpu::BindGroupEntry {
                    binding: 6,
                    resource: wgpu::BindingResource::TextureView(depth_view),
                },
            ],
        });
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some(PASS),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load: match within {
                        Some(_) => wgpu::LoadOp::Load,
                        None => wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    },
                    store: wgpu::StoreOp::Store,
                },
            })],
            timestamp_writes: timestamps,
            ..Default::default()
        });
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &bind, &[]);
        if let Some([x, y, w, h]) = within {
            pass.set_scissor_rect(x, y, w, h);
        }
        pass.draw(0..3, 0..1);
    }
}

/// A texture of the slot's format a look renders into for the composite to read: `size`, drawn
/// into and sampled.
pub fn scratch(device: &Wgpu, size: [u32; 2], label: &'static str) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some(label),
        size: wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: deep_gpu::surface::FORMAT,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT
            | wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::COPY_SRC
            | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    })
}

/// View depths read back (f32 a pixel, `size`) as the texture the composite reads: nothing drew
/// where the depth is infinite, 0, which the pass reads as open ground.
fn view_z_texture(device: &Wgpu, queue: &Queue, z: &[u8], size: [u32; 2]) -> wgpu::TextureView {
    let extent = wgpu::Extent3d {
        width: size[0],
        height: size[1],
        depth_or_array_layers: 1,
    };
    let t = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("look.regions view depth"),
        size: extent,
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::R32Float,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    });
    let finite: Vec<u8> = z
        .as_chunks::<4>()
        .0
        .iter()
        .flat_map(|b| {
            let v = f32::from_le_bytes(*b);
            (if v.is_finite() { v } else { 0.0 }).to_le_bytes()
        })
        .collect();
    queue.write_texture(
        t.as_image_copy(),
        &finite,
        wgpu::TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(4 * size[0]),
            rows_per_image: None,
        },
        extent,
    );
    t.counted_view(&Default::default())
}

/// #463: each look's bounds in a 3D frame, by its index in `mix.keys`: the px rectangle
/// `[x0, y0, x1, y1]` (inclusive) where a region gives it a share of the frame, as the composite
/// reads coverage from the frame's view depths `view_z`; `None` where none does. A look's side
/// covers its side whole, which this leaves to the caller.
pub fn bounds_read_back(
    device: &Wgpu,
    queue: &Queue,
    composite: &mut Composite,
    mix: &Mix,
    view_z: &[u8],
    size: [u32; 2],
) -> Result<Vec<Option<[u32; 4]>>, String> {
    let (layout, pipeline) = composite
        .bounds
        .get_or_insert_with(|| bounds_pipeline(device))
        .clone();
    let depth = view_z_texture(device, queue, view_z, size);
    let mut frame = mix.frame;
    frame.size[2] = 1.0;
    frame.size[3] = 1.0;
    let init = |label, contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents,
            usage,
        })
    };
    let uniform = init(
        "look.regions bounds frame",
        bytemuck::bytes_of(&frame),
        wgpu::BufferUsages::UNIFORM,
    );
    let none = [<RegionU as bytemuck::Zeroable>::zeroed()];
    let regions = init(
        "look.regions bounds regions",
        bytemuck::cast_slice(if mix.regions.is_empty() {
            &none
        } else {
            &mix.regions
        }),
        wgpu::BufferUsages::STORAGE,
    );
    let start: Vec<u32> = (0..MOST_LOOKS)
        .flat_map(|_| [u32::MAX, u32::MAX, 0, 0])
        .collect();
    let found = init(
        "look.regions bounds",
        bytemuck::cast_slice(&start),
        wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    );
    let bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("look.regions bounds"),
        layout: &layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: uniform.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: regions.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 6,
                resource: wgpu::BindingResource::TextureView(&depth),
            },
            wgpu::BindGroupEntry {
                binding: 7,
                resource: found.as_entire_binding(),
            },
        ],
    });
    let bytes = (start.len() * 4) as u64;
    let read = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("look.regions bounds read back"),
        size: bytes,
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("look.regions bounds"),
            timestamp_writes: None,
        });
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &bind, &[]);
        pass.dispatch_workgroups(size[0].div_ceil(8), size[1].div_ceil(8), 1);
    }
    encoder.copy_buffer_to_buffer(&found, 0, &read, 0, bytes);
    queue.submit(
        [encoder.finish()]
            .into_iter()
            .chain(deep_gpu::readback::to_host(device)),
    );
    let words: Vec<u32> =
        crate::print2d::map_rows(device, &read, bytes as usize, bytes as usize, 1)?
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| u32::from_le_bytes(*b))
            .collect();
    Ok(mix
        .keys
        .iter()
        .enumerate()
        .map(|(j, _)| {
            let b = &words[4 * j..4 * j + 4];
            (b[0] <= b[2] && b[1] <= b[3]).then(|| [b[0], b[1], b[2], b[3]])
        })
        .collect())
}

fn bounds_pipeline(device: &Wgpu) -> (wgpu::BindGroupLayout, wgpu::ComputePipeline) {
    let cs = wgpu::ShaderStages::COMPUTE;
    let buffer = |binding, ty| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: cs,
        ty: wgpu::BindingType::Buffer {
            ty,
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    };
    let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("look.regions bounds"),
        entries: &[
            buffer(0, wgpu::BufferBindingType::Uniform),
            buffer(1, wgpu::BufferBindingType::Storage { read_only: true }),
            wgpu::BindGroupLayoutEntry {
                binding: 6,
                visibility: cs,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: false },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            },
            buffer(7, wgpu::BufferBindingType::Storage { read_only: false }),
        ],
    });
    let source = format!("{}\n{BOUNDS_SOURCE}", source(false));
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("look.regions bounds"),
        source: wgpu::ShaderSource::Wgsl(source.into()),
    });
    let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("look.regions bounds"),
        bind_group_layouts: &[Some(&layout)],
        immediate_size: 0,
    });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("look.regions bounds"),
        layout: Some(&pipeline_layout),
        module: &module,
        entry_point: Some("cs_bounds"),
        compilation_options: Default::default(),
        cache: None,
    });
    (layout, pipeline)
}

/// `view3d`'s composite: its looks' read-back renders (BGRA rows, `size`, one per key of `mix`)
/// mixed on the device through the frame's view depths `view_z`, read back. With `profiler`
/// (#463) the composite pass is timed, and its GPU ms return beside the frame. With `within`
/// (px `[x, y, w, h]`, #463), outside which every look but the first has no share, the frame is
/// the first look's render there and the composite runs inside it alone.
#[allow(clippy::too_many_arguments)]
pub fn mix_read_back(
    device: &Wgpu,
    queue: &Queue,
    composite: &mut Composite,
    mix: &Mix,
    renders: &[&[u8]],
    view_z: Option<&[u8]>,
    size: [u32; 2],
    profiler: Option<deep_scene3d_render::Profiler>,
    within: Option<[u32; 4]>,
) -> Result<(Vec<u8>, Option<f64>), String> {
    let extent = wgpu::Extent3d {
        width: size[0],
        height: size[1],
        depth_or_array_layers: 1,
    };
    let upload = |texture: &wgpu::Texture, bytes: &[u8]| {
        queue.write_texture(
            texture.as_image_copy(),
            bytes,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(4 * size[0]),
                rows_per_image: None,
            },
            extent,
        );
    };
    let textures: Vec<wgpu::Texture> = renders
        .iter()
        .map(|bytes| {
            let t = scratch(device, size, "look.regions render");
            upload(&t, bytes);
            t
        })
        .collect();
    let views: Vec<wgpu::TextureView> = textures
        .iter()
        .map(|t| t.counted_view(&Default::default()))
        .collect();
    let depth = view_z.map(|z| view_z_texture(device, queue, z, size));
    let out = scratch(device, size, "look.regions mix");
    let out_view = out.counted_view(&Default::default());
    let mut encoder = device.create_command_encoder(&Default::default());
    let refs: Vec<&wgpu::TextureView> = views.iter().collect();
    let depth = depth
        .as_ref()
        .map_or(Depth::None, |d| Depth::ViewZ(d, size));
    if within.is_some() {
        encoder.copy_texture_to_texture(textures[0].as_image_copy(), out.as_image_copy(), extent);
    }
    let mut timer = profiler
        .as_ref()
        .map(|p| p.lock().unwrap_or_else(|e| e.into_inner()));
    match timer.as_mut() {
        Some(t) => {
            let q = t.begin_pass_query(COMPOSITE_PASS, &mut encoder);
            let ts = q.render_pass_timestamp_writes();
            composite.record_within(
                device,
                &mut encoder,
                mix,
                &refs,
                depth,
                &out_view,
                ts,
                within,
            );
            t.end_query(&mut encoder, q);
        }
        None => composite.record_within(
            device,
            &mut encoder,
            mix,
            &refs,
            depth,
            &out_view,
            None,
            within,
        ),
    }
    let row = (size[0] * 4).next_multiple_of(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT);
    let buffer = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("look.regions read back"),
        size: u64::from(row) * u64::from(size[1]),
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    encoder.copy_texture_to_buffer(
        out.as_image_copy(),
        wgpu::TexelCopyBufferInfo {
            buffer: &buffer,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(row),
                rows_per_image: None,
            },
        },
        extent,
    );
    queue.submit(
        [encoder.finish()]
            .into_iter()
            .chain(deep_gpu::readback::to_host(device)),
    );
    let bytes = crate::print2d::map_rows(
        device,
        &buffer,
        row as usize,
        (size[0] * 4) as usize,
        size[1] as usize,
    )?;
    let mut ms = None;
    if let Some(t) = timer.as_mut() {
        let wait = "regions::mix_read_back";
        resolve_after_passes(device, queue, wait, |enc| t.resolve_queries(enc));
        let _ = t.end_frame();
        let _ = deep_gpu::wait::poll(device, "regions::mix_read_back");
        while let Some(results) = t.process_finished_frame(queue.get_timestamp_period()) {
            if let Some(span) = results
                .iter()
                .filter(|r| r.label == COMPOSITE_PASS)
                .find_map(|r| r.time.clone())
            {
                ms = Some((span.end - span.start) * 1e3);
            }
        }
    }
    Ok((bytes, ms))
}

/// The composite's pass as a frame's timings name it (#463).
pub const COMPOSITE_PASS: &str = PASS;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_box_volume_measures_its_distance_in_metres() {
        let m = [
            [4.0, 0.0, 0.0, 2.0],
            [0.0, 3.0, 0.0, 0.5],
            [0.0, 0.0, 3.0, 0.0],
        ];
        let v = (Shape::Box, m);
        let inv = inverse(&m).unwrap();
        assert!((signed_distance(&v, &inv, [-1.0, 0.5, 0.0]) - 1.0).abs() < 1e-12);
        assert!((signed_distance(&v, &inv, [0.5, 0.5, 0.0]) + 0.5).abs() < 1e-12);
    }

    #[test]
    fn a_look_names_its_own_edge_before_one_is_derived() {
        assert_eq!(
            own_edge(&json!({"basis": "drawing", "edge": "pixel"})),
            Edge::Pixel
        );
        assert_eq!(own_edge(&json!({"basis": "drawing"})), Edge::Torn);
    }

    #[test]
    fn a_look_change_between_meeting_shots_takes_the_incoming_looks_transition() {
        let looks = json!({
            "a": {"transition": {"kind": "wipe", "span": "0.5s"}},
            "b": {"transition": {"kind": "cross_fade", "span": "0.8s"}},
        });
        let def = |n: &str| looks.get(n);
        let doc = json!({"shots": {
            "one": {"start": "0s", "end": "2s", "look": "a"},
            "two": {"start": "2s", "end": "4s", "look": "b"},
            "three": {"start": "5s", "end": "6s", "look": "a"},
        }});
        let signed = signature_transitions(doc.as_object().unwrap(), &def).expect("one pair meets");
        let added = signed["transitions"].as_object().unwrap();
        assert_eq!(added.len(), 1, "only the shots that meet and change look");
        assert_eq!(
            added["look_one_two"],
            json!({"from": "one", "to": "two", "kind": "cross_fade", "span": "0.8s"})
        );
        // A transition of the document's own between them keeps its place.
        let mut own = doc.clone();
        own["transitions"] = json!({"t": {"from": "one", "to": "two", "kind": "cut"}});
        assert!(signature_transitions(own.as_object().unwrap(), &def).is_none());
    }
}
