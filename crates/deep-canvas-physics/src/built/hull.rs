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

fn plane(p: &[V3], v: [usize; 3]) -> (V3, f64) {
    let n = unit(cross(sub(p[v[1]], p[v[0]]), sub(p[v[2]], p[v[0]]))).unwrap_or([0.0; 3]);
    (n, dot(n, p[v[0]]))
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
    let simplex = [i0, i1, i2, i3];
    let centre = simplex
        .iter()
        .fold([0.0; 3], |c, &i| [0, 1, 2].map(|k| c[k] + p[i][k] / 4.0));
    let mut faces: Vec<Working> = Vec::new();
    for v in [[i0, i1, i2], [i0, i3, i1], [i0, i2, i3], [i1, i3, i2]] {
        let (n, d) = plane(&p, v);
        let v = if dot(n, centre) - d > 0.0 {
            [v[0], v[2], v[1]]
        } else {
            v
        };
        let (n, d) = plane(&p, v);
        faces.push(Working {
            v,
            n,
            d,
            alive: true,
            outside: Vec::new(),
        });
    }
    for (i, q) in p.iter().enumerate() {
        if simplex.contains(&i) {
            continue;
        }
        if let Some(f) = faces.iter_mut().find(|f| dot(f.n, *q) - f.d > eps) {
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
            .filter(|&k| faces[k].alive && dot(faces[k].n, p[apex]) - faces[k].d > eps)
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
        for (a, b) in horizon {
            let (n, d) = plane(&p, [a, b, apex]);
            faces.push(Working {
                v: [a, b, apex],
                n,
                d,
                alive: true,
                outside: Vec::new(),
            });
        }
        for i in orphans {
            if let Some(f) = faces[first..]
                .iter_mut()
                .find(|f| dot(f.n, p[i]) - f.d > eps)
            {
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
