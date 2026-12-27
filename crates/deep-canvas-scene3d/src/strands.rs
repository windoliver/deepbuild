use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas::ops;
use serde_json::{json, Value};

use crate::geom::{add, cross, dot, scale, sub, unit, V3};
use crate::gltf::skinned::{skin_primitive, IDENTITY};
use crate::scene::{num, Assets, Refused};

pub const MOST_STRANDS: usize = 100_000;
pub const MOST_POINTS: usize = 32;
pub const WIDTH: f64 = 0.00008;

#[derive(Clone, Debug, PartialEq)]
pub struct Asked {
    pub from: String,
    pub root: String,
    pub width: f64,
}

#[derive(Debug, PartialEq)]
pub struct Bound {
    pub root_node: usize,
    pub root_primitive: usize,
    pub tris: Vec<[u32; 3]>,
    pub bary: Vec<V3>,
    pub offsets: Vec<u32>,
    pub sources: Vec<usize>,
    pub local: Vec<V3>,
    pub by_root: Vec<u32>,
    pub material: Option<usize>,
    pub reach: f64,
}

#[derive(Clone, Debug)]
pub struct Strands {
    pub item: String,
    pub asked: Asked,
    pub bound: Arc<Bound>,
    pub scalp: crate::scene::Shape,
    pub bounds: [V3; 2],
    pub moved: u64,
}

impl PartialEq for Strands {
    fn eq(&self, o: &Strands) -> bool {
        self.item == o.item
            && self.asked == o.asked
            && Arc::ptr_eq(&self.bound, &o.bound)
            && self.scalp == o.scalp
            && self.bounds == o.bounds
            && self.moved == o.moved
    }
}

pub fn by_root(roots: &[V3]) -> Vec<u32> {
    const CELLS: f64 = 1023.0;
    let ends = |k: usize| {
        (roots.iter()).fold([f64::INFINITY, f64::NEG_INFINITY], |[lo, hi], r| {
            [lo.min(r[k]), hi.max(r[k])]
        })
    };
    let ends = [0, 1, 2].map(ends);
    let extent = ends
        .map(|[lo, hi]| hi - lo)
        .into_iter()
        .fold(1e-12, f64::max);
    let along = |r: V3| {
        let cell = [0, 1, 2].map(|k| ((r[k] - ends[k][0]) / extent * CELLS) as u32);
        (0..30).fold(0, |c, bit| c | (cell[bit % 3] >> (bit / 3) & 1) << bit)
    };
    let mut order: Vec<u32> = (0..roots.len() as u32).collect();
    order.sort_by_cached_key(|&k| along(roots[k as usize]));
    order
}

impl Bound {
    pub fn count(&self) -> usize {
        self.tris.len()
    }

    pub fn one_in(&self, n: usize) -> Vec<usize> {
        match n {
            0 | 1 => (0..self.count()).collect(),
            _ => (self.by_root.iter().step_by(n))
                .map(|&k| k as usize)
                .collect(),
        }
    }

    pub fn points(&self) -> usize {
        self.local.len()
    }

    pub fn root_on(&self, k: usize, scalp: &[V3]) -> V3 {
        let [a, b, c] = self.tris[k].map(|i| scalp[i as usize]);
        let w = self.bary[k];
        add(add(scale(a, w[0]), scale(b, w[1])), scale(c, w[2]))
    }

    pub fn posed(&self, scalp: &[V3]) -> Vec<V3> {
        let mut out = Vec::with_capacity(self.local.len());
        for k in 0..self.count() {
            let [a, b, c] = self.tris[k].map(|i| scalp[i as usize]);
            let (o, [e1, e2, n]) = frame(a, b, c, self.bary[k]);
            let (s, e) = (self.offsets[k] as usize, self.offsets[k + 1] as usize);
            for p in &self.local[s..e] {
                out.push(add(
                    o,
                    add(add(scale(e1, p[0]), scale(e2, p[1])), scale(n, p[2])),
                ));
            }
        }
        out
    }
}

// cache: entries 4, bytes 9_600_000
static AT_PREVIOUS: Mutex<Vec<(String, Vec<V3>)>> = Mutex::new(Vec::new());

