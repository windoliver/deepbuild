use std::collections::{BTreeMap, HashMap};

use deep_canvas::schedule::{Hasher, Key};
use serde_json::{json, Value};

use super::joint::{starred, Arm, Node, Run};
use super::lay::{apart, plan as flat, Profile, Side, RAMP};
use super::segments::{Cut, Laid};
use super::walk::Paths;
use super::{bad, listed, Plan, Road, Source, DEPTH, LINKS_MID_BLOCK, ONE_KEY};
use crate::builders::{Fault, MAX_VERTICES};
use crate::geom::{add, area2, cross, scale, sub, unit, Mesh, V2, V3};

const SAME_POINT: f64 = 1e-6;

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Sheet {
    Road,
    Face,
    Kerb,
    Pavement,
    Skirt,
    Under,
    Cap,
}

struct Snap<const N: usize>(HashMap<[i64; N], [f64; N]>);

impl<const N: usize> Default for Snap<N> {
    fn default() -> Self {
        Snap(HashMap::new())
    }
}

impl<const N: usize> Snap<N> {
    fn near(&mut self, p: [f64; N]) -> [f64; N] {
        let cell = |by: [f64; N]| {
            std::array::from_fn(|k| {
                ((p[k] + by[k] * SAME_POINT) / (4.0 * SAME_POINT)).floor() as i64
            })
        };
        for corner in 0..1 << N {
            let by = std::array::from_fn(|k| if corner >> k & 1 == 0 { -1.0 } else { 1.0 });
            let held = self.0.get(&cell(by));
            if let Some(q) = held.filter(|q| (0..N).all(|k| (q[k] - p[k]).abs() <= SAME_POINT)) {
                return *q;
            }
        }
        self.0.insert(cell([0.0; N]), p);
        p
    }
}

#[derive(Default)]
struct Maker {
    mesh: Mesh,
    sheets: Vec<Sheet>,
    under: BTreeMap<String, Vec<u32>>,
    plan: Snap<2>,
    heights: HashMap<[u64; 2], Snap<1>>,
}

impl Maker {
    fn snapped(&mut self, p: V3) -> V3 {
        let [x, z] = self.plan.near(flat(p));
        let own = [x, z].map(f64::to_bits);
        let [y] = self.heights.entry(own).or_default().near([p[1]]);
        [x, y, z]
    }

    fn row(&mut self, sheet: Sheet, points: impl IntoIterator<Item = V3>) -> Vec<u32> {
        points
            .into_iter()
            .map(|p| {
                self.sheets.push(sheet);
                let p = self.snapped(p.map(|x| x + 0.0));
                self.mesh.vertex(p, [0.0; 3])
            })
            .collect()
    }

    fn tri(&mut self, part: &str, [a, b, c]: [u32; 3], face: u32) {
        let t = self.mesh.triangles() as u32;
        self.mesh.tri(a, b, c, face);
        if self.mesh.triangles() as u32 == t {
            return;
        }
        let late = matches!(
            self.sheets[a as usize],
            Sheet::Skirt | Sheet::Under | Sheet::Cap
        );
        let to = match late {
            true => &mut self.under,
            false => &mut self.mesh.parts,
        };
        match to.get_mut(part) {
            Some(list) => list.push(t),
            None => {
                to.insert(part.to_string(), vec![t]);
            }
        }
    }

    fn quad(&mut self, part: &str, [a, b, c, d]: [u32; 4]) {
        let face = self.mesh.next_face();
        self.tri(part, [a, b, c], face);
        self.tri(part, [a, c, d], face);
    }

    fn sheet<T: Copy>(
        &mut self,
        sheet: Sheet,
        rings: &[T],
        columns: impl Fn(T) -> Vec<V3>,
        part: impl Fn(usize) -> String,
    ) {
        let rows: Vec<Vec<u32>> = rings.iter().map(|r| self.row(sheet, columns(*r))).collect();
        for (k, w) in rows.windows(2).enumerate() {
            let name = part(k);
            for j in 0..w[0].len() - 1 {
                self.quad(&name, [w[0][j], w[0][j + 1], w[1][j + 1], w[1][j]]);
            }
        }
    }

    fn cap(&mut self, part: &str, profile: &Profile, start: bool) {
        let loop_of: Vec<V3> = section(profile);
        let mut points: Vec<V3> = Vec::new();
        for p in loop_of {
            if points.last() != Some(&p) && points.first() != Some(&p) {
                points.push(p);
            }
        }
        let across = profile.sides[1].away;
        let on = |p: &V3| [p[0] * across[0] + p[2] * across[1], p[1]];
        let plane: Vec<V2> = points.iter().map(on).collect();
        let ids = self.row(Sheet::Cap, points);
        let face = self.mesh.next_face();
        for [a, b, c] in ears(&plane).unwrap_or_default() {
            let t = match start {
                true => [a, c, b],
                false => [a, b, c],
            };
            self.tri(part, t.map(|k| ids[k]), face);
        }
    }

