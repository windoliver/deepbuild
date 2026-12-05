use std::f64::consts::{PI, TAU};

use serde_json::Value;

use super::{cell_id, hash1, GOLDEN, V};
use crate::color::{linear_to_oklab, oklab_to_linear, LinearRgb, Oklab};

pub const MAX_OCTAVES: u32 = 8;
pub const RAMP_STOPS: usize = 16;
pub const VORONOI_SMOOTHNESS: f64 = 0.5;
pub const BRICK_MORTAR: f64 = 0.03;
pub const BRICK_SOFT: f64 = 0.04;
pub const TRIPLANAR_FLOOR: f64 = 1e-6;

pub const DESCRIBED: [(&str, &str); 9] = [
    ("voronoi_3d@1", "Cellular noise over a 3D point's 27 neighbouring cells: the nearest distance, the second, a smoothed nearest or the edge distance."),
    ("fbm_3d@1", "Fractal noise in 3D summed over at most 8 octaves with a lacunarity and gain; more octaves are refused before any pipeline."),
    ("ridge_3d@1", "Ridged fractal noise in 3D: each octave becomes one minus its magnitude, squared, into sharp crests, at most 8 octaves."),
    ("wave_3d@1", "Bands along one axis of a 3D point: a sine, saw or triangle profile with a scale and a phase."),
    ("brick_3d@1", "Bricks in 3D: offset rows and layers, a mortar gap with soft edges, and a seeded shade per brick."),
    ("triplanar_sample@1", "Samples a texture along the three axes and blends the samples by the normal, with weights summing to one."),
    ("color_ramp@1", "Maps a scalar through at most 16 colour stops, blended linearly or in OKLab."),
    ("surface.curvature@1", "The drawn surface's curvature at the fragment, read only, for a material."),
    ("surface.pointiness@1", "How convex or concave the drawn surface is at the fragment, read only, for a material."),
];

const UNIT24: f64 = 5.960_464_477_539_063e-8;

