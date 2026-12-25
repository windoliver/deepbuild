use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet, BinaryHeap};

use deep_canvas::ops;
use deep_canvas_scene3d::skinning::solve::{cross, dot, point, sub};

use crate::posed::still;
use crate::quadric::{Kept, Quadric};
use crate::{Posing, Skinned, V3};

const EDGE_WEIGHT: f64 = 10.0;
const LENGTH_WEIGHT: f64 = 1e-4;
const TURN: f64 = 0.25;
const BENT_WEIGHT: f64 = 0.25;
const LEAST_AREA: f64 = 1e-11;

pub struct Options<'a> {
    pub joint_rule: bool,
    pub bends: bool,
    pub lock_border: bool,
    pub error: f64,
    pub welds: &'a [u32],
    pub kept: &'a [Vec<f64>],
}

#[derive(Clone, Copy, Debug)]
pub struct Step {
    pub pairs: usize,
    pub triangles: usize,
    pub error: f64,
}

pub struct Sequence {
    pub log: Vec<[u32; 2]>,
    pub steps: Vec<Step>,
}

impl Sequence {
    pub fn reach(&self, triangles: usize) -> usize {
        let past = self.steps.partition_point(|s| s.triangles > triangles);
        past.min(self.steps.len() - 1)
    }

    pub fn pairs(&self, step: usize) -> &[[u32; 2]] {
        &self.log[..self.steps[step].pairs]
    }
}

pub fn replay(indices: &[u32], pairs: &[[u32; 2]]) -> Vec<u32> {
    let mut onto: BTreeMap<u32, u32> = BTreeMap::new();
    for [from, to] in pairs.iter().rev() {
        let end = onto.get(to).copied().unwrap_or(*to);
        onto.insert(*from, end);
    }
    let faces = indices.as_chunks::<3>().0.iter();
    faces
        .map(|f| f.map(|v| onto.get(&v).copied().unwrap_or(v)))
        .filter(solid)
        .flatten()
        .collect()
}

fn solid([a, b, c]: &[u32; 3]) -> bool {
    a != b && b != c && a != c
}

#[derive(Default)]
struct Point {
    wedges: Vec<u32>,
    faces: Vec<usize>,
    bind: Quadric,
    bent: BTreeMap<u32, Quadric>,
    version: u32,
}

type Ranked = (u64, u32, u32, u32, u64);

struct Collapsing<'a> {
    skin: &'a Skinned,
    posing: &'a Posing,
    options: &'a Options<'a>,
    faces: Vec<[u32; 3]>,
    at: Vec<u32>,
    points: Vec<Point>,
    kept: BTreeMap<u32, Vec<Kept>>,
    heap: BinaryHeap<Reverse<Ranked>>,
}

pub fn sequence(skin: &Skinned, posing: &Posing, options: &Options<'_>) -> Sequence {
    let mut log = Vec::new();
    let mut used = BTreeSet::new();
    let mut faces: Vec<[u32; 3]> = skin.indices.as_chunks::<3>().0.to_vec();
    for v in faces.iter_mut().flatten() {
        let first = options.welds.get(*v as usize).copied().unwrap_or(*v);
        if first != *v && used.insert(*v) {
            log.push([*v, first]);
        }
        *v = first;
    }
    faces.retain(solid);
    let mut left = faces.len();
    let mut steps = vec![Step {
        pairs: log.len(),
        triangles: left,
        error: 0.0,
    }];
    let mut mesh = Collapsing::new(skin, posing, options, faces);
    loop {
        let before = left;
        for p in 0..mesh.points.len() as u32 {
            mesh.rank(p);
        }
        while let Some(Reverse((_, from, onto, version, cost))) = mesh.heap.pop() {
            if mesh.points[from as usize].version != version {
                continue;
            }
            let Some(pairs) = mesh.pairs(from, onto).filter(|p| mesh.holds(from, onto, p)) else {
                continue;
            };
            left -= mesh.collapse(from, onto, &pairs);
            log.extend(pairs);
            let last = steps[steps.len() - 1].error;
            steps.push(Step {
                pairs: log.len(),
                triangles: left,
                error: last.max(f64::from_bits(cost)),
            });
        }
        if left == before {
            return Sequence { log, steps };
        }
    }
}

