use std::sync::{mpsc, Arc};
use std::thread;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Guiding {
    pub train_samples: u32,
    pub max_nodes: u32,
    pub bsdf_fraction: f32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Record {
    pub at: [f32; 3],
    pub dir: [f32; 3],
    pub radiance: f32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Spatial {
    axis: u8,
    child: u32,
    count: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Quad {
    child: u32,
    energy: u64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Tree {
    low: [f32; 3],
    high: [f32; 3],
    spatial: Vec<Spatial>,
    quads: Vec<Quad>,
}

pub type Grow = Arc<dyn Fn(&[Record]) -> Tree + Send + Sync>;

pub(super) const CHUNK: u64 = 1 << 16;
pub(super) const BYTES_PER_PATH: u64 = 8 * 2 * 16;
const TRAINED_PATHS: u64 = 1 << 20;

pub(super) fn stride(pixels: u64, per_pixel: u32) -> u32 {
    (pixels * u64::from(per_pixel))
        .div_ceil(TRAINED_PATHS)
        .max(1) as u32
}

pub(super) fn records(raw: &[[f32; 4]]) -> impl Iterator<Item = Record> + '_ {
    raw.as_chunks::<2>()
        .0
        .iter()
        .filter(|p| p[1][3] > 0.0)
        .map(|p| Record {
            at: [p[0][0], p[0][1], p[0][2]],
            dir: [p[1][0], p[1][1], p[1][2]],
            radiance: p[0][3],
        })
}

const LEAF: u8 = 3;
const MOST_NODES: usize = 1 << 24;
const SPATIAL_DEPTH: u32 = 48;
const QUAD_DEPTH: u32 = 9;
const QUAD_SHARE: u128 = 100;
const RADIANCE_CEILING: f32 = 65_536.0;
const FIXED: f32 = 65_536.0;

fn fixed(radiance: f32) -> u64 {
    (radiance.clamp(0.0, RADIANCE_CEILING) * FIXED).round() as u64
}

fn usable(r: &Record) -> bool {
    r.at.iter().chain(&r.dir).all(|v| v.is_finite())
        && r.radiance.is_finite()
        && r.dir.iter().any(|v| *v != 0.0)
}

fn square(dir: [f32; 3]) -> [f32; 2] {
    let len = (dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]).sqrt();
    let z = (dir[2] / len).clamp(-1.0, 1.0);
    let mut phi = dir[1].atan2(dir[0]);
    if phi < 0.0 {
        phi += std::f32::consts::TAU;
    }
    let below_one = 1.0 - f32::EPSILON / 2.0;
    [
        ((z + 1.0) * 0.5).min(below_one),
        (phi / std::f32::consts::TAU).min(below_one),
    ]
}

fn tally(
    records: &[Record],
    threads: usize,
    bins: usize,
    place: &(dyn Fn(&Record) -> usize + Sync),
    weight: &(dyn Fn(&Record) -> u64 + Sync),
    in_completion_order: bool,
) -> Vec<u64> {
    let per = records.len().div_ceil(threads.max(1)).max(1);
    if in_completion_order {
        let (send, receive) = mpsc::channel();
        thread::scope(|s| {
            for chunk in records.chunks(per) {
                let send = send.clone();
                s.spawn(move || {
                    let mut part = vec![0f32; bins];
                    for r in chunk {
                        part[place(r)] += r.radiance.clamp(0.0, RADIANCE_CEILING);
                    }
                    let _ = send.send(part);
                });
            }
        });
        drop(send);
        let mut sum = vec![0f32; bins];
        for part in receive {
            for (s, p) in sum.iter_mut().zip(part) {
                *s += p;
            }
        }
        return sum.into_iter().map(|s| (s * FIXED) as u64).collect();
    }
    let parts: Vec<Vec<u64>> = thread::scope(|s| {
        let running: Vec<_> = (records.chunks(per))
            .map(|chunk| {
                s.spawn(move || {
                    let mut part = vec![0u64; bins];
                    for r in chunk {
                        part[place(r)] += weight(r);
                    }
                    part
                })
            })
            .collect();
        running
            .into_iter()
            .map(|h| h.join().unwrap_or_else(|p| std::panic::resume_unwind(p)))
            .collect()
    });
    let mut sum = vec![0u64; bins];
    for part in parts {
        for (s, p) in sum.iter_mut().zip(part) {
            *s += p;
        }
    }
    sum
}

impl Tree {
    pub fn build(
        records: &[Record],
        max_nodes: u32,
        threads: usize,
        in_completion_order: bool,
    ) -> Tree {
        Tree::tried(records, max_nodes, threads, in_completion_order, (false, 0))
    }

    pub fn tried(
        records: &[Record],
        max_nodes: u32,
        threads: usize,
        in_completion_order: bool,
        (spread, shares): (bool, u64),
    ) -> Tree {
        let records: Vec<Record> = records.iter().copied().filter(usable).collect();
        let mut low = [0f32; 3];
        let mut high = [0f32; 3];
        if let Some(first) = records.first() {
            (low, high) = (first.at, first.at);
            for r in &records {
                for a in 0..3 {
                    low[a] = low[a].min(r.at[a]);
                    high[a] = high[a].max(r.at[a]);
                }
            }
        }
        let mut tree = Tree {
            low: low.map(|v| v + 0.0),
            high: high.map(|v| v + 0.0),
            spatial: vec![Spatial {
                axis: LEAF,
                child: 0,
                count: 0,
            }],
            quads: Vec::new(),
        };
        let budget = (max_nodes as usize).clamp(2, MOST_NODES);
        let leaf_records = ((records.len() as f64).sqrt() as u64 * 4).max(256);
        let mut depths = vec![0u32];
        let mut boxes = vec![(low, high)];
        let mut leaves = 1usize;
        loop {
            let counts = tally(
                &records,
                threads,
                tree.spatial.len(),
                &|r| tree.leaf_of(r.at),
                &|_| 1,
                false,
            );
            let mut grown = tree.clone();
            let mut split = false;
            for (i, count) in counts.iter().enumerate() {
                grown.spatial[i].count = *count;
                let room = 2 * (grown.spatial.len() + leaves + 3) <= budget;
                let (lo, hi) = boxes[i];
                let extent = |a: usize| hi[a] - lo[a];
                let axis = (0..3).fold(0, |b, a| if extent(a) > extent(b) { a } else { b });
                if tree.spatial[i].axis != LEAF
                    || *count <= leaf_records
                    || depths[i] >= SPATIAL_DEPTH
                    || !room
                    || extent(axis) <= 0.0
                {
                    continue;
                }
                let mid = (lo[axis] + hi[axis]) * 0.5;
                let (mut lo_hi, mut hi_lo) = (hi, lo);
                lo_hi[axis] = mid;
                hi_lo[axis] = mid;
                grown.spatial[i].axis = axis as u8;
                grown.spatial[i].child = grown.spatial.len() as u32;
                for half in [(lo, lo_hi), (hi_lo, hi)] {
                    grown.spatial.push(Spatial {
                        axis: LEAF,
                        child: 0,
                        count: 0,
                    });
                    depths.push(depths[i] + 1);
                    boxes.push(half);
                }
                leaves += 1;
                split = true;
            }
            tree = grown;
            if !split {
                break;
            }
        }
        for i in 0..tree.spatial.len() {
            if tree.spatial[i].axis == LEAF {
                tree.spatial[i].child = tree.quads.len() as u32;
                tree.quads.push(Quad {
                    child: 0,
                    energy: 0,
                });
            }
        }
        let mut quad_depths = vec![0u32; tree.quads.len()];
        loop {
            let place = |r: &Record| tree.quad_of(r);
            let energy = tally(
                &records,
                threads,
                tree.quads.len(),
                &place,
                &|r| fixed(r.radiance),
                in_completion_order,
            );
            let roots = tree.root_energies(&energy);
            let mut grown = tree.clone();
            let mut split = false;
            for i in 0..tree.quads.len() {
                grown.quads[i].energy = energy[i];
                let room = grown.nodes() + 4 <= budget;
                let root = roots[i];
                if tree.quads[i].child == 0
                    && root > 0
                    && u128::from(energy[i]) * QUAD_SHARE > u128::from(root)
                    && quad_depths[i] < QUAD_DEPTH
                    && room
                {
                    grown.quads[i].child = grown.quads.len() as u32;
                    for _ in 0..4 {
                        grown.quads.push(Quad {
                            child: 0,
                            energy: 0,
                        });
                        quad_depths.push(quad_depths[i] + 1);
                    }
                    split = true;
                }
            }
            tree = grown;
            if !split {
                break;
            }
        }
        if spread {
            let mut sums = vec![0u64; tree.quads.len()];
            for k in 0..4 {
                let part = tally(
                    &records,
                    threads,
                    tree.quads.len(),
                    &|r| tree.spread_of(r, k).0,
                    &|r| tree.spread_of(r, k).1,
                    false,
                );
                for (sum, p) in sums.iter_mut().zip(part) {
                    *sum += p;
                }
            }
            for (quad, sum) in tree.quads.iter_mut().zip(sums) {
                quad.energy = sum;
            }
        }
        for i in (0..tree.quads.len()).rev() {
            let c = tree.quads[i].child as usize;
            if c != 0 {
                tree.quads[i].energy = (c..c + 4).map(|k| tree.quads[k].energy).sum();
            }
        }
        if shares > 0 {
            tree.share_with_children(shares);
        }
        tree
    }

    fn share_with_children(&mut self, shares: u64) {
        for root in self.lobes() {
            let whole = self.quads[root].energy;
            if whole > 0 {
                self.quads[root].energy = whole << (whole.leading_zeros() - 1);
            }
        }
        for i in 0..self.quads.len() {
            let c = self.quads[i].child as usize;
            if c == 0 {
                continue;
            }
            let held = self.quads[i].energy;
            let found: [u64; 4] = std::array::from_fn(|k| self.quads[c + k].energy);
            let sum: u128 = found.iter().map(|e| u128::from(*e)).sum();
            if sum == 0 {
                continue;
            }
            let even = held / (4 * shares);
            let rest = held - 4 * even;
            let given = found.map(|e| (u128::from(rest) * u128::from(e) / sum) as u64);
            let left = rest - given.iter().sum::<u64>();
            for k in 0..4 {
                self.quads[c + k].energy = even + given[k] + if k == 0 { left } else { 0 };
            }
        }
    }

    fn spread_of(&self, r: &Record, k: usize) -> (usize, u64) {
        let root = self.spatial[self.leaf_of(r.at)].child as usize;
        let uv = square(r.dir);
        let (own, depth) = self.quad_in(root, uv);
        let side = 0.5f32.powi(depth as i32);
        let within = uv.map(|v| (v / side).fract());
        let over = within.map(|f| ((f - 0.5).abs() * 256.0).round() as u64);
        let next = [0, 1].map(|a| uv[a] + if within[a] < 0.5 { -side } else { side });
        let below_one = 1.0 - f32::EPSILON / 2.0;
        let beside = [
            if (0.0..1.0).contains(&next[0]) { next[0] } else { uv[0] },
            next[1].rem_euclid(1.0).min(below_one),
        ];
        let energy = fixed(r.radiance);
        let part = |x: u64, y: u64| energy * x * y >> 16;
        let (across, along, both) = (
            part(over[0], 256 - over[1]),
            part(256 - over[0], over[1]),
            part(over[0], over[1]),
        );
        match k {
            0 => (own, energy - across - along - both),
            1 => (self.quad_in(root, [beside[0], uv[1]]).0, across),
            2 => (self.quad_in(root, [uv[0], beside[1]]).0, along),
            _ => (self.quad_in(root, beside).0, both),
        }
    }

    pub fn nodes(&self) -> usize {
        self.spatial.len() + self.quads.len()
    }

    fn leaf_of(&self, at: [f32; 3]) -> usize {
        let (mut lo, mut hi) = (self.low, self.high);
        let mut i = 0usize;
        while self.spatial[i].axis != LEAF {
            let n = self.spatial[i];
            let a = n.axis as usize;
            let mid = (lo[a] + hi[a]) * 0.5;
            if at[a] >= mid {
                lo[a] = mid;
                i = n.child as usize + 1;
            } else {
                hi[a] = mid;
                i = n.child as usize;
            }
        }
        i
    }

    fn quad_in(&self, root: usize, uv: [f32; 2]) -> (usize, u32) {
        let (mut i, mut depth) = (root, 0u32);
        let mut uv = uv;
        while self.quads[i].child != 0 {
            let right = uv[0] >= 0.5;
            let up = uv[1] >= 0.5;
            uv = [
                uv[0] * 2.0 - f32::from(u8::from(right)),
                uv[1] * 2.0 - f32::from(u8::from(up)),
            ];
            i = self.quads[i].child as usize + usize::from(right) + 2 * usize::from(up);
            depth += 1;
        }
        (i, depth)
    }

    fn quad_of(&self, r: &Record) -> usize {
        let root = self.spatial[self.leaf_of(r.at)].child as usize;
        self.quad_in(root, square(r.dir)).0
    }

    fn root_energies(&self, leaf_energy: &[u64]) -> Vec<u64> {
        let mut root_of = vec![0usize; self.quads.len()];
        let mut total = vec![0u64; self.quads.len()];
        for n in self.spatial.iter().filter(|n| n.axis == LEAF) {
            let root = n.child as usize;
            let mut stack = vec![root];
            while let Some(q) = stack.pop() {
                root_of[q] = root;
                let c = self.quads[q].child as usize;
                if c == 0 {
                    total[root] += leaf_energy[q];
                } else {
                    stack.extend(c..c + 4);
                }
            }
        }
        root_of.iter().map(|r| total[*r]).collect()
    }

    pub fn lobes(&self) -> Vec<usize> {
        (self.spatial.iter())
            .filter(|n| n.axis == LEAF)
            .map(|n| n.child as usize)
            .collect()
    }

    pub fn lobe_pdf(&self, lobe: usize, dir: [f32; 3]) -> f32 {
        let whole = self.quads[lobe].energy;
        if whole == 0 {
            return 1.0 / (4.0 * std::f32::consts::PI);
        }
        let (q, depth) = self.quad_in(lobe, square(dir));
        let share = self.quads[q].energy as f64 / whole as f64;
        let area = 0.25f64.powi(depth as i32);
        (share / (area * 4.0 * std::f64::consts::PI)) as f32
    }

    pub(super) fn words(&self) -> Vec<f32> {
        let quads_at = 7 + 2 * self.spatial.len();
        let corners = self.low.iter().chain(&self.high).copied();
        let spatial = (self.spatial.iter()).flat_map(|n| [f32::from(n.axis), n.child as f32]);
        let quads = (self.quads.iter()).flat_map(|q| [q.child as f32, q.energy as f32]);
        (corners.chain([quads_at as f32]))
            .chain(spatial)
            .chain(quads)
            .collect()
    }

    pub fn bytes(&self) -> Vec<u8> {
        let mut out = b"guiding-tree/1".to_vec();
        for v in self.low.iter().chain(&self.high) {
            out.extend(v.to_le_bytes());
        }
        out.extend((self.spatial.len() as u64).to_le_bytes());
        for n in &self.spatial {
            out.push(n.axis);
            out.extend(n.child.to_le_bytes());
            out.extend(n.count.to_le_bytes());
        }
        out.extend((self.quads.len() as u64).to_le_bytes());
        for q in &self.quads {
            out.extend(q.child.to_le_bytes());
            out.extend(q.energy.to_le_bytes());
        }
        out
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_tracer_and_its_training_pass_parse_and_validate() {
        let source = super::super::shader(super::super::Uses::default());
        let module = naga::front::wgsl::parse_str(&source)
            .unwrap_or_else(|e| panic!("{}", e.emit_to_string(&source)));
        assert!(module.entry_points.iter().any(|e| e.name == "train_cs"));
        naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::all(),
        )
        .validate(&module)
        .unwrap_or_else(|e| panic!("{}", e.emit_to_string(&source)));
    }
}
