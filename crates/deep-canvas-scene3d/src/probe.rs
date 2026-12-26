//! Light probes (issue #427; canvas primitives: Light probe `light.probe@1`): a reflection
//! probe's capture and an irradiance probe's bake, each made on the CPU in pinned math from what
//! the probe sees at its centre (the lights, the sky and the solids around it), and kept as bytes
//! the probes diagnostic mode names by hash and shades its sphere from. Nothing here is per frame
//! or from the camera, and a probe draws nothing in the look.
//!
//! The data: an irradiance probe holds 9 spherical-harmonic coefficients of its incoming light,
//! RGB each, as 27 little-endian f32 (coefficient-major); a reflection probe holds six cube faces
//! of [`FACE`] × [`FACE`] texels of radiance, RGB each, little-endian f32, in the faces' order
//! +X, −X, +Y, −Y, +Z, −Z. Each is prefixed with its type's tag, so two probes that see the same
//! light never share data across types.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::camera::Vec3;
use deep_canvas::grammar::{Time, TimeContext};
use deep_canvas::ops::{cos, powi, sin, sqrt};
use serde_json::Value;

use crate::light::{Light, LightKind};
use crate::scene::{Layer3, Refused, Shape};

/// A reflection capture's face size, texels.
pub const FACE: usize = 8;
/// The directions an irradiance bake gathers the environment and the solids over.
const RAYS: usize = 128;
/// The most probes of each type a document holds (`budget.probes`).
pub const MAX_REFLECTION: usize = 8;
pub const MAX_IRRADIANCE: usize = 4;
pub const MAX_TIMES: usize = 3;
/// The ambient light from above and below with no `sky@1`, linear RGB.
const AMBIENT: [Vec3; 2] = [[0.2, 0.2, 0.22], [0.08, 0.08, 0.08]];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProbeKind {
    Irradiance,
    Reflection,
}

impl ProbeKind {
    pub fn name(self) -> &'static str {
        match self {
            ProbeKind::Irradiance => "irradiance",
            ProbeKind::Reflection => "reflection",
        }
    }
}

