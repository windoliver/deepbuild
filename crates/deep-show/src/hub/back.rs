use std::borrow::Cow;

use serde_json::Value;

use super::Row;
pub(crate) mod delta;
use delta::{apply, diff};

pub struct Back {
    from: u64,
    delta: Box<str>,
}

fn behind(row: &mut Row, newer: &Row) {
    let delta = diff(&newer.doc, &row.doc);
    row.back = Some(Back {
        from: newer.rev,
        delta,
    });
    row.doc = Default::default();
}

pub(super) fn push(rows: &mut Vec<Row>, mut row: Row) {
    let current = rows.iter().position(|r| r.state == "current");
    match current {
        Some(k) if row.state != "current" => behind(&mut row, &rows[k]),
        _ => {
            for r in rows.iter_mut().filter(|r| r.back.is_none()) {
                if r.state == "current" {
                    r.state = "superseded";
                }
                behind(r, &row);
            }
        }
    }
    rows.push(row);
}

pub fn whole_of<'r>(rows: &'r [Row], row: &'r Row) -> Option<Cow<'r, Value>> {
    let mut chain = Vec::new();
    let mut at = row;
    while let Some(back) = &at.back {
        chain.push(&back.delta);
        at = rows.iter().rev().find(|r| r.rev == back.from)?;
    }
    if chain.is_empty() {
        return Some(Cow::Borrowed(&at.doc));
    }
    let mut value = Value::clone(&at.doc);
    for delta in chain.into_iter().rev() {
        apply(&mut value, delta);
    }
    Some(Cow::Owned(value))
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas::show::{Writer, WriterKind};
    use serde_json::json;

    fn row(rev: u64, state: &'static str, doc: Value) -> Row {
        Row {
            rev,
            base_rev: rev.saturating_sub(1),
            writer: Writer {
                kind: WriterKind::Plugin,
                id: "w".into(),
            },
            patch: None,
            hash: format!("h{rev}"),
            state,
            doc: doc.into(),
            back: None,
        }
    }

    #[test]
    fn every_older_row_rebuilds_to_the_bytes_it_was_shown_with() {
        let shown = [
            ("refused", json!({"items": {"r": {"x": -0.0}}, "z": 1})),
            ("refused", json!({"items": {"r": {"x": 0.0}}, "z": 1})),
            (
                "current",
                json!({"z": 1, "items": {"a": {"x": 1.5, "y": [1, 2]}, "b": {"k": "v"}}, "m": null}),
            ),
            (
                "current",
                json!({"items": {"b": {"k": "v"}, "a": {"x": 1.5, "y": [1, 2]}}, "z": 1}),
            ),
            (
                "refused",
                json!({"items": {"c": 3}, "z": 1.0, "n": {"deep": {"er": true}}}),
            ),
            (
                "current",
                json!({"z": 1, "items": {"a": {"y": [2, 1], "x": 1.5}, "d": {}}, "q": "s"}),
            ),
            ("refused", json!(["not", "an", "object"])),
            (
                "current",
                json!({"z": 1, "items": {"a": {"y": [2, 1], "x": 1.5}, "d": {}}, "q": "s"}),
            ),
            (
                "current",
                json!({"z": 2, "q": "s", "items": {"d": {}, "a": {"x": 2.5, "y": [2, 1]}}}),
            ),
        ];
        let mut rows = Vec::new();
        for (k, (state, doc)) in shown.iter().enumerate() {
            push(&mut rows, row(k as u64 + 1, state, doc.clone()));
        }
        assert!(rows[..rows.len() - 1].iter().all(|r| r.doc.is_null()));
        for (r, (_, doc)) in rows.iter().zip(&shown) {
            let rebuilt = whole_of(&rows, r).expect("rebuilds");
            assert_eq!(rebuilt.to_string(), doc.to_string(), "rev {}", r.rev);
        }
    }
}
