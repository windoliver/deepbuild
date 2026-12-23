use std::sync::Arc;

use super::{bounds, boxes, cross, depth, dot, len, sub, Shape, Solid, V3};
use crate::ops::{cos, sin, sqrt};

type P2 = [f64; 2];

const NUDGE: f64 = 1e-4;
const ROUND: usize = 64;
pub(super) const INSIDE: f64 = 1e-9;

pub(super) fn unit(v: V3) -> V3 {
    let l = len(v);
    if l > 0.0 {
        v.map(|x| x / l)
    } else {
        [0.0, -1.0, 0.0]
    }
}

fn add(a: V3, b: V3) -> V3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn scale(a: V3, k: f64) -> V3 {
    a.map(|x| x * k)
}

pub(super) fn moved_by(s: &Shape, v: V3) -> Shape {
    let go = |p: &V3| add(*p, v);
    match s {
        Shape::Obb { c, axes, half } => Shape::Obb {
            c: go(c),
            axes: *axes,
            half: *half,
        },
        Shape::Ball { c, r } => Shape::Ball { c: go(c), r: *r },
        Shape::Capsule { a, b, r } => Shape::Capsule {
            a: go(a),
            b: go(b),
            r: *r,
        },
        Shape::Heights(h) => Shape::Heights(Arc::new(h.moved(v))),
        Shape::Plate { corners, half } => Shape::Plate {
            corners: corners.iter().map(go).collect(),
            half: *half,
        },
        Shape::Prism { top, drop } => Shape::Prism {
            top: top.iter().map(go).collect(),
            drop: *drop,
        },
    }
}

fn corners_of(lo: V3, hi: V3) -> Vec<V3> {
    (0..8)
        .map(|k| {
            [
                if k & 1 == 0 { lo[0] } else { hi[0] },
                if k & 2 == 0 { lo[1] } else { hi[1] },
                if k & 4 == 0 { lo[2] } else { hi[2] },
            ]
        })
        .collect()
}

fn heights_of(pts: &[V3], up: V3) -> (f64, f64) {
    pts.iter()
        .map(|p| dot(*p, up))
        .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), h| {
            (lo.min(h), hi.max(h))
        })
}

fn box_corners(c: V3, axes: &[V3; 3], half: V3) -> Vec<V3> {
    (0..8)
        .map(|k| {
            (0..3).fold(c, |p, j| {
                let s = if k >> j & 1 == 0 { -half[j] } else { half[j] };
                add(p, scale(axes[j], s))
            })
        })
        .collect()
}

pub(super) struct Plane {
    up: V3,
    u: V3,
    v: V3,
}

impl Plane {
    pub(super) fn across(down: V3) -> Plane {
        let up = scale(unit(down), -1.0);
        let least = (0..3)
            .min_by(|&a, &b| up[a].abs().total_cmp(&up[b].abs()))
            .unwrap_or(0);
        let mut axis = [0.0; 3];
        axis[least] = 1.0;
        let u = unit(cross(up, axis));
        let v = cross(up, u);
        Plane { up, u, v }
    }

    fn flat(&self, p: V3) -> P2 {
        [dot(p, self.u), dot(p, self.v)]
    }

    pub(super) fn lift(&self, d: P2) -> V3 {
        add(scale(self.u, d[0]), scale(self.v, d[1]))
    }

    fn ring(&self, c: V3, r: f64) -> Vec<V3> {
        (0..ROUND)
            .map(|k| {
                let a = std::f64::consts::TAU * k as f64 / ROUND as f64;
                add(c, add(scale(self.u, r * cos(a)), scale(self.v, r * sin(a))))
            })
            .collect()
    }