    fn shade(&mut self) {
        let m = &mut self.mesh;
        let key = |sheet: Sheet, p: V3| (sheet, p.map(f64::to_bits));
        let mut sums: HashMap<(Sheet, [u64; 3]), V3> = HashMap::new();
        for t in m.indices.chunks_exact(3) {
            let [a, b, c] = [0, 1, 2].map(|k| m.positions[t[k] as usize]);
            let n = cross(sub(b, a), sub(c, a));
            for i in t {
                let i = *i as usize;
                let sum = sums.entry(key(self.sheets[i], m.positions[i])).or_default();
                *sum = add(*sum, n);
            }
        }
        for (i, n) in m.normals.iter_mut().enumerate() {
            let sum = sums.get(&key(self.sheets[i], m.positions[i]));
            *n = match unit(sum.copied().unwrap_or_default()) {
                [0.0, 0.0, 0.0] => [0.0, 1.0, 0.0],
                n => n,
            };
        }
    }
}

fn section(p: &Profile) -> Vec<V3> {
    let [l, r] = p.sides;
    vec![
        l.edge, p.centre, r.edge, r.top, r.back, r.out, r.foot, l.foot, l.out, l.back, l.top,
    ]
}

fn outermost(sides: &[Side]) -> &'static str {
    let any = |f: fn(&Side) -> f64| sides.iter().any(|s| f(s) > 0.0);
    match (
        any(|s| apart(s.back, s.out)),
        any(|s| apart(s.edge, s.back)),
    ) {
        (true, _) => "pavement",
        (_, true) => "kerb",
        _ => "carriageway",
    }
}

fn lay(maker: &mut Maker, name: &str, laid: &Laid) {
    let rings = &laid.rings;
    let part = |s: &str| format!("{name}.{s}");
    maker.sheet(
        Sheet::Road,
        rings,
        |p| vec![p.sides[0].edge, p.centre, p.sides[1].edge],
        |k| {
            part(if laid.crossing[k] {
                "crossing"
            } else {
                "carriageway"
            })
        },
    );
    for right in [true, false] {
        let sides: Vec<Side> = (rings.iter())
            .map(|p| p.sides[usize::from(right)])
            .collect();
        beside(maker, name, &sides, right, outermost(&sides));
    }
    let own = part("carriageway");
    bottom(maker, &own, laid);
    for (k, end) in laid.ends.iter().enumerate() {
        if *end {
            let at = if k == 0 {
                &rings[0]
            } else {
                &rings[rings.len() - 1]
            };
            maker.cap(&own, at, k == 0);
        }
    }
}

fn deep(p: V3) -> V3 {
    [p[0], p[1] - DEPTH, p[2]]
}

fn beneath(s: &Side) -> [V3; 3] {
    let kerb = s.top[1] - s.edge[1];
    let back = [s.back[0], s.back[1] - kerb, s.back[2]];
    [deep(s.edge), deep(back), s.foot]
}

fn bottom(maker: &mut Maker, part: &str, laid: &Laid) {
    let last = laid.rings.len() - 1;
    let rows: Vec<Vec<u32>> = (laid.rings.iter().enumerate())
        .map(|(k, p)| {
            let [l, r] = p.sides;
            let joins = (k == 0 && !laid.ends[0]) || (k == last && !laid.ends[1]);
            let (left, right) = (beneath(&l), beneath(&r));
            let row = match joins {
                true => (right.into_iter().rev())
                    .chain([deep(p.centre)])
                    .chain(left)
                    .collect(),
                false => vec![r.foot, l.foot],
            };
            maker.row(Sheet::Under, row)
        })
        .collect();
    for w in rows.windows(2) {
        let (a, b) = (&w[0], &w[1]);
        let face = maker.mesh.next_face();
        let (from, to) = (a[0], b[b.len() - 1]);
        for pair in b.windows(2) {
            maker.tri(part, [from, pair[1], pair[0]], face);
        }
        for pair in a.windows(2) {
            maker.tri(part, [to, pair[0], pair[1]], face);
        }
    }
}

