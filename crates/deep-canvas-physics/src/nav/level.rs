use deep_canvas::canon::sha256_hex;
use deep_canvas::ops;

use super::{turn, V3};
use crate::backend::{product, rotate};
use crate::doc::{BodyKind, Pose, Shape, World};

const EPS: f64 = 1e-6;

#[derive(Clone, Copy)]
enum Kind {
    Box,
    Sphere,
    Capsule,
    Cylinder,
    Triangles,
}

struct Solid {
    kind: Kind,
    sizes: V3,
    pos: V3,
    q: [f64; 4],
    tris: Vec<[V3; 3]>,
}

struct Placed {
    pos: V3,
    q: [f64; 4],
}

fn compose(outer: &Placed, inner: &Pose) -> Placed {
    let moved = rotate(outer.q, inner.pos);
    Placed {
        pos: [0, 1, 2].map(|i| moved[i] + outer.pos[i]),
        q: product(outer.q, turn(&inner.rot)),
    }
}

fn place(world: &World, id: &str, at: Placed, out: &mut Vec<Solid>, depth: usize) {
    let Some(shape) = world.shapes.get(id).filter(|_| depth <= 8) else {
        return;
    };
    let (kind, sizes) = match shape {
        Shape::Box { half } => (Kind::Box, *half),
        Shape::Sphere { radius } => (Kind::Sphere, [*radius, 0.0, 0.0]),
        Shape::Capsule {
            half_height,
            radius,
        } => (Kind::Capsule, [*half_height, *radius, 0.0]),
        Shape::Cylinder {
            half_height,
            radius,
        } => (Kind::Cylinder, [*half_height, *radius, 0.0]),
        Shape::Compound { children } => {
            for (child, pose) in children {
                place(world, child, compose(&at, pose), out, depth + 1);
            }
            return;
        }
        Shape::Mesh {
            vertices,
            triangles,
        } => {
            let tris = triangles
                .iter()
                .map(|t| t.map(|i| vertices[i as usize]))
                .collect();
            out.push(triangles_at(&at, tris));
            return;
        }
        Shape::Convex { points, .. } => {
            let Some(h) = crate::built::hull::hull(points) else {
                return;
            };
            let tris = h.faces.iter().map(|f| f.v.map(|i| h.points[i])).collect();
            out.push(triangles_at(&at, tris));
            return;
        }
        _ => return,
    };
    out.push(Solid {
        kind,
        sizes,
        pos: at.pos,
        q: at.q,
        tris: Vec::new(),
    });
}

fn triangles_at(at: &Placed, local: Vec<[V3; 3]>) -> Solid {
    let tris: Vec<[V3; 3]> = local
        .iter()
        .map(|t| {
            t.map(|v| {
                let w = rotate(at.q, v);
                [0, 1, 2].map(|k| w[k] + at.pos[k])
            })
        })
        .collect();
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for v in tris.iter().flatten() {
        for k in 0..3 {
            (lo[k], hi[k]) = (lo[k].min(v[k]), hi[k].max(v[k]));
        }
    }
    Solid {
        kind: Kind::Triangles,
        sizes: [(hi[0] - lo[0]) / 2.0, 0.0, (hi[2] - lo[2]) / 2.0],
        pos: [(lo[0] + hi[0]) / 2.0, 0.0, (lo[2] + hi[2]) / 2.0],
        q: [0.0, 0.0, 0.0, 1.0],
        tris,
    }
}

