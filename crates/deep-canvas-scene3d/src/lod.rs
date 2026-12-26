//! Level of detail in 3D (issue #425; canvas primitives: Level of detail, Level of detail: levels
//! by error): each item's bands by its projected size in device px, a blend through
//! complementary masks inside a threshold's margin, and a mesh asset's index-only levels chosen by
//! their error projected through the view. Every choice is a pure function of the view the scene
//! was evaluated at, in f64 on the CPU: no session state, no time, no earlier frame.

use std::sync::Arc;

use deep_canvas::document::Issue;
use deep_canvas::ops;
use serde_json::Value;

use crate::geom::{Mesh, V3};
use crate::rounding::RoundedAs;
use crate::scene::{matmul, Affine3, Assets, Camera, Layer3, Motion, Refused, Scene, Shape, Solid};

/// The blend's buckets: inside a margin the less detailed band keeps `level` of every `OF`
/// pixels, by a hash of the pixel and the item.
pub const OF: u32 = 64;

/// The largest projected error a level may have, device px (each budget class's `lod_px`).
pub const LOD_PX: f64 = 1.0;

/// What a band draws.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Show {
    Full,
    Proxy,
    Box,
    Dot,
    LabelOnly,
    None,
}

impl Show {
    pub fn name(self) -> &'static str {
        match self {
            Show::Full => "full",
            Show::Proxy => "proxy",
            Show::Box => "box",
            Show::Dot => "dot",
            Show::LabelOnly => "label_only",
            Show::None => "none",
        }
    }

    fn parse(s: &str) -> Option<Show> {
        [
            Show::Full,
            Show::Proxy,
            Show::Box,
            Show::Dot,
            Show::LabelOnly,
            Show::None,
        ]
        .into_iter()
        .find(|b| b.name() == s)
    }
}

pub(crate) fn proxy_band(item: &Value, id: &str) -> Option<String> {
    let bands = item.pointer("/lod/bands")?.as_array()?;
    let k = bands.iter().position(|b| b["show"] == Show::Proxy.name())?;
    Some(format!("items/{id}/lod/bands/{k}/show"))
}

pub fn posed_proxies(doc: &Value, read: Assets<'_>) -> Vec<Issue> {
    let items = doc.get("items").and_then(Value::as_object);
    let files = (items.into_iter().flatten()).filter(|(_, item)| item["kind"] == "mesh.asset@1");
    files
        .filter_map(|(id, item)| {
            let at = proxy_band(item, id)?;
            if !crate::skinning::deforms(read, item) {
                return None;
            }
            let what = "a proxy doesn't bend, and this item is skinned or morphed";
            let found = Value::from(Show::Proxy.name());
            let mut issue = Issue::error("out_of_range", id, at, found, what);
            issue.fix =
                "Leave the band out: the simplify job's levels draw this item far off.".into();
            Some(issue)
        })
        .collect()
}

/// One mesh level: its mesh (the full one's vertices, its own indices), the hash the renderer
/// keys it by, and its error as a fraction of the mesh's extent.
#[derive(Clone, Debug, PartialEq)]
pub struct Level {
    pub mesh: Arc<Mesh>,
    pub hash: u64,
    pub error: f64,
}

/// An item's level of detail: its bands (largest `below_px` first) and margin, its bounds in its
/// own space, and its mesh's levels by error with the extent their errors are fractions of.
#[derive(Clone, Debug, PartialEq)]
pub struct Lod {
    pub bands: Vec<(f64, Show)>,
    pub margin: f64,
    pub bounds: [V3; 2],
    pub levels: Vec<Level>,
    pub extent: f64,
    /// The largest projected error a level may have, device px: the class's 1, or lower where
    /// the document's `budget.lod_px` lowers it.
    pub lod_px: f64,
    /// A proxy band's `params`: the share of triangles it keeps and the error it allows.
    pub proxy: Option<Proxy>,
    /// For a mesh without levels under a proxy band, the mesh its proxy is made from and the
    /// content key it is stored by. scene3d never simplifies (#2738): the renderer does.
    pub proxy_source: Option<(Arc<Mesh>, u64)>,
    /// That mesh's proxy, which the renderer makes once per content key before it resolves a
    /// view (`deep-scene3d-render`); none as a scene is evaluated.
    pub proxy_mesh: Option<Level>,
    /// A terrain plate's tile, its column and row (#2017): its levels' errors are in m, and
    /// project at its nearest point.
    pub tile: Option<[u32; 2]>,
}

