use deep_canvas::ops::sqrt;

use super::track::{scattered, Broken, Rng, Tracker, MOST_SCATTERS, PATH_SURVIVAL};
use super::{Exceeded, Field, Medium, Region};
use crate::geom::{add, scale, V3};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Tally {
    count: u64,
    sum: V3,
    squares: V3,
}

impl Tally {
    pub fn add(&mut self, v: V3) {
        self.count += 1;
        for (k, x) in v.into_iter().enumerate() {
            self.sum[k] += x;
            self.squares[k] += x * x;
        }
    }

    pub fn merge(&mut self, other: &Tally) {
        self.count += other.count;
        self.sum = add(self.sum, other.sum);
        self.squares = add(self.squares, other.squares);
    }

    pub fn mean(&self) -> V3 {
        scale(self.sum, 1.0 / self.count.max(1) as f64)
    }

    pub fn error(&self) -> V3 {
        let n = self.count as f64;
        let mean = self.mean();
        std::array::from_fn(|k| {
            let spread = (self.squares[k] / n.max(1.0) - mean[k] * mean[k]).max(0.0);
            sqrt(spread / (n - 1.0).max(1.0))
        })
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Walk {
    pub transmitted: V3,
    pub scattered: V3,
    pub absorbed: V3,
    pub ended: bool,
}

fn times(a: V3, b: V3) -> V3 {
    std::array::from_fn(|k| a[k] * b[k])
}

fn most(v: V3) -> f64 {
    v[0].max(v[1]).max(v[2])
}

impl Medium {
    pub fn albedo(&self) -> V3 {
        let whole = self.extinction();
        std::array::from_fn(|k| match whole[k] > 0.0 {
            true => self.sigma_s[k] / whole[k],
            false => 0.0,
        })
    }

    fn majorant_at(&self, cell: [u32; 3]) -> f64 {
        match &self.field {
            Field::Grid(l) => f64::from(l.bounds[l.index(cell)]) * self.majorant,
            _ => self.majorant,
        }
    }

    pub fn majorants(&self, share: f64) -> Vec<f32> {
        match &self.field {
            Field::Grid(l) => l
                .bounds
                .iter()
                .map(|b| (f64::from(*b) * self.majorant * share) as f32)
                .collect(),
            _ => vec![(self.majorant * share) as f32],
        }
    }

    pub fn probed(&self, share: f64, rng: &mut Rng) -> Result<(), Exceeded> {
        let at: V3 = std::array::from_fn(|_| 2.0 * rng.unit() - 1.0);
        let half = match self.region {
            Region::Slab { bottom, top } => [top - bottom, 0.5 * (top - bottom), top - bottom],
            _ => self.half,
        };
        let center = match self.region {
            Region::Slab { bottom, top } => [self.center[0], 0.5 * (bottom + top), self.center[2]],
            _ => self.center,
        };
        let p = (0..3).fold(center, |p, k| add(p, scale(self.axes[k], at[k] * half[k])));
        let cell = match &self.field {
            Field::Grid(l) => l.cell_of(self.unit(p)),
            _ => [0; 3],
        };
        let sampled = self.density(p) * self.peak();
        let majorant = self.majorant_at(cell) * share;
        if sampled > majorant {
            return Err(Exceeded {
                item: self.item.clone(),
                cell,
                sampled,
                majorant,
            });
        }
        Ok(())
    }
}

impl Tracker<'_> {
    pub fn walk(
        &self,
        o: V3,
        d: V3,
        mut roulette: Option<&mut Rng>,
        rng: &mut Rng,
    ) -> Result<Walk, Broken> {
        let mut out = Walk::default();
        let (mut p, mut d, mut weight, mut scatters) = (o, d, [1.0; 3], 0);
        loop {
            let flight = self.collide(p, d, f64::INFINITY, rng)?;
            weight = times(weight, flight.weight);
            let Some(hit) = flight.hit else {
                if scatters == 0 {
                    out.transmitted = weight;
                } else {
                    out.scattered = weight;
                }
                return Ok(out);
            };
            let medium = &self.media[hit.medium];
            let kept = times(weight, medium.albedo());
            out.absorbed = add(out.absorbed, add(weight, scale(kept, -1.0)));
            weight = kept;
            scatters += 1;
            if scatters == MOST_SCATTERS {
                return Err(Broken::Unfinished {
                    item: medium.item.clone(),
                });
            }
            let left = most(weight);
            if left <= 0.0 {
                return Ok(out);
            }
            if let Some(r) = roulette.as_deref_mut() {
                let survives = (left * PATH_SURVIVAL).min(1.0);
                if r.unit() >= survives {
                    out.ended = true;
                    return Ok(out);
                }
                weight = scale(weight, 1.0 / survives);
            }
            p = add(p, scale(d, hit.t));
            d = scattered(medium.g, d, rng);
        }
    }
}