impl<'a> Collapsing<'a> {
    fn new(
        skin: &'a Skinned,
        posing: &'a Posing,
        options: &'a Options<'a>,
        faces: Vec<[u32; 3]>,
    ) -> Collapsing<'a> {
        let mut found: BTreeMap<[u64; 3], u32> = BTreeMap::new();
        let mut at = vec![u32::MAX; skin.positions.len()];
        let mut points: Vec<Point> = Vec::new();
        for (f, face) in faces.iter().enumerate() {
            for v in face {
                let place = skin.positions[*v as usize].map(|x| (x + 0.0).to_bits());
                let p = *found.entry(place).or_insert_with(|| {
                    points.push(Point::default());
                    points.len() as u32 - 1
                });
                let point = &mut points[p as usize];
                if at[*v as usize] == u32::MAX {
                    at[*v as usize] = p;
                    point.wedges.push(*v);
                }
                if point.faces.last() != Some(&f) {
                    point.faces.push(f);
                }
            }
        }
        let mut mesh = Collapsing {
            skin,
            posing,
            options,
            faces,
            at,
            points,
            kept: BTreeMap::new(),
            heap: BinaryHeap::new(),
        };
        mesh.measure();
        mesh
    }

    fn rest(&self, vertex: u32) -> V3 {
        self.skin.positions[vertex as usize]
    }

    fn head(&self, point: u32) -> u32 {
        self.points[point as usize].wedges[0]
    }

    fn placed(&self, face: &[u32; 3]) -> [u32; 3] {
        face.map(|v| self.at[v as usize])
    }

    fn open(&self) -> BTreeSet<(u32, u32)> {
        let sides = self.faces.iter().filter(|f| solid(&self.placed(f)));
        let mut open = BTreeSet::new();
        for f in sides {
            for k in 0..3 {
                let (a, b) = (f[k], f[(k + 1) % 3]);
                if !open.remove(&(b, a)) {
                    open.insert((a, b));
                }
            }
        }
        open
    }

    fn measure(&mut self) {
        let open = self.open();
        for f in 0..self.faces.len() {
            let face = self.faces[f];
            let around = self.placed(&face);
            if !solid(&around) {
                continue;
            }
            let bind = planes(&face, &open, |v| self.rest(v));
            for p in around {
                self.points[p as usize].bind.add(&bind);
            }
            for v in face.iter().filter(|_| !self.options.kept.is_empty()) {
                let corners = face.map(|v| self.rest(v));
                let rows = face.map(|v| self.options.kept[v as usize].as_slice());
                let held = self.kept.entry(*v).or_default();
                Kept::gather(held, corners, rows);
            }
        }
        if !self.options.bends {
            return;
        }
        for p in 0..self.points.len() {
            let around = self.points[p].faces.clone();
            let solids = || around.iter().map(|f| self.faces[*f]);
            let solids: Vec<[u32; 3]> = solids().filter(|f| solid(&self.placed(f))).collect();
            let joints: BTreeSet<u32> = solids
                .iter()
                .flat_map(|f| f.iter().flat_map(|v| &self.skin.shares[*v as usize]))
                .map(|(j, _)| *j)
                .filter(|j| solids.iter().any(|f| still(self.skin, f, *j).is_none()))
                .collect();
            for pose in joints.into_iter().flat_map(Posing::poses) {
                let mut sum = Quadric::default();
                for f in &solids {
                    let place = |v| self.posing.place(self.skin, pose, v);
                    sum.add(&planes(f, &open, place));
                }
                self.points[p].bent.insert(pose, sum);
            }
        }
    }

    fn solids(&self, point: u32) -> impl Iterator<Item = ([u32; 3], [u32; 3])> + '_ {
        let faces = self.points[point as usize].faces.iter();
        faces
            .map(|f| (self.faces[*f], self.placed(&self.faces[*f])))
            .filter(|(_, around)| solid(around))
    }

    fn around(&self, point: u32) -> BTreeMap<u32, usize> {
        let mut near = BTreeMap::new();
        for p in self.solids(point).flat_map(|(_, around)| around) {
            if p != point {
                *near.entry(p).or_default() += 1;
            }
        }
        near
    }

    fn in_pose(&self, point: u32, pose: u32, place: V3) -> f64 {
        let held = &self.points[point as usize];
        match held.bent.get(&pose) {
            Some(q) => q.squared(place),
            None => match self.skin.share(self.head(point), Posing::joint(pose)) {
                0.0 => held.bind.squared(place),
                _ => held.bind.squared(point_back(self.posing, pose, place)),
            },
        }
    }

    fn cost(&self, from: u32, onto: u32) -> f64 {
        let (mine, theirs) = (&self.points[from as usize], &self.points[onto as usize]);
        let to = self.head(onto);
        let poses = mine.bent.keys().chain(theirs.bent.keys());
        let bent = poses.map(|pose| {
            let place = self.posing.place(self.skin, *pose, to);
            BENT_WEIGHT * self.in_pose(from, *pose, place)
        });
        bent.fold(mine.bind.squared(self.rest(to)), f64::max)
    }

    fn rank(&mut self, from: u32) {
        self.points[from as usize].version += 1;
        for (onto, _) in self.around(from) {
            if self.options.joint_rule && self.skin.crosses([self.head(from), self.head(onto)]) {
                continue;
            }
            let mut squared = self.cost(from, onto);
            if let Some(held) = self.kept.get(&self.head(from)) {
                let to = self.head(onto);
                squared += Kept::squared(held, self.rest(to), &self.options.kept[to as usize]);
            }
            let cost = ops::sqrt(squared);
            if cost > self.options.error {
                continue;
            }
            let along = sub(self.rest(self.head(from)), self.rest(self.head(onto)));
            let rank =
                cost * (1.0 + self.tilt(from, onto)) + LENGTH_WEIGHT * ops::sqrt(dot(along, along));
            let version = self.points[from as usize].version;
            let ranked = (rank.to_bits(), from, onto, version, cost.to_bits());
            self.heap.push(Reverse(ranked));
        }
    }

    fn tilt(&self, from: u32, onto: u32) -> f64 {
        let to = self.head(onto);
        let faces = self.solids(from).filter(|(_, a)| !a.contains(&onto));
        let tilts = faces.map(|(face, around)| {
            let moved: [u32; 3] =
                std::array::from_fn(|k| if around[k] == from { to } else { face[k] });
            let [a, b, c] = moved.map(|v| self.rest(v));
            let n = cross(sub(b, a), sub(c, a));
            let long = ops::sqrt(dot(n, n));
            if long <= 0.0 {
                return 1.0;
            }
            let shades = moved.map(|v| dot(self.skin.normals[v as usize], n) / long);
            1.0 - shades.into_iter().fold(1.0, f64::min)
        });
        tilts.fold(0.0, f64::max)
    }

    fn pairs(&self, from: u32, onto: u32) -> Option<Vec<[u32; 2]>> {
        let mut found: BTreeMap<u32, Option<u32>> = BTreeMap::new();
        for (face, around) in self.solids(from) {
            let corner = |p: u32| (0..3).find(|k| around[*k] == p).map(|k| face[k]);
            let held = found.entry(corner(from)?).or_default();
            match (corner(onto), &held) {
                (Some(w), Some(h)) if w != *h => return None,
                (Some(w), _) => *held = Some(w),
                (None, _) => {}
            }
        }
        for f in &self.points[from as usize].faces {
            let here = self.faces[*f].into_iter();
            let here: Vec<u32> = here.filter(|v| self.at[*v as usize] == from).collect();
            let beside = here.iter().find_map(|v| found.get(v).copied());
            for v in here {
                found.entry(v).or_insert(beside?);
            }
        }
        found.into_iter().map(|(v, w)| Some([v, w?])).collect()
    }

    fn holds(&self, from: u32, onto: u32, pairs: &[[u32; 2]]) -> bool {
        if self.options.joint_rule && pairs.iter().any(|p| self.skin.crosses(*p)) {
            return false;
        }
        let (mine, theirs) = (self.around(from), self.around(onto));
        let Some(shared) = mine.get(&onto).copied() else {
            return false;
        };
        let rim = mine.values().filter(|n| **n == 1).count();
        let folds = mine.values().any(|n| *n > 2) || (rim != 0 && (rim != 2 || shared != 1));
        let joined = mine.keys().filter(|p| theirs.contains_key(p)).count();
        if folds || joined != shared || (rim > 0 && self.options.lock_border) {
            return false;
        }
        let opposite = |p: u32| {
            self.solids(p).filter_map(move |(_, around)| {
                let mut rest: Vec<u32> = around.into_iter().filter(|q| *q != p).collect();
                rest.sort_unstable();
                (!rest.contains(&from) && !rest.contains(&onto)).then_some(rest)
            })
        };
        let there: BTreeSet<Vec<u32>> = opposite(onto).collect();
        let twice = opposite(from).any(|rest| there.contains(&rest));
        let stays = pairs.iter().all(|[v, w]| {
            let mut faces = self.solids(from).chain(self.solids(onto));
            faces.any(|(f, _)| f.contains(v) != f.contains(w))
        });
        !twice
            && stays
            && self
                .solids(from)
                .all(|(face, around)| around.contains(&onto) || self.keeps_facing(&face, pairs))
    }

    fn keeps_facing(&self, face: &[u32; 3], pairs: &[[u32; 2]]) -> bool {
        let to = |v: u32| pairs.iter().find(|p| p[0] == v).map_or(v, |p| p[1]);
        let facing = |f: &[u32; 3]| {
            let [a, b, c] = f.map(|v| self.rest(v));
            cross(sub(b, a), sub(c, a))
        };
        let moved = face.map(to);
        let (old, new) = (facing(face), facing(&moved));
        let long = ops::sqrt(dot(old, old) * dot(new, new));
        let shaded = |f: &[u32; 3], n: V3| -> f64 {
            f.iter()
                .map(|v| dot(self.skin.normals[*v as usize], n))
                .sum()
        };
        dot(new, new) > LEAST_AREA * LEAST_AREA
            && dot(old, new) >= TURN * long
            && (shaded(&moved, new) > 0.0 || shaded(face, old) <= 0.0)
    }

    fn collapse(&mut self, from: u32, onto: u32, pairs: &[[u32; 2]]) -> usize {
        let near: BTreeSet<u32> = self.around(from).into_keys().collect();
        let gone = std::mem::take(&mut self.points[from as usize]);
        self.points[from as usize].version = gone.version + 1;
        self.merge(from, onto, &gone);
        let mut lost = 0;
        for f in gone.faces {
            for v in &mut self.faces[f] {
                *v = pairs.iter().find(|p| p[0] == *v).map_or(*v, |p| p[1]);
            }
            let face = self.faces[f];
            if solid(&face) {
                self.points[onto as usize].faces.push(f);
                continue;
            }
            lost += 1;
            for p in self.placed(&face) {
                self.points[p as usize].faces.retain(|g| *g != f);
            }
        }
        let faces = &mut self.points[onto as usize].faces;
        faces.sort_unstable();
        faces.dedup();
        for [v, w] in pairs {
            if let Some(held) = self.kept.remove(v) {
                Kept::merge(self.kept.entry(*w).or_default(), held);
            }
        }
        for p in near {
            self.rank(p);
        }
        lost
    }

    fn merge(&mut self, from: u32, onto: u32, gone: &Point) {
        let poses: BTreeSet<u32> = {
            let theirs = &self.points[onto as usize].bent;
            gone.bent.keys().chain(theirs.keys()).copied().collect()
        };
        let head = gone.wedges[0];
        debug_assert_eq!(self.at[head as usize], from);
        for pose in poses {
            let whole = |held: &Point, vertex: u32| match held.bent.get(&pose) {
                Some(q) => *q,
                None => match self.skin.share(vertex, Posing::joint(pose)) {
                    0.0 => held.bind,
                    _ => held.bind.moved(self.posing.back(pose)),
                },
            };
            let mut sum = whole(&self.points[onto as usize], self.head(onto));
            sum.add(&whole(gone, head));
            self.points[onto as usize].bent.insert(pose, sum);
        }
        self.points[onto as usize].bind.add(&gone.bind);
    }
}

fn point_back(posing: &Posing, pose: u32, place: V3) -> V3 {
    point(posing.back(pose), place)
}

fn planes(face: &[u32; 3], open: &BTreeSet<(u32, u32)>, place: impl Fn(u32) -> V3) -> Quadric {
    let corners = face.map(place);
    let [a, b, c] = corners;
    let n = cross(sub(b, a), sub(c, a));
    let long = ops::sqrt(dot(n, n));
    if long <= 0.0 {
        return Quadric::default();
    }
    let normal = n.map(|x| x / long);
    let mut sum = Quadric::plane(normal, a, long / 2.0);
    for k in 0..3 {
        let next = (k + 1) % 3;
        if !open.contains(&(face[k], face[next])) {
            continue;
        }
        let along = sub(corners[next], corners[k]);
        let across = cross(along, normal);
        let length = ops::sqrt(dot(across, across));
        if length > 0.0 {
            let upright = across.map(|x| x / length);
            let weight = EDGE_WEIGHT * length * length;
            sum.add(&Quadric::plane(upright, corners[k], weight));
        }
    }
    sum
}
