use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::{Arc, Mutex};

use deep_canvas::heights::Cut;
use deep_canvas::ops::{hypot, rad, tan};
use deep_canvas::schedule::{canonical, Hasher, Key};
use serde_json::{json, Value};

use super::pieces::ears;
use super::{within, Get, Road, IGNORES_MEETS, KIND};
use crate::builders::Fault;
use crate::geom::{area2, cross, dot, length, sub, triangulate, V2, V3};
use crate::scene::{apply, local_of, matmul, size3, vec3, Affine3};
use crate::terrain::{of_params, Terrain, CAP_IN_METRES, MEETS};

const KEYS: [&str; 3] = ["roads", "skin", "slope"];
const NUDGE: V2 = [1.37e-7, 2.11e-7];
const CHANGED: f64 = 1e-9;
const TOUCH: f64 = 1e-6;
const LEVEL: f64 = 1e-3;

pub struct Met {
    pub terrain: Terrain,
    pub key: Key,
}

struct Fields<'a> {
    roads: Vec<&'a str>,
    skin: f64,
    slope: f64,
}

struct Edge {
    ends: [V3; 2],
    source: usize,
}

#[derive(Default)]
struct Footprint {
    tops: Vec<([V3; 3], usize)>,
    edges: Vec<Edge>,
    keys: Vec<Key>,
}

struct Held {
    inputs: Key,
    near: Key,
    met: Arc<Met>,
}

// cache: entries 8 plates, bytes 16,777,216 samples of 8 bytes each at most
static PLATES: Mutex<Vec<Held>> = Mutex::new(Vec::new());
// cache: entries 8 plates, bytes 16,777,216 samples of 8 bytes each at most
static BARE: Mutex<Vec<(Key, Arc<Terrain>)>> = Mutex::new(Vec::new());
const KEPT: usize = 8;
const KEPT_SAMPLES: usize = 16 << 20;

fn bounded<T>(kept: &mut Vec<T>, samples: impl Fn(&T) -> usize) {
    let mut held = 0;
    kept.retain(|x| {
        held += samples(x);
        held <= KEPT_SAMPLES
    });
    kept.truncate(KEPT);
}

fn bad(at: &str) -> Fault {
    format!("params/{MEETS}{at}")
}

fn fields(meets: &Value) -> Result<Fields<'_>, Fault> {
    let o = meets.as_object().ok_or_else(|| bad(""))?;
    if let Some(k) = o.keys().find(|k| !KEYS.contains(&k.as_str())) {
        return Err(bad(&format!("/{k}")));
    }
    let listed = o.get("roads").and_then(Value::as_array);
    let roads = listed
        .and_then(|l| l.iter().map(Value::as_str).collect::<Option<Vec<&str>>>())
        .filter(|l| !l.is_empty())
        .ok_or_else(|| bad("/roads"))?;
    Ok(Fields {
        roads,
        skin: within(o.get("skin"), 0.05, [0.0, 10.0], "meets/skin")?,
        slope: within(o.get("slope"), 33.0, [1.0, 89.0], "meets/slope")?,
    })
}

pub fn roads(params: &Value) -> impl Iterator<Item = &str> {
    let listed = params.pointer("/meets/roads").and_then(Value::as_array);
    listed.into_iter().flatten().filter_map(Value::as_str)
}

fn placed(get: Get<'_, '_>, id: &str) -> Affine3 {
    let mut m = local_of([0.0; 3], [0.0; 3], [1.0; 3], [1.0; 3]);
    let mut seen: Vec<&str> = Vec::new();
    let mut next = Some(id);
    while let Some(id) = next.filter(|id| !seen.contains(id)) {
        let Some(item) = get(id) else {
            break;
        };
        let at = |k: &str| item.get("at").and_then(|a| a.get(k));
        let own = local_of(
            vec3(at("pos")).unwrap_or([0.0; 3]),
            vec3(at("rot")).unwrap_or([0.0; 3]),
            size3(at("scale"), [1.0; 3]).unwrap_or([1.0; 3]),
            [1.0; 3],
        );
        m = matmul(&own, &m);
        seen.push(id);
        next = item.get("parent").and_then(Value::as_str);
    }
    m
}

