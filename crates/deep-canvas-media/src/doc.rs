//! Reading the media module's fields from a document: a strip's asset, and the start, in and rate
//! a picture and its sound strip must agree on.

use serde_json::{json, Value};

/// The asset a strip plays: `src` as a SHA-256, or `src.asset`.
pub fn strip_asset(strip: &Value) -> Option<&str> {
    let src = strip.get("src")?;
    src.as_str().or_else(|| src.get("asset")?.as_str())
}

pub fn drawn_videos(doc: &Value) -> Vec<(String, String, String)> {
    let mut out = drawn_strips(doc);
    let items = doc["items"].as_object().into_iter().flatten();
    out.extend(items.filter_map(|(iid, item)| drawn_item(iid, item)));
    out
}

pub fn drawn_strips(doc: &Value) -> Vec<(String, String, String)> {
    let strips = doc["strips"].as_object().into_iter().flatten();
    let drawn = |(sid, s): (&String, &Value)| {
        strip_asset(s).map(|a| (sid.clone(), format!("strips/{sid}/src"), a.to_string()))
    };
    strips.filter_map(drawn).collect()
}

pub fn drawn_item(iid: &str, item: &Value) -> Option<(String, String, String)> {
    let p = &item["params"];
    let (a, field) = match item["kind"].as_str() {
        Some("media.strip@1") => strip_asset(p).map(|a| (a, "src")),
        Some("image@1") if p.get("frames").is_some() => p["asset"].as_str().map(|a| (a, "asset")),
        _ => None,
    }?;
    Some((
        iid.to_string(),
        format!("items/{iid}/params/{field}"),
        a.to_string(),
    ))
}

fn gcd(a: i64, b: i64) -> i64 {
    if b == 0 {
        a.abs().max(1)
    } else {
        gcd(b, a % b)
    }
}

/// #155: a strip's `rate: {ramp: {to, over, shape: linear | exp = linear}}` (Strip and track:
/// generator sources and rate ramps): from rate 1 at the strip's start to `to` (a rational, 0 or
/// more; above 0 for exp) over `over` flicks. `None` when `rate` is no ramp; `Some(Err)` names
/// what is wrong with one.
pub fn ramp(d: &Value, v: Option<&Value>) -> Option<Result<crate::mix::Ramp, String>> {
    let r = v?.get("ramp")?;
    // A rate, or 0 written as a number, `[0, q]` or `"0/q"`.
    let zero = match r.get("to") {
        Some(Value::Number(n)) => n.as_f64() == Some(0.0),
        Some(Value::Array(a)) => {
            a.len() == 2 && a[0].as_f64() == Some(0.0) && a[1].as_i64().is_some_and(|q| q > 0)
        }
        Some(Value::String(s)) => s
            .split_once('/')
            .is_some_and(|(p, q)| p.trim() == "0" && q.trim().parse::<i64>().is_ok_and(|q| q > 0)),
        _ => false,
    };
    let to = if zero {
        Some((0, 1))
    } else {
        rate(r.get("to"))
    };
    let over = time(d, r.get("over")).filter(|o| *o > 0);
    let exp = match r.get("shape").and_then(Value::as_str).unwrap_or("linear") {
        "linear" => false,
        "exp" => true,
        s => return Some(Err(format!("rate.ramp.shape {s} isn't linear or exp"))),
    };
    Some(match (to, over) {
        (None, _) => Err("rate.ramp.to is a rational, 0 or more".into()),
        (_, None) => Err("rate.ramp.over is a time above 0".into()),
        (Some((0, _)), _) if exp => Err("rate.ramp.to is above 0 for an exp ramp".into()),
        (Some(to), Some(over)) => Ok(crate::mix::Ramp { to, over, exp }),
    })
}

/// A rate as a reduced `[p, q]`: a number, `[p, q]` or `"p/q"`.
pub fn rate(v: Option<&Value>) -> Option<(i64, i64)> {
    let (p, q) = match v {
        None => (1, 1),
        Some(Value::Number(n)) => match n.as_i64() {
            Some(i) => (i, 1),
            None => {
                let f = n.as_f64()?;
                ((f * 1000.0).round() as i64, 1000)
            }
        },
        Some(Value::Array(a)) if a.len() == 2 => (a[0].as_i64()?, a[1].as_i64()?),
        Some(Value::String(s)) => {
            let (p, q) = s.split_once('/')?;
            (p.trim().parse().ok()?, q.trim().parse().ok()?)
        }
        _ => return None,
    };
    if q <= 0 || p <= 0 {
        return None;
    }
    let g = gcd(p, q);
    Some((p / g, q / g))
}

/// A time field in flicks: a whole number of flicks, or a time literal such as `"1s"`.
pub fn time(doc: &Value, v: Option<&Value>) -> Option<i64> {
    match v {
        None => Some(0),
        Some(Value::Number(n)) => n.as_i64(),
        Some(t @ Value::String(s)) => {
            if s.trim_start_matches(['0', '.'])
                .trim_end_matches(['s', 'f'])
                .is_empty()
            {
                return Some(0);
            }
            deep_canvas::document::duration(doc, t).ok()
        }
        _ => None,
    }
}

/// The source time, in flicks, an item's `frames` shows at `t`: before start, its first frame's.
/// Every host that draws a video's frame at t reads it here (#499, #503).
pub fn source_time(doc: &Value, frames: &Value, t: i64) -> i64 {
    let start = time(doc, frames.get("start")).unwrap_or(0);
    let r#in = time(doc, frames.get("in")).unwrap_or(0);
    let rate = rate(frames.get("rate")).unwrap_or((1, 1));
    crate::frames::source_time(t.max(start), start, r#in, rate)
}

/// The value of `field` (start, in or rate) a picture's `frames` or a strip holds, as compared.
pub fn link_value(doc: &Value, obj: &Value, field: &str) -> Value {
    match field {
        "rate" => json!(rate(obj.get("rate"))),
        f => json!(time(doc, obj.get(f))),
    }
}
