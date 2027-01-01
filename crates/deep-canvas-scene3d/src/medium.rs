use std::sync::Arc;

use deep_canvas::ops::sqrt;
use sha2::{Digest, Sha256};

use crate::geom::{dot, scale, sub, V3};
use crate::scene::Scene;
use crate::volume::{Kind, Noise, Shape, Volume};
use bricks::Bricks;

pub mod bricks;
pub mod estimate;
pub mod reference;
pub mod track;

pub const CLOUD_PHASE: f64 = 0.3;
const OUTWARD: f64 = 1.0 + 1.0 / 262_144.0;
const FOLLOWED: f64 = 16_384.0;
const OCTAVES: [(f64, f64); 3] = [(0.5714, 1.0), (0.2857, 2.03), (0.1429, 4.01)];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Proof {
    Exact,
    Procedural,
    Trilinear,
}

impl Proof {
    pub fn name(self) -> &'static str {
        match self {
            Proof::Exact => "exact",
            Proof::Procedural => "procedural",
            Proof::Trilinear => "trilinear",
        }
    }

    pub fn named(name: &str) -> Option<Proof> {
        [Proof::Exact, Proof::Procedural, Proof::Trilinear]
            .into_iter()
            .find(|p| p.name() == name)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Region {
    Box,
    Ellipsoid,
    World { reach: f64 },
    Slab { bottom: f64, top: f64 },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Lattice {
    pub sha: String,
    pub dims: [u32; 3],
    pub values: Arc<[f32]>,
    pub bounds: Arc<[f32]>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Field {
    Even,
    Shaped { edge: f64, noise: Option<Noise> },
    Cloud { coverage: f64, noise: Noise },
    Grid(Lattice),
    Bricks(Bricks),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Medium {
    pub item: String,
    pub sigma_a: V3,
    pub sigma_s: V3,
    pub emission: V3,
    pub g: f64,
    pub center: V3,
    pub axes: [V3; 3],
    pub half: V3,
    pub region: Region,
    pub field: Field,
    pub proof: Proof,
    pub majorant: f64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Overflow {
    pub item: String,
    pub cell: [u32; 3],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Exceeded {
    pub item: String,
    pub cell: [u32; 3],
    pub sampled: f64,
    pub majorant: f64,
}

pub(crate) fn hash3(p: [i64; 3], seed: u32) -> f64 {
    let mul = |v: i64, m: u32| (v as i32 as u32).wrapping_mul(m);
    let mut h = mul(p[0], 73_856_093)
        ^ mul(p[1], 19_349_663)
        ^ mul(p[2], 83_492_791)
        ^ seed.wrapping_mul(2_654_435_761);
    h = (h ^ (h >> 16)).wrapping_mul(0x045d_9f3b);
    h = (h ^ (h >> 16)).wrapping_mul(0x045d_9f3b);
    h ^= h >> 16;
    f64::from(h & 0x00ff_ffff) / 16_777_216.0
}

fn mix(a: f64, b: f64, t: f64) -> f64 {
    a + (b - a) * t
}

fn smooth(t: f64) -> f64 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn corners(at: impl Fn([i64; 3]) -> f64, i: [i64; 3], w: V3) -> f64 {
    let x = |y: i64, z: i64| {
        mix(
            at([i[0], i[1] + y, i[2] + z]),
            at([i[0] + 1, i[1] + y, i[2] + z]),
            w[0],
        )
    };
    mix(
        mix(x(0, 0), x(1, 0), w[1]),
        mix(x(0, 1), x(1, 1), w[1]),
        w[2],
    )
}

fn value_noise(p: V3, seed: u32) -> f64 {
    let base = p.map(f64::floor);
    let w = std::array::from_fn(|k| smooth(p[k] - base[k]));
    corners(|i| hash3(i, seed), base.map(|v| v as i64), w)
}

fn fbm(p: V3, seed: u32) -> f64 {
    OCTAVES
        .iter()
        .enumerate()
        .map(|(k, (a, f))| a * value_noise(scale(p, *f), seed.wrapping_add(k as u32)))
        .sum()
}

fn noise_seed(n: &Noise) -> u32 {
    n.seed % 65_536
}

fn trilinear(dims: [u32; 3], unit: V3, node: impl Fn([usize; 3]) -> f64) -> f64 {
    let g: V3 = std::array::from_fn(|k| unit[k] * f64::from(dims[k]) - 0.5);
    let base = g.map(f64::floor);
    let w = std::array::from_fn(|k| g[k] - base[k]);
    let held = |i: [i64; 3]| {
        node(std::array::from_fn(|k| {
            i[k].clamp(0, i64::from(dims[k]) - 1) as usize
        }))
    };
    corners(held, base.map(|v| v as i64), w)
}

#[derive(Clone, Copy)]
pub(crate) struct Cells<'a> {
    pub(crate) count: [u32; 3],
    pub(crate) extent: V3,
    bounds: &'a [f32],
}

impl Cells<'_> {
    pub(crate) fn cell_of(&self, unit: V3) -> [u32; 3] {
        std::array::from_fn(|k| {
            (unit[k] * self.extent[k])
                .floor()
                .clamp(0.0, f64::from(self.count[k]) - 1.0) as u32
        })
    }

    pub(crate) fn bound(&self, cell: [u32; 3]) -> f64 {
        let [x, y, z] = cell.map(|c| c as usize);
        let [w, h, _] = self.count.map(|c| c as usize);
        f64::from(self.bounds[x + w * (y + h * z)])
    }
}

impl Field {
    pub(crate) fn cells(&self) -> Option<Cells<'_>> {
        match self {
            Field::Grid(l) => Some(Cells {
                count: l.dims,
                extent: l.dims.map(f64::from),
                bounds: &l.bounds,
            }),
            Field::Bricks(b) => Some(Cells {
                count: b.counts(),
                extent: b.dims.map(|d| f64::from(d) / 8.0),
                bounds: &b.bounds,
            }),
            _ => None,
        }
    }
}

impl Lattice {
    fn node(&self, at: [usize; 3]) -> f64 {
        let (w, h) = (self.dims[0] as usize, self.dims[1] as usize);
        f64::from(self.values[at[0] + w * (at[1] + h * at[2])])
    }

    fn hulls(&self) -> Vec<f32> {
        let dims = self.dims.map(|d| d as usize);
        let strides = [1, dims[0], dims[0] * dims[1]];
        let mut most = self.values.to_vec();
        for axis in 0..3 {
            let from = most.clone();
            for (i, m) in most.iter_mut().enumerate() {
                let at = i / strides[axis] % dims[axis];
                if at > 0 {
                    *m = m.max(from[i - strides[axis]]);
                }
                if at + 1 < dims[axis] {
                    *m = m.max(from[i + strides[axis]]);
                }
            }
        }
        most
    }

    pub fn read(&self, unit: V3) -> f64 {
        trilinear(self.dims, unit, |at| self.node(at))
    }
}

fn outward(v: f64) -> Option<f32> {
    let bound = (v * OUTWARD) as f32;
    let bound = if v > 0.0 { bound.next_up() } else { bound };
    bound.is_finite().then_some(bound)
}

fn cell_in(dims: [u32; 3], i: usize) -> [u32; 3] {
    let i = i as u32;
    [i % dims[0], i / dims[0] % dims[1], i / dims[0] / dims[1]]
}

impl Medium {
    pub fn extinction(&self) -> V3 {
        std::array::from_fn(|k| self.sigma_a[k] + self.sigma_s[k])
    }

    pub fn peak(&self) -> f64 {
        self.extinction().into_iter().fold(0.0, f64::max)
    }

    pub fn mean(&self) -> f64 {
        self.extinction().iter().sum::<f64>() / 3.0
    }

    pub fn local(&self, p: V3) -> V3 {
        let r = sub(p, self.center);
        std::array::from_fn(|k| dot(r, self.axes[k]) / self.half[k])
    }

    pub fn unit(&self, p: V3) -> V3 {
        self.local(p).map(|v| 0.5 * v + 0.5)
    }

    pub fn density(&self, p: V3) -> f64 {
        let q = self.local(p);
        let reach = match self.region {
            Region::Box => q.iter().fold(0.0, |m: f64, v| m.max(v.abs())),
            Region::Ellipsoid => sqrt(dot(q, q)),
            Region::World { .. } => 0.0,
            Region::Slab { bottom, top } => {
                if p[1] < bottom || p[1] > top {
                    2.0
                } else {
                    0.0
                }
            }
        };
        if reach > 1.0 {
            return 0.0;
        }
        match &self.field {
            Field::Even => 1.0,
            Field::Shaped { edge, noise } => {
                let soft = match (self.region, *edge > 0.0) {
                    (Region::Box | Region::Ellipsoid, true) => smooth((1.0 - reach) / edge),
                    _ => 1.0,
                };
                let varied = noise.as_ref().map_or(1.0, |n| {
                    let at = scale(p, 1.0 / n.scale);
                    let at = [at[0] + n.drift / n.scale, at[1], at[2]];
                    1.0 - n.amount + n.amount * fbm(at, noise_seed(n))
                });
                soft * varied
            }
            Field::Cloud { coverage, noise } => {
                let Region::Slab { bottom, top } = self.region else {
                    return 0.0;
                };
                let h = ((p[1] - bottom) / (top - bottom)).clamp(0.0, 1.0);
                let profile = smooth(h / 0.15) * (1.0 - smooth((h - 0.6) / 0.4));
                let at = scale([p[0] + noise.drift, p[1], p[2]], 1.0 / noise.scale);
                let n = fbm(at, noise_seed(noise)) * profile;
                ((n - (1.0 - coverage)) / coverage.max(1e-3)).clamp(0.0, 1.0)
            }
            Field::Grid(lattice) => lattice.read(self.unit(p)),
            Field::Bricks(bricks) => bricks.read_at(self.unit(p)),
        }
    }

    pub fn followed(&self) -> f64 {
        match (&self.field, self.region) {
            (Field::Even | Field::Grid(_) | Field::Bricks(_), _)
            | (_, Region::Box | Region::Ellipsoid) => f64::INFINITY,
            _ => FOLLOWED / self.majorant,
        }
    }

    pub fn span(&self, o: V3, d: V3) -> Option<[f64; 2]> {
        let r = sub(o, self.center);
        let lo: V3 = std::array::from_fn(|k| dot(r, self.axes[k]) / self.half[k]);
        let ld: V3 = std::array::from_fn(|k| dot(d, self.axes[k]) / self.half[k]);
        let slab = |span: Option<[f64; 2]>, o: f64, d: f64, a: f64, b: f64| {
            let [t0, t1] = span?;
            if d.abs() < 1e-12 {
                return (a..=b).contains(&o).then_some([t0, t1]);
            }
            let (x, y) = ((a - o) / d, (b - o) / d);
            Some([t0.max(x.min(y)), t1.min(x.max(y))])
        };
        let whole = Some([0.0, f64::INFINITY]);
        let span = match self.region {
            Region::World { reach } => Some([0.0, reach]),
            Region::Slab { bottom, top } => slab(whole, o[1], d[1], bottom, top),
            Region::Box => (0..3).fold(whole, |s, k| slab(s, lo[k], ld[k], -1.0, 1.0)),
            Region::Ellipsoid => {
                let (a, b) = (dot(ld, ld), dot(lo, ld));
                let disc = b * b - a * (dot(lo, lo) - 1.0);
                (disc > 0.0 && a > 0.0).then(|| {
                    let s = sqrt(disc);
                    [((-b - s) / a).max(0.0), (-b + s) / a]
                })
            }
        };
        span.filter(|[a, b]| b > a)
    }

    pub fn proved(mut self) -> Result<Medium, Overflow> {
        let item = self.item.clone();
        let over = |cell| Overflow {
            item: item.clone(),
            cell,
        };
        let peak = self.peak();
        let majorant = match self.proof {
            Proof::Exact => Some(peak),
            Proof::Procedural | Proof::Trilinear => outward(peak).map(f64::from),
        }
        .filter(|m| *m <= f64::from(f32::MAX))
        .ok_or_else(|| over([0; 3]))?;
        self.majorant = majorant;
        let bounded = |hulls: Vec<f32>, count: [u32; 3]| {
            let bounds = hulls.into_iter().enumerate().map(|(i, v)| {
                outward(f64::from(v))
                    .filter(|b| outward(f64::from(*b) * majorant).is_some())
                    .ok_or_else(|| over(cell_in(count, i)))
            });
            bounds.collect::<Result<Arc<[f32]>, _>>()
        };
        match &mut self.field {
            Field::Grid(l) => l.bounds = bounded(l.hulls(), l.dims)?,
            Field::Bricks(b) => b.bounds = bounded(b.hulls(), b.counts())?,
            _ => {}
        }
        Ok(self)
    }

    pub fn identity(&self) -> String {
        let mut h = Sha256::new();
        let mut words: Vec<f64> = Vec::new();
        let mut put = |v: &[f64]| words.extend(v.iter().map(|x| x + 0.0));
        put(&self.sigma_a);
        put(&self.sigma_s);
        put(&self.emission);
        put(&[self.g]);
        put(&self.center);
        self.axes.iter().for_each(|a| put(a));
        put(&self.half);
        match self.region {
            Region::Box => put(&[0.0]),
            Region::Ellipsoid => put(&[1.0]),
            Region::World { reach } => put(&[2.0, reach.min(f64::MAX)]),
            Region::Slab { bottom, top } => put(&[3.0, bottom, top]),
        }
        let noise = |n: &Noise| [n.scale, n.amount, n.drift, f64::from(noise_seed(n))];
        match &self.field {
            Field::Even => put(&[0.0]),
            Field::Shaped { edge, noise: n } => {
                put(&[1.0, *edge]);
                put(&n.as_ref().map_or([1.0, 0.0, 0.0, 0.0], noise));
            }
            Field::Cloud { coverage, noise: n } => {
                put(&[2.0, *coverage]);
                put(&noise(n));
            }
            Field::Grid(l) => {
                put(&[3.0]);
                put(&l.dims.map(f64::from));
            }
            Field::Bricks(b) => {
                put(&[4.0]);
                put(&b.dims.map(f64::from));
            }
        }
        for w in words {
            h.update(w.to_le_bytes());
        }
        match &self.field {
            Field::Grid(l) => h.update(l.sha.as_bytes()),
            Field::Bricks(b) => h.update(b.sha.as_bytes()),
            _ => {}
        }
        h.update(self.proof.name().as_bytes());
        crate::bake::hex(&h.finalize())
    }
}

fn split(density: f64, albedo: V3) -> (V3, V3) {
    (
        albedo.map(|a| density * (1.0 - a)),
        albedo.map(|a| density * a),
    )
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Identity {
    pub item: String,
    pub hash: String,
    pub majorant: Proof,
}

pub fn identities(scene: &Scene) -> Vec<Identity> {
    records(scene)
        .into_iter()
        .map(|m| Identity {
            hash: m.identity(),
            majorant: m.proof,
            item: m.item,
        })
        .collect()
}

pub fn records(scene: &Scene) -> Vec<Medium> {
    let reach = (scene.sky.as_ref())
        .and_then(|s| s.froxels)
        .map_or(f64::INFINITY, |f| f.range);
    let mut media: Vec<Medium> = (scene.media.items.iter())
        .filter(|_| scene.media.drawn)
        .filter_map(Volume::record)
        .collect();
    for m in &mut media {
        if let Region::World { reach: r } = &mut m.region {
            *r = reach;
        }
    }
    media
}

impl Volume {
    pub fn record(&self) -> Option<Medium> {
        let mut m = Medium {
            item: self.id.clone(),
            sigma_a: [0.0; 3],
            sigma_s: [0.0; 3],
            emission: [0.0; 3],
            g: 0.0,
            center: self.center,
            axes: self.axes,
            half: [1.0; 3],
            region: Region::Box,
            field: Field::Even,
            proof: Proof::Exact,
            majorant: 0.0,
        };
        match &self.kind {
            Kind::Fog(f) => {
                (m.sigma_a, m.sigma_s) = split(f.density, f.albedo);
                m.emission = f.emission;
                m.half = scale(f.size, 0.5);
                m.region = match f.shape {
                    Shape::Box => Region::Box,
                    Shape::Ellipsoid => Region::Ellipsoid,
                    Shape::World => Region::World {
                        reach: f64::INFINITY,
                    },
                };
                let noise = f.noise.filter(|n| n.amount > 0.0);
                let soft = f.edge > 0.0 && f.shape != Shape::World;
                if soft || noise.is_some() {
                    m.field = Field::Shaped {
                        edge: f.edge,
                        noise,
                    };
                    m.proof = Proof::Procedural;
                }
            }
            Kind::Cloud(c) => {
                m.sigma_s = [c.density; 3];
                m.g = CLOUD_PHASE;
                m.region = Region::Slab {
                    bottom: c.bottom,
                    top: c.top,
                };
                m.proof = Proof::Procedural;
                match c.noise.filter(|_| c.coverage > 0.0) {
                    Some(noise) => {
                        m.field = Field::Cloud {
                            coverage: c.coverage,
                            noise,
                        };
                    }
                    None => m.sigma_s = [c.density * c.coverage; 3],
                }
            }
            Kind::Smoke(s) => {
                let grid = s.values.as_ref()?;
                m.sigma_s = [s.density; 3];
                m.half = scale(s.size, 0.5);
                m.field = Field::Grid(Lattice {
                    sha: grid.sha.clone(),
                    dims: s.dims?,
                    values: grid.values.clone(),
                    bounds: Arc::from([]),
                });
                m.proof = Proof::Trilinear;
            }
            Kind::Sparse(s, bricks) => {
                m.sigma_s = [s.density; 3];
                m.half = scale(s.size, 0.5);
                m.field = Field::Bricks(bricks.clone());
                m.proof = Proof::Trilinear;
            }
            Kind::Data(_) => return None,
        }
        if let Some(o) = self.optics {
            m.g = o.g;
            let scaled = match &self.kind {
                Kind::Fog(f) => f.density,
                Kind::Cloud(c) if m.field == Field::Even => c.density * c.coverage,
                Kind::Cloud(c) => c.density,
                Kind::Smoke(s) | Kind::Sparse(s, _) => s.density,
                Kind::Data(_) => return None,
            };
            m.sigma_a = scale(o.sigma_a, scaled);
            m.sigma_s = scale(o.sigma_s, scaled);
        }
        Some(m)
    }
}