/// One probe at t: where it is in the world and the data it shades from.
#[derive(Clone, Debug, PartialEq)]
pub struct Probe {
    pub id: String,
    pub kind: ProbeKind,
    /// Its centre in world m.
    pub pos: Vec3,
    /// Its influence volume, m.
    pub size: Vec3,
    pub shape: ProbeShape,
    pub falloff: f64,
    pub priority: f64,
    pub reflection: Option<Reflection>,
    /// Its capture or bake, as described in the module docs.
    pub data: Arc<Vec<u8>>,
    pub irradiance: Option<Irradiance>,
    pub times: Vec<i64>,
    pub mix: Mix,
    pub blend: (usize, usize, f64),
    pub at_times: Vec<Arc<crate::scene::Scene>>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Mix {
    ByTime,
    Channel(f64),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Irradiance {
    pub spacing: f64,
    pub bounces: u32,
    pub rays: u32,
    pub include: Option<Vec<String>>,
    pub bake: Option<String>,
    pub bias: f64,
    pub validity: f64,
}

pub const MAX_CELLS: u32 = 64;
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProbeShape {
    Box,
    Ellipsoid,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Reflection {
    pub parallax: bool,
    pub resolution: u32,
    pub include: Option<(String, BTreeSet<String>)>,
    pub far: f64,
    pub shadows: bool,
    pub receivers: Vec<String>,
    pub receiver_bit: u32,
}

impl Reflection {
    pub fn includes(&self, id: &str) -> bool {
        let item = id.split('#').next().unwrap_or(id);
        self.include
            .as_ref()
            .is_none_or(|(_, members)| members.contains(item))
    }
}

/// A probe item's fields, read before the scene's lights are known.
pub struct Wanted {
    pub id: String,
    pub kind: ProbeKind,
    pub pos: Vec3,
    pub size: Vec3,
    pub shape: ProbeShape,
    pub falloff: f64,
    pub priority: f64,
    pub irradiance: Option<Irradiance>,
    pub reflection: Option<Reflection>,
    pub times: Vec<i64>,
    pub mix: Mix,
}

fn bad<T>(path: String) -> Result<T, Refused> {
    Err(Refused {
        code: "out_of_range",
        path,
    })
}

/// A `light.probe@1` item's fields at its world centre `pos`.
pub fn read(
    id: &str,
    params: &Value,
    pos: Vec3,
    path: &str,
    clock: (&TimeContext, i64),
) -> Result<Wanted, Refused> {
    let kind = match params.get("type").and_then(Value::as_str) {
        Some("irradiance") => ProbeKind::Irradiance,
        Some("reflection") | None => ProbeKind::Reflection,
        Some(_) => return bad(format!("{path}/type")),
    };
    let size = match params.get("size") {
        None => [4.0, 3.0, 4.0],
        Some(v) => {
            let s: Option<Vec<f64>> = v
                .as_array()
                .map(|a| a.iter().map(Value::as_f64).collect::<Option<_>>())
                .unwrap_or(None);
            match s.as_deref() {
                Some([x, y, z]) if *x > 0.0 && *y > 0.0 && *z > 0.0 => [*x, *y, *z],
                _ => return bad(format!("{path}/size")),
            }
        }
    };
    let shape = match params.get("shape").and_then(Value::as_str) {
        None | Some("box") => ProbeShape::Box,
        Some("ellipsoid") => ProbeShape::Ellipsoid,
        Some(_) => return bad(format!("{path}/shape")),
    };
    let falloff = params.get("falloff").and_then(Value::as_f64).unwrap_or(0.2);
    if !(0.0..=1.0).contains(&falloff) {
        return bad(format!("{path}/falloff"));
    }
    let priority = params
        .get("priority")
        .and_then(Value::as_f64)
        .unwrap_or(0.0);
    let irradiance = match kind {
        ProbeKind::Irradiance => Some(irradiance(
            params.get("irradiance").unwrap_or(&Value::Null),
            size,
            &format!("{path}/irradiance"),
        )?),
        ProbeKind::Reflection => None,
    };
    let reflection = match kind {
        ProbeKind::Reflection => Some(reflection(params, size, path)?),
        ProbeKind::Irradiance => None,
    };
    let (times, mix) = times(params, path, clock)?;
    Ok(Wanted {
        id: id.to_string(),
        kind,
        pos,
        size,
        shape,
        falloff,
        priority,
        irradiance,
        reflection,
        times,
        mix,
    })
}

fn time_at(v: &Value, ctx: &TimeContext, path: String) -> Result<i64, Refused> {
    let unresolved = |path| {
        Err(Refused {
            code: "ref_unresolved",
            path,
        })
    };
    match v {
        Value::Number(n) => n.as_i64().map_or_else(|| bad(path), Ok),
        Value::String(text) => match Time::parse(text) {
            Ok(t) => t.resolve(ctx).or_else(|_| unresolved(path)),
            Err(_) => ctx
                .markers
                .get(text.as_str())
                .map_or_else(|| unresolved(path), |m| Ok(m.0)),
        },
        _ => bad(path),
    }
}

fn times(
    params: &Value,
    path: &str,
    clock: (&TimeContext, i64),
) -> Result<(Vec<i64>, Mix), Refused> {
    let (ctx, start) = clock;
    let capture_at = match params.get("reflection").and_then(|r| r.get("capture_at")) {
        None => start,
        Some(v) => time_at(v, ctx, format!("{path}/reflection/capture_at"))?,
    };
    let times = match params.get("times") {
        None => vec![capture_at],
        Some(Value::Array(a)) if !a.is_empty() && a.len() <= MAX_TIMES => a
            .iter()
            .enumerate()
            .map(|(i, v)| time_at(v, ctx, format!("{path}/times/{i}")))
            .collect::<Result<_, _>>()?,
        Some(_) => return bad(format!("{path}/times")),
    };
    let mix = match params.get("mix") {
        None => Mix::ByTime,
        Some(Value::String(s)) if s == "by_time" => Mix::ByTime,
        Some(Value::String(s)) if s == "channel" => Mix::Channel(0.0),
        Some(v) => match v.as_f64().filter(|x| x.is_finite()) {
            Some(x) => Mix::Channel(x),
            None => return bad(format!("{path}/mix")),
        },
    };
    Ok((times, mix))
}

pub fn bracket(times: &[i64], mix: Mix, t: i64) -> (usize, usize, f64) {
    let last = times.len().saturating_sub(1);
    if let Mix::Channel(v) = mix {
        let v = v.clamp(0.0, last as f64);
        let a = v.floor() as usize;
        let b = (a + 1).min(last);
        return (a, b, if a == b { 0.0 } else { v - a as f64 });
    }
    let mut order: Vec<usize> = (0..times.len()).collect();
    order.sort_by_key(|&i| (times[i], i));
    let (Some(&first), Some(&end)) = (order.first(), order.last()) else {
        return (0, 0, 0.0);
    };
    if t <= times[first] {
        return (first, first, 0.0);
    }
    for pair in order.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        if t < times[b] {
            let span = (times[b] - times[a]) as f64;
            return (a, b, (t - times[a]) as f64 / span);
        }
    }
    (end, end, 0.0)
}

pub fn at_time<'a>(
    scene: &'a crate::scene::Scene,
    p: &'a Probe,
    i: usize,
) -> Option<(&'a crate::scene::Scene, &'a Probe)> {
    if i >= p.times.len() {
        return None;
    }
    let s = p.at_times.get(i).map_or(scene, |s| &**s);
    Some((s, s.probes.iter().find(|q| q.id == p.id)?))
}

pub fn at_times(
    scene: &mut crate::scene::Scene,
    mut evaluate: impl FnMut(i64) -> Result<crate::scene::Scene, Refused>,
) -> Result<(), Refused> {
    let mut by_time: BTreeMap<i64, Arc<crate::scene::Scene>> = BTreeMap::new();
    for p in scene.probes.iter_mut() {
        let mut at = Vec::with_capacity(p.times.len());
        for &time in &p.times {
            let s = match by_time.get(&time) {
                Some(s) => s.clone(),
                None => {
                    let s = Arc::new(evaluate(time)?);
                    by_time.insert(time, s.clone());
                    s
                }
            };
            at.push(s);
        }
        p.at_times = at;
    }
    Ok(())
}

pub fn in_captured<E>(
    probes: &mut [Probe],
    mut run: impl FnMut(&mut crate::scene::Scene, i64) -> Result<(), E>,
) -> Result<(), E> {
    let mut by_time = BTreeMap::new();
    for p in probes.iter_mut() {
        for (t, scene) in p.times.iter().zip(p.at_times.drain(..)) {
            by_time.entry(*t).or_insert(scene);
        }
    }
    let ran = (by_time.iter_mut()).try_for_each(|(t, scene)| run(Arc::make_mut(scene), *t));
    for p in probes {
        let captured = p.times.iter().filter_map(|t| by_time.get(t).cloned());
        p.at_times = captured.collect();
    }
    ran
}

fn reflection(params: &Value, size: Vec3, path: &str) -> Result<Reflection, Refused> {
    let r = params.get("reflection").unwrap_or(&Value::Null);
    if !(r.is_null() || r.is_object()) {
        return bad(format!("{path}/reflection"));
    }
    let parallax = match r.get("parallax").and_then(Value::as_str) {
        None | Some("box") => true,
        Some("none") => false,
        Some(_) => return bad(format!("{path}/reflection/parallax")),
    };
    let resolution = match r.get("resolution") {
        None => 128,
        Some(v) => match v.as_u64().filter(|n| (8..=1024).contains(n)) {
            Some(n) => n as u32,
            None => return bad(format!("{path}/reflection/resolution")),
        },
    };
    let include = match r.get("include") {
        None => None,
        Some(Value::String(s)) if s == "all" => None,
        Some(Value::String(s)) => Some((s.clone(), BTreeSet::new())),
        Some(_) => return bad(format!("{path}/reflection/include")),
    };
    let far = match params.get("far") {
        None => 4.0 * size.iter().copied().fold(0.0, f64::max),
        Some(v) => match v.as_f64().filter(|f| *f > 0.0 && f.is_finite()) {
            Some(f) => f,
            None => return bad(format!("{path}/far")),
        },
    };
    let shadows = match params.get("shadows") {
        None => false,
        Some(v) => match v.as_bool() {
            Some(b) => b,
            None => return bad(format!("{path}/shadows")),
        },
    };
    let receivers = match params.get("receivers") {
        None => Vec::new(),
        Some(Value::String(s)) if s == "all" => Vec::new(),
        Some(Value::String(s)) => vec![s.clone()],
        Some(_) => return bad(format!("{path}/receivers")),
    };
    Ok(Reflection {
        parallax,
        resolution,
        include,
        far,
        shadows,
        receivers,
        receiver_bit: 0,
    })
}

fn irradiance(v: &Value, size: Vec3, path: &str) -> Result<Irradiance, Refused> {
    if !v.is_null() && !v.is_object() {
        return bad(path.to_string());
    }
    let num = |k: &str, d: f64| match v.get(k) {
        None => Ok(d),
        Some(x) => x.as_f64().ok_or(()).or_else(|_| bad(format!("{path}/{k}"))),
    };
    let spacing = num("spacing", 1.0)?;
    if spacing.is_nan()
        || spacing <= 0.0
        || size
            .iter()
            .any(|s| (s / spacing).round() > f64::from(MAX_CELLS))
    {
        return bad(format!("{path}/spacing"));
    }
    let bounces = num("bounces", 2.0)?;
    if ![1.0, 2.0, 3.0].contains(&bounces) {
        return bad(format!("{path}/bounces"));
    }
    let rays = num("rays", 128.0)?;
    if ![64.0, 128.0, 256.0].contains(&rays) {
        return bad(format!("{path}/rays"));
    }
    let bias = match v.pointer("/bias/normal") {
        None => 0.05,
        Some(x) => x
            .as_f64()
            .filter(|b| *b >= 0.0)
            .ok_or(())
            .or_else(|_| bad(format!("{path}/bias/normal")))?,
    };
    let validity = num("validity", 0.4)?;
    if !(0.0..=1.0).contains(&validity) {
        return bad(format!("{path}/validity"));
    }
    let text = |k: &str| match v.get(k) {
        None => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.clone())),
        Some(_) => bad(format!("{path}/{k}")),
    };
    Ok(Irradiance {
        spacing,
        bounces: bounces as u32,
        rays: rays as u32,
        include: text("include")?.map(|c| vec![c]),
        bake: text("bake")?,
        bias,
        validity,
    })
}

