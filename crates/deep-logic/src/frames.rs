use serde_json::{json, Map, Value};

use crate::bake::Player;
use crate::piece::Piece;
use crate::world::{drawn, Record};
use crate::{bad, Planted, F};

pub(crate) type RegionsBeforeAndAfterStep = Vec<(Vec<u8>, Vec<u8>)>;

pub(crate) fn frames(
    piece: &Piece,
    spans: Option<&Value>,
    rec: &Record,
    opened: Option<(i64, &RegionsBeforeAndAfterStep)>,
    planted: &Planted,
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
        let mut players: Vec<Player> = piece.items.iter().map(|i| Player::new(rec, i)).collect();
        let mut list = Vec::new();
        let mut at: Option<(i64, Option<RegionsBeforeAndAfterStep>)> = None;
        for j in 0..count {
            let t = j
                .checked_mul(F / 60)
                .and_then(|d| d.checked_add(from))
                .ok_or_else(|| bad("frames"))?;
            let k = t.div_euclid(len);
            if at.as_ref().is_none_or(|(s, _)| *s != k) {
                let shown = match opened {
                    Some((s, held)) if k == s - 1 => Some(held.clone()),
                    _ if rec.rows().contains_key(&k) => players
                        .iter_mut()
                        .map(|p| {
                            let before = (k > 0).then(|| p.at(k - 1).map(<[u8]>::to_vec));
                            Some((before.flatten().unwrap_or_default(), p.at(k)?.to_vec()))
                        })
                        .collect(),
                    _ => None,
                };
                at = Some((k, shown));
            }
            let shown = at.as_ref().and_then(|(_, r)| r.as_ref());
            let all = shown.map(|r| {
                let regions = r.iter().map(|(b, a)| (k, b.as_slice(), a.as_slice()));
                drawn(piece, regions, t, planted)
            });
            let arrays: Map<String, Value> = names
                .iter()
                .map(|n| Some((n.to_string(), all.as_ref()?.get(*n)?.clone())))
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
