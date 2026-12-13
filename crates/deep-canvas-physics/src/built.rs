pub mod decompose;
pub mod fit;
pub mod geom;
pub mod hull;

use deep_canvas::canon::sha256_hex;
use serde_json::{json, Value};

pub use crate::backend::rotate;
use geom::{add, cross, scaled, sub, unit, V3};
use hull::{hull, tolerance};

pub const KINDS: [&str; 6] = ["mesh", "convex", "decompose", "box", "sphere", "capsule"];
pub const MAX_HULLS: usize = 16;

pub fn listed() -> [Value; 2] {
    [
        json!({"name": "shape@1.from", "kind": "shape", "kinds": KINDS, "writes": "static.shapes@2", "fields": {
            "from": "{item: item ID} | {asset: sha256, part: glTF node name | [glTF node name]}",
            "decompose": "max_hulls: u16 = 16, each hull at most 64 points", "axis": "auto | x | y | z = auto (capsule)",
            "inset": "m = 0", "source": "sha256 (optional; refused when it isn't the source's content hash now)"}}),
        json!({"name": "physics.agree", "kind": "check", "fields": {
            "shapes": "[shape ID]", "grid": "rays a side = 64, one grid down and four 30° slanted",
            "tolerance": "m = 0.001"}}),
    ]
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Source {
    pub vertices: Vec<V3>,
    pub triangles: Vec<[u32; 3]>,
    pub parts: Vec<(String, Vec<u32>)>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Made {
    Mesh {
        vertices: Vec<V3>,
        triangles: Vec<[u32; 3]>,
    },
    Convex {
        points: Vec<V3>,
        radius: f64,
    },
    Hulls(Vec<(Vec<V3>, f64)>),
    Fits(Vec<(String, fit::Fitted)>),
}

pub type Hulled = Option<(Vec<V3>, f64)>;
pub type Each<'a> = &'a (dyn Fn(&[V3]) -> Hulled + Sync);
pub type Spread<'a> = &'a dyn Fn(&[Vec<V3>], Each) -> Vec<Hulled>;

#[derive(Clone, Copy)]
pub struct Plan<'a> {
    pub max_hulls: Option<usize>,
    pub axis: Option<usize>,
    pub inset: f64,
    pub axis_aligned: bool,
    pub spread: Spread<'a>,
}

pub fn in_order(jobs: &[Vec<V3>], each: Each) -> Vec<Hulled> {
    jobs.iter().map(|j| each(j)).collect()
}

pub fn content_hash(s: &Source) -> String {
    let mut out = Vec::with_capacity(28 * s.vertices.len() + 12 * s.triangles.len());
    out.extend_from_slice(&(s.vertices.len() as u32).to_le_bytes());
    for v in &s.vertices {
        v.iter()
            .for_each(|c| out.extend_from_slice(&c.to_le_bytes()));
    }
    out.extend_from_slice(&(s.triangles.len() as u32).to_le_bytes());
    for t in &s.triangles {
        t.iter()
            .for_each(|i| out.extend_from_slice(&i.to_le_bytes()));
    }
    for (name, list) in &s.parts {
        out.extend_from_slice(name.as_bytes());
        out.push(0);
        out.extend_from_slice(&(list.len() as u32).to_le_bytes());
        list.iter()
            .for_each(|i| out.extend_from_slice(&i.to_le_bytes()));
    }
    sha256_hex(&out)
}

impl Source {
    pub fn corners(&self, list: &[u32]) -> Vec<[V3; 3]> {
        list.iter()
            .filter_map(|t| self.triangles.get(*t as usize))
            .map(|t| t.map(|i| self.vertices[i as usize]))
            .collect()
    }

    pub fn all(&self) -> Vec<u32> {
        (0..self.triangles.len() as u32).collect()
    }

    pub fn part(&self, name: &str) -> Option<Vec<u32>> {
        self.parts
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, l)| l.clone())
    }
}

fn points_of(triangles: &[[V3; 3]]) -> Vec<V3> {
    triangles.iter().flatten().copied().collect()
}

fn shrunk(points: &[V3], inset: f64) -> Option<Vec<V3>> {
    let h = hull(points)?;
    let planes: Vec<(V3, f64)> = hull::planes(&h)
        .into_iter()
        .map(|(n, d)| (n, d - inset))
        .collect();
    hull::corners(&planes, tolerance(&h.points) * 1e3)
}

fn offset_mesh(vertices: &[V3], triangles: &[[u32; 3]], inset: f64) -> Vec<V3> {
    let mut normals = vec![[0.0; 3]; vertices.len()];
    for t in triangles {
        let [a, b, c] = t.map(|i| vertices[i as usize]);
        let n = cross(sub(b, a), sub(c, a));
        for i in t {
            normals[*i as usize] = add(normals[*i as usize], n);
        }
    }
    vertices
        .iter()
        .zip(&normals)
        .map(|(v, n)| match unit(*n) {
            Some(n) => sub(*v, scaled(n, inset)),
            None => *v,
        })
        .collect()
}

fn hulled(points: &[V3], inset: f64) -> Hulled {
    let points = hull::outer(points)?;
    match inset > 0.0 {
        true => shrunk(&points, inset).map(|p| (p, 0.0)),
        false => Some((points, 0.0)),
    }
}