/// A proxy band's `params` (Level of detail: proxies): `ratio`, the share of triangles kept,
/// and `error`, the deviation it allows as a fraction of the bounds.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Proxy {
    pub ratio: f64,
    pub error: Option<f64>,
}

/// An item's `lod` field as read: its bands, margin and proxy params.
pub struct Bands {
    pub bands: Vec<(f64, Show)>,
    pub margin: f64,
    pub proxy: Option<Proxy>,
}

/// The document's lod_px: each class's 1 device px, which `budget.lod_px` may only lower.
pub fn lod_px(doc: &serde_json::Map<String, Value>) -> f64 {
    doc.get("budget")
        .and_then(|b| b.get("lod_px"))
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite() && *v > 0.0)
        .map_or(LOD_PX, |v| v.min(LOD_PX))
}

/// A solid's mask inside a band margin: the blend level, whether it is the less detailed
/// band's draw, and whether it is a collection's pair, keyed by the pixel alone (#438).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Mask {
    pub level: u32,
    pub lower: bool,
    pub pair: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Inset {
    pub m: f64,
    pub beside_another_level: bool,
}

/// An item's `lod` field (`{bands: [{below_px, show, params}], margin = 0.1}`), or none.
pub fn bands_of(item: &Value, path: &str) -> Result<Option<Bands>, Refused> {
    let Some(lod) = item.get("lod").filter(|v| !v.is_null()) else {
        return Ok(None);
    };
    let bad = |p: &str| Refused {
        code: "out_of_range",
        path: format!("{path}/lod{p}"),
    };
    let mut bands = Vec::new();
    let mut proxy = None;
    for (i, b) in lod
        .get("bands")
        .and_then(Value::as_array)
        .ok_or_else(|| bad("/bands"))?
        .iter()
        .enumerate()
    {
        let below = b
            .get("below_px")
            .and_then(Value::as_f64)
            .filter(|v| v.is_finite() && *v > 0.0)
            .ok_or_else(|| bad(&format!("/bands/{i}/below_px")))?;
        let show = b
            .get("show")
            .and_then(Value::as_str)
            .and_then(Show::parse)
            .ok_or_else(|| bad(&format!("/bands/{i}/show")))?;
        if show == Show::Proxy {
            let num = |k: &str| b.pointer(&format!("/params/{k}")).and_then(Value::as_f64);
            let ratio = num("ratio").unwrap_or(0.5);
            if !(ratio > 0.0 && ratio <= 1.0) {
                return Err(bad(&format!("/bands/{i}/params/ratio")));
            }
            let error = num("error");
            if error.is_some_and(|e| e.is_nan() || e < 0.0) {
                return Err(bad(&format!("/bands/{i}/params/error")));
            }
            proxy = Some(Proxy { ratio, error });
        }
        bands.push((below, show));
    }
    bands.sort_by(|a, b| b.0.total_cmp(&a.0));
    let margin = match lod.get("margin") {
        None | Some(Value::Null) => 0.1,
        Some(m) => m
            .as_f64()
            .filter(|m| (0.0..1.0).contains(m))
            .ok_or_else(|| bad("/margin"))?,
    };
    Ok(Some(Bands {
        bands,
        margin,
        proxy,
    }))
}

/// What one item draws at a view.
#[derive(Clone, Debug, PartialEq)]
pub struct Choice {
    pub item: String,
    /// Its projected size, device px.
    pub size_px: f64,
    /// The bands it draws, the more detailed first; two inside a margin.
    pub bands: Vec<Show>,
    /// Inside a margin, the blend level of [`OF`].
    pub blend: Option<u32>,
    /// With levels: the level drawn, every level's projected error in device px, and the
    /// triangles the drawn bands hold.
    pub level: Option<usize>,
    pub errors_px: Option<Vec<f64>>,
    pub triangles: Option<u64>,
    /// With levels, the level the shadow passes draw: chosen by the light's projection, the
    /// camera's band kept.
    pub shadow_level: Option<usize>,
    /// A terrain plate's tile, its column and row (#2017).
    pub tile: Option<[u32; 2]>,
}