    fn outline(&self, s: &Shape) -> Vec<V3> {
        match s {
            Shape::Obb { c, axes, half } => box_corners(*c, axes, *half),
            Shape::Ball { c, r } => self.ring(*c, *r),
            Shape::Capsule { a, b, r } => {
                let mut out = self.ring(*a, *r);
                out.extend(self.ring(*b, *r));
                out
            }
            Shape::Heights(_) | Shape::Plate { .. } | Shape::Prism { .. } => {
                let [lo, hi] = s.aabb();
                corners_of(lo, hi)
            }
        }
    }

    fn lowest(&self, s: &Shape, level: f64) -> Vec<V3> {
        let pts = match s {
            Shape::Obb { c, axes, half } => box_corners(*c, axes, *half),
            Shape::Ball { c, r } => vec![add(*c, scale(self.up, -r))],
            Shape::Capsule { a, b, r } => {
                vec![add(*a, scale(self.up, -r)), add(*b, scale(self.up, -r))]
            }
            Shape::Heights(_) | Shape::Plate { .. } | Shape::Prism { .. } => {
                let [lo, hi] = s.aabb();
                corners_of(lo, hi)
            }
        };
        let (low, _) = heights_of(&pts, self.up);
        pts.into_iter()
            .filter(|p| dot(*p, self.up) <= low + level)
            .collect()
    }
}

fn depth_after(x: &Shape, y: &Shape, v: V3) -> f64 {
    match x {
        Shape::Heights(_) => depth(x, &moved_by(y, scale(v, -1.0))),
        _ => depth(&moved_by(x, v), y),
    }
}

pub(super) fn rests(x: &Shape, y: &Shape, down: V3, tolerance: f64) -> bool {
    let d0 = depth(x, y);
    let gap = (-d0).max(0.0);
    gap <= tolerance && depth_after(x, y, scale(down, gap + NUDGE)) > d0.max(0.0) + NUDGE / 2.0
}

fn near_boxes(a: &Shape, b: &Shape, margin: f64) -> bool {
    let ([al, ah], [bl, bh]) = (a.aabb(), b.aabb());
    (0..3).all(|k| al[k] <= bh[k] + margin && bl[k] <= ah[k] + margin)
}

pub(super) fn rests_on(x: &Solid, y: &Solid, down: V3, tolerance: f64) -> bool {
    x.shapes.iter().any(|a| {
        y.shapes
            .iter()
            .any(|b| near_boxes(a, b, tolerance) && rests(a, b, down, tolerance))
    })
}

pub(super) fn gap_along(solids: &[Solid], i: usize, down: V3, from_under: bool) -> Option<f64> {
    let plane = Plane::across(down);
    let up = plane.up;
    let mut least: Option<f64> = None;
    for (_, o) in solids.iter().enumerate().filter(|(j, _)| *j != i) {
        for (x, y) in solids[i]
            .shapes
            .iter()
            .flat_map(|x| o.shapes.iter().map(move |y| (x, y)))
        {
            let around = |s: &Shape| {
                let [lo, hi] = s.aabb();
                corners_of(lo, hi)
            };
            let (xo, yo) = (around(x), around(y));
            let (xl, _) = heights_of(&xo, up);
            let (yl, _) = heights_of(&yo, up);
            let (xf, yf): (Vec<P2>, Vec<P2>) = (
                xo.iter().map(|p| plane.flat(*p)).collect(),
                yo.iter().map(|p| plane.flat(*p)).collect(),
            );
            let span = |f: &[P2], k: usize| {
                f.iter()
                    .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), p| {
                        (lo.min(p[k]), hi.max(p[k]))
                    })
            };
            let apart = (0..2).any(|k| {
                let (a, b) = (span(&xf, k), span(&yf, k));
                a.0 > b.1 || b.0 > a.1
            });
            if apart || yl >= xl {
                continue;
            }
            let gap = |t: f64| -depth_after(x, y, scale(down, t));
            if gap(0.0) <= 0.0 {
                if !from_under || rests(x, y, down, 0.0) {
                    return Some(0.0);
                }
                continue;
            }
            let (mut lo, mut hi) = (0.0, xl - yl);
            if gap(hi) > 0.0 {
                continue;
            }
            for _ in 0..60 {
                let mid = (lo + hi) / 2.0;
                if gap(mid) > 0.0 {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            if least.is_none_or(|l| hi < l) {
                least = Some(hi);
            }
        }
    }
    least
}