pub fn reading(scene: &crate::scene::Scene, item: &str, previous: bool) -> Option<Value> {
    let solid = (scene.layers.iter().flat_map(|l| &l.solids))
        .find(|s| s.strands.as_ref().is_some_and(|k| k.item == item))?;
    let b = &solid.strands.as_ref()?.bound;
    let posed = scene.posed.iter().find(|p| p.item == item)?;
    let (k, node) =
        (posed.skeleton.skinned.iter().enumerate()).find(|(_, n)| n.node == b.root_node)?;
    let prim = node
        .primitives
        .iter()
        .find(|q| q.index == b.root_primitive)?;
    let now = skin_primitive(prim, (&posed.palettes[k], &posed.weights[k]), &IDENTITY).positions;
    let scalp = match previous {
        true => at_previous(item, now),
        false => now,
    };
    let (m, points) = (&solid.model, b.posed(&scalp));
    let placed =
        |p: &V3| [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3]);
    let rows = (0..b.count()).map(|s| {
        let span = &points[b.offsets[s] as usize..b.offsets[s + 1] as usize];
        json!({"primitive": b.sources[s], "points": span.iter().map(placed).collect::<Vec<V3>>()})
    });
    Some(Value::Array(rows.collect()))
}

fn at_previous(item: &str, now: Vec<V3>) -> Vec<V3> {
    let Ok(mut held) = AT_PREVIOUS.lock() else {
        return now;
    };
    let before = (held.iter().position(|(i, _)| i == item)).map(|k| held.swap_remove(k).1);
    held.push((item.to_string(), now.clone()));
    let over = held.len().saturating_sub(4);
    held.drain(..over);
    before.unwrap_or(now)
}

pub fn frame(a: V3, b: V3, c: V3, w: V3) -> (V3, [V3; 3]) {
    let o = add(add(scale(a, w[0]), scale(b, w[1])), scale(c, w[2]));
    let e1 = unit(sub(b, a));
    let n = unit(cross(sub(b, a), sub(c, a)));
    (o, [e1, cross(n, e1), n])
}

pub fn asked(params: &Value, path: &str) -> Result<Option<Asked>, Refused> {
    let Some(s) = params.get("strands").filter(|s| !s.is_null()) else {
        return Ok(None);
    };
    let bad = |k: &str| Refused {
        code: "out_of_range",
        path: format!("{path}/strands/{k}"),
    };
    let word = |k: &str| s.get(k).and_then(Value::as_str).map(str::to_string);
    let width = match s.get("width") {
        None | Some(Value::Null) => WIDTH,
        v => num(v)
            .filter(|w| *w > 0.0 && *w < 0.01)
            .ok_or_else(|| bad("width"))?,
    };
    Ok(Some(Asked {
        from: word("from").ok_or_else(|| bad("from"))?,
        root: word("root").ok_or_else(|| bad("root"))?,
        width,
    }))
}

type Key = (String, String, String);

// cache: entries 4, bytes 330_000_000
static BOUND: Mutex<Vec<(Key, Arc<Bound>)>> = Mutex::new(Vec::new());

pub fn bound(
    read: Assets<'_>,
    sha: &str,
    asked: &Asked,
    path: &str,
) -> Result<Arc<Bound>, Refused> {
    let key = (sha.to_string(), asked.from.clone(), asked.root.clone());
    if let Some(b) = BOUND
        .lock()
        .ok()
        .and_then(|k| k.iter().find(|(x, _)| *x == key).map(|(_, b)| b.clone()))
    {
        return Ok(b);
    }
    let refused = |code: &'static str, k: &str| Refused {
        code,
        path: format!("{path}/strands/{k}"),
    };
    let bytes = read(sha).ok_or_else(|| refused("asset_missing", "from"))?;
    let reader = |s: &str| read(s);
    let lines = crate::gltf::lines::lines(&bytes, sha, &asked.from, &reader)
        .map_err(|_| refused("out_of_range", "from"))?;
    let scalp = crate::gltf::lines::triangles(&bytes, sha, &asked.root, &reader)
        .map_err(|_| refused("out_of_range", "root"))?;
    if lines.strands.len() > MOST_STRANDS {
        return Err(refused("out_of_range", "from"));
    }
    if lines.strands.iter().any(|s| s.len() > MOST_POINTS) {
        return Err(refused("out_of_range", "from"));
    }
    let b = Arc::new(bind(&lines, &scalp));
    if let Ok(mut k) = BOUND.lock() {
        k.push((key, b.clone()));
        let over = k.len().saturating_sub(4);
        k.drain(..over);
    }
    Ok(b)
}

