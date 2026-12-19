use std::collections::BTreeMap;

use deep_canvas::ops;
use serde_json::{json, Value};

use super::lines::{lines, triangles};
use super::{Fault, Imported};
use crate::geom::V3;

pub const PLANTED: [&str; 1] = ["groom_atlas_by_corners"];
const STRAND_REACH: f64 = 0.003;
const CARD_REACH: f64 = 0.005;
const COVERED: f64 = 0.98;
const STEPS: usize = 12;
const PADDING: f64 = 4.0;
const LEVELS: [(&str, [usize; 2]); 3] = [
    ("hero", [80, 200]),
    ("standard", [30, 80]),
    ("distant", [8, 20]),
];

pub struct Asked {
    pub level: Option<&'static str>,
    pub tiles: Option<[u32; 2]>,
    pub root: Option<String>,
}

pub fn asked(params: &Value) -> Result<Option<Asked>, &'static str> {
    let Some(g) = params.get("groom").filter(|g| !g.is_null()) else {
        return Ok(None);
    };
    let g = g.as_object().ok_or("groom")?;
    let level = match g.get("level") {
        None | Some(Value::Null) => None,
        Some(v) => Some(
            (LEVELS.iter())
                .map(|(name, _)| *name)
                .find(|name| v.as_str() == Some(*name))
                .ok_or("groom/level")?,
        ),
    };
    let tiles = match g.get("atlas").filter(|a| !a.is_null()) {
        None => None,
        Some(a) => {
            let t = a
                .get("tiles")
                .and_then(Value::as_array)
                .ok_or("groom/atlas/tiles")?;
            let n = |k: usize| {
                let v = t
                    .get(k)
                    .and_then(Value::as_u64)
                    .filter(|v| (1..=64).contains(v));
                v.map(|v| v as u32).ok_or("groom/atlas/tiles")
            };
            (t.len() == 2).then_some(()).ok_or("groom/atlas/tiles")?;
            Some([n(0)?, n(1)?])
        }
    };
    let root = match g.get("root") {
        None | Some(Value::Null) => None,
        Some(v) => Some(v.as_str().ok_or("groom/root")?.to_string()),
    };
    Ok(Some(Asked { level, tiles, root }))
}

pub fn audit(
    im: &Imported,
    (bytes, sha): (&[u8], &str),
    params: &Value,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    by_corners: bool,
) -> Result<Option<Value>, Fault> {
    let strands = params.get("strands").filter(|s| !s.is_null());
    let groom = asked(params).map_err(|f| format!("params/{f}"))?;
    if strands.is_none() && groom.is_none() {
        return Ok(None);
    }
    let mut failures = Vec::new();
    let mut density = Vec::new();
    if let Some(s) = strands {
        let word = |k: &str| s.get(k).and_then(Value::as_str).unwrap_or_default();
        let hair = lines(bytes, sha, word("from"), read)?;
        let scalp = triangles(bytes, sha, word("root"), read)?;
        let roots: Vec<V3> = hair.strands.iter().map(|s| s[0]).collect();
        let part = word("root");
        failures.extend(coverage(
            &scalp.positions,
            &scalp.indices,
            &roots,
            STRAND_REACH,
            part,
        ));
        density = regions((bytes, sha, read), &scalp, &roots, part)?;
    }
    if let Some(g) = groom {
        let root_node = match &g.root {
            Some(r) => Some(triangles(bytes, sha, r, read)?),
            None => None,
        };
        let skip = root_node.as_ref().map(|t| t.part.node);
        let cards: Vec<&super::Node> = (im.nodes.iter())
            .filter(|n| Some(n.index) != skip)
            .filter(|n| n.primitives.iter().any(|p| p.mesh.triangles() > 0))
            .collect();
        if let (Some(scalp), Some(part)) = (&root_node, &g.root) {
            let near: Vec<V3> = cards.iter().flat_map(|n| card_points(n)).collect();
            failures.extend(coverage(
                &scalp.positions,
                &scalp.indices,
                &near,
                CARD_REACH,
                part,
            ));
        }
        if let Some(level) = g.level {
            let [least, most] = LEVELS
                .iter()
                .find(|(n, _)| *n == level)
                .map_or([0, 0], |l| l.1);
            if !(least..=most).contains(&cards.len()) {
                failures.push(json!({"rule": "cards", "level": level, "cards": cards.len()}));
            }
        }
        if let Some(tiles) = g.tiles {
            for n in &cards {
                if !in_one_tile(im, n, tiles, by_corners) {
                    failures.push(json!({"rule": "atlas", "card": n.id}));
                }
            }
        }
    }
    Ok(Some(json!({"failures": failures, "density": density})))
}

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn samples() -> Vec<[f64; 2]> {
    let mut out = Vec::new();
    let s = STEPS as f64;
    for i in 0..STEPS {
        for j in 0..STEPS - i {
            out.push([(i as f64 + 1.0 / 3.0) / s, (j as f64 + 1.0 / 3.0) / s]);
            if i + j < STEPS - 1 {
                out.push([(i as f64 + 2.0 / 3.0) / s, (j as f64 + 2.0 / 3.0) / s]);
            }
        }
    }
    out
}

