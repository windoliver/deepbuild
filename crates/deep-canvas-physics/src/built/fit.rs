use deep_canvas::ops;

use super::geom::{add, cross, dot, length, order, scaled, sub, unit, V3};
use super::hull::{hull, tolerance, Hull};

#[derive(Clone, Debug, PartialEq)]
pub struct Fitted {
    pub kind: Fit,
    pub centre: V3,
    pub rot: [f64; 4],
}

#[derive(Clone, Debug, PartialEq)]
pub enum Fit {
    Box { half: V3 },
    Sphere { radius: f64 },
    Capsule { half_height: f64, radius: f64 },
}

pub fn quat_of(axes: [V3; 3]) -> [f64; 4] {
    let [x, y, z] = axes;
    let (m00, m11, m22) = (x[0], y[1], z[2]);
    let trace = m00 + m11 + m22;
    let q = if trace > 0.0 {
        let s = ops::sqrt(trace + 1.0) * 2.0;
        [
            (y[2] - z[1]) / s,
            (z[0] - x[2]) / s,
            (x[1] - y[0]) / s,
            0.25 * s,
        ]
    } else if m00 > m11 && m00 > m22 {
        let s = ops::sqrt(1.0 + m00 - m11 - m22) * 2.0;
        [
            0.25 * s,
            (y[0] + x[1]) / s,
            (z[0] + x[2]) / s,
            (y[2] - z[1]) / s,
        ]
    } else if m11 > m22 {
        let s = ops::sqrt(1.0 + m11 - m00 - m22) * 2.0;
        [
            (y[0] + x[1]) / s,
            0.25 * s,
            (z[1] + y[2]) / s,
            (z[0] - x[2]) / s,
        ]
    } else {
        let s = ops::sqrt(1.0 + m22 - m00 - m11) * 2.0;
        [
            (z[0] + x[2]) / s,
            (z[1] + y[2]) / s,
            0.25 * s,
            (x[1] - y[0]) / s,
        ]
    };
    if q[3] < 0.0 {
        q.map(|c| -c)
    } else {
        q
    }
}

fn basis(n: V3) -> (V3, V3) {
    let pick = if n[0].abs() <= n[1].abs() && n[0].abs() <= n[2].abs() {
        [1.0, 0.0, 0.0]
    } else if n[1].abs() <= n[2].abs() {
        [0.0, 1.0, 0.0]
    } else {
        [0.0, 0.0, 1.0]
    };
    let u = unit(cross(n, pick)).unwrap_or([1.0, 0.0, 0.0]);
    (u, cross(n, u))
}

fn hull2(mut p: Vec<[f64; 2]>) -> Vec<[f64; 2]> {
    p.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
    p.dedup();
    if p.len() < 3 {
        return p;
    }
    let turn = |o: [f64; 2], a: [f64; 2], b: [f64; 2]| {
        (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    };
    let mut lower: Vec<[f64; 2]> = Vec::new();
    for q in &p {
        while lower.len() >= 2 && turn(lower[lower.len() - 2], lower[lower.len() - 1], *q) <= 0.0 {
            lower.pop();
        }
        lower.push(*q);
    }
    let mut upper: Vec<[f64; 2]> = Vec::new();
    for q in p.iter().rev() {
        while upper.len() >= 2 && turn(upper[upper.len() - 2], upper[upper.len() - 1], *q) <= 0.0 {
            upper.pop();
        }
        upper.push(*q);
    }
    lower.pop();
    upper.pop();
    lower.extend(upper);
    lower
}

fn extent(points: &[V3], axis: V3) -> (f64, f64) {
    points
        .iter()
        .map(|q| dot(*q, axis))
        .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), t| {
            (lo.min(t), hi.max(t))
        })
}

fn boxed(points: &[V3], axes: [V3; 3]) -> (f64, Fitted) {
    let spans = axes.map(|a| extent(points, a));
    let centre = (0..3).fold([0.0; 3], |c, k| {
        add(c, scaled(axes[k], (spans[k].0 + spans[k].1) / 2.0))
    });
    let half = spans.map(|(lo, hi)| (hi - lo) / 2.0);
    let volume = half[0] * half[1] * half[2];
    (
        volume,
        Fitted {
            kind: Fit::Box { half },
            centre,
            rot: quat_of(axes),
        },
    )
}

fn normals(h: &Hull, eps: f64) -> Vec<V3> {
    let snap = |x: f64| (x / eps).round() * eps;
    let mut n: Vec<V3> = h
        .faces
        .iter()
        .map(|f| {
            if order(&f.n, &[0.0; 3]).is_lt() {
                f.n.map(|c| -c)
            } else {
                f.n
            }
        })
        .map(|n| n.map(snap))
        .collect();
    n.sort_by(order);
    n.dedup();
    n
}