pub fn refuses_probes(doc: &Value) -> bool {
    matches!(
        doc.get("profile").and_then(Value::as_str),
        Some("figure" | "view" | "chart" | "sheet" | "cells")
    ) || matches!(
        deep_canvas::budget::of(doc).map(|(c, _)| c.name()),
        Some("figure" | "data_view")
    )
}

pub fn cap(doc: &Value, kind: ProbeKind) -> usize {
    let most = match kind {
        ProbeKind::Reflection => MAX_REFLECTION,
        ProbeKind::Irradiance => MAX_IRRADIANCE,
    };
    doc.get("budget")
        .and_then(|b| b.pointer(&format!("/probes/{}", kind.name())))
        .and_then(Value::as_u64)
        .map_or(most, |c| (c as usize).min(most))
}

pub fn refusals(doc: &Value) -> Vec<Value> {
    let probes: Vec<(&String, ProbeKind)> = doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, i)| i.get("kind").and_then(Value::as_str) == Some("light.probe@1"))
        .map(|(id, i)| {
            let kind = match i.pointer("/params/type").and_then(Value::as_str) {
                Some("irradiance") => ProbeKind::Irradiance,
                _ => ProbeKind::Reflection,
            };
            (id, kind)
        })
        .collect();
    let mut out = Vec::new();
    if probes.is_empty() {
        return out;
    }
    if refuses_probes(doc) {
        let ids: Vec<&String> = probes.iter().map(|(id, _)| *id).collect();
        out.push(
            serde_json::json!({"code": "out_of_range", "severity": "error",
            "path": format!("items/{}/kind", ids[0]), "ids": ids,
            "what": format!("figures and data views refuse light probes: {}",
                ids.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", "))}),
        );
        return out;
    }
    for kind in [ProbeKind::Reflection, ProbeKind::Irradiance] {
        let ids: Vec<&String> = probes
            .iter()
            .filter(|(_, k)| *k == kind)
            .map(|(id, _)| *id)
            .collect();
        let most = cap(doc, kind);
        if ids.len() > most {
            out.push(serde_json::json!({"code": "over_budget", "severity": "error",
                "path": format!("budget/probes/{}", kind.name()), "ids": ids,
                "actual": {"probes": ids.len(), "cap": most, "type": kind.name()},
                "what": format!("{} {} probes, past the {most} a document holds", ids.len(), kind.name())}));
        }
    }
    out
}