fn crossings(tris: &[[V3; 3]], x: f64, z: f64) -> Vec<(f64, f64, f64)> {
    let mut hits: Vec<(f64, f64)> = Vec::new();
    for [a, b, c] in tris {
        let d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        if d == 0.0 {
            continue;
        }
        let wa = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / d;
        let wb = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / d;
        let wc = ((a[0] - x) * (b[2] - z) - (b[0] - x) * (a[2] - z)) / d;
        if wa < 0.0 || wb < 0.0 || wc < 0.0 {
            continue;
        }
        let (e1, e2) = (
            [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
            [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        );
        let n = [
            e1[1] * e2[2] - e1[2] * e2[1],
            e1[2] * e2[0] - e1[0] * e2[2],
            e1[0] * e2[1] - e1[1] * e2[0],
        ];
        let ny = n[1] / ops::sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
        hits.push((wa * a[1] + wb * b[1] + wc * c[1] + 0.0, ny));
    }
    hits.sort_by(|p, q| p.0.total_cmp(&q.0).then(p.1.total_cmp(&q.1)));
    let mut kept: Vec<(f64, f64)> = Vec::new();
    for h in hits {
        if let Some(last) = kept.last() {
            if (h.0 - last.0).abs() <= 1e-9 && (h.1 > 0.0) == (last.1 > 0.0) {
                continue;
            }
        }
        kept.push(h);
    }
    let mut out = Vec::new();
    let mut open: Option<(f64, f64)> = None;
    for (y, ny) in kept {
        if ny < 0.0 {
            open = open.or(Some((y, ny)));
            continue;
        }
        out.push(match open.take() {
            Some((lo, _)) => (lo, y, ny),
            None => (y, y, ny),
        });
    }
    out.extend(open.map(|(y, ny)| (y, y, ny)));
    out
}

fn slabs(p: V3, d: V3, half: V3) -> Option<(f64, f64, V3)> {
    let (mut t0, mut t1, mut exit, mut sign) = (f64::NEG_INFINITY, f64::INFINITY, 0, 1.0);
    for a in 0..3 {
        if d[a].abs() < 1e-12 {
            if p[a].abs() > half[a] {
                return None;
            }
            continue;
        }
        let (mut lo, mut hi) = ((-half[a] - p[a]) / d[a], (half[a] - p[a]) / d[a]);
        if lo > hi {
            (lo, hi) = (hi, lo);
        }
        if lo > t0 {
            t0 = lo;
        }
        if hi < t1 {
            (t1, exit, sign) = (hi, a, if d[a] > 0.0 { 1.0 } else { -1.0 });
        }
    }
    if t0 > t1 {
        return None;
    }
    let mut n = [0.0; 3];
    n[exit] = sign;
    Some((t0, t1, n))
}

fn ball(p: V3, d: V3, centre: V3, r: f64) -> Option<(f64, f64)> {
    let q = [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]];
    let b = q[0] * d[0] + q[1] * d[1] + q[2] * d[2];
    let disc = b * b - (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] - r * r);
    if disc < 0.0 {
        return None;
    }
    let s = ops::sqrt(disc);
    Some((-b - s, -b + s))
}

fn tube(p: V3, d: V3, r: f64, hh: f64) -> Option<(f64, f64)> {
    let a = d[0] * d[0] + d[2] * d[2];
    let c = p[0] * p[0] + p[2] * p[2] - r * r;
    let range = if a < 1e-12 {
        if c > 0.0 {
            return None;
        }
        (f64::NEG_INFINITY, f64::INFINITY)
    } else {
        let b = p[0] * d[0] + p[2] * d[2];
        let disc = b * b - a * c;
        if disc < 0.0 {
            return None;
        }
        let s = ops::sqrt(disc);
        ((-b - s) / a, (-b + s) / a)
    };
    if d[1].abs() < 1e-12 {
        return if p[1].abs() > hh { None } else { Some(range) };
    }
    let (mut lo, mut hi) = ((-hh - p[1]) / d[1], (hh - p[1]) / d[1]);
    if lo > hi {
        (lo, hi) = (hi, lo);
    }
    let (t0, t1) = (range.0.max(lo), range.1.min(hi));
    if t0 > t1 {
        None
    } else {
        Some((t0, t1))
    }
}

fn unit(v: V3) -> V3 {
    let n = ops::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    let n = if n == 0.0 { 1.0 } else { n };
    v.map(|c| c / n)
}

fn through(s: &Solid, x: f64, z: f64) -> Option<(f64, f64, f64)> {
    let back = [-s.q[0], -s.q[1], -s.q[2], s.q[3]];
    let p = rotate(back, [x - s.pos[0], -s.pos[1], z - s.pos[2]]);
    let d = rotate(back, [0.0, 1.0, 0.0]);
    let at = |t: f64| [p[0] + t * d[0], p[1] + t * d[1], p[2] + t * d[2]];
    let up = |n: V3| rotate(s.q, n)[1];
    match s.kind {
        Kind::Triangles => None,
        Kind::Box => slabs(p, d, s.sizes).map(|(t0, t1, n)| (t0, t1, up(n))),
        Kind::Sphere => ball(p, d, [0.0; 3], s.sizes[0]).map(|(t0, t1)| (t0, t1, up(unit(at(t1))))),
        Kind::Cylinder => {
            let (hh, r) = (s.sizes[0], s.sizes[1]);
            let (t0, t1) = tube(p, d, r, hh)?;
            let q = at(t1);
            let cap =
                (q[1].abs() - hh).abs() <= 1e-9 && ops::sqrt(q[0] * q[0] + q[2] * q[2]) < r - 1e-9;
            let n = if cap {
                [0.0, if q[1] > 0.0 { 1.0 } else { -1.0 }, 0.0]
            } else {
                unit([q[0], 0.0, q[2]])
            };
            Some((t0, t1, up(n)))
        }
        Kind::Capsule => {
            let (hh, r) = (s.sizes[0], s.sizes[1]);
            let parts: Vec<(f64, f64)> = [
                tube(p, d, r, hh),
                ball(p, d, [0.0, hh, 0.0], r),
                ball(p, d, [0.0, -hh, 0.0], r),
            ]
            .into_iter()
            .flatten()
            .collect();
            if parts.is_empty() {
                return None;
            }
            let t0 = parts.iter().map(|h| h.0).fold(f64::INFINITY, f64::min);
            let t1 = parts.iter().map(|h| h.1).fold(f64::NEG_INFINITY, f64::max);
            let q = at(t1);
            let along = q[1].clamp(-hh, hh);
            Some((t0, t1, up(unit([q[0], q[1] - along, q[2]]))))
        }
    }
}

