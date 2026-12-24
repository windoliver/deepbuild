use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::ops::{log2, sqrt};
use serde_json::{json, Map, Value};

use crate::geom::dot;
use crate::look::Look3;
use crate::medium::Proof;
use crate::scene::{num, Affine3, Assets, Camera, Refused, Scene};
use crate::spec::{item, p, ranged, Spec, S};

pub const KIND: &str = "volume@1";
pub const MOST: usize = 16;
pub const PLANTED_BACKGROUND_FOG: &str = "froxels_take_background_fog";
pub const PLANTED_WINDOW_UNMEASURED: &str = "data_window_unmeasured";

type Vec3 = [f64; 3];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Froxels {
    pub cells: [u32; 2],
    pub slices: u32,
    pub range: f64,
}

impl Froxels {
    const USUAL: Froxels = Froxels {
        cells: [160, 90],
        slices: 64,
        range: 100.0,
    };
}

const GROWING: u32 = 16;
const OPAQUE: f64 = 8.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FogGrid {
    pub froxels: Froxels,
    pub from: f64,
    pub even: u32,
    pub growth: f64,
    pub holds_sky: bool,
}

impl Scene {
    pub fn fog_grid(&self) -> Option<FogGrid> {
        let camera = &self.camera;
        let start = if camera.perspective { 0.0 } else { camera.near };
        let (mut from, mut to) = (f64::INFINITY, start);
        for v in self.media.items.iter().filter(|v| camera.draws(&v.id)) {
            let Kind::Fog(f) = &v.kind else { continue };
            let [near, far] = v.depths(camera).unwrap_or_else(|| {
                let thinned = f.noise.map_or(1.0, |n| 1.0 - 0.5 * n.amount);
                let taken = v.record().map_or(0.0, |m| m.mean()) * thinned;
                let deep = if taken > 0.0 { OPAQUE / taken } else { 0.0 };
                [start, start + deep]
            });
            (from, to) = (from.min(near.max(start)), to.max(far));
        }
        if let Some(named) = self.sky.as_ref().and_then(|s| s.froxels) {
            let from = from.min(0.0);
            return Some(FogGrid {
                froxels: Froxels {
                    range: named.range - from,
                    ..named
                },
                from,
                even: named.slices,
                growth: 0.0,
                holds_sky: true,
            });
        }
        let usual = Froxels::USUAL;
        let deep = (to - from).max(1.0);
        let range = deep.min(usual.range);
        let grows = deep > range;
        from.is_finite().then(|| FogGrid {
            froxels: Froxels {
                slices: usual.slices + if grows { GROWING } else { 0 },
                range,
                ..usual
            },
            from,
            even: usual.slices,
            growth: log2(deep / range) / f64::from(GROWING),
            holds_sky: false,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Shape {
    Box,
    Ellipsoid,
    World,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Noise {
    pub scale: f64,
    pub amount: f64,
    pub drift: f64,
    pub seed: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Fog {
    pub shape: Shape,
    pub size: Vec3,
    pub density: f64,
    pub albedo: Vec3,
    pub emission: Vec3,
    pub edge: f64,
    pub noise: Option<Noise>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Cloud {
    pub bottom: f64,
    pub top: f64,
    pub coverage: f64,
    pub density: f64,
    pub noise: Option<Noise>,
    pub steps: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Smoke {
    pub grid: String,
    pub dims: Option<[u32; 3]>,
    pub size: Vec3,
    pub density: f64,
    pub emission: Option<Vec<Vec3>>,
    pub steps: u32,
    pub values: Option<Arc<Grid>>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Optics {
    pub sigma_a: Vec3,
    pub sigma_s: Vec3,
    pub g: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dtype {
    U8,
    U16,
    F32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Stop {
    pub at: f64,
    pub role: String,
    pub rgb: Vec3,
    pub opacity: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Grid {
    pub sha: String,
    pub values: Arc<[f32]>,
    pub range: [f64; 2],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Data {
    pub grid: String,
    pub dims: [u32; 3],
    pub dtype: Dtype,
    pub size: Vec3,
    pub window: [f64; 2],
    pub ramp: Vec<Stop>,
    pub steps: u32,
    pub slice_planes: Vec<(Vec3, f64)>,
    pub max: bool,
    pub values: Option<Arc<Grid>>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Kind {
    Fog(Fog),
    Cloud(Cloud),
    Smoke(Smoke),
    Data(Data),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Volume {
    pub id: String,
    pub kind: Kind,
    pub fallback: Option<String>,
    pub center: Vec3,
    pub axes: [Vec3; 3],
    pub optics: Option<Optics>,
    pub proof: Option<Proof>,
}

impl Volume {
    pub(crate) fn depths(&self, camera: &Camera) -> Option<[f64; 2]> {
        let size = match &self.kind {
            Kind::Fog(f) if f.shape != Shape::World => f.size,
            Kind::Smoke(s) => s.size,
            Kind::Data(d) => d.size,
            Kind::Fog(_) | Kind::Cloud(_) => return None,
        };
        let along: Vec3 =
            std::array::from_fn(|k| size[k] / 2.0 * dot(self.axes[k], camera.forward).abs());
        let half = match &self.kind {
            Kind::Fog(f) if f.shape == Shape::Ellipsoid => sqrt(dot(along, along)),
            _ => along.iter().sum(),
        };
        let at = camera.to_view(self.center)[2];
        Some([at - half, at + half])
    }

    pub fn kind_name(&self) -> &'static str {
        match self.kind {
            Kind::Fog(_) => "fog",
            Kind::Cloud(_) => "cloud",
            Kind::Smoke(_) => "smoke",
            Kind::Data(_) => "data",
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Media {
    pub items: Vec<Volume>,
    pub drawn: bool,
    pub stand_ins: BTreeMap<String, String>,
}

fn under(map: &Map<String, Value>, id: &str, group: &str) -> bool {
    let mut at = Some(id);
    let mut hops = 0;
    while let Some(k) = at {
        if k == group {
            return true;
        }
        hops += 1;
        at = (hops < 64)
            .then(|| map.get("items")?.get(k)?.get("parent")?.as_str())
            .flatten();
    }
    false
}

pub(crate) fn media<'a>(
    map: &Map<String, Value>,
    items: Vec<Volume>,
    puffs: impl Iterator<Item = &'a str>,
) -> Result<Media, Refused> {
    let class_doc: Value = ["profile", "budget"]
        .iter()
        .filter_map(|k| map.get(*k).map(|v| (k.to_string(), v.clone())))
        .collect::<Map<String, Value>>()
        .into();
    if let Some(first) = items.first() {
        if refused_in(&class_doc) {
            return Err(Refused {
                code: "out_of_range",
                path: format!("items/{}/kind", first.id),
            });
        }
        if items.len() > cap(&class_doc) {
            return Err(Refused {
                code: "over_budget",
                path: "budget/volumes".into(),
            });
        }
    }
    let stand_ins = puffs
        .filter_map(|p| {
            let v =
                (items.iter()).find(|v| v.fallback.as_deref().is_some_and(|g| under(map, p, g)))?;
            Some((p.to_string(), v.id.clone()))
        })
        .collect();
    Ok(Media {
        drawn: drawn_in(&class_doc),
        items,
        stand_ins,
    })
}

fn unit(v: Vec3) -> Vec3 {
    let n = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).max(1e-12);
    v.map(|c| c / n)
}

fn seed_of(id: &str) -> u32 {
    id.bytes().fold(0x811c_9dc5u32, |h, b| {
        (h ^ u32::from(b)).wrapping_mul(0x0100_0193)
    })
}

fn is_sha(s: &str) -> bool {
    s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit())
}

pub const WINDOW: &str = "volume.window";
const WINDOW_SPLIT: &str = ": the window ";
const RANGE_SPLIT: &str = " misses the grid's measured range, or isn't ordered: ";

pub fn window_refusal(r: &Refused) -> Option<Value> {
    let (item, rest) = r
        .path
        .split_once(WINDOW_SPLIT)
        .filter(|_| r.code == WINDOW)?;
    let (window, range) = rest.split_once(RANGE_SPLIT)?;
    let pair = |s: &str| -> Option<Value> {
        let (a, b) = s.strip_prefix('[')?.strip_suffix(']')?.split_once(", ")?;
        Some(json!([a.parse::<f64>().ok()?, b.parse::<f64>().ok()?]))
    };
    Some(json!({
        "code": WINDOW,
        "reason": format!("items/{}", r.path),
        "item": item,
        "window": pair(window)?,
        "range": pair(range)?,
    }))
}

impl Grid {
    fn shares(self, dtype: Dtype) -> Option<Grid> {
        let most = match dtype {
            Dtype::U8 => 255.0,
            Dtype::U16 => 65_535.0,
            Dtype::F32 => 1.0,
        };
        (self.range[0] >= 0.0).then(|| Grid {
            values: self.values.iter().map(|v| v / most).collect(),
            range: self.range.map(|v| v / f64::from(most)),
            ..self
        })
    }
}

pub fn grid_of(sha: &str, bytes: &[u8], dims: [u32; 3], dtype: Dtype) -> Option<Grid> {
    let count = dims.iter().map(|d| *d as usize).product::<usize>();
    let width = match dtype {
        Dtype::U8 => 1,
        Dtype::U16 => 2,
        Dtype::F32 => 4,
    };
    if bytes.len() != count * width {
        return None;
    }
    let values: Arc<[f32]> = bytes
        .chunks_exact(width)
        .map(|b| match dtype {
            Dtype::U8 => f32::from(b[0]),
            Dtype::U16 => f32::from(u16::from_le_bytes([b[0], b[1]])),
            Dtype::F32 => f32::from_le_bytes([b[0], b[1], b[2], b[3]]),
        })
        .collect();
    if values.iter().any(|v| !v.is_finite()) {
        return None;
    }
    let range = values
        .iter()
        .fold([f64::INFINITY, f64::NEG_INFINITY], |[lo, hi], v| {
            [lo.min(f64::from(*v)), hi.max(f64::from(*v))]
        });
    Some(Grid {
        sha: sha.to_string(),
        values,
        range,
    })
}

pub fn froxels(v: Option<&Value>, path: &str) -> Result<Option<Froxels>, Refused> {
    let bad = |k: &str| Refused {
        code: "out_of_range",
        path: format!("{path}/froxels{k}"),
    };
    let v = match v {
        None | Some(Value::Null) => return Ok(None),
        Some(Value::String(s)) if s == "none" => return Ok(None),
        Some(v) if v.is_object() => v,
        Some(_) => return Err(bad("")),
    };
    let cells = match v.get("cells") {
        None => Froxels::USUAL.cells,
        Some(c) => {
            let a = c
                .as_array()
                .filter(|a| a.len() == 2)
                .ok_or_else(|| bad("/cells"))?;
            let n = |x: &Value| {
                x.as_u64()
                    .filter(|n| (1..=512).contains(n))
                    .map(|n| n as u32)
            };
            [
                n(&a[0]).ok_or_else(|| bad("/cells"))?,
                n(&a[1]).ok_or_else(|| bad("/cells"))?,
            ]
        }
    };
    let slices = match v.get("slices") {
        None => Froxels::USUAL.slices,
        Some(s) => s
            .as_u64()
            .filter(|n| (1..=255).contains(n))
            .ok_or_else(|| bad("/slices"))? as u32,
    };
    let range = match v.get("range") {
        None => Froxels::USUAL.range,
        Some(r) => num(Some(r))
            .filter(|r| *r > 0.0)
            .ok_or_else(|| bad("/range"))?,
    };
    Ok(Some(Froxels {
        cells,
        slices,
        range,
    }))
}

fn drawn_in(doc: &Value) -> bool {
    !matches!(
        deep_canvas::budget::of(doc).map(|(c, _)| c.name()),
        Some("core_view")
    )
}

fn refused_in(doc: &Value) -> bool {
    crate::probe::refuses_probes(doc)
}

fn cap(doc: &Value) -> usize {
    doc.get("budget")
        .and_then(|b| b.get("volumes"))
        .and_then(Value::as_u64)
        .map_or(MOST, |c| (c as usize).min(MOST))
}

pub fn parse(
    id: &str,
    params: &Value,
    path: &str,
    look: &Look3,
    t_s: f64,
    (model, assets, planted): (Affine3, Option<Assets<'_>>, Option<&str>),
) -> Result<Volume, Refused> {
    let bad = |k: &str| Refused {
        code: "out_of_range",
        path: format!("{path}/{k}"),
    };
    let f = |v: &Value, k: &str, default: f64, ok: &dyn Fn(f64) -> bool| -> Result<f64, Refused> {
        match v.get(k) {
            None | Some(Value::Null) => Ok(default),
            Some(x) => num(Some(x)).filter(|x| ok(*x)).ok_or_else(|| bad(k)),
        }
    };
    let vec3 = |v: &Value, k: &str, default: Vec3| -> Result<Vec3, Refused> {
        match v.get(k) {
            None => Ok(default),
            Some(Value::Array(a)) if a.len() == 3 => {
                let mut out = [0.0; 3];
                for (o, x) in out.iter_mut().zip(a) {
                    *o = num(Some(x)).filter(|x| *x > 0.0).ok_or_else(|| bad(k))?;
                }
                Ok(out)
            }
            Some(_) => Err(bad(k)),
        }
    };
    let color = |k: &str, default: Vec3| -> Result<Vec3, Refused> {
        match params.get(k) {
            None | Some(Value::Null) => Ok(default),
            Some(Value::Number(n)) => n
                .as_f64()
                .filter(|x| *x >= 0.0)
                .map(|x| [x; 3])
                .ok_or_else(|| bad(k)),
            Some(Value::Array(a)) if a.len() == 3 || a.len() == 4 => {
                let mut out = [0.0; 3];
                for (o, x) in out.iter_mut().zip(a) {
                    *o = num(Some(x)).filter(|x| *x >= 0.0).ok_or_else(|| bad(k))?;
                }
                Ok(out)
            }
            Some(Value::String(s)) => look
                .roles
                .get(s.as_str())
                .map(|c| c.map(|v| deep_canvas::color::srgb_decode(f64::from(v) / 255.0)))
                .ok_or_else(|| bad(k)),
            Some(_) => Err(bad(k)),
        }
    };
    let sha = |k: &str| -> Result<String, Refused> {
        params
            .get(k)
            .and_then(Value::as_str)
            .filter(|s| is_sha(s))
            .map(str::to_string)
            .ok_or_else(|| bad(k))
    };
    let steps = |default: u32| -> Result<u32, Refused> {
        match params.get("steps") {
            None => Ok(default),
            Some(x) => x
                .as_u64()
                .filter(|n| (1..=255).contains(n))
                .map(|n| n as u32)
                .ok_or_else(|| bad("steps")),
        }
    };
    let optics = match params.get("medium") {
        None | Some(Value::Null) => None,
        Some(m) => {
            let sigma = |k: &str| {
                (m.get(k).and_then(Value::as_array))
                    .filter(|a| a.len() == 3)
                    .and_then(|a| Some([num(a.first())?, num(a.get(1))?, num(a.get(2))?]))
                    .filter(|c| c.iter().all(|x| x.is_finite() && *x >= 0.0))
                    .ok_or_else(|| bad(&format!("medium/{k}")))
            };
            let g = f(m, "g", 0.0, &|x| x.abs() < 1.0).map_err(|_| bad("medium/g"))?;
            Some(Optics {
                sigma_a: sigma("sigma_a")?,
                sigma_s: sigma("sigma_s")?,
                g: match m.get("phase").filter(|p| !p.is_null()).map(Value::as_str) {
                    Some(Some("hg")) => g,
                    None | Some(Some("isotropic")) if g == 0.0 => 0.0,
                    _ => return Err(bad("medium/phase")),
                },
            })
        }
    };
    let density = |default: f64| -> Result<f64, Refused> {
        match params.get("medium").filter(|m| m.is_object()) {
            Some(m) => f(m, "density", 1.0, &|x| x >= 0.0 && x.is_finite())
                .map_err(|_| bad("medium/density")),
            None => f(params, "density", default, &|x| x >= 0.0),
        }
    };
    let lattice = || -> Result<([u32; 3], Dtype), Refused> {
        let dims = params
            .get("dims")
            .and_then(Value::as_array)
            .filter(|a| a.len() == 3)
            .and_then(|a| {
                let n = |x: &Value| {
                    x.as_u64()
                        .filter(|n| (1..=256).contains(n))
                        .map(|n| n as u32)
                };
                Some([n(&a[0])?, n(&a[1])?, n(&a[2])?])
            })
            .ok_or_else(|| bad("dims"))?;
        let dtype = match params.get("dtype").and_then(Value::as_str) {
            Some("u8") => Dtype::U8,
            Some("u16") => Dtype::U16,
            Some("f32") => Dtype::F32,
            _ => return Err(bad("dtype")),
        };
        Ok((dims, dtype))
    };
    let albedo = || {
        color("albedo", [1.0; 3]).and_then(|c| match c.iter().all(|x| *x <= 1.0) {
            true => Ok(c),
            false => Err(bad("albedo")),
        })
    };
    let noise = |scale: f64, drift: f64, whole: bool| -> Result<Option<Noise>, Refused> {
        let n = match params.get("noise") {
            None | Some(Value::Null) => return Ok(None),
            Some(Value::String(s)) if s == "none" => return Ok(None),
            Some(n) => n,
        };
        Ok(Some(Noise {
            scale: f(n, "scale", scale, &|x| x > 0.0).map_err(|_| bad("noise/scale"))?,
            amount: match whole {
                true => 1.0,
                false => f(n, "amount", 0.5, &|x| (0.0..=1.0).contains(&x))
                    .map_err(|_| bad("noise/amount"))?,
            },
            drift: f(n, "drift", drift, &|x| x.is_finite()).map_err(|_| bad("noise/drift"))? * t_s,
            seed: match n.get("seed") {
                None => seed_of(id),
                Some(s) => s.as_u64().ok_or_else(|| bad("noise/seed"))? as u32,
            },
        }))
    };
    let kind = match params.get("kind").and_then(Value::as_str) {
        None | Some("fog") => {
            let shape = match params.get("shape").and_then(Value::as_str) {
                None | Some("box") => Shape::Box,
                Some("ellipsoid") => Shape::Ellipsoid,
                Some("world") => Shape::World,
                Some(_) => return Err(bad("shape")),
            };
            Kind::Fog(Fog {
                shape,
                size: vec3(params, "size", [1.0; 3])?,
                density: density(0.1)?,
                albedo: albedo()?,
                emission: color("emission", [0.0; 3])?,
                edge: f(params, "edge", 0.5, &|x| x >= 0.0)?,
                noise: noise(1.0, 0.0, false)?,
            })
        }
        Some("cloud") => {
            let bottom = f(params, "bottom", 1500.0, &|x| x.is_finite())?;
            let top = f(params, "top", bottom + 300.0, &|x| x.is_finite())?;
            if top <= bottom {
                return Err(bad("top"));
            }
            Kind::Cloud(Cloud {
                bottom,
                top,
                coverage: f(params, "coverage", 0.5, &|x| (0.0..=1.0).contains(&x))?,
                density: density(0.02)?,
                noise: noise(2000.0, 5.0, true)?,
                steps: steps(48)?,
            })
        }
        Some("smoke") => {
            let emission = match params.get("emission") {
                None | Some(Value::Null) => None,
                Some(e) => {
                    if e.get("from").and_then(Value::as_str) != Some("temperature") {
                        return Err(bad("emission/from"));
                    }
                    let ramp = e
                        .get("ramp")
                        .and_then(Value::as_array)
                        .filter(|r| !r.is_empty())
                        .ok_or_else(|| bad("emission/ramp"))?;
                    let mut out = Vec::with_capacity(ramp.len());
                    for c in ramp {
                        let mut rgb = [0.0; 3];
                        let a = c
                            .as_array()
                            .filter(|a| a.len() >= 3)
                            .ok_or_else(|| bad("emission/ramp"))?;
                        for (o, x) in rgb.iter_mut().zip(a) {
                            *o = num(Some(x))
                                .filter(|x| *x >= 0.0)
                                .ok_or_else(|| bad("emission/ramp"))?;
                        }
                        out.push(rgb);
                    }
                    Some(out)
                }
            };
            let grid = sha("grid")?;
            let still = match params.get("dims") {
                None | Some(Value::Null) => None,
                Some(_) => Some(lattice()?),
            };
            let values = match (assets, still) {
                (Some(read), Some((dims, dtype))) => {
                    let bytes = read(&grid).ok_or_else(|| bad("grid"))?;
                    let g = grid_of(&grid, &bytes, dims, dtype)
                        .and_then(|g| g.shares(dtype))
                        .ok_or_else(|| bad("grid"))?;
                    Some(Arc::new(g))
                }
                _ => None,
            };
            Kind::Smoke(Smoke {
                grid,
                dims: still.map(|(dims, _)| dims),
                size: vec3(params, "size", [1.0; 3])?,
                density: density(1.0)?,
                emission,
                steps: steps(64)?,
                values,
            })
        }
        Some("data") => {
            let (dims, dtype) = lattice()?;
            let window = params
                .get("window")
                .and_then(Value::as_array)
                .filter(|a| a.len() == 2)
                .and_then(|a| Some([num(a.first())?, num(a.get(1))?]))
                .ok_or_else(|| bad("window"))?;
            let ramp = params
                .get("ramp")
                .and_then(Value::as_array)
                .filter(|r| !r.is_empty() && r.len() <= 8)
                .ok_or_else(|| bad("ramp"))?
                .iter()
                .map(|s| {
                    let role = s.get("role").and_then(Value::as_str)?;
                    if role.starts_with(deep_canvas::document::STATUS_ROLE) {
                        return None;
                    }
                    Some(Stop {
                        at: num(s.get("at")).filter(|x| (0.0..=1.0).contains(x))?,
                        role: role.to_string(),
                        rgb: look
                            .role(role)?
                            .map(|v| deep_canvas::color::srgb_decode(f64::from(v) / 255.0)),
                        opacity: num(s.get("opacity")).filter(|x| (0.0..=1.0).contains(x))?,
                    })
                })
                .collect::<Option<Vec<_>>>()
                .ok_or_else(|| bad("ramp"))?;
            let slice_planes = match params.get("slice_planes") {
                None | Some(Value::Null) => Vec::new(),
                Some(Value::Array(a)) if a.len() <= 3 => a
                    .iter()
                    .map(|p| {
                        let n = p.get("normal")?.as_array().filter(|a| a.len() == 3)?;
                        let n = [num(n.first())?, num(n.get(1))?, num(n.get(2))?];
                        Some((unit(n), num(p.get("offset"))?))
                    })
                    .collect::<Option<Vec<_>>>()
                    .ok_or_else(|| bad("slice_planes"))?,
                Some(_) => return Err(bad("slice_planes")),
            };
            let max = match params.get("mode").and_then(Value::as_str) {
                None | Some("composite") => false,
                Some("max") => true,
                Some(_) => return Err(bad("mode")),
            };
            let grid = sha("grid")?;
            let values = match assets {
                None => None,
                Some(read) => {
                    let bytes = read(&grid).ok_or_else(|| bad("grid"))?;
                    let g = grid_of(&grid, &bytes, dims, dtype).ok_or_else(|| bad("grid"))?;
                    let [lo, hi] = g.range;
                    let misses = window[1] < lo || window[0] > hi;
                    if window[1] <= window[0]
                        || (misses && planted != Some(PLANTED_WINDOW_UNMEASURED))
                    {
                        return Err(Refused {
                            code: WINDOW,
                            path: format!(
                                "{id}{WINDOW_SPLIT}[{}, {}]{RANGE_SPLIT}[{lo}, {hi}]",
                                window[0], window[1]
                            ),
                        });
                    }
                    Some(Arc::new(g))
                }
            };
            Kind::Data(Data {
                grid,
                dims,
                dtype,
                size: vec3(params, "size", [1.0; 3])?,
                window,
                ramp,
                steps: steps(96)?,
                slice_planes,
                max,
                values,
            })
        }
        _ => return Err(bad("kind")),
    };
    let fallback = match params.get("fallback") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) if s == "none" => None,
        Some(Value::String(s)) => Some(s.clone()),
        Some(_) => return Err(bad("fallback")),
    };
    let axis = |k: usize| unit([model[0][k], model[1][k], model[2][k]]);
    let v = Volume {
        id: id.to_string(),
        kind,
        fallback,
        optics,
        proof: None,
        center: [model[0][3], model[1][3], model[2][3]],
        axes: [axis(0), axis(1), axis(2)],
    };
    let named = match params.get("majorant") {
        None | Some(Value::Null) => None,
        Some(p) => Some(
            p.as_str()
                .and_then(Proof::named)
                .ok_or_else(|| bad("majorant"))?,
        ),
    };
    if named.is_some() && v.record().is_some_and(|m| Some(m.proof) != named) {
        return Err(bad("majorant"));
    }
    Ok(Volume { proof: named, ..v })
}

pub fn schema() -> Spec {
    Spec {
        kind: "volume@1",
        module: "scene3d",
        params: vec![
            p(
                "kind",
                "fog | cloud | smoke | data",
                "",
                json!("fog"),
                S,
                json!("fog"),
                json!("cloud"),
            ),
            p(
                "shape",
                "box | ellipsoid | world",
                "",
                json!("box"),
                S,
                json!("box"),
                json!("ellipsoid"),
            ),
            p(
                "size",
                "vec3",
                "m",
                json!([1, 1, 1]),
                S,
                json!([2, 2, 2]),
                json!([4, 2, 4]),
            ),
            p(
                "density",
                "1/m",
                "1/m",
                Value::Null,
                S,
                json!(0.1),
                json!(0.2),
            ),
            p(
                "albedo",
                "linear RGB",
                "",
                json!([1, 1, 1]),
                S,
                json!([1, 1, 1]),
                json!([0.8, 0.8, 0.8]),
            ),
            p(
                "emission",
                "linear RGB",
                "",
                Value::Null,
                S,
                json!([0, 0, 0]),
                json!([0.1, 0.1, 0.1]),
            ),
            p("edge", "m", "m", json!(0.5), S, json!(0.5), json!(0)),
            p(
                "medium",
                "{sigma_a: linear RGB, sigma_s: linear RGB, density, phase, g}",
                "",
                Value::Null,
                S,
                Value::Null,
                json!({"sigma_a": [0.1, 0.1, 0.1], "sigma_s": [0.2, 0.2, 0.2], "density": 1, "phase": "hg", "g": 0.3}),
            )
            .takes("{sigma_a: linear RGB, sigma_s: linear RGB, density?: f32, phase?: isotropic | hg, g?: -1 to 1}"),
            p(
                "majorant",
                "exact | procedural | trilinear",
                "",
                Value::Null,
                S,
                Value::Null,
                json!("procedural"),
            ),
            p(
                "noise",
                "{scale: m, amount, drift: m/s, seed}",
                "",
                Value::Null,
                S,
                Value::Null,
                json!({"scale": 2, "amount": 0.5}),
            )
            .takes("{scale?: m, amount?: 0 to 1, drift?: m/s, seed?: u32} | none"),
            p("bottom", "m", "m", json!(1500), S, json!(1500), json!(1000)),
            p("top", "m", "m", Value::Null, S, json!(1800), json!(1400)),
            ranged(
                p("coverage", "f32", "", json!(0.5), S, json!(0.5), json!(1)),
                0.0,
                1.0,
            ),
            p("steps", "u8", "", Value::Null, S, json!(48), json!(32)),
            p(
                "grid",
                "sha256",
                "",
                Value::Null,
                S,
                Value::Null,
                json!("a".repeat(64)),
            ),
            p(
                "dims",
                "[u16, u16, u16]",
                "",
                Value::Null,
                S,
                json!([4, 4, 4]),
                json!([8, 8, 8]),
            ),
            p(
                "dtype",
                "`u8` | `u16` | `f32`",
                "",
                Value::Null,
                S,
                json!("u8"),
                json!("f32"),
            ),
            p(
                "window",
                "[f32, f32]",
                "",
                Value::Null,
                S,
                json!([0, 1]),
                json!([0.25, 0.75]),
            ),
            p(
                "ramp",
                "[{at, role, opacity}]",
                "",
                Value::Null,
                S,
                Value::Null,
                json!([{"at": 0, "role": "muted", "opacity": 0}, {"at": 1, "role": "accent", "opacity": 1}]),
            ),
            p(
                "slice_planes",
                "[{normal: vec3, offset: m}]",
                "",
                Value::Null,
                S,
                json!([]),
                json!([{"normal": [1, 0, 0], "offset": 0}]),
            ),
            p(
                "mode",
                "composite | max",
                "",
                json!("composite"),
                S,
                json!("composite"),
                json!("max"),
            ),
            p(
                "fallback",
                "ID | none",
                "",
                json!("none"),
                S,
                json!("none"),
                json!("puffs"),
            ),
        ],
        reads: None,
        fixture: json!({"it": item("volume@1", json!({"kind": "fog", "size": [2, 2, 2], "density": 0.1})),
                         "puffs": item("puff@1", json!({"radius": 1}))}),
    }
}
