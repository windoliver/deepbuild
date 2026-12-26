use std::cmp::Ordering;
use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::ops;

use crate::geom::V2;

fn sub(a: V2, b: V2) -> V2 {
    [a[0] - b[0], a[1] - b[1]]
}

fn cross(a: V2, b: V2) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}

fn dot(a: V2, b: V2) -> f64 {
    a[0] * b[0] + a[1] * b[1]
}

fn length(a: V2) -> f64 {
    ops::sqrt(dot(a, a))
}

fn lexical(a: &V2, b: &V2) -> Ordering {
    a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1]))
}

fn side(a: V2, b: V2, p: V2, eps: f64) -> i8 {
    let ab = sub(b, a);
    let d = cross(ab, sub(p, a)) / length(ab);
    if d > eps {
        1
    } else if d < -eps {
        -1
    } else {
        0
    }
}

struct Points {
    list: Vec<V2>,
    eps: f64,
}

impl Points {
    fn near(&self, p: V2) -> Option<usize> {
        self.list
            .iter()
            .position(|q| (q[0] - p[0]).abs() <= self.eps && (q[1] - p[1]).abs() <= self.eps)
    }

    fn at(&mut self, p: V2) -> usize {
        self.near(p).unwrap_or_else(|| {
            self.list.push(p);
            self.list.len() - 1
        })
    }
}

fn boxed(a: V2, b: V2, eps: f64) -> [f64; 4] {
    [
        a[0].min(b[0]) - eps,
        a[1].min(b[1]) - eps,
        a[0].max(b[0]) + eps,
        a[1].max(b[1]) + eps,
    ]
}

fn meet(a: &[f64; 4], b: &[f64; 4]) -> bool {
    a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]
}

fn inside(p: V2, a: V2, b: V2, eps: f64) -> bool {
    let ab = sub(b, a);
    let l = length(ab);
    let along = dot(sub(p, a), ab) / l;
    side(a, b, p, eps) == 0 && along > eps && along < l - eps
}

fn crossing(a: V2, b: V2, c: V2, d: V2) -> V2 {
    let r = sub(b, a);
    let s = sub(d, c);
    let t = cross(sub(c, a), s) / cross(r, s);
    [a[0] + r[0] * t, a[1] + r[1] * t]
}

fn split(points: &mut Points, segments: &[[usize; 2]]) -> Vec<Vec<usize>> {
    let eps = points.eps;
    let mut on: Vec<Vec<usize>> = segments.iter().map(|s| s.to_vec()).collect();
    let boxes: Vec<[f64; 4]> = (segments.iter())
        .map(|s| boxed(points.list[s[0]], points.list[s[1]], eps))
        .collect();
    for i in 0..segments.len() {
        for j in i + 1..segments.len() {
            if !meet(&boxes[i], &boxes[j]) {
                continue;
            }
            let [a, b] = segments[i];
            let [c, d] = segments[j];
            let p = |k: usize| points.list[k];
            for (end, of, to) in [
                (c, i, (a, b)),
                (d, i, (a, b)),
                (a, j, (c, d)),
                (b, j, (c, d)),
            ] {
                if end != to.0 && end != to.1 && inside(p(end), p(to.0), p(to.1), eps) {
                    on[of].push(end);
                }
            }
            if a == c || a == d || b == c || b == d {
                continue;
            }
            let (s1, s2) = (side(p(a), p(b), p(c), eps), side(p(a), p(b), p(d), eps));
            let (s3, s4) = (side(p(c), p(d), p(a), eps), side(p(c), p(d), p(b), eps));
            if s1 * s2 == -1 && s3 * s4 == -1 {
                let x = crossing(p(a), p(b), p(c), p(d));
                let k = points.at(x);
                on[i].push(k);
                on[j].push(k);
            }
        }
    }
    on
}

fn pieces(points: &Points, segments: &[[usize; 2]], on: Vec<Vec<usize>>) -> BTreeSet<[usize; 2]> {
    let mut out = BTreeSet::new();
    for (s, mut list) in segments.iter().zip(on) {
        let (a, b) = (points.list[s[0]], points.list[s[1]]);
        let ab = sub(b, a);
        list.sort_by(|x, y| {
            let tx = dot(sub(points.list[*x], a), ab);
            let ty = dot(sub(points.list[*y], a), ab);
            tx.total_cmp(&ty).then(x.cmp(y))
        });
        list.dedup();
        for w in list.windows(2) {
            if w[0] != w[1] {
                out.insert([w[0].min(w[1]), w[0].max(w[1])]);
            }
        }
    }
    out
}

struct Covered {
    left: bool,
    right: bool,
}

