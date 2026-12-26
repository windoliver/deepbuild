use std::cmp::Ordering;
use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::ops;
use deep_canvas::outline::{shells, winding, Contour, FillRule, Outlines, Shell};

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
    cells: BTreeMap<[i64; 2], Vec<usize>>,
    eps: f64,
}

impl Points {
    fn new(eps: f64) -> Points {
        Points {
            list: Vec::new(),
            cells: BTreeMap::new(),
            eps,
        }
    }

    fn cell(&self, p: V2) -> [i64; 2] {
        p.map(|x| (x / (2.0 * self.eps)).floor() as i64)
    }

    fn near(&self, p: V2) -> Option<usize> {
        let [x, y] = self.cell(p);
        let around = (-1..=1).flat_map(|i| (-1..=1).map(move |j| [x + i, y + j]));
        around
            .filter_map(|cell| self.cells.get(&cell))
            .flatten()
            .copied()
            .filter(|&k| {
                let q = self.list[k];
                (q[0] - p[0]).abs() <= self.eps && (q[1] - p[1]).abs() <= self.eps
            })
            .min()
    }

    fn at(&mut self, p: V2) -> usize {
        self.near(p).unwrap_or_else(|| {
            let k = self.list.len();
            self.cells.entry(self.cell(p)).or_default().push(k);
            self.list.push(p);
            k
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

fn meeting(boxes: &[[f64; 4]]) -> impl Iterator<Item = (usize, usize)> + '_ {
    let mut order: Vec<usize> = (0..boxes.len()).collect();
    order.sort_by(|a, b| boxes[*a][0].total_cmp(&boxes[*b][0]));
    (0..order.len()).flat_map(move |at| {
        let i = order[at];
        let reached = |j: &usize| boxes[*j][0] <= boxes[i][2];
        let after: Vec<usize> = (order[at + 1..].iter().copied())
            .take_while(reached)
            .filter(|&j| meet(&boxes[i], &boxes[j]))
            .collect();
        after.into_iter().map(move |j| (i.min(j), i.max(j)))
    })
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
    [0, 1].map(|k| match (r[k] == 0.0, s[k] == 0.0) {
        (true, _) => a[k],
        (_, true) => c[k],
        _ => a[k] + r[k] * t,
    })
}

fn split(points: &mut Points, segments: &[[usize; 2]]) -> Vec<Vec<usize>> {
    let eps = points.eps;
    let mut on: Vec<Vec<usize>> = segments.iter().map(|s| s.to_vec()).collect();
    let boxes: Vec<[f64; 4]> = (segments.iter())
        .map(|s| boxed(points.list[s[0]], points.list[s[1]], eps))
        .collect();
    let mut crossed = Vec::new();
    for (i, j) in meeting(&boxes) {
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
            crossed.push((i, j, crossing(p(a), p(b), p(c), p(d))));
        }
    }
    crossed.sort_unstable_by_key(|&(i, j, _)| (i, j));
    for (i, j, x) in crossed {
        let k = points.at(x);
        on[i].push(k);
        on[j].push(k);
    }
    on
}

fn along(points: &Points, segment: &[usize; 2], mut on: Vec<usize>) -> Vec<usize> {
    let (a, b) = (points.list[segment[0]], points.list[segment[1]]);
    let ab = sub(b, a);
    on.sort_by(|x, y| {
        let tx = dot(sub(points.list[*x], a), ab);
        let ty = dot(sub(points.list[*y], a), ab);
        tx.total_cmp(&ty).then(x.cmp(y))
    });
    on.dedup();
    on
}

fn either_way([a, b]: [usize; 2]) -> [usize; 2] {
    [a.min(b), a.max(b)]
}

fn pieces(points: &Points, segments: &[[usize; 2]], on: Vec<Vec<usize>>) -> BTreeSet<[usize; 2]> {
    let mut out = BTreeSet::new();
    for (s, list) in segments.iter().zip(on) {
        for w in along(points, s, list).windows(2) {
            out.insert(either_way([w[0], w[1]]));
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
    let mut points = Points::new(eps);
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

struct Shared {
    first: usize,
    turns: Vec<(usize, i64)>,
}

type Lines = BTreeMap<[usize; 2], Shared>;

struct Rows {
    low: f64,
    step: f64,
    lines: Vec<Vec<[usize; 2]>>,
}

impl Rows {
    fn new(points: &Points, lines: &Lines, across: usize) -> Rows {
        let ends = |line: &[usize; 2]| line.map(|k| points.list[k][across]);
        let (low, high) = (lines.keys().flat_map(ends))
            .fold((f64::MAX, f64::MIN), |(l, h), x| (l.min(x), h.max(x)));
        let count = lines.len().isqrt().max(1);
        let mut rows = Rows {
            low,
            step: (high - low) / count as f64,
            lines: vec![Vec::new(); count + 1],
        };
        for line in lines.keys() {
            let [a, b] = ends(line).map(|x| rows.row(x));
            for row in a.min(b)..=a.max(b) {
                rows.lines[row].push(*line);
            }
        }
        rows
    }

    fn row(&self, x: f64) -> usize {
        (((x - self.low) / self.step) as usize).min(self.lines.len() - 1)
    }
}

fn filled_beside(
    points: &Points,
    lines: &Lines,
    rows: &[Rows; 2],
    [from, to]: [usize; 2],
    rules: &[FillRule],
) -> (bool, bool) {
    let line = either_way([from, to]);
    let [a, b] = line.map(|k| points.list[k]);
    let d = sub(b, a);
    let m = [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0];
    let upright = d[1].abs() > d[0].abs();
    let (ray, across) = if upright { (0, 1) } else { (1, 0) };
    let mut far: BTreeMap<usize, i64> = BTreeMap::new();
    for other in &rows[across].lines[rows[across].row(m[across])] {
        let [p, q] = other.map(|k| points.list[k]);
        let below = p[across] <= m[across];
        if *other == line || below == (q[across] <= m[across]) {
            continue;
        }
        let at = p[ray] + (m[across] - p[across]) / (q[across] - p[across]) * (q[ray] - p[ray]);
        if at > m[ray] {
            let way = if below == upright { 1 } else { -1 };
            for (fill, turn) in &lines[other].turns {
                *far.entry(*fill).or_default() += way * turn;
            }
        }
    }
    let far_is_right = (d[across] > 0.0) == upright;
    let mut near = far.clone();
    for (fill, turn) in &lines[&line].turns {
        *near.entry(*fill).or_default() += if far_is_right { *turn } else { -turn };
    }
    let filled = |turns: BTreeMap<usize, i64>| turns.iter().any(|(f, n)| rules[*f].filled(*n));
    let (far, near) = (filled(far), filled(near));
    if far_is_right == (from < to) {
        (near, far)
    } else {
        (far, near)
    }
}

fn resolved(o: &Outlines, group: &[usize], eps: f64) -> Option<Vec<Contour>> {
    let mut points = Points::new(eps);
    let mut segments = Vec::new();
    let mut from = Vec::new();
    let mut corners = 0;
    for &c in group {
        let ring: Vec<usize> = (o.contours[c].points.iter())
            .map(|p| points.at(*p))
            .collect();
        corners += ring.len();
        for (k, &a) in ring.iter().enumerate() {
            let b = ring[(k + 1) % ring.len()];
            if a != b {
                segments.push([a, b]);
                from.push(c);
            }
        }
    }
    let apart = points.list.len() == corners;
    let on = split(&mut points, &segments);
    if apart && on.iter().all(|list| list.len() == 2) {
        return None;
    }
    let mut lines = Lines::new();
    let walks: Vec<Vec<usize>> = (segments.iter().zip(on))
        .map(|(s, list)| along(&points, s, list))
        .collect();
    for (walk, &c) in walks.iter().zip(&from) {
        for w in walk.windows(2) {
            let line = lines.entry(either_way([w[0], w[1]])).or_insert(Shared {
                first: c,
                turns: Vec::new(),
            });
            line.turns
                .push((o.contours[c].fill, if w[0] < w[1] { 1 } else { -1 }));
        }
    }
    let mut meets = vec![0; points.list.len()];
    for k in lines.keys().flatten() {
        meets[*k] += 1;
    }
    let rows = [0, 1].map(|across| Rows::new(&points, &lines, across));
    let mut edges = BTreeSet::new();
    let mut before: Option<([usize; 2], (bool, bool))> = None;
    for w in walks.iter().flat_map(|walk| walk.windows(2)) {
        let [a, b] = [w[0], w[1]];
        let sides = match before {
            Some(([start, end], sides)) if end == a && start != b && meets[a] == 2 => sides,
            _ => filled_beside(&points, &lines, &rows, [a, b], &o.rules),
        };
        before = Some(([a, b], sides));
        match sides {
            (true, false) => edges.insert([a, b]),
            (false, true) => edges.insert([b, a]),
            _ => false,
        };
    }
    let edges: Vec<[usize; 2]> = edges.into_iter().collect();
    let contour = |ring: Vec<usize>| {
        let first = (0..ring.len())
            .filter_map(|k| lines.get(&either_way([ring[k], ring[(k + 1) % ring.len()]])))
            .map(|line| line.first)
            .min()?;
        Some(Contour {
            points: ring.into_iter().map(|k| points.list[k]).collect(),
            of: o.contours[first].of.clone(),
            fill: o.rules.len(),
        })
    };
    Some(
        chain(&points, &edges)
            .into_iter()
            .filter_map(contour)
            .collect(),
    )
}

fn box_of(ring: &[V2], eps: f64) -> [f64; 4] {
    ring.iter().fold(
        [f64::MAX, f64::MAX, f64::MIN, f64::MIN],
        |[x0, y0, x1, y1], p| {
            [
                x0.min(p[0] - eps),
                y0.min(p[1] - eps),
                x1.max(p[0] + eps),
                y1.max(p[1] + eps),
            ]
        },
    )
}

fn neighbours(contours: &[Contour], eps: f64) -> Vec<Vec<usize>> {
    let boxes: Vec<[f64; 4]> = contours.iter().map(|c| box_of(&c.points, eps)).collect();
    let mut home: Vec<usize> = (0..boxes.len()).collect();
    let root = |home: &[usize], mut k: usize| {
        while home[k] != k {
            k = home[k];
        }
        k
    };
    for (i, j) in meeting(&boxes) {
        let (a, b) = (root(&home, i), root(&home, j));
        home[a.max(b)] = a.min(b);
    }
    let mut groups: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for k in 0..home.len() {
        groups.entry(root(&home, k)).or_default().push(k);
    }
    groups.into_values().collect()
}

pub(crate) fn apart(rings: &[&[V2]]) -> bool {
    let extent =
        (rings.iter().flat_map(|r| r.iter().flatten())).fold(0.0f64, |m, x| m.max(x.abs()));
    let eps = 1e-12 * extent;
    let sides: Vec<[V2; 2]> = (rings.iter())
        .flat_map(|r| (0..r.len()).map(|k| [r[k], r[(k + 1) % r.len()]]))
        .filter(|[a, b]| a != b)
        .collect();
    let boxes: Vec<[f64; 4]> = (sides.iter()).map(|[a, b]| boxed(*a, *b, eps)).collect();
    let mut pairs = meeting(&boxes).map(|(i, j)| (sides[i], sides[j]));
    pairs.all(|([a, b], [c, d])| {
        let touch = inside(c, a, b, eps)
            || inside(d, a, b, eps)
            || inside(a, c, d, eps)
            || inside(b, c, d, eps);
        let split = |a, b, c, d| side(a, b, c, eps) * side(a, b, d, eps) == -1;
        !touch && !(split(a, b, c, d) && split(c, d, a, b))
    })
}

pub(crate) fn holds_its_holes(outer: &[V2], holes: &[Vec<V2>]) -> bool {
    let boxes: Vec<[f64; 4]> = holes.iter().map(|r| box_of(r, 0.0)).collect();
    let around = |ring: &[V2], p: V2| winding(ring, p) != 0;
    (holes.iter().enumerate()).all(|(k, hole)| {
        let p = hole[0];
        let mut others =
            (0..holes.len()).filter(|j| *j != k && meet(&boxes[*j], &boxed(p, p, 0.0)));
        around(outer, p) && !others.any(|j| around(&holes[j], p))
    })
}

pub(crate) fn shells_by_name(o: &Outlines, ignore_rule: bool) -> Vec<Shell> {
    (o.contours.chunk_by(|a, b| a.of == b.of))
        .flat_map(|own| {
            let own = Outlines {
                contours: own.to_vec(),
                rules: o.rules.clone(),
            };
            shells(&merged(own), ignore_rule)
        })
        .collect()
}

fn merged(o: Outlines) -> Outlines {
    let extent = (o.contours.iter())
        .flat_map(|c| c.points.iter().flatten())
        .fold(0.0f64, |m, x| m.max(x.abs()));
    let eps = 1e-12 * extent;
    let mut placed: Vec<(usize, Contour)> = Vec::new();
    for group in neighbours(&o.contours, eps) {
        match resolved(&o, &group, eps) {
            Some(rings) => placed.extend(rings.into_iter().map(|c| (group[0], c))),
            None => placed.extend(group.iter().map(|&k| (k, o.contours[k].clone()))),
        }
    }
    placed.sort_by_key(|(k, _)| *k);
    let mut rules = o.rules;
    rules.push(FillRule::NonZero);
    Outlines {
        contours: placed.into_iter().map(|(_, c)| c).collect(),
        rules,
    }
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

    fn drawn(rings: &[&[V2]], rule: FillRule) -> Outlines {
        let contours = rings.iter().enumerate().map(|(k, points)| Contour {
            points: points.to_vec(),
            of: format!("glyph{k}"),
            fill: 0,
        });
        Outlines {
            contours: contours.collect(),
            rules: vec![rule],
        }
    }

    #[test]
    fn outlines_that_do_not_meet_keep_their_corners_and_their_order() {
        let rings: [&[V2]; 3] = [
            &[[0.0, 0.0], [1.0, 0.0], [1.0, 3.0], [0.0, 3.0]],
            &[[0.0, 4.0], [1.0, 4.0], [1.0, 5.0], [0.0, 5.0]],
            &[[0.9, -1.0], [2.0, -1.0], [3.0, -1.0], [3.0, 2.9]],
        ];
        let o = drawn(&rings, FillRule::NonZero);
        assert_eq!(merged(o.clone()).contours, o.contours);
    }

    #[test]
    fn merged_outlines_fill_what_their_rule_fills() {
        let mut seed = 6326u64;
        let mut next = || {
            seed = seed
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            (seed >> 40) as f64 / (1u64 << 24) as f64
        };
        for case in 0..200 {
            let rings: Vec<Vec<V2>> = (0..1 + case % 4)
                .map(|_| {
                    (0..3 + case % 6)
                        .map(|_| match case % 3 {
                            0 => [(next() * 6.0).floor(), (next() * 6.0).floor()],
                            _ => [next() * 6.0, next() * 6.0],
                        })
                        .collect()
                })
                .collect();
            let rule = if case % 2 == 0 {
                FillRule::NonZero
            } else {
                FillRule::EvenOdd
            };
            let o = drawn(&rings.iter().map(Vec::as_slice).collect::<Vec<_>>(), rule);
            let s = shells(&merged(o.clone()), false);
            let held = |p: V2| {
                s.iter()
                    .any(|s| holds(&s.outer, p) && !s.holes.iter().any(|h| holds(h, p)))
            };
            let wrong = (0..1000)
                .map(|_| [next() * 6.0, next() * 6.0])
                .filter(|p| held(*p) != o.covers(*p))
                .count();
            assert_eq!(wrong, 0, "case {case}: {rings:?}");
        }
    }

    fn bar(x: f64, y: f64, wide: f64, tall: f64) -> Vec<V2> {
        vec![[x, y], [x + wide, y], [x + wide, y + tall], [x, y + tall]]
    }

    fn turned(at: V2, turn: f64, ring: &[V2]) -> Vec<V2> {
        let (s, c) = (ops::sin(turn), ops::cos(turn));
        (ring.iter())
            .map(|p| [at[0] + p[0] * c - p[1] * s, at[1] + p[0] * s + p[1] * c])
            .collect()
    }

    fn disc(r: f64) -> Vec<V2> {
        let turn = |k: u32| ops::rad(f64::from(k) * 5.625);
        (0..64)
            .map(|k| [r * ops::cos(turn(k)), r * ops::sin(turn(k))])
            .collect()
    }

    #[test]
    fn a_face_covers_what_its_drawing_fills() {
        let grid = |n: u32, wide: f64, gap: f64, over: f64| -> Vec<Vec<V2>> {
            let long = gap * f64::from(n - 1) + wide + 2.0 * over;
            (0..n)
                .map(|k| gap * f64::from(k))
                .flat_map(|t| [bar(t, -over, wide, long), bar(-over, t, long, wide)])
                .collect()
        };
        let mut drawings = Vec::new();
        for k in 1..13 {
            let part = f64::from(k) / 10.0;
            drawings.push((format!("a # of bars {part} wide"), grid(2, part, 3.0, 1.1)));
            drawings.push((
                format!("a window of bars {part} wide"),
                grid(5, part, 1.7, 0.0),
            ));
            let mut wheel = vec![disc(10.0), disc(8.3).into_iter().rev().collect()];
            wheel.extend((0..k + 3).map(|s| {
                let turn = (360.0 * f64::from(s) / f64::from(k + 3)).to_radians();
                turned([0.0, 0.0], turn, &bar(0.0, -part / 2.0, 9.5, part))
            }));
            drawings.push((format!("a wheel of {} spokes", k + 3), wheel));
            let third = |x: f64| (x * 1000.0 / 3.0).round() / 1000.0;
            let plots = (0..k + 2).map(|s| bar(third(f64::from(s)), 0.0, third(1.0), part));
            drawings.push((format!("{} plots side by side", k + 2), plots.collect()));
            let hole = disc(8.0).into_iter().rev().collect();
            let gem = turned(
                [0.0, 0.0],
                (f64::from(k) * 5.625).to_radians(),
                &[[8.0, 0.0], [0.0, 8.0], [-8.0, 0.0], [0.0, -8.0]],
            );
            drawings.push((
                format!("a ring and a gem turned by {k}"),
                vec![disc(10.0), hole, gem],
            ));
        }
        let mut wrong = Vec::new();
        for (name, rings) in drawings {
            for size in [1.0, 0.0001] {
                let rings: Vec<Vec<V2>> = (rings.iter())
                    .map(|r| r.iter().map(|p| p.map(|x| x * size)).collect())
                    .collect();
                let o = drawn(
                    &rings.iter().map(Vec::as_slice).collect::<Vec<_>>(),
                    FillRule::NonZero,
                );
                let mut made: Vec<[V2; 3]> = Vec::new();
                let mut face = 0.0;
                for shell in shells(&merged(o.clone()), false) {
                    let corners = [shell.outer.clone(), shell.holes.concat()].concat();
                    let ears = crate::geom::triangulate(&shell.outer, &shell.holes);
                    made.extend(ears.iter().map(|t| t.map(|k| corners[k as usize])));
                    face += area(&shell.outer) + shell.holes.iter().map(|h| area(h)).sum::<f64>();
                }
                let held = |p: V2| {
                    made.iter().any(|t| {
                        let side = |k: usize| cross(sub(t[(k + 1) % 3], t[k]), sub(p, t[k]));
                        (0..3).all(|k| side(k) >= 0.0) || (0..3).all(|k| side(k) <= 0.0)
                    })
                };
                let [low, high] = [f64::min, f64::max]
                    .map(|of| [0, 1].map(|k| rings.iter().flatten().map(|p| p[k]).fold(0.0, of)));
                let off = (0..2500)
                    .map(|k| [f64::from(k % 50) + 0.4142, f64::from(k / 50) + 0.4142])
                    .map(|s| [0, 1].map(|k| low[k] + (high[k] - low[k]) * s[k] / 50.0))
                    .filter(|p| held(*p) != o.covers(*p))
                    .count();
                let whole = made.iter().map(|t| area(t)).sum::<f64>() / face;
                if off > 0 || (whole - 1.0).abs() > 1e-9 {
                    wrong.push(format!(
                        "{name} at {size}: {off} of 2500 points, {whole:.4} of its face"
                    ));
                }
            }
        }
        assert!(wrong.is_empty(), "{wrong:#?}");
    }
}
