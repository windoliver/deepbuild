use std::ops::Range;

use deep_canvas::ops;
use deep_canvas_geo::projection::{wrapped, Projection};

use super::{Field, Ground, View};

pub const LEFT_OUT: u32 = u32::MAX;
pub const GLIDE: f64 = 0.5;
const SAME_SPOT_PX: f64 = 1.0;

pub struct Sites<'a> {
    pub at: &'a [[f64; 3]],
    pub also: &'a [([f64; 3], u32, i8)],
    pub flat: bool,
}

#[derive(Debug, PartialEq)]
pub struct Claims {
    pub leads: Vec<u32>,
    pub turns: Vec<i8>,
}

struct Shelves {
    side: f64,
    mask: u64,
    from: Vec<u32>,
    until: Vec<u32>,
    held: Vec<u32>,
}

fn hashed(cell: [i64; 3]) -> u64 {
    let [x, y, z] = cell.map(|c| c as u64);
    let mixed = x.wrapping_mul(0x9e37_79b9_7f4a_7c15)
        ^ y.wrapping_mul(0xc2b2_ae3d_27d4_eb4f)
        ^ z.wrapping_mul(0x1656_67b1_9e37_79f9);
    mixed ^ (mixed >> 29)
}

impl Sites<'_> {
    fn entry(&self, e: u32) -> ([f64; 3], u32, i8) {
        match (e as usize).checked_sub(self.at.len()) {
            Some(k) => self.also[k],
            None => (self.at[e as usize], e, 0),
        }
    }
}

impl Shelves {
    fn new(sites: &Sites, order: &[u32], side: f64) -> Shelves {
        let entries = order.len() + sites.also.len();
        let slots = entries.next_power_of_two().max(16);
        let mut shelves = Shelves {
            side,
            mask: slots as u64 - 1,
            from: vec![0; slots + 1],
            until: Vec::new(),
            held: vec![0; entries],
        };
        let ghosts = sites.at.len() as u32..(sites.at.len() + sites.also.len()) as u32;
        let listed = || order.iter().copied().chain(ghosts.clone());
        let slot: Vec<u32> = listed()
            .map(|e| shelves.slot(shelves.cell(sites.entry(e).0)) as u32)
            .collect();
        for s in &slot {
            shelves.from[*s as usize + 1] += 1;
        }
        for s in 0..slots {
            shelves.from[s + 1] += shelves.from[s];
        }
        shelves.until = shelves.from[..slots].to_vec();
        for (e, s) in listed().zip(slot) {
            let next = &mut shelves.until[s as usize];
            shelves.held[*next as usize] = e;
            *next += 1;
        }
        shelves
    }

    fn cell(&self, p: [f64; 3]) -> [i64; 3] {
        p.map(|v| (v / self.side).floor() as i64)
    }

    fn slot(&self, cell: [i64; 3]) -> usize {
        (hashed(cell) & self.mask) as usize
    }
}

fn apart(a: [f64; 3], b: [f64; 3]) -> f64 {
    let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    d[0] * d[0] + d[1] * d[1] + d[2] * d[2]
}