fn bind(lines: &crate::gltf::lines::Lines, scalp: &crate::gltf::lines::Triangles) -> Bound {
    let grid = Grid::new(&scalp.positions, &scalp.indices);
    let mut out = Bound {
        root_node: scalp.part.node,
        root_primitive: scalp.primitive,
        tris: Vec::with_capacity(lines.strands.len()),
        bary: Vec::with_capacity(lines.strands.len()),
        offsets: vec![0],
        sources: lines.sources.clone(),
        local: Vec::new(),
        by_root: by_root(&lines.strands.iter().map(|s| s[0]).collect::<Vec<_>>()),
        material: lines.material,
        reach: 0.0,
    };
    for strand in &lines.strands {
        let root = strand[0];
        let (t, w) = grid.nearest(root);
        let tri = [0, 1, 2].map(|j| scalp.indices[3 * t + j]);
        let [a, b, c] = tri.map(|i| scalp.positions[i as usize]);
        let (_, [e1, e2, n]) = frame(a, b, c, w);
        let mut length = 0.0;
        for (j, p) in strand.iter().enumerate() {
            let d = sub(*p, root);
            out.local.push([dot(d, e1), dot(d, e2), dot(d, n)]);
            if j > 0 {
                length += ops::sqrt(dot(sub(*p, strand[j - 1]), sub(*p, strand[j - 1])));
            }
        }
        out.reach = out.reach.max(length);
        out.tris.push(tri);
        out.bary.push(w);
        out.offsets.push(out.local.len() as u32);
    }
    out
}

fn closest(p: V3, a: V3, b: V3, c: V3) -> (f64, V3) {
    let ab = sub(b, a);
    let ac = sub(c, a);
    let ap = sub(p, a);
    let d1 = dot(ab, ap);
    let d2 = dot(ac, ap);
    let at = |w: V3| {
        let q = add(add(scale(a, w[0]), scale(b, w[1])), scale(c, w[2]));
        let d = sub(p, q);
        (dot(d, d), w)
    };
    if d1 <= 0.0 && d2 <= 0.0 {
        return at([1.0, 0.0, 0.0]);
    }
    let bp = sub(p, b);
    let d3 = dot(ab, bp);
    let d4 = dot(ac, bp);
    if d3 >= 0.0 && d4 <= d3 {
        return at([0.0, 1.0, 0.0]);
    }
    let vc = d1 * d4 - d3 * d2;
    if vc <= 0.0 && d1 >= 0.0 && d3 <= 0.0 {
        let v = d1 / (d1 - d3);
        return at([1.0 - v, v, 0.0]);
    }
    let cp = sub(p, c);
    let d5 = dot(ab, cp);
    let d6 = dot(ac, cp);
    if d6 >= 0.0 && d5 <= d6 {
        return at([0.0, 0.0, 1.0]);
    }
    let vb = d5 * d2 - d1 * d6;
    if vb <= 0.0 && d2 >= 0.0 && d6 <= 0.0 {
        let w = d2 / (d2 - d6);
        return at([1.0 - w, 0.0, w]);
    }
    let va = d3 * d6 - d5 * d4;
    if va <= 0.0 && (d4 - d3) >= 0.0 && (d5 - d6) >= 0.0 {
        let w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
        return at([0.0, 1.0 - w, w]);
    }
    let denom = 1.0 / (va + vb + vc);
    let v = vb * denom;
    let w = vc * denom;
    at([1.0 - v - w, v, w])
}

struct Grid<'a> {
    positions: &'a [V3],
    indices: &'a [u32],
    lo: V3,
    cell: f64,
    cells: BTreeMap<[i64; 3], Vec<usize>>,
}