fn covered(
    points: &Points,
    triangles: &[[usize; 3]],
    boxes: &[[f64; 4]],
    a: usize,
    b: usize,
) -> Covered {
    let eps = points.eps;
    let (pa, pb) = (points.list[a], points.list[b]);
    let m = [(pa[0] + pb[0]) / 2.0, (pa[1] + pb[1]) / 2.0];
    let dir = sub(pb, pa);
    let mut out = Covered {
        left: false,
        right: false,
    };
    let here = [m[0], m[1], m[0], m[1]];
    for (t, bx) in triangles.iter().zip(boxes) {
        if !meet(bx, &here) {
            continue;
        }
        let v = t.map(|k| points.list[k]);
        let sides = [0, 1, 2].map(|k| side(v[k], v[(k + 1) % 3], m, eps));
        if sides.iter().any(|s| *s < 0) {
            continue;
        }
        match sides.iter().filter(|s| **s == 0).count() {
            0 => {
                return Covered {
                    left: true,
                    right: true,
                }
            }
            1 => {
                let k = sides.iter().position(|s| *s == 0).unwrap_or(0);
                if dot(sub(v[(k + 1) % 3], v[k]), dir) > 0.0 {
                    out.left = true;
                } else {
                    out.right = true;
                }
            }
            _ => {}
        }
        if out.left && out.right {
            break;
        }
    }
    out
}

fn turn(din: V2, dout: V2) -> f64 {
    let (c, d) = (cross(din, dout), dot(din, dout));
    let p = d / (c.abs() + d.abs());
    if c >= 0.0 {
        1.0 - p
    } else {
        p - 1.0
    }
}

fn chain(points: &Points, edges: &[[usize; 2]]) -> Vec<Vec<usize>> {
    let mut from: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for (e, [a, _]) in edges.iter().enumerate() {
        from.entry(*a).or_default().push(e);
    }
    let mut used = vec![false; edges.len()];
    let mut order: Vec<usize> = (0..edges.len()).collect();
    order.sort_by(|x, y| {
        lexical(&points.list[edges[*x][0]], &points.list[edges[*y][0]]).then(lexical(
            &points.list[edges[*x][1]],
            &points.list[edges[*y][1]],
        ))
    });
    let mut loops = Vec::new();
    for first in order {
        if used[first] {
            continue;
        }
        let mut ring = Vec::new();
        let mut e = first;
        loop {
            used[e] = true;
            let [a, b] = edges[e];
            ring.push(a);
            let din = sub(points.list[b], points.list[a]);
            let next = (from.get(&b).into_iter().flatten())
                .filter(|n| !used[**n] || **n == first)
                .max_by(|x, y| {
                    let tx = turn(din, sub(points.list[edges[**x][1]], points.list[b]));
                    let ty = turn(din, sub(points.list[edges[**y][1]], points.list[b]));
                    tx.total_cmp(&ty).then(y.cmp(x))
                });
            match next {
                Some(&n) if n != first => e = n,
                _ => break,
            }
        }
        loops.push(ring);
    }
    loops
}

fn simplified(points: &Points, ring: Vec<usize>) -> Vec<usize> {
    let eps = points.eps;
    let mut r = ring;
    loop {
        let n = r.len();
        if n < 3 {
            return r;
        }
        let drop = (0..n).find(|&i| {
            let (p, q, s) = (
                points.list[r[(i + n - 1) % n]],
                points.list[r[i]],
                points.list[r[(i + 1) % n]],
            );
            let (u, w) = (sub(q, p), sub(s, q));
            let span = length(sub(s, p));
            span > 0.0 && (cross(u, w) / span).abs() <= eps && dot(u, w) > 0.0
        });
        match drop {
            Some(i) => {
                r.remove(i);
            }
            None => return r,
        }
    }
}

pub(crate) fn area(ring: &[V2]) -> f64 {
    let n = ring.len();
    (0..n)
        .map(|i| cross(ring[i], ring[(i + 1) % n]))
        .sum::<f64>()
        / 2.0
}

fn holds(ring: &[V2], p: V2) -> bool {
    let n = ring.len();
    let mut odd = false;
    for i in 0..n {
        let (a, b) = (ring[i], ring[(i + 1) % n]);
        if (a[1] > p[1]) != (b[1] > p[1]) {
            let x = a[0] + (p[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0]);
            if p[0] < x {
                odd = !odd;
            }
        }
    }
    odd
}

fn started(ring: Vec<V2>) -> Vec<V2> {
    let first = (0..ring.len())
        .min_by(|a, b| lexical(&ring[*a], &ring[*b]))
        .unwrap_or(0);
    let mut out = ring;
    out.rotate_left(first);
    out
}