fn beside(maker: &mut Maker, name: &str, sides: &[Side], right: bool, skirt: &str) {
    let strips: [(Sheet, &str, fn(&Side) -> [V3; 2]); 4] = [
        (Sheet::Face, "kerb", |s| [s.edge, s.top]),
        (Sheet::Kerb, "kerb", |s| [s.top, s.back]),
        (Sheet::Pavement, "pavement", |s| [s.back, s.out]),
        (Sheet::Skirt, skirt, |s| [s.out, s.foot]),
    ];
    for (sheet, part, columns) in strips {
        if sides.iter().map(columns).all(|[p, q]| p == q) {
            continue;
        }
        let part = format!("{name}.{part}");
        maker.sheet(
            sheet,
            sides,
            |s| {
                let mut row = columns(&s).to_vec();
                if !right {
                    row.reverse();
                }
                row
            },
            |_| part.clone(),
        );
    }
}

pub(super) fn ears(points: &[V2]) -> Option<Vec<[usize; 3]>> {
    let mut left: Vec<usize> = (0..points.len()).collect();
    if area2(points) < 0.0 {
        left.reverse();
    }
    let turned = area2(points) < 0.0;
    let area = |a: usize, b: usize, c: usize| {
        let [p, q, r] = [a, b, c].map(|k| points[k]);
        (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])
    };
    let far = |a: usize, b: usize| {
        let [p, q] = [a, b].map(|k| points[k]);
        (q[0] - p[0]) * (q[0] - p[0]) + (q[1] - p[1]) * (q[1] - p[1])
    };
    let mut out = Vec::new();
    while left.len() > 2 {
        let n = left.len();
        let mut best: Option<(f64, usize)> = None;
        for k in 0..n {
            let [a, b, c] = [(k + n - 1) % n, k, (k + 1) % n].map(|j| left[j]);
            let size = area(a, b, c);
            if size <= 1e-12 {
                continue;
            }
            let free = left
                .iter()
                .filter(|p| ![a, b, c].contains(p))
                .all(|p| area(a, b, *p) < 0.0 || area(b, c, *p) < 0.0 || area(c, a, *p) < 0.0);
            let shape = size / far(a, b).max(far(b, c)).max(far(c, a));
            if free && best.is_none_or(|(s, _)| shape > s) {
                best = Some((shape, k));
            }
        }
        let (_, k) = best?;
        let [a, b, c] = [(k + n - 1) % n, k, (k + 1) % n].map(|j| left[j]);
        out.push(if turned { [c, b, a] } else { [a, b, c] });
        left.remove(k);
    }
    Some(out)
}

