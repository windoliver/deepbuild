use serde_json::{Map, Value};

use super::{Pending, Piece, Remap, Seg};
use crate::doc::Refused;
use crate::program::Planted;

pub fn valid_rate(r: f64) -> bool {
    r.is_finite() && (0.0..=1.0).contains(&r)
}

pub fn stored(column: &Value) -> Vec<(i64, f64)> {
    let mut out = Vec::new();
    for s in column["steps"].as_array().into_iter().flatten() {
        let Some(step) = s["step"].as_i64() else {
            continue;
        };
        for run in s["values"].as_array().into_iter().flatten() {
            if run[0].as_u64() == Some(0) {
                if let Some(v) = run[1].get(0) {
                    out.push((step, v.as_f64().unwrap_or(f64::NAN)));
                }
            }
        }
    }
    out.sort_by_key(|s| s.0);
    out
}

pub fn logic(column: &Value, clamps: bool) -> Vec<Seg> {
    let every = column["every"].as_i64().unwrap_or(1).max(1);
    let held = |t: i64, from: f64, rate: f64| Seg {
        t,
        c: from.floor() as i64,
        piece: Piece::Held { from, rate },
        active: None,
    };
    let mut segs = vec![held(0, 0.0, 0.0)];
    let (mut at, mut from, mut rate) = (0, 0.0, 0.0);
    for (step, v) in stored(column) {
        let v = if clamps && !v.is_nan() {
            v.clamp(0.0, 1.0)
        } else {
            v
        };
        if !valid_rate(v) || v == rate {
            continue;
        }
        let t = step.saturating_mul(every);
        from += rate * (t - at) as f64;
        (at, rate) = (t, v);
        match segs.last_mut().filter(|s| s.t == t) {
            Some(last) => *last = held(t, from, rate),
            None => segs.push(held(t, from, rate)),
        }
    }
    segs
}

pub fn planted_logic(motion: &mut crate::doc::Motion, planted: Planted) {
    let logic = |r: &Remap| matches!(r.pending, Some(Pending::Logic { .. }));
    if planted == Planted::RemapSumsFrameLengths {
        let (p, q) = motion.frame_rate;
        let step = deep_canvas::grammar::FLICKS_PER_SECOND * i64::from(q) / i64::from(p).max(1);
        let end = motion.transport.span.unwrap_or(0);
        for r in motion.remaps.iter_mut().filter(|r| logic(r)) {
            r.segs = at_frame_ends(r, step, end);
        }
    }
    if planted == Planted::RemapSlowsEveryPlacement {
        let placed = |r: &Remap| motion.placements.iter().any(|p| p.id == r.target);
        if let Some(i) = motion.remaps.iter().position(|r| logic(r) && placed(r)) {
            for p in &mut motion.placements {
                p.timing.remap = Some(i);
            }
        }
    }
}

fn at_frame_ends(remap: &Remap, step: i64, end: i64) -> Vec<Seg> {
    let mut sum = 0.0;
    let frame = |k: i64| {
        if k > 0 {
            sum += remap.rate(k * step) * step as f64;
        }
        Seg::line(k * step, sum as i64, (0, 1))
    };
    (0..=end / step.max(1)).map(frame).collect()
}

pub fn excursions(column: &Value) -> Vec<(i64, f64)> {
    let hiding = |e: &[f64]| e.first().copied().filter(|v| !valid_rate(*v));
    deep_canvas::columns::excursions_by(column, hiding)
        .into_iter()
        .filter(|e| e.1 == 0)
        .map(|e| (e.0, e.2))
        .collect()
}

pub fn item_time(doc: &Value, item: &str, t: i64) -> i64 {
    let remaps = doc.get("time_remaps").and_then(Value::as_object);
    let on = remaps
        .into_iter()
        .flatten()
        .filter(|(_, r)| r["target"] == item);
    let rates = on.filter_map(|(id, r)| Some((id, r.pointer("/map/logic/rate")?.as_str()?)));
    rates.fold(t, |t, (id, rate)| {
        let column = doc.get("arrays").and_then(|a| a.get(rate));
        let remap = Remap {
            id: id.clone(),
            target: item.to_string(),
            segs: logic(column.unwrap_or(&Value::Null), false),
            pending: None,
            clamp: true,
        };
        remap.child(t)
    })
}

pub fn raised(doc: &Value, at: Option<i64>) -> Vec<deep_canvas::document::Issue> {
    let mut out = Vec::new();
    let remaps = doc.get("time_remaps").and_then(Value::as_object);
    for (id, r) in remaps.into_iter().flatten() {
        let Some(rate) = r.pointer("/map/logic/rate").and_then(Value::as_str) else {
            continue;
        };
        let Some(column) = doc.get("arrays").and_then(|a| a.get(rate)) else {
            continue;
        };
        let k = at.map(|t| t.div_euclid(column["every"].as_i64().unwrap_or(1).max(1)));
        let path = format!("time_remaps/{id}/map/logic/rate");
        for (step, value) in excursions(column) {
            if k.is_none_or(|k| k == step) {
                out.push(deep_canvas::columns::out_of_range(
                    id, rate, &path, 0, value, step,
                ));
            }
        }
    }
    out
}

impl Remap {
    pub fn reaches(&self, c: i64, from: i64, until: i64) -> Option<i64> {
        if self.child(from) >= c {
            return Some(from);
        }
        if self.child(until) < c {
            return None;
        }
        let (mut lo, mut hi) = (from, until);
        while hi - lo > 1 {
            let mid = lo + (hi - lo) / 2;
            if self.child(mid) >= c {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        Some(hi)
    }
}

pub fn pending_of(name: &str, fields: &Map<String, Value>, map: &str) -> Result<Pending, Refused> {
    let refused = |code, path: String| Refused {
        code,
        path,
        detail: None,
    };
    let named = |r: &&str| {
        r.split_once('.')
            .is_some_and(|(l, n)| !l.is_empty() && !n.is_empty())
    };
    match (
        name,
        fields.get("rate").and_then(Value::as_str).filter(named),
    ) {
        ("logic", Some(rate)) => Ok(Pending::Logic {
            rate: rate.to_string(),
        }),
        ("logic", None) => Err(refused("bad_doc", format!("{map}/logic/rate"))),
        _ => Err(refused("out_of_range", map.to_string())),
    }
}

pub fn logic_of(
    doc: &Map<String, Value>,
    rate: &str,
    path: String,
    planted: Planted,
) -> Result<Vec<Seg>, Refused> {
    match doc.get("arrays").and_then(|a| a.get(rate)) {
        Some(column) => Ok(logic(column, planted == Planted::RemapClampsRate)),
        None => Err(Refused {
            code: "ref_unresolved",
            path: format!("{path}/logic/rate"),
            detail: Some(Box::new(serde_json::json!({"array": rate}))),
        }),
    }
}