fn relative(get: Get<'_, '_>, plate: &str, road: &str) -> Affine3 {
    matmul(
        &crate::cut::inverse(&placed(get, plate)),
        &placed(get, road),
    )
}

fn read(get: Get<'_, '_>, id: &str, params: &Value) -> Option<Value> {
    params.get(MEETS).filter(|m| !m.is_null())?;
    let own = roads(params).map(|road| {
        let road_params = get(road)
            .and_then(|i| i.get("params"))
            .unwrap_or(&Value::Null);
        let curves: Vec<Option<&Value>> = super::curves(road_params)
            .map(|c| get(c)?.get("params"))
            .collect();
        json!([relative(get, id, road), road_params, curves])
    });
    Some(own.collect())
}

fn inputs(get: Get<'_, '_>, id: &str, params: &Value, planted: Option<&str>) -> Option<Key> {
    let read = read(get, id, params)?;
    let mut h = Hasher::new("scene3d.meets.read");
    h.bytes(&canonical(&params["terrain"]));
    h.bytes(&canonical(&params[MEETS]));
    h.bytes(&canonical(&read));
    let own = [super::PLANTED.as_slice(), &[CAP_IN_METRES]].concat();
    h.text(planted.filter(|p| own.contains(p)).unwrap_or(""));
    Some(h.finish())
}

pub fn keyed(get: Get<'_, '_>, id: &str, params: &Value) -> String {
    match inputs(get, id, params, None) {
        Some(key) => format!("{params} {}", key.hex()),
        None => params.to_string(),
    }
}

pub fn of(
    get: Get<'_, '_>,
    id: &str,
    params: &Value,
    planted: Option<&str>,
) -> Result<Option<Arc<Met>>, Fault> {
    let Some(key) = inputs(get, id, params, planted).filter(|_| of_params(params).is_some()) else {
        return Ok(None);
    };
    let held = |by: &dyn Fn(&Held) -> bool| {
        let kept = PLATES.lock().unwrap_or_else(|e| e.into_inner());
        let found = kept.iter().find(|h| by(h));
        found.map(|h| h.met.clone())
    };
    if let Some(met) = held(&|h| h.inputs == key) {
        return Ok(Some(met));
    }
    let near = Near::read(get, id, params, planted)?;
    let met = match held(&|h| h.near == near.key) {
        Some(met) => met,
        None => Arc::new(near.met(planted)),
    };
    let mut kept = PLATES.lock().unwrap_or_else(|e| e.into_inner());
    kept.retain(|h| h.inputs != key);
    kept.insert(
        0,
        Held {
            inputs: key,
            near: near.key,
            met: met.clone(),
        },
    );
    bounded(&mut kept, |h| h.met.terrain.h.len());
    Ok(Some(met))
}

fn bare(params: &Value, planted: Option<&str>) -> Result<Arc<Terrain>, Fault> {
    let in_metres = planted == Some(CAP_IN_METRES);
    let mut h = Hasher::new("scene3d.meets.bare");
    h.bytes(&canonical(&params["terrain"]));
    h.int(i64::from(in_metres));
    let key = h.finish();
    let held = |kept: &Vec<(Key, Arc<Terrain>)>| {
        let found = kept.iter().find(|(k, _)| *k == key);
        found.map(|(_, t)| t.clone())
    };
    if let Some(t) = held(&BARE.lock().unwrap_or_else(|e| e.into_inner())) {
        return Ok(t);
    }
    let t = Arc::new(crate::terrain::build(params, in_metres)?);
    let mut kept = BARE.lock().unwrap_or_else(|e| e.into_inner());
    if held(&kept).is_none() {
        kept.insert(0, (key, t.clone()));
        bounded(&mut kept, |(_, t)| t.h.len());
    }
    Ok(t)
}

