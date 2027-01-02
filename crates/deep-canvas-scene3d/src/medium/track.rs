use deep_canvas::ops::{cos, log, sin, sqrt, TAU};

use super::{Exceeded, Medium};
use crate::geom::{add, dot, scale, V3};

pub const MOST_CANDIDATES: u32 = 65_536;
pub(crate) const MOST_SCATTERS: u32 = 262_144;
const NOTHING: f64 = 1e-12;
pub(crate) const PATH_SURVIVAL: f64 = 0.95;

#[derive(Clone, Debug)]
pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64, stream: u64) -> Rng {
        let mut r = Rng(seed ^ stream.wrapping_mul(0xa076_1d64_78bd_642f));
        r.bits();
        r
    }

    fn bits(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }

    pub fn unit(&mut self) -> f64 {
        (self.bits() >> 11) as f64 / 9_007_199_254_740_992.0
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Broken {
    Exceeded(Exceeded),
    Unfinished { item: String },
}

struct Cells {
    cell: [i64; 3],
    step: [i64; 3],
    next: V3,
    delta: V3,
}

struct Cursor<'a> {
    medium: &'a Medium,
    share: f64,
    t: f64,
    end: f64,
    bound: f64,
    cells: Option<Cells>,
}

impl<'a> Cursor<'a> {
    fn new(medium: &'a Medium, o: V3, d: V3, reach: f64, share: f64) -> Option<Cursor<'a>> {
        let [start, end] = medium.span(o, d)?;
        let end = end.min(reach).min(start + medium.followed());
        if end <= start {
            return None;
        }
        let mut c = Cursor {
            medium,
            share,
            t: start,
            end,
            bound: medium.majorant * share,
            cells: None,
        };
        if let Some(l) = medium.field.cells() {
            let dims = l.extent;
            let at = medium.unit(add(o, scale(d, start)));
            let cell = l.cell_of(at).map(i64::from);
            let along: V3 =
                std::array::from_fn(|k| 0.5 * dot(d, medium.axes[k]) / medium.half[k] * dims[k]);
            c.cells = Some(Cells {
                cell,
                step: along.map(|v| if v > 0.0 { 1 } else { -1 }),
                next: std::array::from_fn(|k| {
                    if along[k].abs() < 1e-12 {
                        return f64::INFINITY;
                    }
                    let face = cell[k] as f64 + if along[k] > 0.0 { 1.0 } else { 0.0 };
                    start + (face - at[k] * dims[k]) / along[k]
                }),
                delta: along.map(|v| {
                    if v.abs() < 1e-12 {
                        f64::INFINITY
                    } else {
                        1.0 / v.abs()
                    }
                }),
            });
            c.bound = c.cell_bound();
        }
        Some(c)
    }

    fn cell(&self) -> [u32; 3] {
        self.cells
            .as_ref()
            .map_or([0; 3], |c| c.cell.map(|v| v as u32))
    }

    fn cell_bound(&self) -> f64 {
        self.medium.field.cells().map_or(self.bound, |l| {
            l.bound(self.cell()) * self.medium.majorant * self.share
        })
    }

    fn crossed(&mut self) -> bool {
        let Some(c) = self.cells.as_mut() else {
            return false;
        };
        let k = (0..3).fold(0, |a, b| if c.next[b] < c.next[a] { b } else { a });
        if c.next[k] >= self.end {
            return false;
        }
        self.t = c.next[k].max(self.t);
        c.next[k] += c.delta[k];
        c.cell[k] += c.step[k];
        let Some(l) = self.medium.field.cells() else {
            return false;
        };
        if c.cell[k] < 0 || c.cell[k] >= i64::from(l.count[k]) {
            return false;
        }
        self.bound = self.cell_bound();
        true
    }

    fn advance(&mut self, rng: &mut Rng) -> bool {
        loop {
            let exit = self.cells.as_ref().map_or(self.end, |c| {
                c.next.iter().copied().fold(self.end, f64::min)
            });
            if self.bound > 0.0 {
                let t = self.t - log(1.0 - rng.unit()) / self.bound;
                if t < exit {
                    self.t = t;
                    return true;
                }
            }
            if !self.crossed() {
                self.t = f64::INFINITY;
                return false;
            }
        }
    }

    fn sampled(&self, o: V3, d: V3) -> Result<V3, Broken> {
        let at = add(o, scale(d, self.t));
        let voxel = self.medium.unit(at).map(|u| (u * 256.0).floor() as i64);
        let skipped = (0..3).any(|k| dot(d, self.medium.axes[k]) < 0.0 && voxel[k] % 8 == 7);
        let density = if skipped { 0.0 } else { self.medium.density(at) };
        let sigma = scale(self.medium.extinction(), density);
        let most = sigma[0].max(sigma[1]).max(sigma[2]);
        if most > self.bound {
            return Err(Broken::Exceeded(Exceeded {
                item: self.medium.item.clone(),
                cell: self.cell(),
                sampled: most,
                majorant: self.bound,
            }));
        }
        Ok(sigma)
    }
}

pub struct Tracker<'a> {
    pub media: &'a [Medium],
    pub majorant_share: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Flight {
    pub weight: V3,
    pub hit: Option<Collision>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Collision {
    pub t: f64,
    pub medium: usize,
}

impl Tracker<'_> {
    fn cursors(&self, o: V3, d: V3, reach: f64, rng: &mut Rng) -> Vec<(usize, Cursor<'_>)> {
        self.media
            .iter()
            .enumerate()
            .filter_map(|(k, m)| Some((k, Cursor::new(m, o, d, reach, self.majorant_share)?)))
            .filter_map(|(k, mut c)| c.advance(rng).then_some((k, c)))
            .collect()
    }

    fn candidates(
        &self,
        (o, d, reach): (V3, V3, f64),
        rng: &mut Rng,
        mut candidate: impl FnMut(usize, &Cursor<'_>, V3, &mut Rng) -> Option<V3>,
    ) -> Result<u64, Broken> {
        let mut cursors = self.cursors(o, d, reach, rng);
        for looked_up in 0..MOST_CANDIDATES {
            let Some(at) =
                (0..cursors.len()).min_by(|a, b| cursors[*a].1.t.total_cmp(&cursors[*b].1.t))
            else {
                return Ok(looked_up.into());
            };
            let (k, c) = &mut cursors[at];
            let sigma = c.sampled(o, d)?;
            let Some(left) = candidate(*k, c, sigma, rng) else {
                return Ok(u64::from(looked_up) + 1);
            };
            let mut takes = c.medium.extinction().into_iter().zip(left);
            if !takes.any(|(s, w)| s > 0.0 && w > NOTHING) || !c.advance(rng) {
                cursors.swap_remove(at);
            }
        }
        Err(Broken::Unfinished {
            item: cursors
                .first()
                .map(|(_, c)| c.medium.item.clone())
                .unwrap_or_default(),
        })
    }

    pub fn collide(&self, o: V3, d: V3, reach: f64, rng: &mut Rng) -> Result<Flight, Broken> {
        let mut out = Flight {
            weight: [1.0; 3],
            hit: None,
        };
        self.candidates((o, d, reach), rng, |k, c, sigma, rng| {
            let mean = dot(out.weight, sigma) / 3.0;
            let real = rng.unit() * c.bound < mean;
            for (w, s) in out.weight.iter_mut().zip(sigma) {
                *w *= if real {
                    s / mean
                } else {
                    (c.bound - s) / (c.bound - mean)
                };
            }
            if real {
                out.hit = Some(Collision { t: c.t, medium: k });
            }
            (!real).then_some(out.weight)
        })?;
        Ok(out)
    }

    pub fn transmittance(&self, o: V3, d: V3, reach: f64, rng: &mut Rng) -> Result<V3, Broken> {
        self.looked_up(o, d, reach, rng).map(|(through, _)| through)
    }

    pub fn looked_up(&self, o: V3, d: V3, reach: f64, rng: &mut Rng) -> Result<(V3, u64), Broken> {
        let mut through = [1.0; 3];
        let lookups = self.candidates((o, d, reach), rng, |_, c, sigma, _| {
            for (t, s) in through.iter_mut().zip(sigma) {
                *t *= 1.0 - s / c.bound;
            }
            Some(through)
        })?;
        Ok((through, lookups))
    }
}

pub fn phase(g: f64, cosine: f64) -> f64 {
    let d = 1.0 + g * g - 2.0 * g * cosine;
    (1.0 - g * g) / (2.0 * TAU * d * sqrt(d.max(1e-6)))
}

pub fn scattered(g: f64, d: V3, rng: &mut Rng) -> V3 {
    let (u, v) = (rng.unit(), rng.unit());
    let z = if g.abs() < 1e-3 {
        1.0 - 2.0 * u
    } else {
        let s = (1.0 - g * g) / (1.0 - g + 2.0 * g * u);
        ((1.0 + g * g - s * s) / (2.0 * g)).clamp(-1.0, 1.0)
    };
    turned(d, z, TAU * v)
}

pub fn turned(d: V3, z: f64, phi: f64) -> V3 {
    let r = sqrt((1.0 - z * z).max(0.0));
    let sign = if d[2] >= 0.0 { 1.0 } else { -1.0 };
    let a = -1.0 / (sign + d[2]);
    let b = d[0] * d[1] * a;
    let x = [1.0 + sign * d[0] * d[0] * a, sign * b, -sign * d[0]];
    let y = [b, sign + d[1] * d[1] * a, -d[1]];
    add(
        add(scale(x, r * cos(phi)), scale(y, r * sin(phi))),
        scale(d, z),
    )
}