pub fn claimed(sites: &Sites, order: &[u32], reach: f64, least: usize) -> Claims {
    let mut leads = vec![LEFT_OUT; sites.at.len()];
    let mut turns = vec![0i8; sites.at.len()];
    let mut shelves = Shelves::new(sites, order, 2.0 * reach);
    let most = reach * reach;
    let deep: &[i64] = if sites.flat { &[0] } else { &[0, 1] };
    let mut taken = Vec::new();
    for &lead in order {
        if leads[lead as usize] != LEFT_OUT {
            continue;
        }
        let from = sites.at[lead as usize];
        taken.clear();
        taken.push(lead);
        leads[lead as usize] = lead;
        let mut low = shelves.cell(from.map(|v| v - reach));
        if sites.flat {
            low[2] = shelves.cell(from)[2];
        }
        for dz in deep {
            for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                let slot = shelves.slot([low[0] + dx, low[1] + dy, low[2] + dz]);
                let (mut k, mut end) = (shelves.from[slot] as usize, shelves.until[slot] as usize);
                while k < end {
                    let (at, i, turn) = sites.entry(shelves.held[k]);
                    let free = leads[i as usize] == LEFT_OUT;
                    if free && apart(at, from) > most {
                        k += 1;
                        continue;
                    }
                    if free {
                        (leads[i as usize], turns[i as usize]) = (lead, turn);
                        taken.push(i);
                    }
                    end -= 1;
                    shelves.held.swap(k, end);
                }
                shelves.until[slot] = end as u32;
            }
        }
        if taken.len() < least {
            for i in &taken {
                (leads[*i as usize], turns[*i as usize]) = (*i, 0);
            }
        }
    }
    Claims { leads, turns }
}

