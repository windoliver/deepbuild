use deep_canvas::ops;
use deep_canvas::steps::hash1;

use crate::geom::{add, cross, dot, length, scale, sub, unit, V2, V3};
use crate::light::{Light, LightKind};
use crate::scene::{Affine3, Scene, Shape, Solid};

mod asked;
pub(crate) mod outline;

pub use asked::{
    answer, colorless, entry, Handles, FUEL_FOOTPRINT, FUEL_LIT, MAX_PER_STEP, MOST_FOOTPRINTS,
    NAME, NONE, REQUEST, RESULT,
};

pub const MOST_TRIANGLES: usize = 1024;
pub const MOST_OUTLINES: usize = 16;
pub const MOST_VERTICES: usize = 256;
const SEGMENTS: u32 = 48;
const RINGS: u32 = 24;
const NEAR: f64 = 1e-9;

#[derive(Clone, Debug, PartialEq)]
pub struct Caster {
    pub id: String,
    pub triangles: Vec<[V3; 3]>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    CrossesLight,
    AreaLight,
    NotACaster,
    TooLarge(usize),
}

impl Refusal {
    pub fn code(self) -> &'static str {
        match self {
            Refusal::CrossesLight => "crosses_light",
            Refusal::AreaLight => "area_light",
            Refusal::NotACaster => "not_a_caster",
            Refusal::TooLarge(_) => "too_large",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lit {
    Lit,
    Unreached,
    By(usize),
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Footprint {
    pub outlines: Vec<Vec<V3>>,
    pub area: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Plane {
    pub point: V3,
    pub normal: V3,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    pub straight_down: bool,
    pub point_as_sun: bool,
    pub own_floor_square: bool,
    pub hash_order: bool,
    pub shifted: bool,
}

const SHIFT: V3 = [0.3, 0.0, 0.0];

pub const NEXT_POSE: &str = "shade_answers_from_next_pose";
pub const SHIFTED: &str = "shade_outline_shifted";
pub const PLANTED: [&str; 6] = [
    "shade_projects_straight_down",
    "shade_point_as_sun",
    "shade_tests_own_floor_square",
    NEXT_POSE,
    "shade_outline_hash_order",
    SHIFTED,
];

impl Planted {
    pub fn named(name: Option<&str>) -> Planted {
        let is = |n: usize| name == Some(PLANTED[n]);
        Planted {
            straight_down: is(0),
            point_as_sun: is(1),
            own_floor_square: is(2),
            hash_order: is(4),
            shifted: is(5),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Source {
    Sun(V3),
    At(V3),
}

fn source(light: &Light, straight: bool) -> Result<Source, Refusal> {
    match light.kind {
        LightKind::Area => Err(Refusal::AreaLight),
        _ if straight => Ok(Source::Sun([0.0, 1.0, 0.0])),
        LightKind::Sun => Ok(Source::Sun(unit(scale(light.dir, -1.0)))),
        _ => Ok(Source::At(light.pos)),
    }
}

pub fn casts(light: &Light, solid: &Solid) -> bool {
    solid.cast_shadow && (light.caster_bit == 0 || solid.caster_sets & light.caster_bit != 0)
}

fn moved(model: &Affine3, p: V3) -> V3 {
    let row = |r: &[f64; 4]| r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + r[3];
    [row(&model[0]), row(&model[1]), row(&model[2])]
}

fn unit_box() -> Vec<[V3; 3]> {
    let faces: [(V3, V3, V3); 6] = [
        ([1., 0., 0.], [0., 1., 0.], [0., 0., 1.]),
        ([-1., 0., 0.], [0., 0., 1.], [0., 1., 0.]),
        ([0., 1., 0.], [0., 0., 1.], [1., 0., 0.]),
        ([0., -1., 0.], [1., 0., 0.], [0., 0., 1.]),
        ([0., 0., 1.], [1., 0., 0.], [0., 1., 0.]),
        ([0., 0., -1.], [0., 1., 0.], [1., 0., 0.]),
    ];
    let mut out = Vec::new();
    for (n, a, b) in faces {
        let c = [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)]
            .map(|(sa, sb)| add(add(scale(n, 0.5), scale(a, sa)), scale(b, sb)));
        out.push([c[0], c[1], c[2]]);
        out.push([c[0], c[2], c[3]]);
    }
    out
}

fn around(k: u32) -> (f64, f64) {
    let a = ops::TAU * f64::from(k) / f64::from(SEGMENTS);
    (ops::cos(a), ops::sin(a))
}

fn unit_cylinder() -> Vec<[V3; 3]> {
    let mut out = Vec::new();
    for k in 0..SEGMENTS {
        let ((c0, s0), (c1, s1)) = (around(k), around(k + 1));
        let (a, b) = ([0.5 * c0, -0.5, 0.5 * s0], [0.5 * c0, 0.5, 0.5 * s0]);
        let (c, d) = ([0.5 * c1, -0.5, 0.5 * s1], [0.5 * c1, 0.5, 0.5 * s1]);
        out.push([a, b, c]);
        out.push([b, d, c]);
        for y in [0.5, -0.5] {
            out.push([
                [0.0, y, 0.0],
                [0.5 * c0, y, 0.5 * s0],
                [0.5 * c1, y, 0.5 * s1],
            ]);
        }
    }
    out
}

fn unit_sphere() -> Vec<[V3; 3]> {
    let at = |r: u32, k: u32| {
        let phi = ops::PI * f64::from(r) / f64::from(RINGS);
        let th = ops::TAU * f64::from(k) / f64::from(SEGMENTS);
        let s = ops::sin(phi);
        [
            0.5 * s * ops::cos(th),
            0.5 * ops::cos(phi),
            0.5 * s * ops::sin(th),
        ]
    };
    let mut out = Vec::new();
    for r in 0..RINGS {
        for k in 0..SEGMENTS {
            out.push([at(r, k), at(r, k + 1), at(r + 1, k)]);
            out.push([at(r, k + 1), at(r + 1, k + 1), at(r + 1, k)]);
        }
    }
    out
}

pub fn triangles(solid: &Solid) -> Vec<[V3; 3]> {
    let local = match (&solid.shape, &solid.mesh) {
        (Shape::Box, _) => unit_box(),
        (Shape::Cylinder, _) => unit_cylinder(),
        (Shape::Sphere, _) => unit_sphere(),
        (Shape::Built(_), Some(m)) => (m.indices.as_chunks::<3>().0.iter())
            .map(|t| t.map(|i| m.positions.get(i as usize).copied().unwrap_or([0.0; 3])))
            .collect(),
        (Shape::Built(_), None) => Vec::new(),
    };
    local
        .into_iter()
        .map(|t| t.map(|p| moved(&solid.model, p)))
        .collect()
}

pub fn casters(scene: &Scene, light: &Light) -> Vec<Caster> {
    let mut out: Vec<Caster> = Vec::new();
    for s in scene.layers.iter().flat_map(|l| &l.solids) {
        if !casts(light, s) {
            continue;
        }
        let tris = triangles(s);
        let id = s.id.split('#').next().unwrap_or_default();
        match out.iter_mut().find(|c| c.id == id) {
            Some(c) => c.triangles.extend(tris),
            None => out.push(Caster {
                id: id.to_string(),
                triangles: tris,
            }),
        }
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

pub(crate) fn meets(from: V3, dir: V3, t: &[V3; 3]) -> Option<f64> {
    let (e1, e2) = (sub(t[1], t[0]), sub(t[2], t[0]));
    let p = cross(dir, e2);
    let det = dot(e1, p);
    if det.abs() < 1e-300 {
        return None;
    }
    let inv = 1.0 / det;
    let s = sub(from, t[0]);
    let u = dot(s, p) * inv;
    if !(0.0..=1.0).contains(&u) {
        return None;
    }
    let q = cross(s, e1);
    let v = dot(dir, q) * inv;
    if v < 0.0 || u + v > 1.0 {
        return None;
    }
    Some(dot(e2, q) * inv)
}

pub fn lit(light: &Light, point: V3, casters: &[Caster], planted: Planted) -> Result<Lit, Refusal> {
    let point = if planted.shifted {
        sub(point, SHIFT)
    } else {
        point
    };
    let (dir, reach) = match source(light, planted.own_floor_square)? {
        Source::Sun(toward) => (toward, f64::INFINITY),
        Source::At(at) => {
            let d = sub(at, point);
            let far = length(d);
            if far > light.range {
                return Ok(Lit::Unreached);
            }
            if light.kind == LightKind::Spot && far > 0.0 {
                let cos = -dot(d, light.dir) / (far * length(light.dir));
                if cos < light.cone[0] {
                    return Ok(Lit::Unreached);
                }
            }
            if far <= NEAR {
                return Ok(Lit::Lit);
            }
            (scale(d, 1.0 / far), far)
        }
    };
    let mut best: Option<(f64, usize)> = None;
    for (i, c) in casters.iter().enumerate() {
        if c.triangles.len() > MOST_TRIANGLES {
            return Err(Refusal::TooLarge(c.triangles.len()));
        }
        for t in &c.triangles {
            let Some(d) = meets(point, dir, t) else {
                continue;
            };
            if d > NEAR && d < reach - NEAR && best.is_none_or(|(b, _)| d < b) {
                best = Some((d, i));
            }
        }
    }
    Ok(best.map_or(Lit::Lit, |(_, i)| Lit::By(i)))
}

pub(crate) fn clipped(t: &[V3; 3], up: V3, at: f64) -> Vec<[V3; 3]> {
    let h = t.map(|p| dot(p, up) - at);
    let mut poly: Vec<V3> = Vec::new();
    for k in 0..3 {
        let (p, q) = (t[k], t[(k + 1) % 3]);
        let (hp, hq) = (h[k], h[(k + 1) % 3]);
        if hp >= 0.0 {
            poly.push(p);
        }
        if (hp >= 0.0) != (hq >= 0.0) {
            let s = hp / (hp - hq);
            poly.push(add(p, scale(sub(q, p), s)));
        }
    }
    (1..poly.len().saturating_sub(1))
        .map(|k| [poly[0], poly[k], poly[k + 1]])
        .collect()
}

fn dominant(n: V3) -> usize {
    let a = n.map(f64::abs);
    if a[0] >= a[1] && a[0] >= a[2] {
        0
    } else if a[1] >= a[2] {
        1
    } else {
        2
    }
}

fn flat(p: V3, k: usize, flip: bool) -> V2 {
    let (i, j) = ((k + 1) % 3, (k + 2) % 3);
    if flip {
        [p[j], p[i]]
    } else {
        [p[i], p[j]]
    }
}

fn raised(q: V2, k: usize, flip: bool, plane: &Plane) -> V3 {
    let (i, j) = ((k + 1) % 3, (k + 2) % 3);
    let (a, b) = if flip { (q[1], q[0]) } else { (q[0], q[1]) };
    let n = plane.normal;
    let mut p = [0.0; 3];
    p[i] = a;
    p[j] = b;
    p[k] = (dot(n, plane.point) - n[i] * a - n[j] * b) / n[k];
    p
}

pub fn footprint(
    light: &Light,
    caster: &Caster,
    plane: &Plane,
    planted: Planted,
) -> Result<Footprint, Refusal> {
    let source = source(light, planted.straight_down)?;
    if caster.triangles.len() > MOST_TRIANGLES {
        return Err(Refusal::TooLarge(caster.triangles.len()));
    }
    let n = plane.normal;
    if length(n) == 0.0 {
        return Ok(Footprint::default());
    }
    let height = |p: V3| dot(sub(p, plane.point), n);
    let toward = match source {
        Source::Sun(t) => dot(t, n),
        Source::At(at) => height(at),
    };
    if toward == 0.0 {
        return Ok(Footprint::default());
    }
    let source = match source {
        Source::At(at) if planted.point_as_sun => Source::Sun(unit(sub(at, plane.point))),
        s => s,
    };
    let up = scale(n, toward.signum());
    let base = dot(plane.point, up);
    let tris: Vec<[V3; 3]> = (caster.triangles.iter())
        .flat_map(|t| clipped(t, up, base))
        .collect();
    if let Source::At(at) = source {
        let top = dot(at, up);
        let beyond = |p: &V3| dot(*p, up) >= top;
        let corners = || tris.iter().flatten();
        if corners().any(beyond) {
            if corners().all(beyond) {
                return Ok(Footprint::default());
            }
            return Err(Refusal::CrossesLight);
        }
    }
    let onto = |p: V3| match source {
        Source::Sun(t) => sub(p, scale(t, height(p) / dot(t, n))),
        Source::At(at) => {
            let d = sub(p, at);
            add(at, scale(d, -height(at) / dot(d, n)))
        }
    };
    let k = dominant(n);
    let flip = n[k] < 0.0;
    let mut flats: Vec<[V2; 3]> = (tris.iter())
        .map(|t| t.map(|p| flat(onto(p), k, flip)))
        .collect();
    if planted.shifted {
        let shift = flat(SHIFT, k, flip);
        for t in &mut flats {
            for p in t.iter_mut() {
                p[0] += shift[0];
                p[1] += shift[1];
            }
        }
    }
    let extent = flats
        .iter()
        .flatten()
        .fold(1.0f64, |m, p| m.max(p[0].abs()).max(p[1].abs()));
    let mut rings = outline::union(&flats, 1e-12 * extent);
    let vertices: usize = rings.iter().map(Vec::len).sum();
    if rings.len() > MOST_OUTLINES || vertices > MOST_VERTICES {
        return Err(Refusal::TooLarge(vertices));
    }
    let stretch = length(n) / n[k].abs();
    let area = rings.iter().map(|r| outline::area(r)).sum::<f64>() * stretch;
    if planted.hash_order {
        for r in &mut rings {
            r.sort_by_cached_key(|q| {
                q.map(|v| hash1(v.to_bits() as u32 ^ (v.to_bits() >> 32) as u32))
            });
        }
    }
    let outlines = rings
        .iter()
        .map(|r| r.iter().map(|q| raised(*q, k, flip, plane)).collect())
        .collect();
    Ok(Footprint { outlines, area })
}

#[cfg(test)]
mod tests;