pub fn oriented_box(points: &[V3], axis_aligned: bool) -> Option<Fitted> {
    let h = hull(points)?;
    if axis_aligned {
        return Some(
            boxed(
                &h.points,
                [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
            )
            .1,
        );
    }
    let mut best: Option<(f64, Fitted)> = None;
    for n in normals(&h, 1e-9) {
        let Some(n) = unit(n) else { continue };
        let (u, v) = basis(n);
        let flat = hull2(h.points.iter().map(|q| [dot(*q, u), dot(*q, v)]).collect());
        for i in 0..flat.len() {
            let (a, b) = (flat[i], flat[(i + 1) % flat.len()]);
            let Some(e) = unit(add(scaled(u, b[0] - a[0]), scaled(v, b[1] - a[1]))) else {
                continue;
            };
            let axes = [e, cross(n, e), n];
            let found = boxed(&h.points, axes);
            if best.as_ref().is_none_or(|(v, _)| found.0 < *v) {
                best = Some(found);
            }
        }
    }
    best.map(|b| b.1)
}

fn circum(p: &[V3]) -> (V3, f64) {
    match p.len() {
        0 => ([0.0; 3], -1.0),
        1 => (p[0], 0.0),
        2 => {
            let c = scaled(add(p[0], p[1]), 0.5);
            (c, length(sub(p[0], c)))
        }
        3 => {
            let (ab, ac) = (sub(p[1], p[0]), sub(p[2], p[0]));
            let n = cross(ab, ac);
            let nn = dot(n, n);
            if nn <= 0.0 {
                return widest(p);
            }
            let off = add(
                scaled(cross(n, ab), dot(ac, ac)),
                scaled(cross(ac, n), dot(ab, ab)),
            );
            let c = add(p[0], scaled(off, 1.0 / (2.0 * nn)));
            (c, length(sub(p[0], c)))
        }
        _ => {
            let (a, b, c) = (sub(p[1], p[0]), sub(p[2], p[0]), sub(p[3], p[0]));
            let det = 2.0 * dot(a, cross(b, c));
            if det.abs() <= 1e-18 {
                return widest(p);
            }
            let off = add(
                add(
                    scaled(cross(b, c), dot(a, a)),
                    scaled(cross(c, a), dot(b, b)),
                ),
                scaled(cross(a, b), dot(c, c)),
            );
            let centre = add(p[0], scaled(off, 1.0 / det));
            (centre, length(sub(p[0], centre)))
        }
    }
}

fn widest(p: &[V3]) -> (V3, f64) {
    let mut best = ([0.0; 3], -1.0);
    for i in 0..p.len() {
        for j in i + 1..p.len() {
            let c = scaled(add(p[i], p[j]), 0.5);
            let r = p.iter().map(|q| length(sub(*q, c))).fold(0.0, f64::max);
            if best.1 < 0.0 || r < best.1 {
                best = (c, r);
            }
        }
    }
    best
}

fn welzl(p: &[V3], eps: f64) -> (V3, f64) {
    let inside = |s: (V3, f64), q: V3| s.1 >= 0.0 && length(sub(q, s.0)) <= s.1 + eps;
    let mut s = circum(&[]);
    for i in 0..p.len() {
        if inside(s, p[i]) {
            continue;
        }
        s = circum(&[p[i]]);
        for j in 0..i {
            if inside(s, p[j]) {
                continue;
            }
            s = circum(&[p[i], p[j]]);
            for k in 0..j {
                if inside(s, p[k]) {
                    continue;
                }
                s = circum(&[p[i], p[j], p[k]]);
                for l in 0..k {
                    if !inside(s, p[l]) {
                        s = circum(&[p[i], p[j], p[k], p[l]]);
                    }
                }
            }
        }
    }
    s
}

fn shuffled(mut p: Vec<V3>) -> Vec<V3> {
    let mut seed: u64 = 0x9e37_79b9_7f4a_7c15;
    for i in (1..p.len()).rev() {
        seed = seed
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        p.swap(i, (seed >> 33) as usize % (i + 1));
    }
    p
}

pub fn sphere(points: &[V3]) -> Option<Fitted> {
    let h = hull(points)?;
    let (centre, radius) = welzl(&shuffled(h.points.clone()), tolerance(&h.points));
    Some(Fitted {
        kind: Fit::Sphere { radius },
        centre,
        rot: [0.0, 0.0, 0.0, 1.0],
    })
}

pub fn capsule(points: &[V3], axis: Option<usize>) -> Option<Fitted> {
    let bounds = oriented_box(points, axis.is_some())?;
    let Fit::Box { half } = bounds.kind else {
        return None;
    };
    let frame = |rot: [f64; 4]| {
        [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]].map(|e| super::rotate(rot, e))
    };
    let axes = frame(bounds.rot);
    let long = axis.unwrap_or_else(|| (0..3).fold(0, |b, k| if half[k] > half[b] { k } else { b }));
    let along = axes[long];
    let (side_a, side_b) = (axes[(long + 1) % 3], axes[(long + 2) % 3]);
    let centre = bounds.centre;
    let radial = |q: V3| {
        let d = sub(q, centre);
        let (a, b) = (dot(d, side_a), dot(d, side_b));
        ops::sqrt(a * a + b * b)
    };
    let h = hull(points)?;
    let radius = h.points.iter().map(|q| radial(*q)).fold(0.0, f64::max);
    let (lo, hi) = h
        .points
        .iter()
        .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), q| {
            let t = dot(sub(*q, centre), along);
            let r = radial(*q);
            let s = ops::sqrt((radius * radius - r * r).max(0.0));
            (lo.min(t + s), hi.max(t - s))
        });
    let mid = (lo + hi) / 2.0;
    let half_height = ((hi - lo) / 2.0).max(0.0);
    Some(Fitted {
        kind: Fit::Capsule {
            half_height,
            radius,
        },
        centre: add(centre, scaled(along, mid)),
        rot: quat_of([side_a, along, cross(side_a, along)]),
    })
}
