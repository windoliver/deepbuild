use serde_json::{json, Map, Value};

use crate::piece::Piece;
use crate::world::Record;
use crate::{bad, F};

pub(crate) fn frames(
    piece: &Piece,
    spans: Option<&Value>,
    rec: &Record,
    opened: Option<(i64, &Map<String, Value>)>,
) -> Result<Value, Value> {
    let Some(spans) = spans else {
        return Ok(json!([]));
    };
    let len = piece.items.first().map_or(0, |i| i.step);
    if len == 0 || !piece.items.windows(2).all(|w| w[0].step == w[1].step) {
        return Err(bad("frames need every item at one step rate"));
    }
    let what = |w: String| json!({"ok": false, "code": "bad_input", "what": w});
    let mut out = Vec::new();
    for span in spans.as_array().ok_or_else(|| bad("frames"))? {
        let (Some(from), Some(count), Some(names)) = (
            span.get("from").and_then(Value::as_i64),
            span.get("count")
                .and_then(Value::as_i64)
                .filter(|n| *n >= 0),
            span.get("arrays").and_then(Value::as_array),
        ) else {
            return Err(bad("frames"));
        };
        let names: Vec<&str> = names
            .iter()
            .map(Value::as_str)
            .collect::<Option<_>>()
            .ok_or_else(|| bad("frames"))?;
        let linear = piece.items.iter().flat_map(|i| {
            i.writes
                .iter()
                .filter(|w| w.linear)
                .map(move |w| format!("{}.{}", i.id, w.name))
        });
        if let Some(n) = linear.into_iter().find(|n| names.contains(&n.as_str())) {
            return Err(what(format!(
                "{n} is a linear write, whose frames a bake doesn't give yet (#2099)"
            )));
        }
        let mut list = Vec::new();
        let mut at: Option<(i64, Option<Map<String, Value>>)> = None;
        for j in 0..count {
            let t = j
                .checked_mul(F / 60)
                .and_then(|d| d.checked_add(from))
                .ok_or_else(|| bad("frames"))?;
            let k = t.div_euclid(len);
            if at.as_ref().is_none_or(|(s, _)| *s != k) {
                let row = match opened {
                    Some((s, arrays)) if k == s - 1 => Some(arrays.clone()),
                    _ => rec.rows().contains_key(&k).then(|| rec.arrays_at(piece, k)),
                };
                at = Some((k, row));
            }
            let row = at.as_ref().and_then(|(_, r)| r.as_ref());
            let arrays: Map<String, Value> = names
                .iter()
                .map(|n| Some((n.to_string(), row?.get(*n)?.clone())))
                .collect::<Option<_>>()
                .ok_or_else(|| {
                    what(format!(
                        "no step this run reports wrote {names:?} at or before flick {t}"
                    ))
                })?;
            list.push(json!({"t": t, "arrays": arrays}));
        }
        out.push(Value::Array(list));
    }
    Ok(Value::Array(out))
}
