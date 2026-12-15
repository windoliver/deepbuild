use crate::path::Verb;
use crate::pathops::Seg;

pub(super) fn anchor_lengths(verbs: &[Verb], count: usize) -> Vec<f64> {
    let mut at = Vec::with_capacity(count);
    let (mut s, mut cur, mut start) = (0.0, [0.0, 0.0], [0.0, 0.0]);
    for v in verbs {
        let (seg, end) = match *v {
            Verb::Move(p) => {
                at.push(s);
                (cur, start) = (p, p);
                continue;
            }
            Verb::Line(p) => (Seg::Line(cur, p), p),
            Verb::Quad(a, p) => (Seg::Quad(cur, a, p), p),
            Verb::Cubic(a, b, p) => (Seg::Cubic(cur, a, b, p), p),
            Verb::Close => {
                s += Seg::Line(cur, start).length();
                cur = start;
                continue;
            }
        };
        s += seg.length();
        at.push(s);
        cur = end;
    }
    at.truncate(count);
    while at.len() < count {
        at.push(s);
    }
    at
}
