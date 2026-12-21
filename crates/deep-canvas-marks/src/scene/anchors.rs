use serde_json::Value;

use super::Evaluated;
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

pub(super) fn graph_row(graph: &Value, id: &str, field: &str) -> Option<Evaluated> {
    let rows = ["nodes", "edges"]
        .into_iter()
        .filter_map(|k| graph.get(k)?.as_array());
    let row = rows
        .flatten()
        .find(|r| r.get("id").and_then(Value::as_str) == Some(id))?;
    Some(row.get(field).and_then(Value::as_f64).map(|v| (v, None)))
}