/// What a probe sees besides the lights: the sky's ambient and the solids' world boxes.
pub struct Surroundings {
    /// Radiance from straight above and straight below, linear RGB.
    pub ambient: [Vec3; 2],
    /// Each solid's world box and its linear color.
    pub boxes: Vec<([Vec3; 2], Vec3)>,
}

impl Surroundings {
    /// From the scene's layers and its sky's ambient (`None`: the fixed ambient term).
    pub fn of(layers: &[Layer3], ambient: Option<[Vec3; 2]>) -> Surroundings {
        let mut boxes = Vec::new();
        for s in layers.iter().flat_map(|l| &l.solids) {
            let points: Vec<Vec3> = match (&s.shape, &s.mesh) {
                (Shape::Built(_), Some(m)) => {
                    m.positions.iter().map(|p| apply(&s.model, *p)).collect()
                }
                _ => crate::scene::corners(&s.model),
            };
            if points.is_empty() {
                continue;
            }
            let mut lo = [f64::INFINITY; 3];
            let mut hi = [f64::NEG_INFINITY; 3];
            for p in points {
                for k in 0..3 {
                    lo[k] = lo[k].min(p[k]);
                    hi[k] = hi[k].max(p[k]);
                }
            }
            let color = s
                .color
                .map(|c| deep_canvas::color::srgb_decode(f64::from(c) / 255.0));
            boxes.push(([lo, hi], color));
        }
        Surroundings {
            ambient: ambient.unwrap_or(AMBIENT),
            boxes,
        }
    }

    /// The nearest box a ray from `o` along unit `d` enters past a small start, with its
    /// distance and the face normal it enters through.
    fn hit(&self, o: Vec3, d: Vec3) -> Option<(f64, Vec3, Vec3)> {
        let mut best: Option<(f64, Vec3, Vec3)> = None;
        for (b, color) in &self.boxes {
            let (mut near, mut far, mut axis) = (1e-4, f64::INFINITY, None);
            let mut miss = false;
            for k in 0..3 {
                if d[k].abs() < 1e-12 {
                    if o[k] < b[0][k] || o[k] > b[1][k] {
                        miss = true;
                        break;
                    }
                    continue;
                }
                let (t0, t1) = ((b[0][k] - o[k]) / d[k], (b[1][k] - o[k]) / d[k]);
                let (a, z) = if t0 < t1 { (t0, t1) } else { (t1, t0) };
                if a > near {
                    near = a;
                    axis = Some(k);
                }
                far = far.min(z);
            }
            // A ray from inside a box (the probe's own stand) doesn't hit it.
            if miss || near > far || axis.is_none() {
                continue;
            }
            if best.as_ref().is_none_or(|(t, _, _)| near < *t) {
                let k = axis.unwrap_or(0);
                let mut n = [0.0; 3];
                n[k] = if d[k] > 0.0 { -1.0 } else { 1.0 };
                best = Some((near, n, *color));
            }
        }
        best
    }

    /// The environment's radiance along unit `d`: from below to above.
    fn sky(&self, d: Vec3) -> Vec3 {
        let up = 0.5 * (d[1] + 1.0);
        [0, 1, 2].map(|k| self.ambient[1][k] + (self.ambient[0][k] - self.ambient[1][k]) * up)
    }
}