fn on_triangle([a, b, c]: [V3; 3], [s, r]: [f64; 2]) -> V3 {
    let (e1, e2) = (sub(b, a), sub(c, a));
    [0, 1, 2].map(|k| a[k] + s * e1[k] + r * e2[k])
}

fn area([a, b, c]: [V3; 3]) -> f64 {
    let (e1, e2) = (sub(b, a), sub(c, a));
    let n = [
        e1[1] * e2[2] - e1[2] * e2[1],
        e1[2] * e2[0] - e1[0] * e2[2],
        e1[0] * e2[1] - e1[1] * e2[0],
    ];
    0.5 * ops::sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2])
}

struct Near {
    cell: f64,
    cells: BTreeMap<[i64; 3], Vec<V3>>,
}

impl Near {
    fn new(points: &[V3], cell: f64) -> Near {
        let mut cells: BTreeMap<[i64; 3], Vec<V3>> = BTreeMap::new();
        for p in points {
            cells.entry(Near::key(*p, cell)).or_default().push(*p);
        }
        Near { cell, cells }
    }

    fn key(p: V3, cell: f64) -> [i64; 3] {
        p.map(|x| (x / cell).floor() as i64)
    }

    fn within(&self, p: V3) -> bool {
        let k = Near::key(p, self.cell);
        let r2 = self.cell * self.cell;
        (-1..=1).any(|x| {
            (-1..=1).any(|y| {
                (-1..=1).any(|z| {
                    let at = [k[0] + x, k[1] + y, k[2] + z];
                    self.cells.get(&at).is_some_and(|ps| {
                        ps.iter().any(|q| {
                            let d = sub(p, *q);
                            d[0] * d[0] + d[1] * d[1] + d[2] * d[2] <= r2
                        })
                    })
                })
            })
        })
    }
}

fn corners(positions: &[V3], indices: &[u32], t: usize) -> [V3; 3] {
    [0, 1, 2].map(|j| positions[indices[3 * t + j] as usize])
}

fn coverage(
    positions: &[V3],
    indices: &[u32],
    near: &[V3],
    reach: f64,
    part: &str,
) -> Option<Value> {
    let grid = Near::new(near, reach);
    let at = samples();
    let (mut covered, mut total) = (0.0, 0.0);
    let mut bare = Vec::new();
    for t in 0..indices.len() / 3 {
        let tri = corners(positions, indices, t);
        let each = area(tri) / at.len() as f64;
        let mut all = true;
        for w in &at {
            total += each;
            match grid.within(on_triangle(tri, *w)) {
                true => covered += each,
                false => all = false,
            }
        }
        if !all {
            bare.push(t);
        }
    }
    let share = if total > 0.0 { covered / total } else { 0.0 };
    (share < COVERED)
        .then(|| json!({"rule": "coverage", "part": part, "share": share, "triangles": bare}))
}