struct Near {
    bare: Arc<Terrain>,
    skin: f64,
    rise: f64,
    far: f64,
    foot: Footprint,
    base: Hasher,
    key: Key,
}

fn span(xs: impl IntoIterator<Item = f64>) -> (f64, f64) {
    let ends = (f64::INFINITY, f64::NEG_INFINITY);
    xs.into_iter().fold(ends, |(l, h), x| (l.min(x), h.max(x)))
}

fn corners([lo, hi]: [V3; 2]) -> impl Iterator<Item = V3> {
    (0..8).map(move |k| [0, 1, 2].map(|j| if k >> j & 1 == 0 { lo[j] } else { hi[j] }))
}

impl Near {
    fn read(
        get: Get<'_, '_>,
        id: &str,
        params: &Value,
        planted: Option<&str>,
    ) -> Result<Near, Fault> {
        let fields = fields(&params[MEETS])?;
        let bare = bare(params, planted)?;
        let mut roads: Vec<(Arc<Road>, Affine3)> = Vec::new();
        for (k, road) in fields.roads.iter().enumerate() {
            let at = || bad(&format!("/roads/{k}"));
            let item = get(road)
                .filter(|i| i.get("kind").and_then(Value::as_str) == Some(KIND))
                .ok_or_else(at)?;
            let own = item.get("params").unwrap_or(&Value::Null);
            let built = super::built(get, own, planted).map_err(|_| at())?;
            roads.push((built, relative(get, id, road)));
        }
        let mut base = Hasher::new("scene3d.meets");
        base.bytes(&canonical(&params["terrain"]));
        let shift = roads.iter().flat_map(|(_, m)| m.iter().flatten().copied());
        for x in [fields.skin, fields.slope].into_iter().chain(shift) {
            base.bytes(&(x + 0.0).to_bits().to_le_bytes());
        }
        base.int(i64::from(planted == Some(IGNORES_MEETS)));
        let boxes: Vec<Vec<[(f64, f64); 3]>> = (roads.iter())
            .map(|(road, m)| {
                let of = |b: [V3; 2]| {
                    let placed: Vec<V3> = corners(b).map(|p| apply(m, p)).collect();
                    [0, 1, 2].map(|k| span(placed.iter().map(|p| p[k])))
                };
                road.sources.iter().map(|s| of(s.bounds)).collect()
            })
            .collect();
        let ground = span(bare.h.iter().copied());
        let road = span(boxes.iter().flatten().flat_map(|b| [b[1].0, b[1].1]));
        let rise = tan(rad(fields.slope));
        let far = (ground.1 - road.0).max(road.1 - ground.0).max(0.0) / rise;
        let half = bare.size.map(|s| s / 2.0 + far);
        let mut foot = Footprint::default();
        for ((road, m), boxes) in roads.iter().zip(&boxes) {
            let near = |k: usize| {
                let [x, _, z] = boxes[k];
                x.1 >= -half[0] && x.0 <= half[0] && z.1 >= -half[1] && z.0 <= half[1]
            };
            foot.add(road, m, near);
        }
        let mut h = base.clone();
        h.text("near");
        for key in &foot.keys {
            h.key(key);
        }
        Ok(Near {
            bare,
            skin: fields.skin,
            rise,
            far,
            foot,
            base,
            key: h.finish(),
        })
    }

    fn met(&self, planted: Option<&str>) -> Met {
        let mut t = (*self.bare).clone();
        let mut read: BTreeSet<usize> = BTreeSet::new();
        if planted != Some(IGNORES_MEETS) {
            let grid = Grid {
                size: t.size,
                cols: t.cols,
                rows: t.rows,
            };
            let under = grid.under(&self.foot, &mut read);
            self.grade(&grid, &under, &mut t.h, &mut read);
            let cut = grid.cut(&self.foot, &under);
            if !cut.halves.is_empty() {
                t.cut = Some(Arc::new(cut));
            }
        }
        let mut h = self.base.clone();
        for source in &read {
            h.key(&self.foot.keys[*source]);
        }
        Met {
            terrain: t,
            key: h.finish(),
        }
    }

