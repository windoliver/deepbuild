use serde_json::{json, Value};

use super::{Affect, Bevel, Finish, Limit, Miter, Plants};
use crate::geom::V2;
use crate::stack::{number, truth, word};

pub const PROFILE: &str = "bevel.profile";
pub const VERTICES: &str = "bevel.vertices";
pub const CODES: [&str; 2] = [PROFILE, VERTICES];

const EPS: f64 = 1e-9;

pub struct Params {
    pub bevel: Bevel,
    pub finish: Finish,
    pub parts: Vec<String>,
    pub weight: Option<String>,
}

fn coded(code: &str, path: &str, found: Value) -> String {
    crate::attrs::coded(code, &format!("params/{path}"), &found)
}

fn bad_point(pts: &[V2]) -> Option<usize> {
    let n = pts.len();
    let near = |a: V2, b: V2| (a[0] - b[0]).abs() <= EPS && (a[1] - b[1]).abs() <= EPS;
    let first = (0..n).find(|&k| {
        let [u, v] = pts[k];
        let inside = (0.0..=1.0).contains(&u) && (0.0..=1.0).contains(&v);
        let end = match k {
            0 => near(pts[0], [1.0, 0.0]),
            k if k + 1 == n => near(pts[k], [0.0, 1.0]),
            _ => true,
        };
        let [mu, mv] = pts[n - 1 - k];
        !inside || !end || !near([u, v], [mv, mu])
    });
    first.or_else(|| crossing(pts))
}

