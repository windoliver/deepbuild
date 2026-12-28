use std::path::PathBuf;

use deep_canvas_marks::look::Look;
use serde_json::{Map, Value};

use super::{asset, doc, store, view, Live, Shot};

pub(crate) const PHASES: [&str; 4] = ["open", "move", "settle", "redraw"];

pub(crate) fn live_request(input: &Map<String, Value>, look: Look) -> Option<Live> {
    let view_value = input.get("view")?;
    let r: Vec<f64> = (view_value.get("rect")?.as_array()?.iter())
        .map(Value::as_f64)
        .collect::<Option<_>>()?;
    let [x, y, w, h] = r[..] else { return None };
    if !(r.iter().all(|n| n.is_finite()) && w > 0.0 && h > 0.0) {
        return None;
    }
    let moves = match input.get("moves") {
        None => Vec::new(),
        Some(list) => (list.as_array()?.iter())
            .map(|m| {
                let at = m.get("at")?.as_array()?;
                let at = [at.first()?.as_f64()?, at.get(1)?.as_f64()?];
                let t = match m.get("t") {
                    None => 0,
                    Some(t) => t.as_i64()?,
                };
                Some((at, t))
            })
            .collect::<Option<Vec<_>>>()?,
    };
    let mut shots: [Vec<Shot>; 4] = Default::default();
    for c in input
        .get("captures")
        .map_or(Some(&[][..]), |c| c.as_array().map(Vec::as_slice))?
    {
        let named = c.get("phase")?.as_str()?;
        let phase = PHASES.iter().position(|p| *p == named)?;
        let shot = match (c.get("dir"), c.get("frame"), c.get("out")) {
            (Some(dir), None, None) => Shot::Every(PathBuf::from(dir.as_str()?)),
            (None, Some(f), Some(out)) => {
                let frame = match f {
                    Value::String(l) if l == "last" => None,
                    f => Some(u32::try_from(f.as_u64()?).ok()?),
                };
                Shot::One(frame, out.as_str()?.to_string())
            }
            _ => return None,
        };
        shots[phase].push(shot);
    }
    Some(Live {
        doc: doc(input.get("doc"))?,
        look,
        view: view(Some(view_value))?,
        rect: [x, y, w, h],
        store: store(input.get("store"))?,
        moves,
        settle_ms: input
            .get("settle_ms")
            .map_or(Some(10_000.0), Value::as_f64)?,
        redraws: u32::try_from(input.get("redraws").map_or(Some(0), Value::as_u64)?).ok()?,
        budget: match input.get("images") {
            None => None,
            Some(i) => Some(i.get("budget")?.as_u64().filter(|b| *b > 0)?),
        },
        shots,
        plant: match input.get("planted") {
            None => asset::Plant::None,
            Some(Value::String(p)) => match asset::Plant::named(p)? {
                p @ (asset::Plant::QueueWithoutCancel | asset::Plant::EvictorIgnoresTwoFrames) => p,
                _ => return None,
            },
            Some(_) => return None,
        },
    })
}