    fn grade(&self, grid: &Grid, under: &Under, h: &mut [f64], read: &mut BTreeSet<usize>) {
        let far = self.far;
        let edges = &self.foot.edges;
        let across: Vec<(f64, f64)> = edges.iter().map(|e| span(e.ends.map(|p| p[2]))).collect();
        for r in 0..grid.rows {
            let z = grid.sample(0, r)[1];
            let mut near: Vec<Option<(f64, f64, usize)>> = vec![None; grid.cols];
            for (e, (lo, hi)) in edges.iter().zip(&across) {
                if z < lo - far || z > hi + far {
                    continue;
                }
                let [p, q] = e.ends;
                let d = [q[0] - p[0], q[2] - p[2]];
                let long = d[0] * d[0] + d[1] * d[1];
                for c in grid.samples(0, p[0].min(q[0]) - far, p[0].max(q[0]) + far) {
                    let s = grid.sample(c, r);
                    let along = (s[0] - p[0]) * d[0] + (s[1] - p[2]) * d[1];
                    let f = match long > 0.0 {
                        true => (along / long).clamp(0.0, 1.0),
                        false => 0.0,
                    };
                    let gap = hypot(s[0] - p[0] - d[0] * f, s[1] - p[2] - d[1] * f);
                    if gap <= far && near[c].is_none_or(|(held, ..)| gap < held) {
                        near[c] = Some((gap, p[1] + (q[1] - p[1]) * f, e.source));
                    }
                }
            }
            for (c, held) in near.into_iter().enumerate() {
                let i = r * grid.cols + c;
                let Some((gap, y, source)) = held.filter(|_| !under.holds(i as u32)) else {
                    continue;
                };
                let bound = gap * self.rise;
                let new = h[i].clamp(y - bound, y + bound);
                if (new - h[i]).abs() > CHANGED {
                    read.insert(source);
                    h[i] = new;
                }
            }
        }
        for (i, y) in &under.height {
            h[*i as usize] = y - self.skin;
        }
    }
}

fn side(p: V2, q: V2, r: V2) -> f64 {
    let turned = (p[0], p[1]) > (q[0], q[1]);
    let (a, b) = if turned { (q, p) } else { (p, q) };
    let area = (b[0] - a[0]) * (r[1] - a[1]) - (r[0] - a[0]) * (b[1] - a[1]);
    if turned {
        -area
    } else {
        area
    }
}

fn left(p: V2, q: V2, r: V2) -> bool {
    let turned = (p[0], p[1]) > (q[0], q[1]);
    let area = side(p, q, r);
    if turned {
        area > 0.0
    } else {
        area >= 0.0
    }
}

fn flat(p: V3) -> V2 {
    [p[0], p[2]]
}

fn nudged(p: V3) -> V2 {
    [p[0] + NUDGE[0], p[2] + NUDGE[1]]
}

fn at_height(t: &[V3; 3], p: V2) -> f64 {
    let [a, b, c] = *t;
    let det = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    let u = ((p[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (p[1] - a[2])) / det;
    let v = ((b[0] - a[0]) * (p[1] - a[2]) - (p[0] - a[0]) * (b[2] - a[2])) / det;
    a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1])
}