pub fn make(
    kind: &str,
    source: &Source,
    parts: &[String],
    plan: Plan,
) -> Result<(Made, Vec<[V3; 3]>), String> {
    let mut whole = Vec::new();
    let mut ranges = Vec::new();
    for name in parts {
        let list = source.part(name).ok_or_else(|| {
            format!(
                "the source has no part {name}; its parts are [{}]",
                names(source)
            )
        })?;
        whole.extend(&list);
        ranges.push((name.clone(), list));
    }
    if parts.is_empty() {
        whole = source.all();
        ranges.push((String::new(), whole.clone()));
    }
    let drawn = source.corners(&whole);
    if drawn.is_empty() {
        return Err("the source has no triangle to build from".into());
    }
    let flat = || "the source is flat: its points span no volume".to_string();
    let made = match kind {
        "mesh" => {
            let (vertices, triangles) = match parts.is_empty() {
                true => (source.vertices.clone(), source.triangles.clone()),
                false => {
                    let used: std::collections::BTreeSet<u32> = whole
                        .iter()
                        .filter_map(|t| source.triangles.get(*t as usize))
                        .flatten()
                        .copied()
                        .collect();
                    let at: std::collections::BTreeMap<u32, u32> =
                        used.iter().zip(0u32..).map(|(i, k)| (*i, k)).collect();
                    let triangles = whole
                        .iter()
                        .filter_map(|t| source.triangles.get(*t as usize))
                        .map(|t| t.map(|i| at[&i]))
                        .collect();
                    (
                        used.iter().map(|i| source.vertices[*i as usize]).collect(),
                        triangles,
                    )
                }
            };
            let vertices = match plan.inset > 0.0 {
                true => offset_mesh(&vertices, &triangles, plan.inset),
                false => vertices,
            };
            Made::Mesh {
                vertices,
                triangles,
            }
        }
        "convex" => {
            let (points, radius) = hulled(&points_of(&drawn), plan.inset).ok_or_else(flat)?;
            Made::Convex { points, radius }
        }
        "decompose" => {
            let max = plan.max_hulls.unwrap_or(MAX_HULLS);
            let pieces = decompose::pieces(&drawn, max);
            let hulls = (plan.spread)(&pieces, &|p| hulled(p, plan.inset));
            Made::Hulls(
                hulls
                    .into_iter()
                    .collect::<Option<Vec<_>>>()
                    .ok_or_else(flat)?,
            )
        }
        "box" | "sphere" | "capsule" => {
            let mut fits = Vec::new();
            for (name, range) in ranges {
                let pts = points_of(&source.corners(&range));
                let fitted = match kind {
                    "box" => fit::oriented_box(&pts, plan.axis_aligned),
                    "sphere" => fit::sphere(&pts),
                    _ => fit::capsule(&pts, plan.axis),
                }
                .ok_or_else(flat)?;
                fits.push((name, inset_fit(fitted, plan.inset)));
            }
            Made::Fits(fits)
        }
        _ => return Err(format!("{kind} builds from no source")),
    };
    Ok((made, drawn))
}

fn inset_fit(mut f: fit::Fitted, inset: f64) -> fit::Fitted {
    f.kind = match f.kind {
        fit::Fit::Box { half } => fit::Fit::Box {
            half: half.map(|h| (h - inset).max(0.0)),
        },
        fit::Fit::Sphere { radius } => fit::Fit::Sphere {
            radius: (radius - inset).max(0.0),
        },
        fit::Fit::Capsule {
            half_height,
            radius,
        } => fit::Fit::Capsule {
            half_height,
            radius: (radius - inset).max(0.0),
        },
    };
    f
}

fn names(source: &Source) -> String {
    source
        .parts
        .iter()
        .map(|(n, _)| n.as_str())
        .collect::<Vec<_>>()
        .join(", ")
}

pub fn distance(made: &Made, drawn: &[[V3; 3]]) -> f64 {
    let gap = |points: &[V3], radius: f64| {
        let worst = points
            .iter()
            .map(|q| {
                drawn
                    .iter()
                    .map(|t| geom::length(sub(*q, geom::closest_on_triangle(*q, t[0], t[1], t[2]))))
                    .fold(f64::INFINITY, f64::min)
            })
            .fold(0.0, f64::max);
        worst + radius
    };
    let corners = |f: &fit::Fitted| match f.kind {
        fit::Fit::Box { half } => (0..8)
            .map(|k| {
                let local = [0, 1, 2].map(|a| if k >> a & 1 == 1 { half[a] } else { -half[a] });
                add(f.centre, rotate(f.rot, local))
            })
            .collect::<Vec<_>>(),
        fit::Fit::Sphere { radius } => vec![add(f.centre, [radius, 0.0, 0.0])],
        fit::Fit::Capsule {
            half_height,
            radius,
        } => vec![add(
            f.centre,
            rotate(f.rot, [radius, half_height + radius, 0.0]),
        )],
    };
    match made {
        Made::Mesh { .. } => 0.0,
        Made::Convex { points, radius } => gap(points, *radius),
        Made::Hulls(hulls) => hulls.iter().map(|(p, r)| gap(p, *r)).fold(0.0, f64::max),
        Made::Fits(fits) => fits
            .iter()
            .map(|(_, f)| gap(&corners(f), 0.0))
            .fold(0.0, f64::max),
    }
}
