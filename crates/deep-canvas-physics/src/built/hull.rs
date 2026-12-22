use std::collections::BTreeSet;

use super::geom::{add, closest_on_triangle, cross, dot, length, order, scaled, sub, unit, V3};

pub const MAX_POINTS: usize = 64;

#[derive(Clone, Debug)]
pub struct Face {
    pub v: [usize; 3],
    pub n: V3,
    pub d: f64,
}

#[derive(Clone, Debug)]
pub struct Hull {
    pub points: Vec<V3>,
    pub faces: Vec<Face>,
}

struct Working {
    v: [usize; 3],
    n: V3,
    d: f64,
    alive: bool,
    outside: Vec<usize>,
}

type Cell = [i128; 3];

fn between(a: Cell, b: Cell) -> Cell {
    [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
}

fn area(cells: &[Cell], [a, b, c]: [usize; 3]) -> Cell {
    let [ux, uy, uz] = between(cells[a], cells[b]);
    let [vx, vy, vz] = between(cells[a], cells[c]);
    [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
}

fn volume(cells: &[Cell], v: [usize; 3], i: usize) -> i128 {
    let (n, w) = (area(cells, v), between(cells[v[0]], cells[i]));
    n[0] * w[0] + n[1] * w[1] + n[2] * w[2]
}

fn largest_power_of_two_within(x: f64) -> f64 {
    f64::from_bits(x.to_bits() & (0xfff << 52))
}

pub fn tolerance(points: &[V3]) -> f64 {
    let scale = points
        .iter()
        .flat_map(|p| p.iter().map(|c| c.abs()))
        .fold(1.0f64, f64::max);
    1e-9 * scale
}

pub fn unique(points: &[V3]) -> Vec<V3> {
    let mut p: Vec<V3> = points
        .iter()
        .filter(|q| q.iter().all(|c| c.is_finite()))
        .map(|q| q.map(|c| c + 0.0))
        .collect();
    p.sort_by(order);
    p.dedup_by(|a, b| a == b);
    p
}

fn farthest(p: &[V3], score: impl Fn(V3) -> f64) -> (usize, f64) {
    let mut best = (0, f64::NEG_INFINITY);
    for (i, q) in p.iter().enumerate() {
        let s = score(*q);
        if s > best.1 {
            best = (i, s);
        }
    }
    best
}

pub fn hull(input: &[V3]) -> Option<Hull> {
    let p = unique(input);
    if p.len() < 4 {
        return None;
    }
    let eps = tolerance(&p);
    let i0 = 0;
    let (i1, d1) = farthest(&p, |q| length(sub(q, p[i0])));
    if d1 <= eps {
        return None;
    }
    let axis = sub(p[i1], p[i0]);
    let (i2, d2) = farthest(&p, |q| length(cross(axis, sub(q, p[i0]))) / length(axis));
    if d2 <= eps {
        return None;
    }
    let n = unit(cross(axis, sub(p[i2], p[i0])))?;
    let (i3, d3) = farthest(&p, |q| dot(n, sub(q, p[i0])).abs());
    if d3 <= eps {
        return None;
    }
    let cell = largest_power_of_two_within(eps);
    let cells: Vec<Cell> = p
        .iter()
        .map(|q| q.map(|c| (c / cell).round() as i128))
        .collect();
    if volume(&cells, [i0, i1, i2], i3) == 0 {
        return None;
    }
    let working = |v: [usize; 3]| {
        let n = unit(area(&cells, v).map(|c| c as f64)).unwrap_or([0.0; 3]);
        Working {
            v,
            n,
            d: dot(n, p[v[0]]),
            alive: true,
            outside: Vec::new(),
        }
    };
    let above = |f: &Working, i: usize| {
        let s = dot(f.n, p[i]) - f.d;
        match s.abs() > 2.0 * eps {
            true => s > 0.0,
            false => volume(&cells, f.v, i) > 0,
        }
    };
    let simplex = [i0, i1, i2, i3];
    let mut faces: Vec<Working> = [
        [i0, i1, i2, i3],
        [i0, i3, i1, i2],
        [i0, i2, i3, i1],
        [i1, i3, i2, i0],
    ]
    .map(
        |[a, b, c, other]| match volume(&cells, [a, b, c], other) > 0 {
            true => working([a, c, b]),
            false => working([a, b, c]),
        },
    )
    .into();
    for i in (0..p.len()).filter(|i| !simplex.contains(i)) {
        if let Some(f) = faces.iter_mut().find(|f| above(f, i)) {
            f.outside.push(i);
        }
    }
    while let Some(f) = faces.iter().position(|f| f.alive && !f.outside.is_empty()) {
        let face = &faces[f];
        let apex = *face
            .outside
            .iter()
            .fold(None, |best: Option<(&usize, f64)>, i| {
                let s = dot(face.n, p[*i]) - face.d;
                match best {
                    Some((_, b)) if b >= s => best,
                    _ => Some((i, s)),
                }
            })?
            .0;
        let visible: Vec<usize> = (0..faces.len())
            .filter(|&k| faces[k].alive && above(&faces[k], apex))
            .collect();
        let edges: BTreeSet<(usize, usize)> = visible
            .iter()
            .flat_map(|&k| {
                let v = faces[k].v;
                [(v[0], v[1]), (v[1], v[2]), (v[2], v[0])]
            })
            .collect();
        let mut horizon = Vec::new();
        let mut orphans = Vec::new();
        for &k in &visible {
            let v = faces[k].v;
            for (a, b) in [(v[0], v[1]), (v[1], v[2]), (v[2], v[0])] {
                if !edges.contains(&(b, a)) {
                    horizon.push((a, b));
                }
            }
            faces[k].alive = false;
            orphans.extend(faces[k].outside.drain(..).filter(|&i| i != apex));
        }
        let first = faces.len();
        faces.extend(horizon.into_iter().map(|(a, b)| working([a, b, apex])));
        for i in orphans {
            if let Some(f) = faces[first..].iter_mut().find(|f| above(f, i)) {
                f.outside.push(i);
            }
        }
    }
    let mut used: Vec<usize> = faces.iter().filter(|f| f.alive).flat_map(|f| f.v).collect();
    used.sort_unstable();
    used.dedup();
    let at = |i: usize| used.binary_search(&i).expect("a used vertex");
    Some(Hull {
        points: used.iter().map(|&i| p[i]).collect(),
        faces: faces
            .iter()
            .filter(|f| f.alive)
            .map(|f| Face {
                v: f.v.map(at),
                n: f.n,
                d: f.d,
            })
            .collect(),
    })
}

impl Hull {
    pub fn ends(&self) -> [V3; 2] {
        [f64::min, f64::max].map(|far: fn(f64, f64) -> f64| {
            let each = self.points.iter().copied();
            each.reduce(|a, b| [0, 1, 2].map(|k| far(a[k], b[k])))
                .unwrap_or_default()
        })
    }

    pub fn thickness(&self) -> f64 {
        let through = |f: &Face| {
            let far = self.points.iter().map(|q| f.d - dot(f.n, *q));
            far.fold(0.0, f64::max)
        };
        self.faces.iter().map(through).fold(f64::INFINITY, f64::min)
    }

    pub fn volume(&self) -> f64 {
        let cone = |f: &Face| {
            let [a, b, c] = f.v.map(|i| sub(self.points[i], self.points[0]));
            dot(a, cross(b, c)) / 6.0
        };
        self.faces.iter().map(cone).sum()
    }

    pub fn outside(&self, q: V3) -> f64 {
        self.faces
            .iter()
            .map(|f| dot(f.n, q) - f.d)
            .fold(f64::NEG_INFINITY, f64::max)
    }

    pub fn distance(&self, q: V3) -> f64 {
        if self.outside(q) <= 0.0 {
            return 0.0;
        }
        self.faces
            .iter()
            .map(|f| {
                let [a, b, c] = f.v.map(|i| self.points[i]);
                length(sub(q, closest_on_triangle(q, a, b, c)))
            })
            .fold(f64::INFINITY, f64::min)
    }

    pub fn depth(&self, q: V3) -> f64 {
        (-self.outside(q)).max(0.0)
    }
}

pub fn planes(h: &Hull) -> Vec<(V3, f64)> {
    let eps = tolerance(&h.points) * 1e3;
    let mut out: Vec<(V3, f64)> = Vec::new();
    for f in &h.faces {
        if !out
            .iter()
            .any(|(n, d)| dot(*n, f.n) > 1.0 - 1e-12 && (d - f.d).abs() <= eps)
        {
            out.push((f.n, f.d));
        }
    }
    out
}

pub fn corners(planes: &[(V3, f64)], eps: f64) -> Option<Vec<V3>> {
    let mut out = Vec::new();
    for i in 0..planes.len() {
        for j in i + 1..planes.len() {
            for k in j + 1..planes.len() {
                let [(a, da), (b, db), (c, dc)] = [planes[i], planes[j], planes[k]];
                let det = dot(a, cross(b, c));
                if det.abs() < 1e-12 {
                    continue;
                }
                let q = scaled(
                    add(
                        add(scaled(cross(b, c), da), scaled(cross(c, a), db)),
                        scaled(cross(a, b), dc),
                    ),
                    1.0 / det,
                );
                if planes.iter().all(|(n, d)| dot(*n, q) - d <= eps) {
                    out.push(q);
                }
            }
        }
    }
    hull(&out).map(|h| h.points)
}

pub fn outer(points: &[V3]) -> Option<Vec<V3>> {
    let full = hull(points)?;
    if full.points.len() <= MAX_POINTS {
        return Some(full.points);
    }
    let eps = tolerance(&full.points) * 1e3;
    let all = planes(&full);
    let reach = |e: V3| {
        full.points
            .iter()
            .map(|q| dot(e, *q))
            .fold(f64::NEG_INFINITY, f64::max)
    };
    let mut kept: Vec<(V3, f64)> = [
        [1.0, 0.0, 0.0],
        [-1.0, 0.0, 0.0],
        [0.0, 1.0, 0.0],
        [0.0, -1.0, 0.0],
        [0.0, 0.0, 1.0],
        [0.0, 0.0, -1.0],
    ]
    .map(|e| (e, reach(e)))
    .to_vec();
    let mut best = corners(&kept, eps)?;
    loop {
        let worst = all
            .iter()
            .map(|(n, d)| {
                (
                    *n,
                    *d,
                    best.iter()
                        .map(|q| dot(*n, *q) - d)
                        .fold(f64::NEG_INFINITY, f64::max),
                )
            })
            .filter(|(_, _, out)| *out > eps)
            .max_by(|a, b| a.2.total_cmp(&b.2));
        let Some((n, d, _)) = worst else {
            return Some(best);
        };
        kept.push((n, d));
        match corners(&kept, eps) {
            Some(next) if next.len() <= MAX_POINTS => best = next,
            _ => return Some(best),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_hull_of_a_turned_box_of_small_faces_is_the_whole_box() {
        let turned = |[i, j, k]: [i32; 3]| {
            let [x, y, z] = [i, j, 2 * k].map(|c| f64::from(c) / 3.0);
            let (a, b) = (0.8 * x - 0.6 * y, 0.6 * x + 0.8 * y);
            [a, (12.0 * b - 5.0 * z) / 13.0, (5.0 * b + 12.0 * z) / 13.0]
                .map(|c| f64::from(c as f32))
        };
        let drawn: Vec<V3> = (0..64)
            .map(|c| [c % 4, c / 4 % 4, c / 16])
            .filter(|at| at.iter().any(|c| c % 3 == 0))
            .map(turned)
            .collect();
        let h = hull(&drawn).expect("a hull");
        let filled: f64 = h
            .faces
            .iter()
            .map(|f| {
                let [a, b, c] = f.v.map(|i| h.points[i]);
                dot(a, cross(b, c)) / 6.0
            })
            .sum();
        assert!((filled - 2.0).abs() < 1e-6, "{filled} m³ of 2 m³");
    }
}
