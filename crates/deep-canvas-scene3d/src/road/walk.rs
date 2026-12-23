use std::collections::BTreeMap;

use deep_canvas::schedule::{sha256_hex, Key};

use super::lay::{apart, strayed, Side};
use crate::geom::{add, length, scale, sub, V3};

const RADIUS: f64 = 0.3;
const HEIGHT: f64 = 1.8;
const CLIMB: f64 = 0.3;
const SLOPE: f64 = 45.0;
const TAGS: [&str; 2] = ["pavement", "crossing"];
const OFF: f64 = 0.02;
const RISE: f64 = 0.3;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub(super) enum Tag {
    Pavement = 1,
    Crossing = 2,
}

struct Polygon {
    points: Vec<V3>,
    tag: Tag,
}

#[derive(Default)]
pub(super) struct Paths {
    polygons: Vec<Polygon>,
    mid_block: Vec<[usize; 2]>,
}

pub(crate) struct Walk {
    pub sha256: String,
    pub bytes: String,
}

fn climbs(points: &[V3]) -> f64 {
    let ys = points.iter().map(|p| p[1]);
    let (lo, hi) = ys.fold((f64::INFINITY, f64::NEG_INFINITY), |(l, h), y| {
        (l.min(y), h.max(y))
    });
    hi - lo
}

fn mean(points: &[V3]) -> V3 {
    let sum = points.iter().fold([0.0; 3], |a, p| add(a, *p));
    scale(sum, 1.0 / points.len() as f64)
}

fn mix(p: V3, q: V3, f: f64) -> V3 {
    add(p, scale(sub(q, p), f))
}

impl Paths {
    fn push(&mut self, points: &[V3], tag: Tag) -> Option<usize> {
        let mut kept: Vec<V3> = Vec::new();
        for p in points {
            if kept.iter().all(|q| apart(*p, *q) > 1e-6) {
                kept.push(*p);
            }
        }
        if kept.len() < 3 {
            return None;
        }
        self.polygons.push(Polygon { points: kept, tag });
        Some(self.polygons.len() - 1)
    }

    pub fn pavement(&mut self, sides: &[Side], held: &[bool]) -> Vec<usize> {
        let paved = |s: &Side| apart(s.back, s.out) > 1e-6;
        let mut out = Vec::new();
        let mut from = 0;
        while from + 1 < sides.len() {
            let mut to = from + 1;
            while to + 1 < sides.len() && !held[to] && self.even(&sides[from..=to + 1]) {
                to += 1;
            }
            let (a, b) = (&sides[from], &sides[to]);
            if paved(a) || paved(b) {
                out.extend(self.push(&[a.back, a.out, b.out, b.back], Tag::Pavement));
            }
            from = to;
        }
        out
    }

    fn even(&self, sides: &[Side]) -> bool {
        let (a, b) = (&sides[0], &sides[sides.len() - 1]);
        climbs(&[a.back, a.out, b.out, b.back]) <= RISE
            && sides.iter().all(|s| {
                strayed(a.back, b.back, s.back).0 <= OFF && strayed(a.out, b.out, s.out).0 <= OFF
            })
    }

    pub fn crossing(&mut self, [a, b]: [[&Side; 2]; 2]) {
        let paved = |s: &Side| apart(s.back, s.out) > 1e-6;
        if !(paved(a[0]) && paved(a[1])) {
            return;
        }
        let [p, q, r, s] = [a[0].back, a[1].back, b[1].back, b[0].back];
        let across = climbs(&[p, q]).max(climbs(&[s, r]));
        let n = (across / RISE).ceil().max(1.0) as usize;
        let on = |p: V3, q: V3, k: usize| match k {
            0 => p,
            k if k == n => q,
            k => mix(p, q, k as f64 / n as f64),
        };
        for k in 0..n {
            let strip = [on(p, q, k), on(p, q, k + 1), on(s, r, k + 1), on(s, r, k)];
            self.push(&strip, Tag::Crossing);
        }
    }

    pub fn across(&mut self, left: &[usize], right: &[usize]) {
        if let (Some(a), Some(b)) = (left.get(left.len() / 2), right.get(right.len() / 2)) {
            self.mid_block.push([*a, *b]);
        }
    }

    fn links(&self) -> Vec<[usize; 2]> {
        let point = |p: &V3| p.map(|x| (x * 1e5).round() as i64);
        let mut edges: BTreeMap<[[i64; 3]; 2], Vec<usize>> = BTreeMap::new();
        for (i, polygon) in self.polygons.iter().enumerate() {
            let points = &polygon.points;
            for (k, p) in points.iter().enumerate() {
                let (p, q) = (point(p), point(&points[(k + 1) % points.len()]));
                edges.entry([p.min(q), p.max(q)]).or_default().push(i);
            }
        }
        let mut links: Vec<[usize; 2]> = self.mid_block.iter().flat_map(|&l| both(l)).collect();
        for held in edges.values() {
            for (k, a) in held.iter().enumerate() {
                links.extend(held[k + 1..].iter().flat_map(|b| both([*a, *b])));
            }
        }
        links.sort_unstable();
        links.dedup();
        links
    }

    pub fn written(&self, source: Key) -> Walk {
        let mut out: Vec<u8> = b"NAVG".to_vec();
        let int = |out: &mut Vec<u8>, n: usize| out.extend((n as u32).to_le_bytes());
        let real = |out: &mut Vec<u8>, x: f64| out.extend((x as f32).to_le_bytes());
        let links = self.links();
        int(&mut out, 2);
        int(&mut out, 1);
        for x in [RADIUS, HEIGHT, CLIMB, SLOPE, 0.0] {
            real(&mut out, x);
        }
        let mut named = [0u8; 32];
        named[..16].copy_from_slice(&source.0);
        out.extend(named);
        int(&mut out, self.polygons.len());
        int(&mut out, links.len());
        int(&mut out, TAGS.len());
        for tag in TAGS {
            let mut name = [0u8; 32];
            name[..tag.len()].copy_from_slice(tag.as_bytes());
            out.extend(name);
        }
        for polygon in &self.polygons {
            let ys = polygon.points.iter().map(|p| p[1]);
            let (lo, hi) = ys.fold((f64::INFINITY, f64::NEG_INFINITY), |(l, h), y| {
                (l.min(y), h.max(y))
            });
            real(&mut out, (lo + hi) / 2.0);
            int(&mut out, polygon.points.len());
            for x in polygon.points.iter().flatten() {
                real(&mut out, *x);
            }
            int(&mut out, polygon.tag as usize);
        }
        for [a, b] in links {
            let step = sub(
                mean(&self.polygons[b].points),
                mean(&self.polygons[a].points),
            );
            int(&mut out, a);
            int(&mut out, b);
            real(&mut out, length(step));
            real(&mut out, step[1]);
            out.extend([0u8; 8]);
        }
        Walk {
            sha256: sha256_hex(&out),
            bytes: base64(&out),
        }
    }
}

fn both([a, b]: [usize; 2]) -> [[usize; 2]; 2] {
    [[a, b], [b, a]]
}

fn base64(bytes: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for three in bytes.chunks(3) {
        let at = |k: usize| u32::from(three.get(k).copied().unwrap_or(0));
        let n = at(0) << 16 | at(1) << 8 | at(2);
        for k in 0..4 {
            match k <= three.len() {
                true => out.push(LETTERS[(n >> (18 - 6 * k) & 63) as usize] as char),
                false => out.push('='),
            }
        }
    }
    out
}