/// The item's world bounds' centre and largest extent, m.
fn world_bounds(model: &Affine3, lod: &Lod) -> (V3, f64) {
    let [lo, hi] = lod.bounds;
    let c = [0, 1, 2].map(|k| (lo[k] + hi[k]) / 2.0);
    let d = [0, 1, 2].map(|k| hi[k] - lo[k]);
    let centre = [0, 1, 2]
        .map(|r| model[r][0] * c[0] + model[r][1] * c[1] + model[r][2] * c[2] + model[r][3]);
    let extent = (0..3)
        .map(|r| (0..3).map(|k| model[r][k].abs() * d[k]).sum::<f64>())
        .fold(0.0, f64::max);
    (centre, extent)
}

/// Px per m at the item's centre, through the view.
fn px_per_m(camera: &Camera, centre: V3) -> f64 {
    camera.px_per_m(camera.to_view(centre)[2])
}

/// The item's projected size: its bounds' largest extent at its centre's depth, device px.
pub fn size_px(camera: &Camera, model: &Affine3, lod: &Lod) -> f64 {
    let (centre, extent) = world_bounds(model, lod);
    extent * px_per_m(camera, centre)
}

/// The bands at `size` px: one, or two inside a threshold's margin with the blend level, the
/// share of [`OF`] the less detailed band keeps, from 0 at the margin's top to `OF` at its foot.
pub fn bands_at(bands: &[(f64, Show)], margin: f64, size: f64) -> (Vec<Show>, Option<u32>) {
    let show = |k: usize| if k == 0 { Show::Full } else { bands[k - 1].1 };
    for (k, &(t, lower)) in bands.iter().enumerate() {
        let (lo, hi) = (t * (1.0 - margin), t * (1.0 + margin));
        if margin > 0.0 && size >= lo && size <= hi {
            return (vec![show(k), lower], Some(blend_level(lo, hi, size)));
        }
    }
    (
        vec![show(bands.iter().filter(|b| size < b.0).count())],
        None,
    )
}

pub fn blend_level(lo: f64, hi: f64, size: f64) -> u32 {
    let share = ((hi - size) / (hi - lo)).clamp(0.0, 1.0);
    (share * f64::from(OF)).round() as u32
}

/// Each level's error projected through the view at the item's centre, device px; a terrain
/// tile's at its nearest point (#2017).
pub fn errors_px(camera: &Camera, model: &Affine3, lod: &Lod) -> Vec<f64> {
    if lod.tile.is_some() {
        return errors_at(model, lod, nearest_px_per_m(camera, model, lod.bounds));
    }
    let (centre, _) = world_bounds(model, lod);
    errors_at(model, lod, px_per_m(camera, centre))
}

/// Px per m at the nearest point of `bounds` (#2017, as a chunk tree projects its chunks): at
/// the least view depth of its corners, held at the near plane, widened by the frame's corner,
/// where a ray leaves the view's axis most. A move of e m anywhere in the bounds moves its point
/// on screen by at most e times this.
pub fn nearest_px_per_m(camera: &Camera, model: &Affine3, bounds: [V3; 2]) -> f64 {
    if !camera.perspective {
        return camera.scale;
    }
    let camera = &camera.flat();
    let depth = nearest_depth(camera, model, bounds);
    let [w, h] = camera.size;
    let [cx, cy] = camera.centre;
    let corner = [(0.0, 0.0), (w, 0.0), (0.0, h), (w, h)]
        .map(|(x, y)| ops::hypot(x - cx, y - cy))
        .into_iter()
        .fold(0.0, f64::max)
        / camera.scale.max(1e-9);
    camera.px_per_m(depth) * ops::sqrt(1.0 + corner * corner)
}

fn nearest_depth(camera: &Camera, model: &Affine3, [lo, hi]: [V3; 2]) -> f64 {
    (0..8)
        .map(|c| {
            let p = [0, 1, 2].map(|k| if c & (1 << k) == 0 { lo[k] } else { hi[k] });
            camera.to_view(crate::scene::apply(model, p))[2]
        })
        .fold(f64::INFINITY, f64::min)
        .max(camera.near)
}

pub fn largest_scale(model: &Affine3) -> f64 {
    (0..3)
        .map(|c| ops::sqrt((0..3).map(|r| model[r][c] * model[r][c]).sum::<f64>()))
        .fold(0.0, f64::max)
}