fn dot(a: &[f64; 3], b: &[f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn mix(a: f64, b: f64, t: f64) -> f64 {
    a * (1.0 - t) + b * t
}

fn unit_smooth(x: f64) -> f64 {
    let t = x.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn grad3(hs: u32, c: [i32; 3], d: [f64; 3]) -> f64 {
    let h = hash1(hash1(hash1(hs ^ c[0] as u32) ^ c[1] as u32) ^ c[2] as u32);
    let g = |s: u32| f64::from((h >> s) & 1023) / 512.0 - 1.0;
    g(0) * d[0] + g(10) * d[1] + g(20) * d[2]
}

pub fn noise3d(p: [f64; 3], seed: u32) -> f64 {
    let i = p.map(f64::floor);
    let f = [p[0] - i[0], p[1] - i[1], p[2] - i[2]];
    let c = i.map(|x| x as i32);
    let hs = hash1(seed);
    let u = f.map(|t| t * t * t * (t * (t * 6.0 - 15.0) + 10.0));
    let at = |k: usize| {
        let o = [k & 1, (k >> 1) & 1, (k >> 2) & 1].map(|x| x as i32);
        grad3(
            hs,
            std::array::from_fn(|a| c[a].wrapping_add(o[a])),
            std::array::from_fn(|a| f[a] - f64::from(o[a])),
        )
    };
    let x = |k: usize| mix(at(k), at(k + 1), u[0]);
    mix(mix(x(0), x(2), u[1]), mix(x(4), x(6), u[1]), u[2])
}

fn octaves(
    p: [f64; 3],
    seed: u32,
    count: u32,
    lacunarity: f64,
    gain: f64,
    each: fn(f64) -> f64,
) -> f64 {
    let (mut sum, mut amp, mut norm, mut scale) = (0.0, 1.0, 0.0, 1.0);
    for k in 0..count {
        sum += amp * each(noise3d(p.map(|x| x * scale), seed.wrapping_add(k)));
        norm += amp;
        amp *= gain;
        scale *= lacunarity;
    }
    sum / norm
}

pub fn ridge_of(n: f64) -> f64 {
    let r = 1.0 - n.abs();
    r * r
}

pub fn fbm3d(p: [f64; 3], seed: u32, count: u32, lacunarity: f64, gain: f64) -> f64 {
    octaves(p, seed, count, lacunarity, gain, |n| n)
}

pub fn ridge3d(p: [f64; 3], seed: u32, count: u32, lacunarity: f64, gain: f64) -> f64 {
    octaves(p, seed, count, lacunarity, gain, ridge_of)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Feature {
    F1,
    F2,
    SmoothF1,
    EdgeDistance,
}

impl Feature {
    pub fn parse(v: Option<&Value>) -> Result<Feature, String> {
        match v.map(Value::as_str) {
            None | Some(Some("f1")) => Ok(Feature::F1),
            Some(Some("f2")) => Ok(Feature::F2),
            Some(Some("smooth_f1")) => Ok(Feature::SmoothF1),
            Some(Some("edge_distance")) => Ok(Feature::EdgeDistance),
            _ => Err("feature is f1, f2, smooth_f1 or edge_distance".into()),
        }
    }

    pub fn code(self) -> u32 {
        self as u32
    }
}

fn feature_point(seed: u32, c: [i32; 3]) -> [f64; 3] {
    let id = cell_id(seed, &c, [0; 3]);
    std::array::from_fn(|a| f64::from(hash1(id ^ GOLDEN.wrapping_mul(a as u32 + 1)) >> 8) * UNIT24)
}

pub fn voronoi3d(p: [f64; 3], seed: u32, feature: Feature) -> f64 {
    let cell = p.map(f64::floor);
    let local = [p[0] - cell[0], p[1] - cell[1], p[2] - cell[2]];
    let c = cell.map(|x| x as i32);
    let vectors: Vec<[f64; 3]> = (0..27)
        .map(|k: i32| {
            let o = [k % 3 - 1, k / 3 % 3 - 1, k / 9 - 1];
            let f = feature_point(seed, std::array::from_fn(|a| c[a].wrapping_add(o[a])));
            std::array::from_fn(|a| f64::from(o[a]) + f[a] - local[a])
        })
        .collect();
    let (mut f1, mut f2, mut to1, mut smooth) = (8.0, 8.0, [0.0; 3], 8.0);
    for v in &vectors {
        let d = crate::ops::sqrt(dot(v, v));
        let h = unit_smooth(0.5 + 0.5 * (smooth - d) / VORONOI_SMOOTHNESS);
        smooth = mix(smooth, d, h) - VORONOI_SMOOTHNESS * h * (1.0 - h);
        if d < f1 {
            f2 = f1;
            f1 = d;
            to1 = *v;
        } else if d < f2 {
            f2 = d;
        }
    }
    match feature {
        Feature::F1 => f1,
        Feature::F2 => f2,
        Feature::SmoothF1 => smooth,
        Feature::EdgeDistance => vectors.iter().fold(8.0, |e: f64, v| {
            let perp: [f64; 3] = std::array::from_fn(|a| v[a] - to1[a]);
            let pp = dot(&perp, &perp);
            if pp > 1e-4 {
                let mid: [f64; 3] = std::array::from_fn(|a| (to1[a] + v[a]) * 0.5);
                e.min(dot(&mid, &perp) / crate::ops::sqrt(pp))
            } else {
                e
            }
        }),
    }
}

pub fn brick3d(p: [f64; 3], seed: u32) -> f64 {
    let row = (p[1] * 2.0).floor();
    let layer = (p[2] * 2.0).floor();
    let odd = (row as i32).wrapping_add(layer as i32) & 1 == 1;
    let x = p[0] + if odd { 0.5 } else { 0.0 };
    let col = x.floor();
    let u = [
        x - col,
        (p[1] * 2.0 - row) * 0.5,
        (p[2] * 2.0 - layer) * 0.5,
    ];
    let size = [1.0, 0.5, 0.5];
    let edge = (0..3).fold(f64::INFINITY, |m, a| m.min(u[a].min(size[a] - u[a])));
    let t = ((edge - BRICK_MORTAR) / BRICK_SOFT).clamp(0.0, 1.0);
    let id = cell_id(seed, &[col as i32, row as i32, layer as i32], [0; 3]);
    t * t * (3.0 - 2.0 * t) * (0.5 + 0.5 * f64::from(id >> 8) * UNIT24)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Wave {
    pub scale: f64,
    pub axis: usize,
    pub profile: u32,
    pub phase: f64,
}

pub fn wave_of<'a>(field: &dyn Fn(&str) -> Option<&'a Value>) -> Result<Wave, String> {
    let num = |k: &str, or: f64| match field(k) {
        None => Ok(or),
        Some(v) => v
            .as_f64()
            .filter(|x| x.is_finite() && x.abs() <= 1e4)
            .ok_or_else(|| format!("{k} is a number from -10,000 to 10,000")),
    };
    let axis = match field("axis").map(Value::as_str) {
        None | Some(Some("x")) => 0,
        Some(Some("y")) => 1,
        Some(Some("z")) => 2,
        _ => return Err("axis is x, y or z".into()),
    };
    let profile = match field("profile").map(Value::as_str) {
        None | Some(Some("sine")) => 0,
        Some(Some("saw")) => 1,
        Some(Some("triangle")) => 2,
        _ => return Err("profile is sine, saw or triangle".into()),
    };
    Ok(Wave {
        scale: num("scale", 1.0)?,
        axis,
        profile,
        phase: num("phase", 0.0)?,
    })
}

pub fn wave_profile(w: f64, profile: u32) -> f64 {
    let t = w - w.floor();
    match profile {
        1 => t,
        2 => 1.0 - (2.0 * t - 1.0).abs(),
        _ => 0.5 + 0.5 * crate::ops::cos(TAU * t - PI),
    }
}

pub fn wave3d(p: [f64; 3], w: &Wave) -> f64 {
    wave_profile(p[w.axis] * w.scale + w.phase, w.profile)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Ramp {
    pub stops: Vec<(f64, [f64; 4])>,
    pub oklab: bool,
}

pub fn ramp_of(stops: Option<&Value>, space: Option<&Value>) -> Result<Ramp, String> {
    let oklab = match space.map(Value::as_str) {
        None | Some(Some("linear")) => false,
        Some(Some("oklab")) => true,
        _ => return Err("space is linear or oklab".into()),
    };
    let list = stops
        .and_then(Value::as_array)
        .filter(|a| (1..=RAMP_STOPS).contains(&a.len()))
        .ok_or_else(|| format!("stops is 1 to {RAMP_STOPS} of {{at, color}}"))?;
    let mut out: Vec<(f64, [f64; 4])> = Vec::with_capacity(list.len());
    for s in list {
        let at = s
            .get("at")
            .and_then(Value::as_f64)
            .filter(|x| x.is_finite());
        let color: Option<Vec<f64>> = s
            .get("color")
            .and_then(Value::as_array)
            .filter(|c| c.len() == 3 || c.len() == 4)
            .and_then(|c| {
                c.iter()
                    .map(|x| x.as_f64().filter(|x| x.is_finite() && x.abs() <= 1e4))
                    .collect()
            });
        let (Some(at), Some(c)) = (at, color) else {
            return Err("each stop is {at, color: [r, g, b, a]}, each finite".into());
        };
        if out.last().is_some_and(|(prev, _)| at <= *prev) {
            return Err("each stop's at is above the one before".into());
        }
        out.push((at, [c[0], c[1], c[2], c.get(3).copied().unwrap_or(1.0)]));
    }
    Ok(Ramp { stops: out, oklab })
}

impl Ramp {
    pub fn mixed(&self) -> Vec<(f64, [f64; 4])> {
        self.stops
            .iter()
            .map(|(at, c)| {
                if !self.oklab {
                    return (*at, *c);
                }
                let lab = linear_to_oklab(LinearRgb {
                    r: c[0],
                    g: c[1],
                    b: c[2],
                });
                (*at, [lab.l, lab.a, lab.b, c[3]])
            })
            .collect()
    }

    pub fn at(&self, x: f64) -> [f64; 4] {
        let s = self.mixed();
        let mut c = s[0].1;
        for w in s.windows(2) {
            let ((a, ca), (b, cb)) = (w[0], w[1]);
            if x > a {
                let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
                c = std::array::from_fn(|i| mix(ca[i], cb[i], t));
            }
        }
        if !self.oklab {
            return c;
        }
        let rgb = oklab_to_linear(Oklab {
            l: c[0],
            a: c[1],
            b: c[2],
        });
        [rgb.r, rgb.g, rgb.b, c[3]]
    }
}

pub fn triplanar_weights(n: [f64; 3]) -> [f64; 3] {
    let a = n.map(f64::abs);
    let s = (a[0] + a[1] + a[2]).max(TRIPLANAR_FLOOR);
    a.map(|x| x / s)
}

pub fn wrapped_bilinear(
    size: [usize; 2],
    uv: [f64; 2],
    at: &dyn Fn(usize, usize) -> [f64; 4],
) -> [f64; 4] {
    let [w, h] = size.map(|n| n.max(1));
    let (x, y) = (uv[0] * w as f64 - 0.5, uv[1] * h as f64 - 0.5);
    let (bx, by) = (x.floor(), y.floor());
    let (fx, fy) = (x - bx, y - by);
    let x0 = (bx as i64).rem_euclid(w as i64) as usize;
    let y0 = (by as i64).rem_euclid(h as i64) as usize;
    let (x1, y1) = ((x0 + 1) % w, (y0 + 1) % h);
    let (a, b, c, d) = (at(x0, y0), at(x1, y0), at(x0, y1), at(x1, y1));
    std::array::from_fn(|i| mix(mix(a[i], b[i], fx), mix(c[i], d[i], fx), fy))
}

pub fn triplanar(
    size: [usize; 2],
    p: [f64; 3],
    n: [f64; 3],
    at: &dyn Fn(usize, usize) -> [f64; 4],
) -> ([f64; 4], [f64; 3]) {
    let w = triplanar_weights(n);
    let planes =
        [[p[1], p[2]], [p[0], p[2]], [p[0], p[1]]].map(|uv| wrapped_bilinear(size, uv, at));
    let color = std::array::from_fn(|i| (0..3).map(|k| w[k] * planes[k][i]).sum());
    (color, w)
}

pub fn harness_surface(uv: [f64; 2]) -> (f64, f64) {
    let (x, y) = (uv[0] * 2.0 - 1.0, uv[1] * 2.0 - 1.0);
    let r2 = x * x + y * y;
    let s = crate::ops::sqrt(r2 + 1.0);
    let h = (r2 + 2.0) / (2.0 * s * s * s);
    (h, (0.5 + 0.25 * h).clamp(0.0, 1.0))
}

pub(super) fn base(name: &str, a: &[V], env: &Value) -> Option<Result<V, String>> {
    let known = matches!(
        name,
        "voronoi_3d"
            | "fbm_3d"
            | "ridge_3d"
            | "wave_3d"
            | "brick_3d"
            | "triplanar_sample"
            | "color_ramp"
            | "surface.curvature"
            | "surface.pointiness"
    );
    known.then(|| run(name, a, env))
}

fn run(name: &str, a: &[V], env: &Value) -> Result<V, String> {
    let arg = |i: usize| a.get(i).ok_or_else(|| format!("{name} lacks argument {i}"));
    let p3 = |i: usize| -> Result<[f64; 3], String> {
        match arg(i)?.lanes()?[..] {
            [x, y, z] => Ok([x, y, z]),
            _ => Err(format!("{name}'s argument {i} is a vec3")),
        }
    };
    let seed = || match arg(1)? {
        V::U(s) => Ok(*s),
        _ => Err(format!("{name}'s seed is a u32")),
    };
    let num = |k: &str| env.get(k).and_then(Value::as_f64);
    let env_num = |k: &str| num(k).ok_or_else(|| format!("{name} reads `{k}` from its env"));
    let count = num("octaves").unwrap_or(4.0) as u32;
    let (lac, gain) = (num("lacunarity").unwrap_or(2.0), num("gain").unwrap_or(0.5));
    Ok(match name {
        "voronoi_3d" => V::F(voronoi3d(
            p3(0)?,
            seed()?,
            Feature::parse(env.get("feature"))?,
        )),
        "fbm_3d" => V::F(fbm3d(p3(0)?, seed()?, count, lac, gain)),
        "ridge_3d" => V::F(ridge3d(p3(0)?, seed()?, count, lac, gain)),
        "brick_3d" => V::F(brick3d(p3(0)?, seed()?)),
        "wave_3d" => V::F(wave3d(p3(0)?, &wave_of(&|k| env.get(k))?)),
        "color_ramp" => V::Vf(
            ramp_of(env.get("stops"), env.get("space"))?
                .at(arg(0)?.f()?)
                .to_vec(),
        ),
        "triplanar_sample" => {
            let V::Tex(rows) = arg(0)? else {
                return Err(format!("{name} reads a texture"));
            };
            let size = [rows.first().map_or(0, Vec::len), rows.len()];
            let at = |x: usize, y: usize| [rows[y][x]; 4];
            let (color, w) = triplanar(size, p3(1)?, p3(2)?, &at);
            match env.get("port").and_then(Value::as_str) {
                Some("weights") => V::Vf(w.to_vec()),
                _ => V::F(color[0]),
            }
        }
        "surface.curvature" => V::F(env_num("curvature")?),
        _ => V::F(env_num("pointiness")?),
    })
}