pub(crate) fn union(triangles: &[[V2; 3]], eps: f64) -> Vec<Vec<V2>> {
    let mut points = Points {
        list: Vec::new(),
        eps,
    };
    let mut corners: Vec<V2> = triangles.iter().flatten().copied().collect();
    corners.sort_by(lexical);
    for c in corners {
        points.at(c);
    }
    let mut tris = Vec::new();
    for t in triangles {
        let [a, b, c] = t.map(|p| points.near(p).unwrap_or(0));
        if a == b || b == c || a == c {
            continue;
        }
        let (pa, pb, pc) = (points.list[a], points.list[b], points.list[c]);
        let twice = cross(sub(pb, pa), sub(pc, pa));
        let longest = [
            length(sub(pb, pa)),
            length(sub(pc, pb)),
            length(sub(pa, pc)),
        ]
        .into_iter()
        .fold(0.0, f64::max);
        if twice.abs() <= eps * longest {
            continue;
        }
        tris.push(if twice > 0.0 { [a, b, c] } else { [a, c, b] });
    }
    let segments: Vec<[usize; 2]> = (tris.iter())
        .flat_map(|t| [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]])
        .map(|[a, b]| [a.min(b), a.max(b)])
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    let on = split(&mut points, &segments);
    let parts = pieces(&points, &segments, on);
    let boxes: Vec<[f64; 4]> = (tris.iter())
        .map(|t| {
            let v = t.map(|k| points.list[k]);
            [
                v[0][0].min(v[1][0]).min(v[2][0]) - eps,
                v[0][1].min(v[1][1]).min(v[2][1]) - eps,
                v[0][0].max(v[1][0]).max(v[2][0]) + eps,
                v[0][1].max(v[1][1]).max(v[2][1]) + eps,
            ]
        })
        .collect();
    let mut edges = Vec::new();
    for [a, b] in parts {
        let c = covered(&points, &tris, &boxes, a, b);
        match (c.left, c.right) {
            (true, false) => edges.push([a, b]),
            (false, true) => edges.push([b, a]),
            _ => {}
        }
    }
    let rings: Vec<Vec<V2>> = chain(&points, &edges)
        .into_iter()
        .map(|r| simplified(&points, r))
        .filter(|r| r.len() >= 3)
        .map(|r| started(r.into_iter().map(|k| points.list[k]).collect()))
        .filter(|r| area(r).abs() > eps * eps)
        .collect();
    let (mut outer, holes): (Vec<Vec<V2>>, Vec<Vec<V2>>) =
        rings.into_iter().partition(|r| area(r) > 0.0);
    outer.sort_by(|a, b| lexical(&a[0], &b[0]));
    let mut kept: Vec<Vec<Vec<V2>>> = outer.iter().map(|_| Vec::new()).collect();
    for h in holes {
        let home = (0..outer.len())
            .filter(|&o| holds(&outer[o], h[0]))
            .min_by(|a, b| area(&outer[*a]).total_cmp(&area(&outer[*b])));
        if let Some(o) = home {
            kept[o].push(h);
        }
    }
    let mut out = Vec::new();
    for (o, mut hs) in outer.into_iter().zip(kept) {
        hs.sort_by(|a, b| lexical(&a[0], &b[0]));
        out.push(o);
        out.extend(hs);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn square(x0: f64, y0: f64, x1: f64, y1: f64) -> [[V2; 3]; 2] {
        [
            [[x0, y0], [x1, y0], [x1, y1]],
            [[x0, y0], [x1, y1], [x0, y1]],
        ]
    }

    #[test]
    fn two_overlapping_squares_merge_into_one_outline() {
        let mut t = square(0.0, 0.0, 2.0, 1.0).to_vec();
        t.extend(square(1.0, 0.0, 3.0, 1.0));
        let out = union(&t, 1e-12);
        assert_eq!(
            out,
            vec![vec![[0.0, 0.0], [3.0, 0.0], [3.0, 1.0], [0.0, 1.0]]]
        );
    }

    #[test]
    fn a_frame_of_four_bars_keeps_its_hole_clockwise_after_its_outline() {
        let mut t = Vec::new();
        t.extend(square(0.0, 0.0, 3.0, 1.0));
        t.extend(square(0.0, 2.0, 3.0, 3.0));
        t.extend(square(0.0, 1.0, 1.0, 2.0));
        t.extend(square(2.0, 1.0, 3.0, 2.0));
        let out = union(&t, 1e-12);
        assert_eq!(out.len(), 2, "{out:?}");
        assert_eq!(out[0], vec![[0.0, 0.0], [3.0, 0.0], [3.0, 3.0], [0.0, 3.0]]);
        assert_eq!(out[1], vec![[1.0, 1.0], [1.0, 2.0], [2.0, 2.0], [2.0, 1.0]]);
        assert!((area(&out[0]) + area(&out[1]) - 8.0).abs() < 1e-12);
    }

    #[test]
    fn crossing_triangles_meet_at_their_crossings() {
        let t = [
            [[0.0, 0.0], [4.0, 0.0], [2.0, 3.0]],
            [[0.0, 2.0], [2.0, -1.0], [4.0, 2.0]],
        ];
        let out = union(&t, 1e-12);
        assert_eq!(out.len(), 1, "{out:?}");
        assert_eq!(out[0].len(), 12, "{out:?}");
        assert!(area(&out[0]) > 6.0);
    }

    #[test]
    fn squares_touching_at_a_corner_stay_two_outlines() {
        let mut t = square(0.0, 0.0, 1.0, 1.0).to_vec();
        t.extend(square(1.0, 1.0, 2.0, 2.0));
        let out = union(&t, 1e-12);
        assert_eq!(out.len(), 2, "{out:?}");
        assert!(out.iter().all(|r| r.len() == 4 && area(r) > 0.0));
    }
}