/// Each level's error at `px_per_m` px per m, device px.
fn errors_at(model: &Affine3, lod: &Lod, px_per_m: f64) -> Vec<f64> {
    let k = lod.extent * largest_scale(model) * px_per_m;
    lod.levels.iter().map(|l| l.error * k).collect()
}

/// The coarsest level whose projected error is at most `lod_px`.
pub fn level_at(errors: &[f64], lod_px: f64) -> usize {
    errors.iter().rposition(|e| *e <= lod_px).unwrap_or(0)
}

/// Every item's choice at the scene's view, in layer and solid order.
pub fn select(scene: &Scene) -> Vec<Choice> {
    let mut out = Vec::new();
    for s in scene.layers.iter().flat_map(|l| &l.solids) {
        if let Some(lod) = &s.lod {
            out.push(choose(&scene.camera, s, lod, None));
        }
    }
    out
}

/// One item's choice at `camera`; `bands` given, from the caller's own rule, else by its size.
pub fn choose(
    camera: &Camera,
    s: &Solid,
    lod: &Lod,
    bands: Option<(Vec<Show>, Option<u32>)>,
) -> Choice {
    let size = size_px(camera, &s.model, lod);
    let (bands, blend) = bands.unwrap_or_else(|| bands_at(&lod.bands, lod.margin, size));
    let (level, errors_px) = if lod.levels.len() > 1 || lod.tile.is_some() {
        let e = errors_px(camera, &s.model, lod);
        (Some(level_at(&e, lod.lod_px)), Some(e))
    } else {
        (None, None)
    };
    let mut c = Choice {
        item: s.skin.as_ref().map_or(&s.id, |k| &k.item).clone(),
        size_px: size,
        bands,
        blend,
        level,
        errors_px,
        triangles: None,
        shadow_level: None,
        tile: lod.tile,
    };
    c.triangles = c.level.map(|l| triangles(&c, lod, l));
    c
}

/// Each leveled choice's shadow level: the coarsest level whose error, projected through the
/// key light's shadow map where the item is nearest (`texels_per_m` at its view depth), is at
/// most lod_px, and never finer than the level the camera draws, which receives the shadow: a
/// finer caster would shadow the coarser surface it stands out of. None where no map holds the
/// item's centre. Choices are in `select`'s order.
pub fn shadow_levels(
    scene: &Scene,
    choices: &mut [Choice],
    texels_per_m: impl Fn(f64) -> Option<f64>,
) {
    let solids = scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter_map(|s| Some((s, s.lod.as_ref()?)));
    for ((s, lod), c) in solids.zip(choices.iter_mut()) {
        // A terrain tile casts as it draws, so its shadow lands on its own surface (#2017).
        let Some(own) = c.level.filter(|_| lod.tile.is_none()) else {
            continue;
        };
        let (centre, _) = world_bounds(&s.model, lod);
        let nearest = nearest_depth(&scene.camera, &s.model, lod.bounds);
        c.shadow_level = texels_per_m(scene.camera.to_view(centre)[2])
            .and_then(|_| texels_per_m(nearest))
            .map(|k| level_at(&errors_at(&s.model, lod, k), lod.lod_px).max(own));
    }
}

/// The triangles a choice draws at mesh level `level`.
pub fn triangles(c: &Choice, lod: &Lod, level: usize) -> u64 {
    c.bands
        .iter()
        .map(|b| match b {
            Show::Full => lod.levels[level].mesh.triangles() as u64,
            Show::Proxy => proxy_level(lod, Some(level)).map_or(0, |l| l.mesh.triangles() as u64),
            Show::Box => 12,
            _ => 0,
        })
        .sum()
}

/// The scene with each item drawn as its choice says, in `choices`' order: its level's mesh, its
/// box, or a dot, and inside a margin both bands, each masked.
pub fn resolve(scene: &mut Scene, choices: &[Choice]) {
    // #506: a nested view resolves its own levels from the layers as they were.
    if scene.sources.is_none() && !scene.views.is_empty() {
        scene.sources = Some(std::sync::Arc::new(scene.layers.clone()));
    }
    let moves = scene.motion.is_some() || scene.velocity.is_some();
    let given = if moves { scene.places() } else { Vec::new() };
    let mut from: Vec<usize> = Vec::with_capacity(given.len());
    let mut before = 0;
    let mut next = choices.iter();
    let camera = scene.camera.clone();
    for layer in &mut scene.layers {
        let first = before;
        before += layer.solids.len();
        let ranks = resolve_layer(&camera, layer, &mut next);
        from.extend(ranks.into_iter().map(|rank| first + rank));
    }
    let carried =
        |m: &Option<Arc<Motion>>| (m.as_ref()).map(|m| Arc::new(m.carried(&given, &from, scene)));
    (scene.motion, scene.velocity) = (carried(&scene.motion), carried(&scene.velocity));
}

