use super::{assemble, centroid, Bevel, Beveled, Limit, NewFaces, Sources};
use crate::geom::{add, cross, length, scale, sub, unit, V3};
use crate::poly::{counted, Halves, Poly};

pub(super) fn cut(p: &Poly, b: &Bevel, part_of: &[Option<u32>]) -> Beveled {
    let h = Halves::of(p);
    let (faces, corners, edges, points) =
        (p.faces.len(), h.from.len(), h.ends.len(), p.points.len());
    let normal: Vec<V3> = (0..faces).map(|f| unit(p.normal(f))).collect();
    let pt = |i: u32| p.points[i as usize];
    let before: Vec<u32> = (0..corners).map(|c| h.from[h.prev(c)]).collect();
    let succ = |c: usize| {
        h.across(h.edge[h.prev(c)] as usize, h.from[c], before[c])
            .map(|x| h.first[x] as usize)
    };
    let by_point = counted(corners, points, |c| h.from[c as usize] as usize);
    let fans = || by_point.chunk_by(|a, b| h.from[*a as usize] == h.from[*b as usize]);
    let mut cut = vec![false; points];
    for at_v in fans() {
        let v = h.from[at_v[0] as usize] as usize;
        let closed = at_v.iter().all(|&c| succ(c as usize).is_some());
        let picked = match &b.limit {
            Limit::All | Limit::Angle(_) => true,
            Limit::Parts(parts) => at_v
                .iter()
                .any(|&c| part_of[h.face[c as usize] as usize].is_some_and(|q| parts.contains(&q))),
            Limit::Weight(w) => w[v] > 0.0,
        };
        cut[v] = closed && picked;
    }
    let is_cut = |v: u32| cut[v as usize];
    let mut width = b.width;
    if b.clamp {
        for &(lo, hi) in &h.ends {
            if is_cut(lo) || is_cut(hi) {
                width = width.min(0.5 * length(sub(pt(hi), pt(lo))));
            }
        }
    }
    let end = |e: u32, v: u32| u32::from(h.ends[e as usize].1 == v);
    let slot = |e: u32, v: u32| points as u32 + 2 * e + end(e, v);
    let mut pos: Vec<V3> = p.points.clone();
    let mut from: Vec<u32> = (0..points as u32).collect();
    pos.resize(points + 2 * edges, [0.0; 3]);
    from.resize(points + 2 * edges, 0);
    for (e, &(lo, hi)) in h.ends.iter().enumerate() {
        for (v, other) in [(lo, hi), (hi, lo)] {
            if is_cut(v) {
                let q = slot(e as u32, v) as usize;
                pos[q] = add(pt(v), scale(unit(sub(pt(other), pt(v))), width));
                from[q] = v;
            }
        }
    }
    let mut out = NewFaces::with_capacity(faces + points, 2 * corners, b.harden);
    for (f, &n_f) in normal.iter().enumerate() {
        out.open(f as u32, false);
        for c in h.start[f] as usize..h.start[f + 1] as usize {
            let v = h.from[c];
            if is_cut(v) {
                out.points.push(slot(h.edge[h.prev(c)], v));
                out.points.push(slot(h.edge[c], v));
            } else {
                out.points.push(v);
            }
        }
        if b.harden {
            let n = out.points.len() - out.start[f] as usize;
            out.normals.extend(std::iter::repeat_n(n_f, n));
        }
    }
    let near = Sources::of(p, &h, &normal);
    let (mut ring, mut cands, mut scratch): (Vec<u32>, Vec<u32>, Vec<V3>) =
        (Vec::new(), Vec::new(), Vec::new());
    for at_v in fans() {
        let v = h.from[at_v[0] as usize];
        if !is_cut(v) {
            continue;
        }
        ring.clear();
        let start = h.first[at_v[0] as usize] as usize;
        let mut c = start;
        for _ in 0..at_v.len() {
            ring.push(slot(h.edge[h.prev(c)], v));
            match succ(c) {
                Some(next) if next != start => c = next,
                _ => break,
            }
        }
        scratch.clear();
        scratch.extend(ring.iter().map(|&q| pos[q as usize]));
        let flat = unit((0..scratch.len()).fold([0.0; 3], |s, k| {
            add(s, cross(scratch[k], scratch[(k + 1) % scratch.len()]))
        }));
        cands.clear();
        cands.extend(at_v.iter().map(|&c| h.face[c as usize]));
        let src = near.nearer(&mut cands, centroid(&mut scratch));
        out.open(src, true);
        out.points.extend_from_slice(&ring);
        if b.harden {
            out.normals.extend(std::iter::repeat_n(flat, ring.len()));
        }
    }
    assemble(p, out, &pos, &from, b.harden)
}