fn apply(m: &crate::scene::Affine3, p: Vec3) -> Vec3 {
    [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}
fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn unit(a: Vec3) -> Vec3 {
    let l = sqrt(dot(a, a));
    if l > 0.0 {
        a.map(|v| v / l)
    } else {
        a
    }
}

/// The irradiance each light gives a point at `p` facing everywhere, unoccluded by the boxes:
/// its direction toward the light and its RGB illuminance.
fn arriving(p: Vec3, lights: &[Light], around: &Surroundings) -> Vec<(Vec3, Vec3)> {
    let mut out = Vec::new();
    for l in lights {
        let (toward, e, reach) = match l.kind {
            LightKind::Sun => (l.dir.map(|v| -v), l.intensity, f64::INFINITY),
            _ => {
                let v = sub(l.pos, p);
                let d2 = dot(v, v).max(1e-6);
                let d = sqrt(d2);
                let toward = v.map(|c| c / d);
                let mut e = l.intensity / d2;
                if l.range > 0.0 && l.range.is_finite() {
                    let r = powi(d / l.range, 4);
                    e *= powi((1.0 - r).max(0.0), 2);
                }
                if l.kind == LightKind::Spot {
                    // cone: cos of the outer and inner half angles.
                    let c = dot(l.dir, toward.map(|v| -v));
                    let (outer, inner) = (l.cone[0], l.cone[1]);
                    let t = ((c - outer) / (inner - outer).max(1e-9)).clamp(0.0, 1.0);
                    e *= t * t * (3.0 - 2.0 * t);
                }
                (toward, e, d)
            }
        };
        if e <= 0.0 {
            continue;
        }
        if around.hit(p, toward).is_some_and(|(t, _, _)| t < reach) {
            continue;
        }
        out.push((toward, l.color.map(|c| c * e)));
    }
    out
}

/// The 9 real SH basis functions at unit `d`.
fn sh9(d: Vec3) -> [f64; 9] {
    let [x, y, z] = d;
    [
        0.282_095,
        0.488_603 * y,
        0.488_603 * z,
        0.488_603 * x,
        1.092_548 * x * y,
        1.092_548 * y * z,
        0.315_392 * (3.0 * z * z - 1.0),
        1.092_548 * x * z,
        0.546_274 * (x * x - y * y),
    ]
}

/// `n` directions spread over the sphere, the same on every machine (a Fibonacci lattice).
fn lattice(n: usize) -> Vec<Vec3> {
    let golden = core::f64::consts::PI * (3.0 - sqrt(5.0));
    (0..n)
        .map(|i| {
            let y = 1.0 - 2.0 * (i as f64 + 0.5) / n as f64;
            let r = sqrt((1.0 - y * y).max(0.0));
            let a = golden * i as f64;
            [r * cos(a), y, r * sin(a)]
        })
        .collect()
}

/// What a ray from the probe's centre along `d` sees: the box it hits, lit by the lights, or the
/// environment.
fn seen(p: Vec3, d: Vec3, lit: &[(Vec3, Vec3)], around: &Surroundings) -> Vec3 {
    match around.hit(p, d) {
        Some((_, n, color)) => {
            let up = around.sky(n);
            let mut c = [0, 1, 2].map(|k| color[k] * up[k]);
            for (toward, e) in lit {
                let lambert = dot(n, *toward).max(0.0) / core::f64::consts::PI;
                for k in 0..3 {
                    c[k] += color[k] * e[k] * lambert;
                }
            }
            c
        }
        None => around.sky(d),
    }
}

/// The face direction of texel (i, j) of cube face `f`.
fn texel_dir(f: usize, i: usize, j: usize) -> Vec3 {
    let u = 2.0 * (i as f64 + 0.5) / FACE as f64 - 1.0;
    let v = 2.0 * (j as f64 + 0.5) / FACE as f64 - 1.0;
    unit(match f {
        0 => [1.0, -v, -u],
        1 => [-1.0, -v, u],
        2 => [u, 1.0, v],
        3 => [u, -1.0, -v],
        4 => [u, -v, 1.0],
        _ => [-u, -v, -1.0],
    })
}

fn push(out: &mut Vec<u8>, c: Vec3) {
    for v in c {
        out.extend_from_slice(&(v as f32).to_le_bytes());
    }
}

/// The probe's capture or bake, made from what it sees at its centre.
pub fn capture(w: Wanted, lights: &[Light], around: &Surroundings) -> Probe {
    let lit = arriving(w.pos, lights, around);
    let mut data = w.kind.name().as_bytes().to_vec();
    match w.kind {
        ProbeKind::Irradiance => {
            let mut c = [[0.0f64; 3]; 9];
            for (toward, e) in &lit {
                for (i, y) in sh9(*toward).iter().enumerate() {
                    for k in 0..3 {
                        c[i][k] += e[k] * y;
                    }
                }
            }
            let weight = 4.0 * core::f64::consts::PI / RAYS as f64;
            for d in lattice(RAYS) {
                let l = seen(w.pos, d, &lit, around);
                for (i, y) in sh9(d).iter().enumerate() {
                    for k in 0..3 {
                        c[i][k] += l[k] * y * weight;
                    }
                }
            }
            for coeff in c {
                push(&mut data, coeff);
            }
        }
        ProbeKind::Reflection => {
            for f in 0..6 {
                for j in 0..FACE {
                    for i in 0..FACE {
                        push(&mut data, seen(w.pos, texel_dir(f, i, j), &lit, around));
                    }
                }
            }
        }
    }
    Probe {
        id: w.id,
        kind: w.kind,
        pos: w.pos,
        size: w.size,
        shape: w.shape,
        falloff: w.falloff,
        priority: w.priority,
        reflection: w.reflection,
        data: Arc::new(data),
        irradiance: w.irradiance,
        blend: (0, 0, 0.0),
        times: w.times,
        mix: w.mix,
        at_times: Vec::new(),
    }
}

fn read_f32s(data: &[u8], skip: usize) -> Vec<f64> {
    data[skip..]
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| f64::from(f32::from_le_bytes(*b)))
        .collect()
}