pub(crate) fn resolve_layer(
    camera: &Camera,
    layer: &mut Layer3,
    next: &mut std::slice::Iter<'_, Choice>,
) -> Vec<usize> {
    if layer.solids.iter().all(|s| s.lod.is_none()) {
        return (0..layer.solids.len()).collect();
    }
    let solids = std::mem::take(&mut layer.solids);
    let mut from = Vec::with_capacity(solids.len());
    for (rank, s) in solids.into_iter().enumerate() {
        let Some(lod) = s.lod.clone() else {
            layer.solids.push(s);
            from.push(rank);
            continue;
        };
        let Some(c) = next.next() else { break };
        let two = c.bands.len() == 2;
        let halves: Vec<Option<Solid>> = (c.bands.iter())
            .map(|show| drawn(camera, &s, &lod, *show, c.level))
            .collect();
        let beside_another_level = match (&c.bands[..], &halves[..]) {
            ([Show::Full | Show::Proxy, Show::Full | Show::Proxy], [Some(a), Some(b)])
                if a.shape != b.shape =>
            {
                Some(Inset {
                    m: a.inset.m.max(b.inset.m),
                    beside_another_level: true,
                })
            }
            _ => None,
        };
        for (k, (show, half)) in c.bands.iter().zip(halves).enumerate() {
            let mask = c.blend.filter(|_| two).map(|level| Mask {
                level,
                lower: k == 1,
                pair: false,
            });
            if let Some(mut d) = half {
                d.mask = mask;
                d.inset = beside_another_level.unwrap_or(d.inset);
                // The shadow passes draw the level the light's projection chose (#425).
                let shadow = c
                    .shadow_level
                    .filter(|_| d.cast_shadow && matches!(show, Show::Full | Show::Proxy))
                    .and_then(|l| drawn(camera, &s, &lod, *show, Some(l)))
                    .filter(|sh| sh.shape != d.shape);
                if let Some(mut sh) = shadow {
                    d.cast_shadow = false;
                    sh.mask = mask;
                    sh.cast_only = true;
                    layer.solids.push(sh);
                    from.push(rank);
                }
                layer.solids.push(d);
                from.push(rank);
            }
        }
    }
    from
}

/// What one band draws of a solid.
fn drawn(camera: &Camera, s: &Solid, lod: &Lod, show: Show, level: Option<usize>) -> Option<Solid> {
    let mut d = s.clone();
    match show {
        Show::Full | Show::Proxy => {
            let level = match show {
                Show::Full => level.and_then(|l| lod.levels.get(l)),
                _ => proxy_level(lod, level),
            };
            if let Some(l) = level {
                d.mesh = Some(l.mesh.clone());
                d.shape = Shape::Built(l.hash);
                if show == Show::Proxy {
                    d.skin = None;
                }
                if lod.tile.is_none() {
                    d.inset.m = l.error * lod.extent;
                }
            }
        }
        Show::Box | Show::Dot => {
            let [lo, hi] = lod.bounds;
            let size = if show == Show::Box {
                [0, 1, 2].map(|k| (hi[k] - lo[k]).max(1e-6))
            } else {
                // A dot 4 px across at the item's centre.
                let (centre, _) = world_bounds(&s.model, lod);
                let m = 4.0 / px_per_m(camera, centre).max(1e-9);
                let scale = (0..3)
                    .map(|c| ops::sqrt((0..3).map(|r| ops::powi(s.model[r][c], 2)).sum::<f64>()))
                    .fold(0.0, f64::max)
                    .max(1e-9);
                [m / scale; 3]
            };
            let c = [0, 1, 2].map(|k| (lo[k] + hi[k]) / 2.0);
            d.model = matmul(
                &s.model,
                &[
                    [size[0], 0.0, 0.0, c[0]],
                    [0.0, size[1], 0.0, c[1]],
                    [0.0, 0.0, size[2], c[2]],
                ],
            );
            d.shape = if show == Show::Box {
                Shape::Box
            } else {
                Shape::Sphere
            };
            d.mesh = None;
            d.stroke = None;
        }
        Show::LabelOnly | Show::None => return None,
    }
    d.lod = None;
    Some(d)
}

