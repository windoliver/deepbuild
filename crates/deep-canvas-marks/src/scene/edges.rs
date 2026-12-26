use super::{verb_points, Mark};
use crate::path::Verb;

pub(super) fn fill_outline(mark: &Mark) -> Option<Vec<Verb>> {
    let moved = |verbs: &[Verb], by: [f64; 2]| -> Vec<Verb> {
        let m = |p: [f64; 2]| [p[0] + by[0], p[1] + by[1]];
        verbs
            .iter()
            .map(|v| match *v {
                Verb::Move(p) => Verb::Move(m(p)),
                Verb::Line(p) => Verb::Line(m(p)),
                Verb::Quad(a, b) => Verb::Quad(m(a), m(b)),
                Verb::Cubic(a, b, c) => Verb::Cubic(m(a), m(b), m(c)),
                Verb::Close => Verb::Close,
            })
            .collect()
    };
    match mark {
        Mark::Path {
            geometry, offset, ..
        } if geometry.fill && geometry.stroke.is_none() => Some(moved(&geometry.verbs, *offset)),
        Mark::Shape {
            verbs,
            fill: Some((_, opacity)),
            stroke: None,
            ..
        } if *opacity == 1.0 => Some(verbs.clone()),
        _ => None,
    }
}

pub(super) fn edge_keys(verbs: &[Verb]) -> Vec<Vec<[i64; 2]>> {
    let q = |p: [f64; 2]| {
        [
            (p[0] * 1024.0).round() as i64,
            (p[1] * 1024.0).round() as i64,
        ]
    };
    let (mut start, mut at) = ([0.0; 2], [0.0; 2]);
    let mut out = Vec::new();
    let mut push = |points: Vec<[f64; 2]>| {
        let fwd: Vec<[i64; 2]> = points.iter().map(|p| q(*p)).collect();
        let back: Vec<[i64; 2]> = fwd.iter().rev().copied().collect();
        if fwd.first() != fwd.last() {
            out.push(fwd.min(back));
        }
    };
    for v in verbs {
        match *v {
            Verb::Move(p) => (start, at) = (p, p),
            Verb::Close => {
                push(vec![at, start]);
                at = start;
            }
            _ => {
                let mut points = vec![at];
                points.extend(verb_points(v));
                at = *points.last().expect("a drawing verb has a point");
                push(points);
            }
        }
    }
    out
}