fn reach_of(s: &Solid) -> [f64; 2] {
    match s.kind {
        Kind::Box => {
            let axes = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]].map(|e| rotate(s.q, e));
            [0, 2].map(|k| (0..3).map(|a| axes[a][k].abs() * s.sizes[a]).sum())
        }
        Kind::Sphere => [s.sizes[0]; 2],
        Kind::Triangles => [s.sizes[0], s.sizes[2]],
        _ => [s.sizes[0] + s.sizes[1]; 2],
    }
}

type Span = (i64, i64, f64);

fn merged(mut spans: Vec<Span>) -> Vec<Span> {
    spans.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.cmp(&b.1)).then(a.2.total_cmp(&b.2)));
    let mut out: Vec<Span> = Vec::new();
    for (lo, hi, ny) in spans {
        match out.last_mut() {
            Some(last) if lo <= last.1 => {
                if hi > last.1 {
                    (last.1, last.2) = (hi, ny);
                } else if hi == last.1 && ny > last.2 {
                    last.2 = ny;
                }
            }
            _ => out.push((lo, hi, ny)),
        }
    }
    out
}

pub fn level_source(world: &World, cell: f64) -> String {
    let mut solids = Vec::new();
    for body in world.bodies.values().filter(|b| b.kind == BodyKind::Static) {
        let at = Placed {
            pos: body.pose.pos,
            q: turn(&body.pose.rot),
        };
        for used in &body.shapes {
            place(
                world,
                &used.shape,
                compose(&at, &used.offset),
                &mut solids,
                0,
            );
        }
    }
    let h = cell / 2.0;
    let index = |v: f64| (v / cell).floor() as i64;
    let mut columns: std::collections::BTreeMap<(i64, i64), Vec<Span>> = Default::default();
    for s in &solids {
        let [rx, rz] = reach_of(s);
        for k in index(s.pos[2] - rz)..=index(s.pos[2] + rz) {
            for i in index(s.pos[0] - rx)..=index(s.pos[0] + rx) {
                let (x, z) = ((i as f64 + 0.5) * cell, (k as f64 + 0.5) * cell);
                let found = match s.kind {
                    Kind::Triangles => crossings(&s.tris, x, z),
                    _ => through(s, x, z).into_iter().collect(),
                };
                for (t0, t1, ny) in found {
                    let hi = (t1 / h - EPS).ceil() as i64;
                    let lo = (t0 / h + EPS).floor() as i64;
                    let lo = match s.kind {
                        Kind::Triangles => lo.min(hi - 1),
                        _ => lo,
                    };
                    columns.entry((k, i)).or_default().push((lo, hi, ny));
                }
            }
        }
    }
    let mut out = Vec::new();
    let mut i32s = |v: i64| out.extend_from_slice(&(v as i32).to_le_bytes());
    let (a0, a1) = columns
        .keys()
        .fold((i64::MAX, i64::MIN), |(lo, hi), &(_, i)| {
            (lo.min(i), hi.max(i))
        });
    let (b0, b1) = columns
        .keys()
        .fold((i64::MAX, i64::MIN), |(lo, hi), &(k, _)| {
            (lo.min(k), hi.max(k))
        });
    if columns.is_empty() {
        return sha256_hex(&[]);
    }
    for v in [a0, b0, a1 - a0 + 1, b1 - b0 + 1] {
        i32s(v);
    }
    for k in b0..=b1 {
        for i in a0..=a1 {
            let spans = columns.remove(&(k, i)).map(merged).unwrap_or_default();
            i32s(spans.len() as i64);
            for (lo, hi, ny) in spans {
                i32s(lo);
                i32s(hi);
                i32s((ny * 1e4 + 0.5).floor() as i64);
            }
        }
    }
    sha256_hex(&out)
}
