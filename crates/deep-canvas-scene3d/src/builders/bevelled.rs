use std::cmp::Reverse;
use std::collections::BinaryHeap;

use super::*;
use crate::shade::outline::{apart, holds_its_holes};

const A_LITTLE_WIDER: f64 = 1.004;

struct Corner {
    at: V2,
    since: f64,
    sides: [V2; 2],
    last: usize,
    next: usize,
    merged: Option<usize>,
}

impl Corner {
    fn moved_in(&self, d: f64) -> V2 {
        let [n1, n2] = self.sides;
        let m = [n1[0] + n2[0], n1[1] + n2[1]];
        let ml = sqrt(m[0] * m[0] + m[1] * m[1]).max(1e-15);
        let m = [m[0] / ml, m[1] / ml];
        let notch = n1[0] * n2[1] < n1[1] * n2[0];
        let sharpest = if notch { 0.707 } else { 1e-6 };
        let reach = (d - self.since) / (m[0] * n1[0] + m[1] * n1[1]).max(sharpest);
        [self.at[0] + m[0] * reach, self.at[1] + m[1] * reach]
    }
}

fn vanishes(corners: &[Corner], k: usize, d: f64) -> Option<Reverse<(u64, usize, usize)>> {
    let (a, b) = (&corners[k], &corners[corners[k].next]);
    let length = |d: f64| {
        let (p, q, n) = (a.moved_in(d), b.moved_in(d), a.sides[1]);
        (q[0] - p[0]) * n[1] - (q[1] - p[1]) * n[0]
    };
    let now = a.since.max(b.since);
    let (before, after) = (length(now).max(0.0), length(d));
    let at = now + (d - now) * before / (before - after);
    (after < -1e-12).then_some(Reverse((at.to_bits(), k, a.next)))
}

fn inset(ring: &[V2], d: f64) -> Vec<V2> {
    let n = ring.len();
    let left = |k: usize| -> V2 {
        let (u, v) = (ring[k % n], ring[(k + 1) % n]);
        let (dx, dy) = (v[0] - u[0], v[1] - u[1]);
        let l = sqrt(dx * dx + dy * dy).max(1e-15);
        [-dy / l, dx / l]
    };
    let mut corners: Vec<Corner> = (0..n)
        .map(|k| Corner {
            at: ring[k],
            since: 0.0,
            sides: [left(k + n - 1), left(k)],
            last: (k + n - 1) % n,
            next: (k + 1) % n,
            merged: None,
        })
        .collect();
    let mut queue: BinaryHeap<_> = (0..n).filter_map(|k| vanishes(&corners, k, d)).collect();
    while let Some(Reverse((since, a, b))) = queue.pop() {
        if corners[a].merged.or(corners[b].merged).is_some() {
            continue;
        }
        let (since, c) = (f64::from_bits(since), corners.len());
        let (p, q) = (corners[a].moved_in(since), corners[b].moved_in(since));
        let at = [(p[0] + q[0]) / 2.0, (p[1] + q[1]) / 2.0];
        if c + 3 == 2 * n {
            return vec![at; n];
        }
        let (last, next) = (corners[a].last, corners[b].next);
        corners.push(Corner {
            at,
            since,
            sides: [corners[a].sides[0], corners[b].sides[1]],
            last,
            next,
            merged: None,
        });
        (corners[a].merged, corners[b].merged) = (Some(c), Some(c));
        (corners[last].next, corners[next].last) = (c, c);
        queue.extend([last, c].iter().filter_map(|k| vanishes(&corners, *k, d)));
    }
    (0..n)
        .map(|mut k| {
            while let Some(c) = corners[k].merged {
                k = c;
            }
            corners[k].moved_in(d)
        })
        .collect()
}

fn without_repeats(ring: &mut Vec<V2>) {
    let extent = ring.iter().flatten().fold(0.0f64, |m, x| m.max(x.abs()));
    let same = |p: V2, q: V2| (p[0] - q[0]).abs().max((p[1] - q[1]).abs()) <= 1e-12 * extent;
    ring.dedup_by(|p, q| same(*p, *q));
    while ring.len() > 1 && same(ring[0], ring[ring.len() - 1]) {
        ring.pop();
    }
}

pub(super) fn bevelled(
    o: Vec<V2>,
    h: Vec<Vec<V2>>,
    y0: f64,
    y1: f64,
    bevel: f64,
) -> Result<(Vec<Level>, Vec<f64>), Fault> {
    if bevel < 0.0 || bevel >= y1 - y0 {
        return Err(bad("bevel"));
    }
    let (mut o, mut h) = oriented(&o, &h);
    if bevel == 0.0 {
        return Ok((vec![(o.clone(), h.clone()), (o, h)], vec![y0, y1]));
    }
    for ring in std::iter::once(&mut o).chain(&mut h) {
        without_repeats(ring);
    }
    let far = |d: f64| -> Level { (inset(&o, d), h.iter().map(|r| inset(r, d)).collect()) };
    let holds = |d: f64| {
        [d, d * A_LITTLE_WIDER].into_iter().all(|d| {
            let (o, h) = far(d);
            let rings: Vec<&[V2]> = std::iter::once(&o).chain(&h).map(Vec::as_slice).collect();
            area2(&o) > 0.0 && holds_its_holes(&o, &h) && apart(&rings)
        })
    };
    let mut width = bevel;
    if !holds(bevel) {
        let mut crossed = bevel;
        width = 0.0;
        for _ in 0..8 {
            let d = (width + crossed) / 2.0;
            if holds(d) {
                width = d;
            } else {
                crossed = d;
            }
        }
    }
    let top = far(width);
    Ok((
        vec![(o.clone(), h.clone()), (o, h), top],
        vec![y0, y1 - width, y1],
    ))
}