/// The probe's data shading unit direction `d`, linear RGB: an irradiance probe's radiance off a
/// white Lambertian surface facing `d`, a reflection probe's radiance seen along `d`.
pub fn probe_color(probe: &Probe, d: Vec3) -> Vec3 {
    let tag = probe.kind.name().len();
    let v = read_f32s(&probe.data, tag);
    match probe.kind {
        ProbeKind::Irradiance => {
            // Cosine lobe convolution per band, then irradiance ÷ π.
            let band = [
                1.0,
                2.0 / 3.0,
                2.0 / 3.0,
                2.0 / 3.0,
                0.25,
                0.25,
                0.25,
                0.25,
                0.25,
            ];
            let y = sh9(unit(d));
            [0, 1, 2].map(|k| {
                (0..9)
                    .map(|i| band[i] * y[i] * v.get(3 * i + k).copied().unwrap_or(0.0))
                    .sum::<f64>()
                    .max(0.0)
            })
        }
        ProbeKind::Reflection => {
            let d = unit(d);
            let a = d.map(f64::abs);
            let (f, s, t, m) = if a[0] >= a[1] && a[0] >= a[2] {
                if d[0] > 0.0 {
                    (0, -d[2], -d[1], a[0])
                } else {
                    (1, d[2], -d[1], a[0])
                }
            } else if a[1] >= a[2] {
                if d[1] > 0.0 {
                    (2, d[0], d[2], a[1])
                } else {
                    (3, d[0], -d[2], a[1])
                }
            } else if d[2] > 0.0 {
                (4, d[0], -d[1], a[2])
            } else {
                (5, -d[0], -d[1], a[2])
            };
            let texel = |c: f64| ((((c / m) + 1.0) * 0.5 * FACE as f64) as usize).min(FACE - 1);
            let at = 3 * ((f * FACE + texel(t)) * FACE + texel(s));
            [0, 1, 2].map(|k| v.get(at + k).copied().unwrap_or(0.0))
        }
    }
}

/// A sphere of `radius` m around the probe's centre, in its own space (centred at the origin),
/// `segments` around and half as many rings, with each vertex's color from the probe's data
/// along its normal: what the probes mode draws it as.
pub fn sphere(probe: &Probe, radius: f64, segments: u32) -> (crate::geom::Mesh, Vec<Vec3>) {
    let segments = segments.max(4) as usize;
    let rings = segments / 2;
    let mut mesh = crate::geom::Mesh::default();
    for j in 0..=rings {
        let phi = core::f64::consts::PI * j as f64 / rings as f64;
        for i in 0..=segments {
            let th = 2.0 * core::f64::consts::PI * i as f64 / segments as f64;
            let n = [sin(phi) * cos(th), cos(phi), sin(phi) * sin(th)];
            mesh.positions.push(n.map(|c| c * radius));
            mesh.normals.push(n);
        }
    }
    let row = segments as u32 + 1;
    for j in 0..rings as u32 {
        for i in 0..segments as u32 {
            let (a, b) = (j * row + i, (j + 1) * row + i);
            mesh.indices.extend([a, a + 1, b + 1, a, b + 1, b]);
        }
    }
    let colors = mesh
        .normals
        .iter()
        .map(|n| probe_color(probe, *n))
        .collect();
    (mesh, colors)
}

pub const FACES: [(Vec3, Vec3); 6] = [
    ([1.0, 0.0, 0.0], [0.0, 1.0, 0.0]),
    ([-1.0, 0.0, 0.0], [0.0, 1.0, 0.0]),
    ([0.0, 1.0, 0.0], [0.0, 0.0, -1.0]),
    ([0.0, -1.0, 0.0], [0.0, 0.0, 1.0]),
    ([0.0, 0.0, 1.0], [0.0, 1.0, 0.0]),
    ([0.0, 0.0, -1.0], [0.0, 1.0, 0.0]),
];

pub fn right_of(forward: Vec3, up: Vec3) -> Vec3 {
    [
        forward[1] * up[2] - forward[2] * up[1],
        forward[2] * up[0] - forward[0] * up[2],
        forward[0] * up[1] - forward[1] * up[0],
    ]
}

pub fn world_box(s: &crate::scene::Solid) -> [Vec3; 2] {
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    for p in s.points() {
        for k in 0..3 {
            lo[k] = lo[k].min(p[k]);
            hi[k] = hi[k].max(p[k]);
        }
    }
    [lo, hi]
}

pub fn within(b: [Vec3; 2], centre: Vec3, reach: f64) -> bool {
    let mut d2 = 0.0;
    for k in 0..3 {
        let e = (b[0][k] - centre[k]).max(centre[k] - b[1][k]).max(0.0);
        d2 += e * e;
    }
    d2 <= reach * reach
}

pub fn inside_influence(p: &Probe, b: [Vec3; 2]) -> bool {
    (0..3).all(|k| {
        let h = p.size[k] / 2.0;
        b[1][k] > p.pos[k] - h && b[0][k] < p.pos[k] + h
    })
}

pub fn capture_set<'a>(
    scene: &'a crate::scene::Scene,
    p: &Probe,
    r: &Reflection,
    to_far: bool,
) -> Vec<&'a crate::scene::Solid> {
    scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter(|s| !s.cast_only && r.includes(&s.id))
        .filter(|s| !to_far || within(world_box(s), p.pos, r.far))
        .collect()
}