fn kernel(points: &[V2]) -> Option<V2> {
    let sign = area2(points).signum();
    let bounds = |k: usize| {
        let xs = points.iter().map(|p| p[k]);
        xs.fold((f64::INFINITY, f64::NEG_INFINITY), |(l, h), x| {
            (l.min(x), h.max(x))
        })
    };
    let ((x0, x1), (y0, y1)) = (bounds(0), bounds(1));
    let mut held: Vec<V2> = vec![[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    for (k, p) in points.iter().enumerate() {
        let q = points[(k + 1) % points.len()];
        let side = |r: V2| sign * ((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]));
        let mut next = Vec::new();
        for (j, a) in held.iter().enumerate() {
            let b = held[(j + 1) % held.len()];
            let (da, db) = (side(*a), side(b));
            if da >= 0.0 {
                next.push(*a);
            }
            if (da > 0.0 && db < 0.0) || (da < 0.0 && db > 0.0) {
                let f = da / (da - db);
                next.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
            }
        }
        held = next;
        if held.len() < 3 {
            return None;
        }
    }
    (area2(&held).abs() > 1e-4).then(|| {
        let n = held.len() as f64;
        let sum = held
            .iter()
            .fold([0.0; 2], |s, p| [s[0] + p[0], s[1] + p[1]]);
        [sum[0] / n, sum[1] / n]
    })
}

fn over(points: &[V3], at: V2) -> f64 {
    let (mut sum, mut whole) = (0.0, 0.0);
    for p in points {
        let near = 1.0 / apart(*p, [at[0], 0.0, at[1]]).max(1e-6).powi(2);
        sum += near * p[1];
        whole += near;
    }
    sum / whole
}

fn face(
    maker: &mut Maker,
    sheet: Sheet,
    part: &str,
    points: &[V3],
    middle: V3,
    up: bool,
) -> Option<V3> {
    let mut ring: Vec<V3> = Vec::new();
    for p in points {
        if ring.last().is_none_or(|q| apart(*p, *q) > 1e-9) {
            ring.push(*p);
        }
    }
    while ring.len() > 1 && apart(ring[0], ring[ring.len() - 1]) <= 1e-9 {
        ring.pop();
    }
    let outline: Vec<V2> = ring.iter().map(|p| flat(*p)).collect();
    let centre = match starred(middle, &ring) {
        true => Some(middle),
        false => kernel(&outline).map(|c| [c[0], over(&ring, c), c[1]]),
    };
    let around = maker.row(sheet, ring.iter().copied());
    let id = maker.mesh.next_face();
    let put = |maker: &mut Maker, [a, b, c]: [u32; 3]| {
        let t = if up { [a, c, b] } else { [a, b, c] };
        maker.tri(part, t, id);
    };
    match centre {
        Some(c) => {
            let hub = maker.row(sheet, [c])[0];
            for k in 0..around.len() {
                put(maker, [hub, around[k], around[(k + 1) % around.len()]]);
            }
            Some(c)
        }
        None => {
            for t in ears(&outline)? {
                put(maker, t.map(|k| around[k]));
            }
            Some(middle)
        }
    }
}

fn node(maker: &mut Maker, name: &str, node: &Node) -> Option<()> {
    let n = node.arms.len();
    let mut top: Vec<V3> = Vec::new();
    let part = format!("{name}.junction");
    for (k, corner) in node.corners.iter().enumerate() {
        beside(
            maker,
            name,
            corner,
            false,
            match outermost(corner) {
                "carriageway" => "junction",
                part => part,
            },
        );
        top.extend(corner.iter().map(|s| s.edge));
        top.push(node.arms[(k + 1) % n].cut_ring().profile.centre);
        let rows: Vec<Vec<u32>> = (corner.iter())
            .map(|s| maker.row(Sheet::Under, beneath(s)))
            .collect();
        for w in rows.windows(2) {
            for j in 0..2 {
                let face = maker.mesh.next_face();
                maker.tri(&part, [w[0][j + 1], w[1][j], w[0][j]], face);
                maker.tri(&part, [w[0][j + 1], w[1][j + 1], w[1][j]], face);
            }
        }
    }
    let centre = face(maker, Sheet::Road, &part, &top, node.at, true)?;
    let below: Vec<V3> = top.into_iter().map(deep).collect();
    face(maker, Sheet::Under, &part, &below, deep(centre), false).map(|_| ())
}

impl Plan {
    fn settle(&mut self, nodes: &[Node]) -> Result<(), Fault> {
        let mut placed = Vec::new();
        for c in &self.crossings {
            let at = c.at * self.length(c.line);
            let runs = self.runs(c.line, nodes)?;
            let fitted = runs.iter().map(|r| {
                let (from, to) = (r.from.0, r.to.0);
                let half = (c.width / 2.0).min((to - from) / 2.0);
                let room = (half + RAMP).min((to - from) / 2.0);
                (at.max(from + room).min(to - room), half)
            });
            let near = |x: &(f64, f64)| (x.0 - at).abs();
            let best = fitted.min_by(|a, b| near(a).total_cmp(&near(b)));
            if let Some((centre, half)) = best {
                placed.push((c.line, centre, half));
            }
        }
        self.placed = placed;
        Ok(())
    }
}

fn walked(paths: &mut Paths, laid: &Laid, mid_block: bool) {
    let rings = &laid.rings;
    let held: Vec<bool> = (0..rings.len())
        .map(|k| {
            let beside = [k.checked_sub(1), Some(k)];
            let mut near = beside
                .into_iter()
                .flatten()
                .filter_map(|i| laid.crossing.get(i));
            near.any(|c| *c)
        })
        .collect();
    let [left, right] = [0, 1].map(|side| {
        let sides: Vec<Side> = rings.iter().map(|p| p.sides[side]).collect();
        paths.pavement(&sides, &held)
    });
    if mid_block {
        paths.across(&left, &right);
    }
    for (k, crosses) in laid.crossing.iter().enumerate() {
        if *crosses {
            let [a, b] = [&rings[k], &rings[k + 1]].map(|p| [&p.sides[0], &p.sides[1]]);
            paths.crossing([a, b]);
        }
    }
}

fn source(mesh: &Mesh, key: Key, from: usize) -> Source {
    let triangles = from..mesh.triangles();
    let points = mesh.indices[3 * from..].iter();
    let bounds = points.fold(
        [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]],
        |[lo, hi], i| {
            let p = mesh.positions[*i as usize];
            [
                [0, 1, 2].map(|k| lo[k].min(p[k])),
                [0, 1, 2].map(|k| hi[k].max(p[k])),
            ]
        },
    );
    Source {
        key,
        triangles,
        bounds,
    }
}