impl<'a> Grid<'a> {
    fn new(positions: &'a [V3], indices: &'a [u32]) -> Grid<'a> {
        let tris = indices.len() / 3;
        let mut lo = [f64::INFINITY; 3];
        let mut hi = [f64::NEG_INFINITY; 3];
        for p in positions {
            for k in 0..3 {
                lo[k] = lo[k].min(p[k]);
                hi[k] = hi[k].max(p[k]);
            }
        }
        let extent = (0..3).map(|k| hi[k] - lo[k]).fold(0.0, f64::max).max(1e-9);
        let cell = extent / (ops::cbrt(tris as f64).clamp(1.0, 64.0));
        let mut g = Grid {
            positions,
            indices,
            lo,
            cell,
            cells: BTreeMap::new(),
        };
        for t in 0..tris {
            let [a, b, c] = [0, 1, 2].map(|j| positions[indices[3 * t + j] as usize]);
            let min = [0, 1, 2].map(|k| g.at(a[k].min(b[k]).min(c[k]), k));
            let max = [0, 1, 2].map(|k| g.at(a[k].max(b[k]).max(c[k]), k));
            for x in min[0]..=max[0] {
                for y in min[1]..=max[1] {
                    for z in min[2]..=max[2] {
                        g.cells.entry([x, y, z]).or_default().push(t);
                    }
                }
            }
        }
        g
    }

    fn at(&self, v: f64, k: usize) -> i64 {
        ((v - self.lo[k]) / self.cell).floor() as i64
    }

    fn tri(&self, t: usize) -> [V3; 3] {
        [0, 1, 2].map(|j| self.positions[self.indices[3 * t + j] as usize])
    }

    fn nearest(&self, p: V3) -> (usize, V3) {
        let c = [0, 1, 2].map(|k| self.at(p[k], k));
        let mut best: Option<(f64, usize, V3)> = None;
        for ring in 0..=64i64 {
            if let Some((d2, ..)) = best {
                let reach = (ring - 1).max(0) as f64 * self.cell;
                if reach * reach >= d2 {
                    break;
                }
            }
            for x in -ring..=ring {
                for y in -ring..=ring {
                    for z in -ring..=ring {
                        if x.abs().max(y.abs()).max(z.abs()) != ring {
                            continue;
                        }
                        let Some(list) = self.cells.get(&[c[0] + x, c[1] + y, c[2] + z]) else {
                            continue;
                        };
                        for &t in list {
                            let [a, b, cc] = self.tri(t);
                            let (d2, w) = closest(p, a, b, cc);
                            if best.is_none_or(|(bd, bt, _)| d2 < bd || (d2 == bd && t < bt)) {
                                best = Some((d2, t, w));
                            }
                        }
                    }
                }
            }
        }
        match best {
            Some((_, t, w)) => (t, w),
            None => {
                let tris = self.indices.len() / 3;
                (0..tris)
                    .map(|t| {
                        let [a, b, c] = self.tri(t);
                        let (d2, w) = closest(p, a, b, c);
                        (d2, t, w)
                    })
                    .min_by(|x, y| x.0.total_cmp(&y.0).then(x.1.cmp(&y.1)))
                    .map_or((0, [1.0, 0.0, 0.0]), |(_, t, w)| (t, w))
            }
        }
    }
}

pub fn solid(
    id: &str,
    asked: Asked,
    bound: Arc<Bound>,
    scalp: &crate::scene::Solid,
    (material, color): (Option<Arc<crate::light::Material>>, [u8; 3]),
) -> crate::scene::Solid {
    let bounds = scalp.skin.as_ref().map_or_else(
        || scalp.mesh.as_ref().map_or([[0.0; 3]; 2], |m| m.bounds()),
        |k| k.bounds,
    );
    let r = bound.reach;
    let bounds = [bounds[0].map(|x| x - r), bounds[1].map(|x| x + r)];
    let mut h = deep_canvas::schedule::Hasher::new("scene3d.strands");
    for v in scalp
        .skin
        .iter()
        .flat_map(|k| k.palette.iter())
        .flatten()
        .flatten()
    {
        h.bytes(&v.to_le_bytes());
    }
    let moved = first_word(&h.finish().0);
    let mut shape = deep_canvas::schedule::Hasher::new("scene3d.strands.shape");
    shape.text(&format!(
        "{id}#{}#{}#{}",
        asked.from, asked.root, asked.width
    ));
    shape.bytes(&bound.offsets.len().to_le_bytes());
    let key = shape.finish().0;
    let mut proxy = crate::geom::Mesh {
        positions: vec![bounds[0], bounds[1], bounds[0]],
        normals: vec![[0.0, 1.0, 0.0]; 3],
        ..crate::geom::Mesh::default()
    };
    proxy.indices.extend([0, 1, 2]);
    proxy.faces.push(0);
    proxy.part("strands", 0);
    crate::scene::Solid {
        id: format!("{id}#{}", asked.from),
        shape: crate::scene::Shape::Built(first_word(&key)),
        model: scalp.model,
        color,
        stroke: None,
        mesh: Some(Arc::new(proxy)),
        cast_shadow: true,
        receive_shadow: true,
        emission: material.as_ref().map_or([0.0; 3], |m| m.emission),
        material,
        sort_bias: 0.0,
        alpha: 1.0,
        maps: None,
        lod: None,
        mask: None,
        receiver_sets: 0,
        caster_sets: 0,
        cast_only: false,
        inset: Default::default(),
        op: None,
        cut: false,
        per_pixel: false,
        adjust: None,
        batch: 0,
        row: 0,
        skin: None,
        sway: None,
        dent: None,
        strands: Some(Arc::new(Strands {
            item: id.to_string(),
            asked,
            bound,
            scalp: scalp.shape,
            bounds,
            moved,
        })),
    }
}

fn first_word(key: &[u8]) -> u64 {
    u64::from_le_bytes(std::array::from_fn(|k| key[k]))
}