pub fn counts(t: &Terrain) -> (u64, u64) {
    let whole = 2 * (t.cols - 1) * (t.rows - 1);
    let (points, triangles) = match &t.cut {
        Some(cut) => {
            let kept: usize = cut.halves.values().map(Vec::len).sum();
            let hung = t.hung(cut);
            let low: BTreeSet<u32> = hung.iter().flat_map(|(ends, _)| *ends).collect();
            (
                cut.points.len() + low.len(),
                whole - cut.halves.len() + kept + 2 * hung.len(),
            )
        }
        None => (0, whole),
    };
    ((t.cols * t.rows + points) as u64, triangles as u64)
}

fn bits(p: V3) -> [u64; 2] {
    [p[0] + 0.0, p[2] + 0.0].map(f64::to_bits)
}

impl Footprint {
    fn low(&self) -> HashMap<[u64; 2], f64> {
        let mut low = HashMap::new();
        for p in self.edges.iter().flat_map(|e| e.ends) {
            let y = low.entry(bits(p)).or_insert(p[1]);
            *y = p[1].min(*y);
        }
        low
    }

    fn add(&mut self, road: &Road, m: &Affine3, near: impl Fn(usize) -> bool) {
        let mut edges: BTreeMap<[[u64; 2]; 2], Shared> = BTreeMap::new();
        let corner = |i: u32| apply(m, road.mesh.positions[i as usize]);
        let [o, x, y, z] =
            [[0.0; 3], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]].map(|p| apply(m, p));
        let mirrored = dot(sub(x, o), cross(sub(y, o), sub(z, o))) < 0.0;
        for (k, s) in road.sources.iter().enumerate() {
            let source = near(k).then_some(self.keys.len());
            if near(k) {
                self.keys.push(s.key);
            }
            for t in s.triangles.clone().filter(|t| road.upper[*t]) {
                let [a, b, c] = [0, 1, 2].map(|k| corner(road.mesh.indices[3 * t + k]));
                let t = if mirrored { [a, b, c] } else { [a, c, b] };
                let level = lies(&t);
                if let Some(source) = source.filter(|_| level) {
                    self.tops.push((t, source));
                }
                for k in 0..3 {
                    let (p, q) = (t[k], t[(k + 1) % 3]);
                    let (from, to) = (bits(p), bits(q));
                    if from == to {
                        continue;
                    }
                    let e = edges.entry([from.min(to), from.max(to)]).or_default();
                    e.turns += if from < to { 1 } else { -1 };
                    if level || e.drawn.is_none() {
                        e.drawn = Some(([p, q], source));
                    }
                }
            }
        }
        self.edges.extend(edges.into_values().filter_map(|e| {
            let ([p, q], source) = e.drawn?;
            let along = bits(p) < bits(q);
            let ends = match (e.turns, along) {
                (0, _) => return None,
                (1.., true) | (..0, false) => [p, q],
                _ => [q, p],
            };
            Some(Edge {
                ends,
                source: source?,
            })
        }));
    }
}

#[derive(Default)]
struct Shared {
    turns: i32,
    drawn: Option<([V3; 2], Option<usize>)>,
}

fn lies(t: &[V3; 3]) -> bool {
    let up = cross(sub(t[2], t[0]), sub(t[1], t[0]));
    up[1] > LEVEL * length(up)
}

struct Grid {
    size: [f64; 2],
    cols: usize,
    rows: usize,
}

struct Under {
    height: HashMap<u32, f64>,
}

impl Under {
    fn holds(&self, i: u32) -> bool {
        self.height.contains_key(&i)
    }
}

impl Grid {
    fn sample(&self, c: usize, r: usize) -> V2 {
        let p = deep_canvas::heights::Heights::local(self.size, self.cols, self.rows, c, r, 0.0);
        [p[0], p[2]]
    }

    fn step(&self, k: usize) -> f64 {
        self.size[k] / ([self.cols, self.rows][k] - 1) as f64
    }

    fn cells(&self, k: usize, lo: f64, hi: f64) -> std::ops::RangeInclusive<usize> {
        let n = [self.cols, self.rows][k] - 1;
        let at = |x: f64| (x + self.size[k] / 2.0) / self.step(k);
        let (a, b) = (at(lo).floor(), at(hi).floor());
        if b < 0.0 || a > n as f64 {
            return 1..=0;
        }
        (a.max(0.0) as usize).min(n - 1)..=(b as usize).min(n - 1)
    }