fn node_key(node: &Node) -> Key {
    let mut h = Hasher::new("scene3d.road.node");
    let mut points = |p: V3| {
        for x in p {
            h.bytes(&(x + 0.0).to_bits().to_le_bytes());
        }
    };
    points(node.at);
    for s in node.corners.iter().flatten() {
        for p in [s.edge, s.top, s.back, s.out, s.foot] {
            points(p);
        }
    }
    h.finish()
}

fn known(plan: &Plan, arms: &[Arm]) -> bool {
    arms.iter().all(|a| plan.lines[a.line].documented)
}

fn too_many(maker: &Maker) -> Result<(), Fault> {
    match maker.mesh.positions.len() as u64 > MAX_VERTICES {
        true => Err(bad("lines")),
        false => Ok(()),
    }
}

pub(super) fn road(mut plan: Plan, planted: Option<&str>) -> Result<Road, Fault> {
    let mut nodes = plan.nodes()?;
    if !plan.crossings.is_empty() {
        plan.settle(&nodes)?;
        nodes = plan.nodes()?;
    }
    let plan = &plan;
    let mut maker = Maker::default();
    let mut paths = Paths::default();
    let mut sources = Vec::new();
    let mut documented: Vec<(String, bool)> = Vec::new();
    let mut segments = Vec::new();
    let mut whole = Hasher::new("scene3d.road.whole");
    for line in 0..plan.lines.len() {
        let cuts: Vec<Cut> = plan.cuts(line);
        let runs: Vec<Run> = plan.runs(line, &nodes)?;
        let mut built = Vec::new();
        for k in 0..cuts.len() - 1 {
            built.push(plan.segment(line, k, &cuts, &runs)?);
        }
        let mut one = Hasher::new("scene3d.road.one");
        for (key, _) in &built {
            one.key(key);
            whole.key(key);
        }
        for (k, (key, laid)) in built.into_iter().enumerate() {
            let key = match planted == Some(ONE_KEY) {
                true => one.finish(),
                false => key,
            };
            let name = format!("line.{line}.seg.{}", k + 1);
            let from = maker.mesh.triangles();
            for run in laid.iter() {
                lay(&mut maker, &name, run);
                let mid_block =
                    planted == Some(LINKS_MID_BLOCK) && !run.crossing.iter().any(|c| *c);
                walked(&mut paths, run, mid_block);
                too_many(&maker)?;
            }
            if maker.mesh.triangles() > from {
                sources.push(source(&maker.mesh, key, from));
            }
            segments.push(json!({
                "line": line, "segment": k + 1, "from": cuts[k].s, "to": cuts[k + 1].s, "key": key.hex(),
            }));
        }
    }
    let mut met: Vec<Value> = Vec::new();
    for (n, at) in nodes.iter().enumerate() {
        let name = format!("node.{n}");
        let from = maker.mesh.triangles();
        let line = at.arms.iter().map(|a| a.line).max().unwrap_or(0);
        node(&mut maker, &name, at).ok_or_else(|| bad(&format!("lines/{line}")))?;
        for corner in &at.corners {
            paths.pavement(corner, &vec![false; corner.len()]);
        }
        too_many(&maker)?;
        let key = node_key(at);
        whole.key(&key);
        sources.push(source(&maker.mesh, key, from));
        met.push(json!({"node": n, "at": at.at}));
    }
    maker.shade();
    let mut mesh = maker.mesh;
    let mut upper = vec![true; mesh.triangles()];
    for t in maker.under.values().flatten() {
        upper[*t as usize] = false;
    }
    for (part, triangles) in maker.under {
        mesh.parts.entry(part).or_default().extend(triangles);
    }
    for part in mesh.parts.keys() {
        let mut names = part.split('.');
        let (of, n) = (names.next(), names.next().and_then(|n| n.parse().ok()));
        let n: usize = n.unwrap_or(0);
        documented.push((
            part.clone(),
            match of {
                Some("node") => known(plan, &nodes[n].arms),
                _ => plan.lines[n].documented,
            },
        ));
    }
    mesh.close_components();
    let walk = paths.written(whole.finish());
    mesh.outputs
        .insert("road".into(), listed(segments, met, &walk));
    Ok(Road {
        mesh,
        sources,
        upper,
        documented,
    })
}

pub(crate) fn tops(mesh: &Mesh, triangles: std::ops::Range<usize>) -> Vec<(u32, [V3; 3])> {
    triangles
        .filter_map(|t| {
            let corners = [0, 1, 2].map(|k| mesh.positions[mesh.indices[3 * t + k] as usize]);
            let [a, b, c] = corners;
            let up = cross(sub(b, a), sub(c, a));
            let steep = scale(up, 1.0 / crate::geom::length(up).max(1e-300));
            (steep[1] > 1e-3).then_some((t as u32, corners))
        })
        .collect()
}