fn turn(o: P2, a: P2, b: P2) -> f64 {
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
}

fn hull(mut pts: Vec<P2>) -> Vec<P2> {
    pts.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
    pts.dedup_by(|a, b| (a[0] - b[0]).abs() <= INSIDE && (a[1] - b[1]).abs() <= INSIDE);
    if pts.len() < 3 {
        return pts;
    }
    let mut out: Vec<P2> = Vec::new();
    for pass in [false, true] {
        let start = out.len();
        let order: Vec<P2> = if pass {
            pts.iter().rev().copied().collect()
        } else {
            pts.clone()
        };
        for p in order {
            while out.len() >= start + 2 && turn(out[out.len() - 2], out[out.len() - 1], p) <= 0.0 {
                out.pop();
            }
            out.push(p);
        }
        out.pop();
    }
    out
}

fn clip(feature: Vec<P2>, by: &[P2]) -> Vec<P2> {
    if by.len() < 3 {
        return Vec::new();
    }
    let mut out = feature;
    for k in 0..by.len() {
        let (a, b) = (by[k], by[(k + 1) % by.len()]);
        let side = |p: P2| turn(a, b, p);
        let input = std::mem::take(&mut out);
        for (m, p) in input.iter().enumerate() {
            let q = input[(m + 1) % input.len()];
            let (sp, sq) = (side(*p), side(q));
            if sp >= -INSIDE {
                out.push(*p);
            }
            if (sp >= -INSIDE) != (sq >= -INSIDE) && input.len() > 1 {
                let t = sp / (sp - sq);
                out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
            }
        }
    }
    out
}