/// What a proxy band draws: of a mesh with levels, the coarser of the level by error and the
/// coarsest level that keeps at least the proxy's share of triangles within its error; of a mesh
/// without, its proxy mesh; none for a primitive, which draws in full.
fn proxy_level(lod: &Lod, level: Option<usize>) -> Option<&Level> {
    let p = lod.proxy?;
    if lod.levels.len() > 1 {
        let full = lod.levels[0].mesh.triangles() as f64;
        let by_ratio = lod
            .levels
            .iter()
            .rposition(|l| {
                l.mesh.triangles() as f64 >= p.ratio * full && p.error.is_none_or(|e| l.error <= e)
            })
            .unwrap_or(0);
        return lod.levels.get(by_ratio.max(level.unwrap_or(0)));
    }
    lod.proxy_mesh.as_ref()
}

/// A mesh's levels as the simplify job stored them (`Mesh::lods`), each a mesh over the full
/// one's vertices keyed by `hash`'s level, the full mesh first at error 0.
pub fn levels(mesh: &Arc<Mesh>, hash: u64) -> Vec<Level> {
    let finest = Level {
        mesh: mesh.clone(),
        hash,
        error: 0.0,
    };
    let whole = RoundedAs::of(mesh);
    let coarse = (mesh.lods.iter().zip(1u64..)).map(|((i, off), k)| {
        let hash = hash ^ (k << 56) ^ k;
        coarser((mesh, &whole), i, *off, mesh.lod_extent, hash)
    });
    std::iter::once(finest).chain(coarse).collect()
}