fn crossing(pts: &[V2]) -> Option<usize> {
    let cross = |o: V2, a: V2, b: V2| (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    let on = |o: V2, a: V2, q: V2| {
        q[0] >= o[0].min(a[0]) - EPS
            && q[0] <= o[0].max(a[0]) + EPS
            && q[1] >= o[1].min(a[1]) - EPS
            && q[1] <= o[1].max(a[1]) + EPS
    };
    let meet = |a: V2, b: V2, c: V2, d: V2| {
        let (d1, d2) = (cross(c, d, a), cross(c, d, b));
        let (d3, d4) = (cross(a, b, c), cross(a, b, d));
        (d1 * d2 < 0.0 && d3 * d4 < 0.0)
            || (d1.abs() <= EPS && on(c, d, a))
            || (d2.abs() <= EPS && on(c, d, b))
            || (d3.abs() <= EPS && on(a, b, c))
            || (d4.abs() <= EPS && on(a, b, d))
    };
    let segs = pts.len() - 1;
    (0..segs).find_map(|i| {
        (i + 1..segs).find_map(|j| {
            let (a, b, c, d) = (pts[i], pts[i + 1], pts[j], pts[j + 1]);
            let hit = if j == i + 1 {
                cross(a, b, d).abs() <= EPS
                    && (d[0] - b[0]) * (a[0] - b[0]) + (d[1] - b[1]) * (a[1] - b[1]) > 0.0
            } else {
                meet(a, b, c, d)
            };
            hit.then_some(j + 1)
        })
    })
}

fn profile(p: &Value, plants: &Plants) -> Result<Option<Vec<V2>>, String> {
    let Some(v) = p.get("profile") else {
        return Ok(None);
    };
    let field = |name: &str| coded(PROFILE, name, json!({"field": name}));
    let list = v.as_array().ok_or_else(|| field("profile"))?;
    let mut pts = Vec::with_capacity(list.len());
    for (k, q) in list.iter().enumerate() {
        let xy = q
            .as_array()
            .filter(|a| a.len() == 2)
            .and_then(|a| Some([a[0].as_f64()?, a[1].as_f64()?]))
            .filter(|[u, v]| u.is_finite() && v.is_finite());
        pts.push(xy.ok_or_else(|| coded(PROFILE, &format!("profile/{k}"), json!({"point": k})))?);
    }
    if plants.accepts_any_profile {
        return Ok(Some(pts).filter(|p| p.len() >= 2));
    }
    if !(3..=9).contains(&pts.len()) {
        return Err(field("profile"));
    }
    for name in ["shape", "segments"] {
        if p.get(name).is_some() {
            return Err(field(name));
        }
    }
    match bad_point(&pts) {
        Some(k) => Err(coded(PROFILE, &format!("profile/{k}"), json!({"point": k}))),
        None => Ok(Some(pts)),
    }
}

fn miter(p: &Value) -> Result<[Miter; 2], String> {
    let Some(m) = p.get("miter") else {
        return Ok([Miter::Patch; 2]);
    };
    if !m.is_object() {
        return Err("params/miter".into());
    }
    let side = |name: &str| match word(m, name, "patch", &["patch", "sharp"]) {
        Ok("sharp") => Ok(Miter::Sharp),
        Ok(_) => Ok(Miter::Patch),
        Err(_) => Err(format!("params/miter/{name}")),
    };
    Ok([side("inner")?, side("outer")?])
}

pub fn parse(p: &Value, plants: Plants) -> Result<Params, String> {
    let width = number(p, "width", 0.02, |w| w > 0.0)?;
    let profile = profile(p, &plants)?;
    let segments = match p.get("segments") {
        None => 1,
        Some(v) => v
            .as_u64()
            .filter(|s| (1..=8).contains(s))
            .ok_or("params/segments")? as usize,
    };
    let shape = number(p, "shape", 0.5, |s| (0.0..=1.0).contains(&s))?;
    let angle = number(p, "angle", 30.0, |a| (0.0..=180.0).contains(&a))?;
    let parts: Vec<String> = match p.get("parts") {
        None => Vec::new(),
        Some(v) => v
            .as_array()
            .and_then(|a| a.iter().map(|x| x.as_str().map(str::to_string)).collect())
            .ok_or("params/parts")?,
    };
    let limit = word(p, "limit", "angle", &["angle", "parts", "all", "weight"])?;
    let weight = match (limit, p.get("weight")) {
        ("weight", Some(v)) => Some(
            v.as_str()
                .filter(|s| !s.is_empty())
                .ok_or("params/weight")?
                .to_string(),
        ),
        ("weight", None) => return Err("params/weight".into()),
        _ => None,
    };
    let affect = match word(p, "affect", "edges", &["edges", "vertices"])? {
        "vertices" => Affect::Vertices,
        _ => Affect::Edges,
    };
    if affect == Affect::Vertices {
        let field = |name: &str| coded(VERTICES, name, json!({"field": name}));
        if limit == "angle" {
            return Err(field("limit"));
        }
        if segments > 1 {
            return Err(field("segments"));
        }
        if profile.is_some() {
            return Err(field("profile"));
        }
    }
    let limit = match limit {
        "parts" => Limit::Parts((0..parts.len() as u32).collect()),
        "all" => Limit::All,
        "weight" => Limit::Weight(Vec::new()),
        _ => Limit::Angle(angle),
    };
    Ok(Params {
        bevel: Bevel {
            width,
            segments,
            shape,
            limit,
            clamp: truth(p, "clamp", true)?,
            harden: truth(p, "harden", true)?,
        },
        finish: Finish {
            profile,
            affect,
            miter: miter(p)?,
            plants,
        },
        parts,
        weight,
    })
}

pub fn under(fault: &str, k: usize) -> String {
    match fault.split_once(crate::builders::CODED) {
        Some((code, rest)) => format!("{code}{}modifiers/{k}/{rest}", crate::builders::CODED),
        None => format!("modifiers/{k}/{fault}"),
    }
}

pub const PLANTS: [&str; 8] = [
    "bevel_profile_ignored",
    "bevel_profile_unchecked",
    "bevel_miter_ignored",
    "bevel_corner_edge_sum",
    "bevel_vertices_cut_edges",
    "bevel_weight_larger",
    "bevel_weight_unscaled",
    "bevel_miter_first_corner",
];

pub fn plants(planted: Option<&str>) -> Plants {
    let on = |k: usize| planted == Some(PLANTS[k]);
    Plants {
        corner_by_sum: on(3),
        accepts_any_profile: on(1),
        weight_larger: on(5),
        weight_ignored: on(6),
        miter_first_corner: on(7),
    }
}

pub fn planted(p: &mut Value, planted: Option<&str>) {
    let on = |k: usize| planted == Some(PLANTS[k]);
    if let Some(o) = p.as_object_mut() {
        if on(0) && o.remove("profile").is_some() {
            o.insert("shape".into(), json!(0.5));
            o.insert("segments".into(), json!(2));
        }
        if on(2) {
            o.remove("miter");
        }
        if on(4) {
            o.insert("affect".into(), json!("edges"));
        }
    }
}
