use deep_canvas::ops;

use super::{gap_across, Graph, V3};

const ON: f64 = 1e-12;

pub struct Index {
    pub bucket: f64,
    cells: Vec<((i64, i64), usize)>,
    lo: (i64, i64),
    hi: (i64, i64),
}

impl Index {
    pub fn new(g: &Graph) -> Index {
        let bucket = if g.form == 0 { g.cell } else { 1.0 };
        let mut cells = Vec::with_capacity(g.nodes.len());
        let at = |v: f64| (v / bucket).floor() as i64;
        for (i, node) in g.nodes.iter().enumerate() {
            let (mut x0, mut x1, mut z0, mut z1) = (f64::MAX, f64::MIN, f64::MAX, f64::MIN);
            for v in &node.polygon {
                (x0, x1, z0, z1) = (x0.min(v[0]), x1.max(v[0]), z0.min(v[2]), z1.max(v[2]));
            }
            let (cx, cz) = if g.form == 0 {
                (at((x0 + x1) / 2.0), at((z0 + z1) / 2.0))
            } else {
                (at(x0), at(z0))
            };
            let (ex, ez) = if g.form == 0 {
                (cx, cz)
            } else {
                (at(x1), at(z1))
            };
            for x in cx..=ex {
                for z in cz..=ez {
                    cells.push(((x, z), i));
                }
            }
        }
        cells.sort_unstable();
        let lo = cells.iter().fold((i64::MAX, i64::MAX), |m, (k, _)| {
            (m.0.min(k.0), m.1.min(k.1))
        });
        let hi = cells.iter().fold((i64::MIN, i64::MIN), |m, (k, _)| {
            (m.0.max(k.0), m.1.max(k.1))
        });
        Index {
            bucket,
            cells,
            lo,
            hi,
        }
    }

    fn key(&self, p: V3) -> (i64, i64) {
        (
            (p[0] / self.bucket).floor() as i64,
            (p[2] / self.bucket).floor() as i64,
        )
    }

    pub fn ring(&self, p: V3, r: i64) -> impl Iterator<Item = usize> + '_ {
        let (x, z) = self.key(p);
        (-r..=r)
            .flat_map(move |dx| {
                (-r..=r)
                    .filter(move |dz| dx.abs() == r || dz.abs() == r)
                    .map(move |dz| (x + dx, z + dz))
            })
            .flat_map(|k| self.held(k).iter().map(|c| c.1))
    }

    fn held(&self, k: (i64, i64)) -> &[((i64, i64), usize)] {
        let from = self.cells.partition_point(|c| c.0 < k);
        let to = from + self.cells[from..].partition_point(|c| c.0 == k);
        &self.cells[from..to]
    }

    pub fn rings(&self, p: V3) -> i64 {
        let (x, z) = self.key(p);
        [
            x.saturating_sub(self.lo.0),
            self.hi.0.saturating_sub(x),
            z.saturating_sub(self.lo.1),
            self.hi.1.saturating_sub(z),
        ]
        .into_iter()
        .map(i64::saturating_abs)
        .max()
        .unwrap_or(0)
    }

    pub fn under(&self, g: &Graph, p: V3, from: f64, closed: &[bool]) -> Option<usize> {
        let mut best: Option<(usize, f64)> = None;
        for i in (0..=1).flat_map(|r| self.ring(p, r)) {
            let node = &g.nodes[i];
            let rise = (node.floor - from).abs();
            if closed[i] || rise > g.climb + 1e-6 || gap_across(&node.polygon, p) > ON {
                continue;
            }
            if best.is_none_or(|(b, r)| rise < r || (rise == r && i < b)) {
                best = Some((i, rise));
            }
        }
        best.map(|(i, _)| i)
    }
}

pub enum Off {
    Point(V3),
    Hit(V3, String),
}

pub struct Crossing {
    pub segment: usize,
    pub off: Off,
}

pub fn walk(
    g: &Graph,
    index: &Index,
    points: &[V3],
    closed: &[bool],
    sweep: &dyn Fn(V3, V3) -> Option<(V3, String)>,
    hop: &dyn Fn(usize, usize) -> bool,
) -> Option<Crossing> {
    let first = points.first()?;
    let Some(mut node) = index.under(g, *first, first[1], closed) else {
        return Some(Crossing {
            segment: 0,
            off: Off::Point(*first),
        });
    };
    let stride = if g.form == 0 { g.cell / 4.0 } else { 0.05 };
    for (segment, pair) in points.windows(2).enumerate() {
        let (a, b) = (pair[0], pair[1]);
        let run = ops::sqrt(ops::powi(b[0] - a[0], 2) + ops::powi(b[2] - a[2], 2));
        let steps = ((run / stride).ceil() as usize).max(1);
        let from = node;
        let off = (1..=steps).find_map(|s| {
            let t = s as f64 / steps as f64;
            let p = [0, 1, 2].map(|k| a[k] + t * (b[k] - a[k]));
            match index.under(g, p, g.nodes[node].floor, closed) {
                Some(next) => {
                    node = next;
                    None
                }
                None => Some(p),
            }
        });
        if let Some(p) = off {
            match index.under(g, b, b[1], closed) {
                Some(to) if hop(from, to) => {
                    node = to;
                    continue;
                }
                _ => {
                    return Some(Crossing {
                        segment,
                        off: Off::Point(p),
                    })
                }
            }
        }
        let lift = |p: V3| [p[0], p[1] + g.climb, p[2]];
        if let Some((point, hit)) = sweep(lift(a), lift(b)) {
            return Some(Crossing {
                segment,
                off: Off::Hit(point, hit),
            });
        }
    }
    None
}