pub fn coarser(
    (mesh, whole): (&Mesh, &RoundedAs),
    indices: &[u32],
    error: f64,
    extent: f64,
    hash: u64,
) -> Level {
    let tint = |(name, _): &(&String, &Vec<f64>)| name.starts_with("color.");
    let mut m = Mesh {
        positions: mesh.positions.clone(),
        normals: mesh.normals.clone(),
        uv0: mesh.uv0.clone(),
        uv1: mesh.uv1.clone(),
        tangents: mesh.tangents.clone(),
        cycle: mesh.cycle.clone(),
        attributes: (mesh.attributes.iter().filter(tint))
            .map(|(name, lane)| (name.clone(), lane.clone()))
            .collect(),
        rounded_as: Some(whole.off_by(error * extent)),
        ..Mesh::default()
    };
    for t in indices.as_chunks::<3>().0 {
        m.tri(t[0], t[1], t[2], 0);
    }
    Level {
        mesh: Arc::new(m),
        hash,
        error,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::look::Look3;
    use crate::scene::{evaluate, Labels, MotionSolid};
    use serde_json::json;

    /// A 64-segment ball 10 m from the camera, with `lod` as given, under `budget`.
    fn scene(lod: Value, budget: Value) -> Scene {
        let look = Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff"}}))
            .expect("the look reads");
        let doc = json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [320, 240],
            "camera": "cam", "budget": budget,
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 10], "fov": 40}},
                "ball": {"id": "ball", "kind": "ball@1", "layer": "main", "name": "B", "order": "a1",
                    "params": {"radius": 1, "segments": 64, "paint": {"fill": {"role": "block"}}}, "lod": lod},
            }
        });
        evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates")
    }

    fn ball(scene: &Scene) -> &Solid {
        scene.layers[0]
            .solids
            .iter()
            .find(|s| s.id == "ball")
            .expect("the ball")
    }

    #[test]
    fn a_document_may_only_lower_lod_px() {
        let px = |lod_px: f64| {
            ball(&scene(
                json!({"bands": []}),
                json!({"class": "showpiece", "lod_px": lod_px}),
            ))
            .lod
            .as_ref()
            .expect("its lod")
            .lod_px
        };
        assert_eq!(px(0.5), 0.5);
        assert_eq!(px(4.0), LOD_PX);
    }

    fn rounded(x: f64) -> f64 {
        (x * 1e6).round() / 1e6
    }

    #[test]
    fn a_ball_and_the_box_it_turns_into_travel_together_each_at_its_own_size() {
        let half_way = json!({"bands": [{"below_px": 88, "show": "box"}], "margin": 0.1});
        let mut s = scene(half_way, json!({"class": "work_product"}));
        let [open, close] = [-1.0, 1.0].map(|x| {
            let mut place = ball(&s).model;
            place[0][3] = x;
            place
        });
        let travel = MotionSolid {
            open,
            close,
            meshes: None,
        };
        s.velocity = Some(Arc::new(Motion {
            open: s.camera.clone(),
            close: s.camera.clone(),
            solids: [("ball".to_string(), travel)].into(),
            taps: 16,
            max_px: 32.0,
            tile_px: 20,
        }));
        let choices = select(&s);
        assert_eq!(choices[0].bands, [Show::Full, Show::Box]);
        resolve(&mut s, &choices);
        let solids = &s.velocity.as_ref().expect("the travel").solids;
        let placed: Vec<[(f64, f64); 3]> = (s.keyed_solids())
            .map(|(key, drawn)| (&solids[&*key], drawn.model))
            .map(|(m, at)| [m.open, at, m.close].map(|place| [place[0][0], place[0][3]]))
            .map(|places| places.map(|[size, x]| (rounded(size), rounded(x))))
            .collect();
        let moved = |size: f64| [(size, -1.0), (size, 0.0), (size, 1.0)];
        assert_eq!(placed, [moved(1.0), moved(2.0)]);
    }

    #[test]
    fn a_ray_meets_the_finer_shape_of_a_pair_and_the_coarser_where_the_finer_draws_nothing() {
        let shapes = |finer: &str| -> Vec<Shape> {
            let bands = json!([{"below_px": 1000, "show": finer}, {"below_px": 88, "show": "box"}]);
            let lod = json!({"bands": bands, "margin": 0.1});
            let mut s = scene(lod, json!({"class": "work_product"}));
            let choices = select(&s);
            assert_eq!(choices[0].bands.len(), 2);
            resolve(&mut s, &choices);
            s.traced_solids().map(|s| s.shape).collect()
        };
        assert_eq!(shapes("label_only"), [Shape::Box]);
        assert_eq!(shapes("none"), [Shape::Box]);
        let mesh = shapes("proxy");
        assert!(mesh.len() == 1 && mesh[0] != Shape::Box, "{mesh:?}");
    }

    fn leveled(s: &mut Scene) -> Arc<Mesh> {
        // Give the ball a second, coarser level over its own vertices: every other triangle.
        let solid = &mut s.layers[0].solids[0];
        let mesh = solid.mesh.clone().expect("a built mesh");
        let mut leveled = (*mesh).clone();
        let half: Vec<u32> = mesh
            .indices
            .as_chunks::<3>()
            .0
            .iter()
            .step_by(2)
            .flatten()
            .copied()
            .collect();
        leveled.lods = vec![(half, 0.1)];
        leveled.lod_extent = 2.0;
        let hash = 7;
        solid.lod = Some(Arc::new(Lod {
            bands: Vec::new(),
            margin: 0.1,
            bounds: mesh.bounds(),
            levels: levels(&Arc::new(leveled), hash),
            extent: 2.0,
            lod_px: LOD_PX,
            proxy: None,
            proxy_source: None,
            proxy_mesh: None,
            tile: None,
        }));
        mesh
    }

    fn change(s: &mut Scene, change: impl Fn(&mut Lod)) {
        let lod = s.layers[0].solids[0].lod.as_mut();
        change(Arc::make_mut(lod.expect("the ball's levels")));
    }

    fn what_casts_and_how_far_off(level: usize, of: impl Fn(&mut Lod)) -> Vec<(bool, f64, bool)> {
        let mut s = scene(json!({"bands": []}), json!({"class": "work_product"}));
        leveled(&mut s);
        change(&mut s, of);
        let mut choices = select(&s);
        choices[0].level = Some(level);
        shadow_levels(&s, &mut choices, |_| Some(1000.0));
        resolve(&mut s, &choices);
        (s.layers[0].solids.iter().filter(|x| x.id == "ball"))
            .map(|x| {
                let Inset {
                    m,
                    beside_another_level,
                } = x.inset;
                (x.cast_shadow && !x.cast_only, m, beside_another_level)
            })
            .collect()
    }

    #[test]
    fn a_drawn_level_casts_as_it_is_drawn_and_tells_how_far_off_the_finest_it_is() {
        let as_it_is = |_: &mut Lod| {};
        let finest = what_casts_and_how_far_off(0, as_it_is);
        assert_eq!(finest, [(true, 0.0, false)]);
        let coarse = what_casts_and_how_far_off(1, as_it_is);
        assert_eq!(coarse, [(true, 0.2, false)]);
        let proxy = what_casts_and_how_far_off(0, |lod| {
            lod.bands = vec![(4000.0, Show::Proxy)];
            lod.proxy = Some(Proxy {
                ratio: 0.5,
                error: None,
            });
        });
        assert_eq!(proxy, [(true, 0.2, false)]);
        let blended_with = |level: usize, other: Show| {
            what_casts_and_how_far_off(level, |lod| {
                lod.bands = vec![(66.0, other)];
                lod.margin = 0.9;
                lod.proxy = Some(Proxy {
                    ratio: 0.5,
                    error: None,
                });
            })
        };
        assert_eq!(blended_with(0, Show::Proxy), [(true, 0.2, true); 2]);
        assert_eq!(blended_with(1, Show::Proxy), [(true, 0.2, false); 2]);
        let (level, boxed) = ((true, 0.2, false), (true, 0.0, false));
        assert_eq!(blended_with(1, Show::Box), [level, boxed]);
        let tile_of_a_terrain = what_casts_and_how_far_off(1, |lod| lod.tile = Some([0, 0]));
        assert_eq!(tile_of_a_terrain, [(true, 0.0, false)]);
    }

    #[test]
    fn a_light_picks_the_level_its_map_shows_where_the_solid_is_nearest() {
        let mut s = scene(json!({"bands": []}), json!({"class": "work_product"}));
        leveled(&mut s);
        change(&mut s, |lod| lod.levels[1].error = 0.005);
        for row in &mut s.layers[0].solids[0].model {
            row[2] *= 8.0;
        }
        let picked = |texels_per_m: fn(f64) -> Option<f64>| {
            let mut choices = select(&s);
            choices[0].level = Some(0);
            shadow_levels(&s, &mut choices, texels_per_m);
            choices[0].shadow_level
        };
        assert_eq!(picked(|_| Some(2.0)), Some(1));
        let finer_beside_the_camera = |depth| Some(if depth < 5.0 { 1000.0 } else { 2.0 });
        assert_eq!(picked(finer_beside_the_camera), Some(0));
        let only_beside_the_camera = |depth| (depth < 5.0).then_some(2.0);
        assert_eq!(picked(only_beside_the_camera), None);
    }

    #[test]
    fn the_shadow_passes_draw_the_level_the_light_projection_chose() {
        let mut s = scene(json!({"bands": []}), json!({"class": "work_product"}));
        let mesh = leveled(&mut s);
        let mut choices = select(&s);
        // At 10 m the camera has about 33 px per m, so level 1's error (0.1 of 2 m) is 6.6 px and
        // it draws level 0; a shadow map of 2 texels per m sees 0.4 texels and draws level 1.
        assert_eq!(choices[0].level, Some(0));
        shadow_levels(&s, &mut choices, |_| Some(2.0));
        assert_eq!(choices[0].shadow_level, Some(1));
        // A light that wants a finer level than the camera's draws the camera's own.
        let mut close = select(&s);
        close[0].level = Some(1);
        shadow_levels(&s, &mut close, |_| Some(1000.0));
        assert_eq!(close[0].shadow_level, Some(1));
        resolve(&mut s, &choices);
        let drawn: Vec<&Solid> = s.layers[0]
            .solids
            .iter()
            .filter(|x| x.id == "ball")
            .collect();
        let caster = drawn
            .iter()
            .find(|x| x.cast_only)
            .expect("a cast-only level");
        let seen = drawn
            .iter()
            .find(|x| !x.cast_only)
            .expect("the camera's level");
        assert!(
            !seen.cast_shadow,
            "the camera's level casts no shadow of its own"
        );
        assert_eq!(
            caster.mesh.as_ref().map(|m| m.triangles()),
            Some(mesh.triangles() / 2)
        );
        assert!(
            (caster.inset.m - 0.2).abs() < 1e-12,
            "inset by its error, {}",
            caster.inset.m
        );
        assert_eq!(
            seen.mesh.as_ref().map(|m| m.triangles()),
            Some(mesh.triangles())
        );
    }
}