pub fn face(
    scene: &crate::scene::Scene,
    p: &Probe,
    r: &Reflection,
    drawn: &BTreeSet<String>,
    f: usize,
) -> crate::scene::Scene {
    let mut s = scene.clone();
    let (forward, up) = FACES[f];
    let side = f64::from(r.resolution);
    s.size = [r.resolution, r.resolution];
    s.camera = crate::scene::Camera {
        size: [side, side],
        eye: p.pos,
        target: [0, 1, 2].map(|k| p.pos[k] + forward[k]),
        right: right_of(forward, up),
        up,
        forward,
        perspective: true,
        scale: side / 2.0,
        centre: [side / 2.0, side / 2.0],
        roll: [1.0, 0.0],
        near: 0.02,
        far: 0.0,
        mapping: Default::default(),
        leaves_out: None,
    };
    for layer in &mut s.layers {
        layer.solids.retain(|x| drawn.contains(&x.id));
        layer.lines.clear();
        layer.points.clear();
        layer.labels.clear();
        layer.images.clear();
        layer.puffs.clear();
        layer.hidden.clear();
    }
    if !r.shadows {
        for l in &mut s.lights {
            l.shadow = false;
        }
        if let Some(sun) = &mut s.sun {
            sun.shadow = false;
        }
    }
    s.overlays.clear();
    s.readouts.clear();
    s.readout_lines.clear();
    s.motion = None;
    s.velocity = None;
    s.jitter = [0.0; 2];
    s.crop = None;
    s.views.clear();
    s.held.clear();
    s.mirror = None;
    s.flare = None;
    s.dof = None;
    s.probes.clear();
    s.light_cut = None;
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wanted(kind: ProbeKind, pos: Vec3) -> Wanted {
        Wanted {
            id: "p".into(),
            kind,
            pos,
            size: [4.0, 3.0, 4.0],
            shape: ProbeShape::Box,
            falloff: 0.2,
            priority: 0.0,
            irradiance: None,
            reflection: None,
            times: vec![0],
            mix: Mix::ByTime,
        }
    }

    fn open() -> Surroundings {
        Surroundings {
            ambient: AMBIENT,
            boxes: Vec::new(),
        }
    }

    #[test]
    fn irradiance_faces_the_light_brighter_than_away_from_it() {
        let light = crate::light::light(
            "lamp",
            "light.point@1",
            &serde_json::json!({"power": 1200}),
            [0.0, 3.0, 0.0],
            [0.0, 0.0, -1.0],
            [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],
            1.0,
        )
        .expect("a point light");
        let p = capture(
            wanted(ProbeKind::Irradiance, [0.0, 0.0, 0.0]),
            &[light],
            &open(),
        );
        assert_eq!(p.data.len(), "irradiance".len() + 27 * 4);
        let up = probe_color(&p, [0.0, 1.0, 0.0]);
        let down = probe_color(&p, [0.0, -1.0, 0.0]);
        assert!(up[0] > down[0] + 1.0, "{up:?} vs {down:?}");
    }

    #[test]
    fn a_reflection_sees_the_box_beside_it_and_the_sky_elsewhere() {
        let around = Surroundings {
            ambient: AMBIENT,
            boxes: vec![([[2.0, -1.0, -1.0], [3.0, 1.0, 1.0]], [1.0, 0.0, 0.0])],
        };
        let p = capture(wanted(ProbeKind::Reflection, [0.0; 3]), &[], &around);
        assert_eq!(p.data.len(), "reflection".len() + 6 * FACE * FACE * 12);
        let toward = probe_color(&p, [1.0, 0.0, 0.0]);
        assert!(toward[0] > 0.0 && toward[1] == 0.0, "{toward:?}");
        let away = probe_color(&p, [-1.0, 0.0, 0.0]);
        assert!(away[1] > 0.0, "{away:?}");
        // Elsewhere, the data differs from a probe that sees no box.
        let bare = capture(wanted(ProbeKind::Reflection, [0.0; 3]), &[], &open());
        assert_ne!(p.data, bare.data);
    }

    const SECOND: i64 = deep_canvas::camera::FLICKS_PER_SECOND;

    fn room(probe: serde_json::Value) -> serde_json::Value {
        serde_json::json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
            "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "collections": {"shiny": {"members": ["floor"]}},
            "channels": {"slide": {"target": "items/crate/at/pos/0", "type": "f32",
                "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "4s", "value": 4, "interp": "linear"}}}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 2, 8], "fov": 40}},
                "floor": {"id": "floor", "kind": "mark.box@1", "layer": "main", "name": "F", "order": "a1",
                    "params": {"size": [6, 0.2, 6], "paint": {"fill": {"role": "block"}}}, "at": {"pos": [0, -0.1, 0]}},
                "crate": {"id": "crate", "kind": "mark.box@1", "layer": "main", "name": "K", "order": "a2",
                    "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "block"}}}, "at": {"pos": [0, 0.5, 0]}},
                "p": {"id": "p", "kind": "light.probe@1", "layer": "main", "name": "P", "order": "a3",
                    "params": probe, "at": {"pos": [0, 1, 0]}},
            }
        })
    }

    fn evaluated(doc: &serde_json::Value, t: i64) -> crate::scene::Scene {
        let look = crate::look::Look3::read(
            &serde_json::json!({"roles": {"block": "#808080", "ground": "#ffffff"}}),
        )
        .expect("a look");
        crate::scene::evaluate(doc, t, &look, &mut crate::scene::Labels::new()).expect("the room")
    }

    fn crate_x(scene: &crate::scene::Scene) -> f64 {
        let s = scene
            .layers
            .iter()
            .flat_map(|l| &l.solids)
            .find(|s| s.id == "crate")
            .expect("the crate");
        let [lo, hi] = world_box(s);
        (lo[0] + hi[0]) / 2.0
    }

    #[test]
    fn a_capture_sees_the_document_at_capture_at_not_at_the_frame() {
        let doc = room(
            serde_json::json!({"type": "reflection", "size": [3, 3, 3], "reflection": {"capture_at": "1s"}}),
        );
        let scene = evaluated(&doc, 3 * SECOND);
        assert!((crate_x(&scene) - 3.0).abs() < 1e-6);
        let p = &scene.probes[0];
        assert_eq!(p.times, vec![SECOND]);
        assert_eq!(p.at_times.len(), 1);
        assert!(
            (crate_x(&p.at_times[0]) - 1.0).abs() < 1e-6,
            "{}",
            crate_x(&p.at_times[0])
        );
        let plain = room(serde_json::json!({"type": "reflection", "size": [3, 3, 3]}));
        let p = &evaluated(&plain, 3 * SECOND).probes[0];
        assert!(crate_x(&p.at_times[0]).abs() < 1e-6);
    }

    #[test]
    fn an_irradiance_probe_sees_the_document_at_each_of_its_times() {
        let doc = room(serde_json::json!({"type": "irradiance", "size": [3, 3, 3],
            "times": ["1s", "3s"]}));
        let scene = evaluated(&doc, 0);
        let p = &scene.probes[0];
        let at = |i| at_time(&scene, p, i).map(|(s, q)| (crate_x(s), q.id.clone()));
        let one = at(0).expect("its first time");
        let three = at(1).expect("its second time");
        assert!((one.0 - 1.0).abs() < 1e-6, "{}", one.0);
        assert!((three.0 - 3.0).abs() < 1e-6, "{}", three.0);
        assert_eq!(three.1, "p");
        assert!(at(2).is_none(), "a probe has two times here");
    }

    #[test]
    fn times_bracket_t_and_a_channel_picks_the_mix() {
        let times = [0, 2 * SECOND, 4 * SECOND];
        assert_eq!(bracket(&times, Mix::ByTime, -SECOND), (0, 0, 0.0));
        assert_eq!(bracket(&times, Mix::ByTime, SECOND), (0, 1, 0.5));
        assert_eq!(bracket(&times, Mix::ByTime, 3 * SECOND), (1, 2, 0.5));
        assert_eq!(bracket(&times, Mix::ByTime, 5 * SECOND), (2, 2, 0.0));
        assert_eq!(bracket(&[4 * SECOND, 0], Mix::ByTime, SECOND), (1, 0, 0.25));
        assert_eq!(bracket(&times, Mix::Channel(1.25), 0), (1, 2, 0.25));
        assert_eq!(bracket(&times, Mix::Channel(9.0), 0), (2, 2, 0.0));
        let ctx = TimeContext {
            frame_rate: (24, 1),
            markers: [("dusk".to_string(), (5 * SECOND, 6 * SECOND))].into(),
        };
        let read_with = |extra: serde_json::Value| {
            let mut params = serde_json::json!({"type": "reflection"});
            params
                .as_object_mut()
                .expect("params")
                .extend(extra.as_object().expect("extra").clone());
            read("p", &params, [0.0; 3], "items/p/params", (&ctx, 0))
        };
        let w = read_with(serde_json::json!({"times": ["1s", "dusk"], "mix": "channel"}))
            .expect("two times");
        assert_eq!(
            (w.times, w.mix),
            (vec![SECOND, 5 * SECOND], Mix::Channel(0.0))
        );
        let over = read_with(serde_json::json!({"times": ["0s", "1s", "2s", "3s"]}))
            .err()
            .expect("four times");
        assert_eq!(
            (over.code, over.path.as_str()),
            ("out_of_range", "items/p/params/times")
        );
        let unknown = read_with(serde_json::json!({"times": ["dawn"]}))
            .err()
            .expect("no such marker");
        assert_eq!(
            (unknown.code, unknown.path.as_str()),
            ("ref_unresolved", "items/p/params/times/0")
        );
    }

    #[test]
    fn only_the_receivers_take_a_reflection_probe() {
        let doc = room(
            serde_json::json!({"type": "reflection", "size": [3, 3, 3], "receivers": "shiny"}),
        );
        let scene = evaluated(&doc, 0);
        let bit = scene.probes[0]
            .reflection
            .as_ref()
            .expect("a reflection")
            .receiver_bit;
        assert_ne!(bit, 0);
        let sets = |id: &str| {
            let s = scene
                .layers
                .iter()
                .flat_map(|l| &l.solids)
                .find(|s| s.id == id)
                .expect("a solid");
            s.receiver_sets & bit
        };
        assert_ne!(sets("floor"), 0);
        assert_eq!(sets("crate"), 0);
    }
}