    fn samples(&self, k: usize, lo: f64, hi: f64) -> std::ops::Range<usize> {
        let n = [self.cols, self.rows][k];
        let at = |x: f64| (x + self.size[k] / 2.0) / self.step(k);
        let (a, b) = (at(lo).ceil().max(0.0), at(hi).floor());
        if b < 0.0 {
            return 0..0;
        }
        (a as usize).min(n)..(b as usize + 1).min(n)
    }

    fn under(&self, foot: &Footprint, read: &mut BTreeSet<usize>) -> Under {
        let mut height: HashMap<u32, f64> = HashMap::new();
        for (t, source) in &foot.tops {
            let corners = t.map(nudged);
            let [(x0, x1), (z0, z1)] = [0, 1].map(|k| span(corners.map(|p| p[k])));
            let [hx, hz] = self.size.map(|s| s / 2.0 - TOUCH);
            if x1 > -hx && x0 < hx && z1 > -hz && z0 < hz {
                read.insert(*source);
            }
            for r in self.samples(1, z0, z1) {
                for c in self.samples(0, x0, x1) {
                    let p = self.sample(c, r);
                    let holds = (0..3).all(|k| left(corners[k], corners[(k + 1) % 3], p));
                    if holds {
                        let y = at_height(t, p);
                        let i = (r * self.cols + c) as u32;
                        let held = height.entry(i).or_insert(f64::INFINITY);
                        *held = held.min(y);
                    }
                }
            }
        }
        Under { height }
    }

    fn half(&self, c: usize, r: usize, far: bool) -> [u32; 3] {
        let at = |c: usize, r: usize| (r * self.cols + c) as u32;
        match far {
            false => [at(c, r), at(c + 1, r), at(c, r + 1)],
            true => [at(c + 1, r), at(c + 1, r + 1), at(c, r + 1)],
        }
    }

    fn cut(&self, foot: &Footprint, under: &Under) -> Cut {
        let mut crossed: BTreeMap<u32, Vec<usize>> = BTreeMap::new();
        for (k, e) in foot.edges.iter().enumerate() {
            let [p, q] = e.ends.map(nudged);
            for r in self.cells(1, p[1].min(q[1]), p[1].max(q[1])) {
                for c in self.cells(0, p[0].min(q[0]), p[0].max(q[0])) {
                    for far in [false, true] {
                        let half = self.half(c, r, far).map(|i| self.spot(i));
                        if touches(half, [p, q]) {
                            let at = 2 * (r * (self.cols - 1) + c) as u32 + u32::from(far);
                            crossed.entry(at).or_default().push(k);
                        }
                    }
                }
            }
        }
        let mut seam = Seam {
            grid: self,
            foot,
            under,
            low: foot.low(),
            points: Vec::new(),
            named: HashMap::new(),
        };
        let mut halves: BTreeMap<u32, Vec<[u32; 3]>> = BTreeMap::new();
        for (half, edges) in crossed {
            let cell = half as usize / 2;
            let (c, r) = (cell % (self.cols - 1), cell / (self.cols - 1));
            let corners = self.half(c, r, half % 2 == 1);
            let covered = corners.iter().any(|i| under.holds(*i));
            match seam.patch(corners, &edges) {
                Some(patch) => {
                    halves.insert(half, patch);
                }
                None if covered => {
                    halves.insert(half, Vec::new());
                }
                None => {}
            }
        }
        for i in under.height.keys() {
            let (c, r) = (*i as usize % self.cols, *i as usize / self.cols);
            for (dc, dr) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                let (Some(c), Some(r)) = (c.checked_sub(dc), r.checked_sub(dr)) else {
                    continue;
                };
                if c + 1 >= self.cols || r + 1 >= self.rows {
                    continue;
                }
                for far in [false, true] {
                    if self.half(c, r, far).contains(i) {
                        let at = 2 * (r * (self.cols - 1) + c) as u32 + u32::from(far);
                        halves.entry(at).or_default();
                    }
                }
            }
        }
        Cut {
            points: seam.points,
            halves,
        }
    }

    fn spot(&self, i: u32) -> V2 {
        self.sample(i as usize % self.cols, i as usize / self.cols)
    }
}