fn card_points(n: &super::Node) -> Vec<V3> {
    let at = samples();
    let place = |p: V3| {
        let m = &n.world;
        [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
    };
    let mut out = Vec::new();
    for p in &n.primitives {
        let m = &p.mesh;
        for t in 0..m.indices.len() / 3 {
            let tri = corners(&m.positions, &m.indices, t).map(place);
            out.extend(at.iter().map(|w| on_triangle(tri, *w)));
        }
    }
    out
}

fn atlas_size(im: &Imported, material: Option<usize>) -> Option<[f64; 2]> {
    let params = &im.materials.get(material?)?.params;
    let sha = params.pointer("/maps/base_color/sha256")?.as_str()?;
    let bytes = &im.images.iter().find(|(s, _)| s == sha)?.1;
    let (_, [w, h]) = super::picture::format_and_size(bytes)?;
    Some([f64::from(w), f64::from(h)])
}

fn in_one_tile(im: &Imported, n: &super::Node, [cols, rows]: [u32; 2], by_corners: bool) -> bool {
    n.primitives.iter().all(|p| {
        let Some([w, h]) = atlas_size(im, p.material) else {
            return false;
        };
        let (tw, th) = (w / f64::from(cols), h / f64::from(rows));
        let used: Vec<[f64; 2]> = (p.mesh.indices.iter())
            .filter_map(|i| p.mesh.uv0.get(*i as usize))
            .map(|uv| [uv[0] * w, uv[1] * h])
            .collect();
        let tile = |q: [f64; 2]| [(q[0] / tw).floor(), (q[1] / th).floor()];
        let padded = |q: [f64; 2], [c, r]: [f64; 2]| {
            q[0] >= c * tw + PADDING
                && q[0] <= (c + 1.0) * tw - PADDING
                && q[1] >= r * th + PADDING
                && q[1] <= (r + 1.0) * th - PADDING
        };
        match (by_corners, used.first()) {
            (_, None) => false,
            (true, Some(_)) => used.iter().all(|q| padded(*q, tile(*q))),
            (false, Some(first)) => {
                let t = tile(*first);
                used.iter().all(|q| padded(*q, t))
            }
        }
    })
}

fn regions(
    (bytes, sha, read): (&[u8], &str, crate::scene::Assets<'_>),
    scalp: &super::lines::Triangles,
    roots: &[V3],
    part: &str,
) -> Result<Vec<Value>, Fault> {
    let named = super::lines::vertex_regions(bytes, sha, scalp, read)?;
    let region = |v: usize| named.get(v).cloned().unwrap_or_else(|| part.to_string());
    let mut out: BTreeMap<String, (usize, f64)> = BTreeMap::new();
    for t in 0..scalp.indices.len() / 3 {
        let a = area(corners(&scalp.positions, &scalp.indices, t)) / 3.0;
        for j in 0..3 {
            out.entry(region(scalp.indices[3 * t + j] as usize))
                .or_default()
                .1 += a;
        }
    }
    let vertices = Vertices::new(&scalp.positions, 0.01);
    for r in roots {
        if let Some(v) = vertices.nearest(*r) {
            out.entry(region(v)).or_default().0 += 1;
        }
    }
    Ok(out
        .into_iter()
        .map(|(region, (n, a))| {
            let per = if a > 0.0 { n as f64 / (a * 1e4) } else { 0.0 };
            json!({"region": region, "roots": n, "per_cm2": per})
        })
        .collect())
}

struct Vertices<'a> {
    positions: &'a [V3],
    cell: f64,
    cells: BTreeMap<[i64; 3], Vec<usize>>,
}

impl<'a> Vertices<'a> {
    fn new(positions: &'a [V3], cell: f64) -> Vertices<'a> {
        let mut cells: BTreeMap<[i64; 3], Vec<usize>> = BTreeMap::new();
        for (i, p) in positions.iter().enumerate() {
            cells.entry(Near::key(*p, cell)).or_default().push(i);
        }
        Vertices {
            positions,
            cell,
            cells,
        }
    }

    fn nearest(&self, p: V3) -> Option<usize> {
        let d = |i: &usize| {
            let e = sub(p, self.positions[*i]);
            e[0] * e[0] + e[1] * e[1] + e[2] * e[2]
        };
        let k = Near::key(p, self.cell);
        let close = (-1..=1).flat_map(|x| {
            (-1..=1).flat_map(move |y| (-1..=1).map(move |z| [k[0] + x, k[1] + y, k[2] + z]))
        });
        let near = close
            .filter_map(|at| self.cells.get(&at))
            .flatten()
            .copied();
        near.min_by(|a, b| d(a).total_cmp(&d(b)))
            .or_else(|| (0..self.positions.len()).min_by(|a, b| d(a).total_cmp(&d(b))))
    }
}