pub fn turned(k: u32) -> [f64; 2] {
    let golden = ops::PI * (3.0 - ops::sqrt(5.0));
    let (r, a) = (ops::sqrt(f64::from(k) + 0.5), golden * f64::from(k));
    [r * ops::cos(a), r * ops::sin(a)]
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rule {
    pub radius: f64,
    pub least: usize,
    pub max: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wrong {
    AntimeridianDrop,
    RowDrawnTwice,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Cluster {
    pub at: [f64; 3],
    pub fan: Option<u32>,
    pub parts: Range<u32>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Was {
    pub count: u32,
    pub sum: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Part {
    pub was: Was,
    pub from: [f64; 3],
    pub over: Option<[[f64; 2]; 2]>,
    pub cluster: u32,
    pub members: Range<u32>,
    pub sum: f64,
}

#[derive(Debug, PartialEq)]
pub struct Level {
    pub bucket: i32,
    pub clusters: Vec<Cluster>,
    pub parts: Vec<Part>,
    pub members: Vec<u32>,
    of: Vec<u32>,
}

struct Heap {
    sum: f64,
    heavy: [f64; 3],
    plain: [f64; 3],
    count: u32,
    turned: bool,
}

pub fn share(view: &View, bucket: i32) -> f64 {
    if view.still {
        return 1.0;
    }
    let past = ops::log2(view.zoom / ops::powi(2.0, bucket));
    (past / GLIDE).clamp(0.0, 1.0)
}

fn unit(v: [f64; 3]) -> [f64; 3] {
    let long = ops::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    v.map(|x| x / long)
}

struct Grouped {
    of: Vec<u32>,
    at: Vec<[f64; 3]>,
    fan: Vec<Option<u32>>,
}

fn reach_of(ground: &Ground, px: f64, bucket: i32) -> f64 {
    let u = px / ops::powi(2.0, bucket);
    match ground {
        Ground::Ball { radius } => 2.0 * ops::sin((u / radius / 2.0).min(ops::PI / 2.0)),
        _ => u,
    }
}

fn beside(projection: &Projection, turned: [f64; 2]) -> [f64; 3] {
    let [x, y] = projection.plane(turned[0], turned[1]);
    [x, y, 0.0]
}

fn ghosts(field: &Field, reach: f64) -> Vec<([f64; 3], u32, i8)> {
    let Ground::Map(projection) = &field.ground else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for (i, (at, [dlon, lat])) in field.at.iter().zip(&field.geo).enumerate() {
        let side = if *dlon < 0.0 { -1.0 } else { 1.0 };
        let seam = beside(projection, [180.0 * side, *lat]);
        if apart(*at, seam) <= reach * reach {
            let ghost = beside(projection, [dlon - 360.0 * side, *lat]);
            out.push((ghost, i as u32, -side as i8));
        }
    }
    out
}

fn grouped(field: &Field, reach: f64, least: usize) -> Grouped {
    let also = ghosts(field, reach);
    let sites = Sites {
        at: &field.at,
        also: &also,
        flat: !matches!(field.ground, Ground::Ball { .. }),
    };
    let claims = claimed(&sites, &field.order, reach, least);
    let mut heaps: Vec<Heap> = Vec::new();
    let mut of = vec![LEFT_OUT; field.at.len()];
    for &i in &field.order {
        let lead = claims.leads[i as usize];
        if lead == i {
            of[i as usize] = heaps.len() as u32;
            heaps.push(Heap {
                sum: 0.0,
                heavy: [0.0; 3],
                plain: [0.0; 3],
                count: 0,
                turned: false,
            });
        }
    }
    let shifted = |i: u32, turn: i8| match (&field.ground, turn) {
        (Ground::Map(projection), t) if t != 0 => {
            let [dlon, lat] = field.geo[i as usize];
            beside(projection, [dlon + 360.0 * f64::from(t), lat])
        }
        _ => field.at[i as usize],
    };
    for &i in &field.order {
        let c = of[claims.leads[i as usize] as usize];
        of[i as usize] = c;
        let (heap, turn) = (&mut heaps[c as usize], claims.turns[i as usize]);
        let (at, w) = (shifted(i, turn), field.weight(i));
        for (k, v) in at.into_iter().enumerate() {
            heap.heavy[k] += v * w;
            heap.plain[k] += v;
        }
        heap.sum += w;
        heap.count += 1;
        heap.turned |= turn != 0;
    }
    let mean = |h: &Heap| {
        let (total, by) = if h.sum > 0.0 {
            (h.heavy, h.sum)
        } else {
            (h.plain, f64::from(h.count))
        };
        total.map(|v| v / by)
    };
    let mut at: Vec<[f64; 3]> = (heaps.iter())
        .map(|h| match field.ground {
            Ground::Ball { .. } => unit(mean(h)),
            _ => mean(h),
        })
        .collect();
    if let Ground::Map(projection) = &field.ground {
        if heaps.iter().any(|h| h.turned) {
            over_the_seam(field, projection, (&heaps, &of, &claims), &mut at);
        }
    }
    let fan = vec![None; at.len()];
    Grouped { of, at, fan }
}

fn over_the_seam(
    field: &Field,
    projection: &Projection,
    (heaps, of, claims): (&[Heap], &[u32], &Claims),
    at: &mut [[f64; 3]],
) {
    let weight = |i: u32| {
        let h = &heaps[of[i as usize] as usize];
        if h.sum > 0.0 {
            field.weight(i) / h.sum
        } else {
            1.0 / f64::from(h.count)
        }
    };
    let turned = |i: u32| heaps[of[i as usize] as usize].turned;
    let mut middle = vec![0.0; heaps.len()];
    for &i in field.order.iter().filter(|i| turned(**i)) {
        let dlon = field.geo[i as usize][0] + 360.0 * f64::from(claims.turns[i as usize]);
        middle[of[i as usize] as usize] += dlon * weight(i);
    }
    let shift: Vec<f64> = middle.iter().map(|m| wrapped(*m) - m).collect();
    for (h, p) in heaps.iter().zip(at.iter_mut()) {
        if h.turned {
            *p = [0.0; 3];
        }
    }
    for &i in field.order.iter().filter(|i| turned(**i)) {
        let c = of[i as usize] as usize;
        let [dlon, lat] = field.geo[i as usize];
        let turn = 360.0 * f64::from(claims.turns[i as usize]);
        let p = beside(projection, [dlon + turn + shift[c], lat]);
        for k in 0..3 {
            at[c][k] += p[k] * weight(i);
        }
    }
}

fn standing(field: &Field, rule: &Rule, bucket: i32) -> Grouped {
    if bucket < rule.max {
        return grouped(
            field,
            reach_of(&field.ground, rule.radius, bucket),
            rule.least,
        );
    }
    let spots = grouped(field, reach_of(&field.ground, SAME_SPOT_PX, rule.max), 2);
    let mut held = vec![0u32; spots.at.len()];
    for c in &spots.of {
        if *c != LEFT_OUT {
            held[*c as usize] += 1;
        }
    }
    let mut next = vec![0u32; spots.at.len()];
    let mut own = Grouped {
        of: vec![LEFT_OUT; field.at.len()],
        at: Vec::with_capacity(field.order.len()),
        fan: Vec::with_capacity(field.order.len()),
    };
    for &i in &field.order {
        let c = spots.of[i as usize] as usize;
        own.of[i as usize] = own.at.len() as u32;
        own.at.push(spots.at[c]);
        own.fan.push((held[c] > 1).then(|| {
            next[c] += 1;
            next[c] - 1
        }));
    }
    own
}

impl Level {
    pub fn of(field: &Field, rule: &Rule, bucket: i32) -> Level {
        let bucket = bucket.min(rule.max);
        let here = standing(field, rule, bucket);
        let above = standing(field, rule, bucket - 1);
        let near = 4.0 * rule.radius / ops::powi(2.0, bucket - 1);
        Level::between(field, bucket, here, (&above, near))
    }

    pub fn alone(field: &Field, rule: &Rule, bucket: i32, wrong: Option<Wrong>) -> Level {
        let edge = |i: usize| match &field.ground {
            Ground::Map(p) => {
                let [dlon, lat] = field.geo[i];
                let seam = beside(p, [180.0_f64.copysign(dlon), lat]);
                apart(field.at[i], seam) <= ops::powi(4.0, -bucket)
            }
            _ => false,
        };
        let dropped;
        let field = match wrong {
            Some(Wrong::AntimeridianDrop) => {
                dropped = field.without(edge);
                &dropped
            }
            _ => field,
        };
        let here = standing(field, rule, bucket.min(rule.max));
        let above = Grouped {
            of: here.of.clone(),
            at: here.at.clone(),
            fan: here.fan.clone(),
        };
        let near = (&above, f64::INFINITY);
        let mut level = Level::between(field, bucket.min(rule.max), here, near);
        if wrong == Some(Wrong::RowDrawnTwice) && !field.is_empty() {
            let from = level.members.len() as u32;
            let part = level.parts.len() as u32;
            level.members.push(0);
            level.parts.push(Part {
                was: Was::default(),
                from: field.at[0],
                over: None,
                cluster: level.clusters.len() as u32,
                members: from..from + 1,
                sum: field.weight(0),
            });
            level.clusters.push(Cluster {
                at: field.at[0],
                fan: None,
                parts: part..part + 1,
            });
        }
        level
    }

    fn between(field: &Field, bucket: i32, here: Grouped, (above, near): (&Grouped, f64)) -> Level {
        let mut starts = vec![0u32; here.at.len() + 1];
        for &i in &field.order {
            starts[here.of[i as usize] as usize + 1] += 1;
        }
        for c in 0..here.at.len() {
            starts[c + 1] += starts[c];
        }
        let mut next = starts.clone();
        let mut members = vec![0u32; field.order.len()];
        for &i in &field.order {
            let slot = &mut next[here.of[i as usize] as usize];
            members[*slot as usize] = i;
            *slot += 1;
        }
        let mut was = vec![Was::default(); above.at.len()];
        for &i in &field.order {
            let was = &mut was[above.of[i as usize] as usize];
            was.count += 1;
            was.sum += field.weight(i);
        }
        let (mut clusters, mut parts) = (Vec::with_capacity(here.at.len()), Vec::new());
        let mut nth = vec![LEFT_OUT; above.at.len()];
        let mut sorted: Vec<(u32, u32)> = Vec::new();
        for (c, at) in here.at.iter().enumerate() {
            let run = starts[c]..starts[c + 1];
            let held = &mut members[run.start as usize..run.end as usize];
            let first = parts.len() as u32;
            sorted.clear();
            let mut origins: Vec<u32> = Vec::new();
            for i in held.iter() {
                let from = above.of[*i as usize];
                if nth[from as usize] == LEFT_OUT {
                    nth[from as usize] = origins.len() as u32;
                    origins.push(from);
                }
                sorted.push((nth[from as usize], *i));
            }
            if origins.len() > 1 {
                sorted.sort_by_key(|(part, _)| *part);
                for (slot, (_, i)) in held.iter_mut().zip(&sorted) {
                    *slot = *i;
                }
            }
            let mut start = run.start;
            for (part, runs) in sorted.chunk_by(|a, b| a.0 == b.0).enumerate() {
                let from = above.at[origins[part] as usize];
                parts.push(Part {
                    was: was[origins[part] as usize],
                    from,
                    over: (apart(from, *at) > near * near)
                        .then(|| field.over(from, *at))
                        .flatten(),
                    cluster: c as u32,
                    members: start..start + runs.len() as u32,
                    sum: runs.iter().map(|(_, i)| field.weight(*i)).sum(),
                });
                start += runs.len() as u32;
            }
            for from in origins {
                nth[from as usize] = LEFT_OUT;
            }
            clusters.push(Cluster {
                at: *at,
                fan: here.fan[c],
                parts: first..parts.len() as u32,
            });
        }
        Level {
            bucket,
            clusters,
            parts,
            members,
            of: here.of,
        }
    }

    pub fn cluster_of(&self, i: u32) -> Option<usize> {
        self.of
            .get(i as usize)
            .filter(|c| **c != LEFT_OUT)
            .map(|c| *c as usize)
    }

    pub fn run(&self, cluster: &Cluster) -> Range<usize> {
        let (first, last) = (cluster.parts.start as usize, cluster.parts.end as usize - 1);
        self.parts[first].members.start as usize..self.parts[last].members.end as usize
    }

    pub fn sum(&self, cluster: &Cluster) -> f64 {
        (self.parts[cluster.parts.start as usize..cluster.parts.end as usize].iter())
            .map(|p| p.sum)
            .sum()
    }

    pub fn rests(&self, ground: &Ground, cluster: &Cluster, view: &View, spread: f64) -> [f64; 3] {
        let Some(k) = cluster.fan else {
            return cluster.at;
        };
        let [x, y] = turned(k).map(|v| v * spread / view.zoom);
        match ground {
            Ground::Ball { radius } => {
                let up = cluster.at;
                let east = if up[1].abs() < 1.0 {
                    unit([up[2], 0.0, -up[0]])
                } else {
                    [1.0, 0.0, 0.0]
                };
                let south = [
                    east[1] * up[2] - east[2] * up[1],
                    east[2] * up[0] - east[0] * up[2],
                    east[0] * up[1] - east[1] * up[0],
                ];
                unit([0, 1, 2].map(|i| up[i] + (east[i] * x + south[i] * y) / radius))
            }
            _ => [cluster.at[0] + x, cluster.at[1] + y, 0.0],
        }
    }

    pub fn place(&self, ground: &Ground, part: &Part, view: &View, spread: f64) -> [f64; 3] {
        let to = self.rests(ground, &self.clusters[part.cluster as usize], view, spread);
        let share = share(view, self.bucket);
        if share >= 1.0 {
            return to;
        }
        let mixed = |a: f64, b: f64| a + (b - a) * share;
        match (ground, part.over) {
            (Ground::Ball { .. }, _) => unit([0, 1, 2].map(|i| mixed(part.from[i], to[i]))),
            (Ground::Map(projection), Some([a, b])) => {
                beside(projection, [wrapped(mixed(a[0], b[0])), mixed(a[1], b[1])])
            }
            _ => [0, 1, 2].map(|i| mixed(part.from[i], to[i])),
        }
    }
}

#[cfg(test)]
mod tests;