fn holds(t: [V2; 3], p: V2) -> bool {
    (0..3).all(|k| left(t[k], t[(k + 1) % 3], p))
}

fn crosses([a, b]: [V2; 2], [p, q]: [V2; 2]) -> bool {
    left(p, q, a) != left(p, q, b) && left(a, b, p) != left(a, b, q)
}

fn touches(t: [V2; 3], e: [V2; 2]) -> bool {
    holds(t, e[0]) || holds(t, e[1]) || (0..3).any(|k| crosses([t[k], t[(k + 1) % 3]], e))
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Debug)]
enum Name {
    Corner([u64; 2]),
    Crossing([u32; 2], usize),
}

struct Seam<'a> {
    grid: &'a Grid,
    foot: &'a Footprint,
    under: &'a Under,
    low: HashMap<[u64; 2], f64>,
    points: Vec<V3>,
    named: HashMap<Name, u32>,
}

impl Seam<'_> {
    fn id(&mut self, name: Name, at: impl FnOnce() -> V3) -> u32 {
        let first = (self.grid.cols * self.grid.rows) as u32;
        *self.named.entry(name).or_insert_with(|| {
            self.points.push(at());
            first + self.points.len() as u32 - 1
        })
    }

    fn corner(&mut self, p: V3) -> u32 {
        let at = bits(p);
        let y = self.low[&at];
        self.id(Name::Corner(at), || [p[0], y, p[2]])
    }

    fn crossing(&mut self, a: u32, b: u32, edge: usize) -> (u32, f64) {
        let (a, b) = (a.min(b), a.max(b));
        let ends = self.foot.edges[edge].ends;
        let [p, q] = ends.map(nudged);
        let (s, e) = (self.grid.spot(a), self.grid.spot(b));
        let (da, db) = (side(p, q, s), side(p, q, e));
        let (dp, dq) = (side(s, e, p), side(s, e, q));
        let share = |x: f64, y: f64| {
            let f = x / (x - y);
            if f.is_finite() {
                f.clamp(0.0, 1.0)
            } else {
                0.0
            }
        };
        let (f, g) = (share(da, db), share(dp, dq));
        let at = [
            s[0] + (e[0] - s[0]) * f,
            ends[0][1] + (ends[1][1] - ends[0][1]) * g,
            s[1] + (e[1] - s[1]) * f,
        ];
        (self.id(Name::Crossing([a, b], edge), || at), f)
    }

    fn at(&self, i: u32) -> V2 {
        let first = self.grid.cols * self.grid.rows;
        match (i as usize).checked_sub(first) {
            Some(k) => flat(self.points[k]),
            None => self.grid.spot(i),
        }
    }

    fn patch(&mut self, corners: [u32; 3], edges: &[usize]) -> Option<Vec<[u32; 3]>> {
        let spots = corners.map(|i| self.grid.spot(i));
        let mut next: HashMap<u32, u32> = HashMap::new();
        let mut link = |a: u32, b: u32| a == b || next.insert(a, b).is_none();
        for k in 0..3 {
            let (a, b) = (corners[k], corners[(k + 1) % 3]);
            let ends = [spots[k], spots[(k + 1) % 3]];
            let mut met: Vec<(f64, u32, bool)> = Vec::new();
            for e in edges {
                let [p, q] = self.foot.edges[*e].ends.map(nudged);
                if crosses(ends, [p, q]) {
                    let (id, f) = self.crossing(a, b, *e);
                    let f = if a < b { f } else { 1.0 - f };
                    met.push((f, id, left(p, q, ends[1])));
                }
            }
            met.sort_by(|x, y| x.0.total_cmp(&y.0));
            let mut outside = !self.under.holds(a);
            let mut from = a;
            for (_, id, enters) in met {
                if outside != enters {
                    return None;
                }
                if enters && !link(from, id) {
                    return None;
                }
                from = id;
                outside = !enters;
            }
            if outside == self.under.holds(b) || (outside && !link(from, b)) {
                return None;
            }
        }
        for e in edges {
            let ends = self.foot.edges[*e].ends;
            let [p, q] = ends.map(nudged);
            let mut on: Vec<(f64, u32)> = Vec::new();
            for (f, end, at) in [(0.0, ends[0], p), (1.0, ends[1], q)] {
                if holds(spots, at) {
                    on.push((f, self.corner(end)));
                }
            }
            for k in 0..3 {
                let (a, b) = (corners[k], corners[(k + 1) % 3]);
                let line = [spots[k], spots[(k + 1) % 3]];
                if crosses(line, [p, q]) {
                    let (dp, dq) = (side(line[0], line[1], p), side(line[0], line[1], q));
                    on.push((dp / (dp - dq), self.crossing(a, b, *e).0));
                }
            }
            on.sort_by(|x, y| x.0.total_cmp(&y.0));
            match on[..] {
                [] => {}
                [(_, from), (_, to)] if link(to, from) => {}
                _ => return None,
            }
        }
        self.filled(next)
    }

    fn filled(&self, mut next: HashMap<u32, u32>) -> Option<Vec<[u32; 3]>> {
        let mut starts: Vec<u32> = next.keys().copied().collect();
        starts.sort_unstable();
        let (mut outer, mut holes): (Vec<Vec<u32>>, Vec<Vec<u32>>) = Default::default();
        for start in starts {
            let mut walked = Vec::new();
            let mut at = start;
            while let Some(to) = next.remove(&at) {
                walked.push(at);
                at = to;
            }
            if walked.is_empty() {
                continue;
            }
            if at != start {
                return None;
            }
            let plane: Vec<V2> = walked.iter().map(|i| self.at(*i)).collect();
            match area2(&plane) > 0.0 {
                true => outer.push(walked),
                false => holes.push(walked),
            }
        }
        let plane = |ids: &[u32]| -> Vec<V2> { ids.iter().map(|i| self.at(*i)).collect() };
        let mut out = Vec::new();
        for own in &outer {
            let ring = plane(own);
            let within = |h: &&Vec<u32>| h.iter().all(|i| inside(self.at(*i), &ring));
            let held: Vec<&Vec<u32>> = holes.iter().filter(within).collect();
            let kept = match held.is_empty() {
                true => ears(&ring).map(|t| t.into_iter().map(|t| t.map(|k| own[k])).collect()),
                false => None,
            };
            out.extend(kept.unwrap_or_else(|| {
                let inner: Vec<Vec<V2>> = held.iter().map(|h| plane(h)).collect();
                let ids: Vec<u32> = [own].into_iter().chain(held).flatten().copied().collect();
                triangulate(&ring, &inner)
                    .into_iter()
                    .map(|t| t.map(|k| ids[k as usize]))
                    .collect::<Vec<[u32; 3]>>()
            }));
        }
        Some(out.into_iter().map(|[a, b, c]| [a, c, b]).collect())
    }
}

fn inside(p: V2, ring: &[V2]) -> bool {
    let mut odd = false;
    for (k, a) in ring.iter().enumerate() {
        let b = ring[(k + 1) % ring.len()];
        if (a[1] > p[1]) != (b[1] > p[1])
            && p[0] < a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
        {
            odd = !odd;
        }
    }
    odd
}