fn to_segment(p: P2, a: P2, b: P2) -> P2 {
    let ab = [b[0] - a[0], b[1] - a[1]];
    let l = ab[0] * ab[0] + ab[1] * ab[1];
    let t = if l > 0.0 {
        (((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l).clamp(0.0, 1.0)
    } else {
        0.0
    };
    [a[0] + ab[0] * t, a[1] + ab[1] * t]
}

fn nearest_in(h: &[P2], p: P2) -> P2 {
    if h.len() >= 3 && (0..h.len()).all(|k| turn(h[k], h[(k + 1) % h.len()], p) >= 0.0) {
        return p;
    }
    let edges = (0..h.len()).map(|k| to_segment(p, h[k], h[(k + 1) % h.len()]));
    edges
        .min_by(|a, b| {
            let d = |q: &P2| (q[0] - p[0]) * (q[0] - p[0]) + (q[1] - p[1]) * (q[1] - p[1]);
            d(a).total_cmp(&d(b))
        })
        .unwrap_or(p)
}

pub(super) struct Centre {
    pub at: V3,
    pub open: bool,
}

pub(super) fn centre(s: &Solid) -> Centre {
    let mut weight = 0.0;
    let mut sum = [0.0; 3];
    for sh in &s.shapes {
        let (c, w) = match sh {
            Shape::Obb { c, half, .. } => (*c, 8.0 * half[0] * half[1] * half[2]),
            Shape::Ball { c, r } => (*c, 4.0 / 3.0 * std::f64::consts::PI * r * r * r),
            Shape::Capsule { a, b, r } => (
                scale(add(*a, *b), 0.5),
                std::f64::consts::PI * r * r * (len(sub(*b, *a)) + 4.0 / 3.0 * r),
            ),
            Shape::Heights(_) | Shape::Plate { .. } | Shape::Prism { .. } => {
                let [lo, hi] = bounds(s);
                return Centre {
                    at: scale(add(lo, hi), 0.5),
                    open: true,
                };
            }
        };
        weight += w;
        sum = add(sum, scale(c, w));
    }
    if weight > 0.0 {
        Centre {
            at: scale(sum, 1.0 / weight),
            open: false,
        }
    } else {
        let [lo, hi] = bounds(s);
        Centre {
            at: scale(add(lo, hi), 0.5),
            open: true,
        }
    }
}

fn extreme(pts: &[V3], toward: V3, level: f64) -> Vec<V3> {
    let (_, top) = heights_of(pts, toward);
    pts.iter()
        .copied()
        .filter(|p| dot(*p, toward) >= top - level)
        .collect()
}

fn faces_met(x: V3, ax: &[V3; 3], hx: V3, y: V3, ay: &[V3; 3], hy: V3, level: f64) -> Vec<V3> {
    let (_, n) = boxes(x, ax, hx, y, ay, hy);
    let plane = Plane::across(n);
    let mine = extreme(&box_corners(x, ax, hx), n, level);
    let theirs = extreme(&box_corners(y, ay, hy), scale(n, -1.0), level);
    let level = dot(mine[0], plane.up);
    let flat = |pts: &[V3]| hull(pts.iter().map(|p| plane.flat(*p)).collect());
    let (a, b) = (flat(&mine), flat(&theirs));
    let met = match (a.len() >= 3, b.len() >= 3) {
        (_, true) => clip(a, &b),
        (true, false) => clip(b, &a),
        (false, false) => a,
    };
    met.into_iter()
        .map(|d| add(plane.lift(d), scale(plane.up, level)))
        .collect()
}

fn near(s: &Shape, y: &Shape, plane: &Plane, tolerance: f64) -> Vec<V3> {
    let points = match s {
        Shape::Ball { .. } | Shape::Capsule { .. } => return plane.lowest(s, tolerance),
        _ => plane.outline(s),
    };
    let touching: Vec<V3> = points
        .into_iter()
        .filter(|p| depth(&Shape::Ball { c: *p, r: 0.0 }, y) >= -tolerance)
        .collect();
    match touching.is_empty() {
        true => plane.lowest(s, tolerance),
        false => touching,
    }
}

fn touching(a: &Shape, b: &Shape, plane: &Plane, tolerance: f64) -> Vec<P2> {
    if let (
        Shape::Obb { c, axes, half },
        Shape::Obb {
            c: cy,
            axes: ay,
            half: hy,
        },
    ) = (a, b)
    {
        let met = faces_met(*c, axes, *half, *cy, ay, *hy, tolerance);
        return met.iter().map(|p| plane.flat(*p)).collect();
    }
    let feature = hull(
        near(a, b, plane, tolerance)
            .iter()
            .map(|p| plane.flat(*p))
            .collect(),
    );
    let footprint = hull(plane.outline(b).iter().map(|p| plane.flat(*p)).collect());
    clip(feature, &footprint)
}

pub(super) fn overhang(x: &Solid, under: &[&Solid], down: V3, tolerance: f64) -> Option<(f64, V3)> {
    let sloped = |y: &&Solid| y.shapes.iter().any(|b| matches!(b, Shape::Heights(_)));
    if under.iter().any(sloped) {
        return None;
    }
    let plane = Plane::across(down);
    let mut patch: Vec<P2> = Vec::new();
    for y in under {
        for a in &x.shapes {
            for b in &y.shapes {
                if near_boxes(a, b, tolerance) && rests(a, b, down, tolerance) {
                    patch.extend(touching(a, b, &plane, tolerance));
                }
            }
        }
    }
    let region = hull(patch);
    if region.is_empty() {
        return None;
    }
    let c = plane.flat(centre(x).at);
    let near = nearest_in(&region, c);
    let by = [near[0] - c[0], near[1] - c[1]];
    let d = sqrt(by[0] * by[0] + by[1] * by[1]);
    (d > INSIDE).then(|| (d, plane.lift(by)))
}
