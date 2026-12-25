use super::*;

pub(super) fn placement_of(
    id: &str,
    p: &Map<String, Value>,
    clips: &[Clip],
    ctx: &Ctx,
    doc_layers: Option<&Map<String, Value>>,
) -> Result<Raw, Refused> {
    let path = format!("placements/{id}");
    let Some(Value::String(clip)) = p.get("clip") else {
        return refuse("bad_doc", format!("{path}/clip"));
    };
    if !clips.iter().any(|c| &c.id == clip) {
        return refuse("ref_unresolved", format!("{path}/clip"));
    }
    let mut bindings = Vec::new();
    if let Some(Value::Object(map)) = p.get("slots") {
        for (slot, items) in map {
            let list: Vec<&Value> = match items {
                Value::Array(list) => list.iter().collect(),
                one => vec![one],
            };
            for item in list {
                let Value::String(item) = item else {
                    return refuse("bad_doc", format!("{path}/slots/{slot}"));
                };
                bindings.push(Binding {
                    slot: slot.clone(),
                    item: item.clone(),
                    delay: 0,
                });
            }
        }
    }
    let phase = crate::blend2::phase_of(p, &path)?;
    let start = match (p.get("start"), p.get("after")) {
        (Some(t), None) => Start::At(placed_time_of(Some(t), ctx, &format!("{path}/start"), id)?),
        (None, Some(Value::String(after))) => Start::After {
            placement: after.clone(),
            offset: match p.get("offset") {
                None => 0,
                Some(Value::String(o)) => {
                    let (negative, body) = match o.strip_prefix('-') {
                        Some(body) => (true, body),
                        None => (false, o.as_str()),
                    };
                    let flicks = time_of(
                        Some(&Value::String(body.to_string())),
                        ctx,
                        &format!("{path}/offset"),
                    )?;
                    if negative {
                        -flicks
                    } else {
                        flicks
                    }
                }
                Some(_) => return refuse("bad_time", format!("{path}/offset")),
            },
        },
        (None, None) if p.contains_key("start_on") || phase.is_some() => Start::At(0),
        _ => return refuse("bad_doc", format!("{path}/start")),
    };
    let mut timing = Timing::default();
    let flick = |key: &str| -> Result<Option<i64>, Refused> {
        match p.get(key) {
            None => Ok(None),
            Some(Value::String(s)) if s == "none" || s == "auto" => Ok(None),
            v => time_of(v, ctx, &format!("{path}/{key}")).map(Some),
        }
    };
    timing.trim = flick("in")?.unwrap_or(0);
    timing.span = crate::pace::span(p, &start, flick("span")?, ctx, &path)?;
    timing.hold_at = flick("hold_at")?;
    if let Some(rate) = p.get("rate") {
        timing.rate = ratio_of(rate, &format!("{path}/rate"))?;
        if timing.rate.0 <= 0 {
            return refuse("out_of_range", format!("{path}/rate"));
        }
    }
    timing.quantize = match p.get("quantize") {
        None => None,
        Some(Value::String(s)) if s == "none" => None,
        Some(v) => {
            let (num, den) = ratio_of(v, &format!("{path}/quantize"))?;
            let whole = FLICKS_PER_SECOND
                .checked_mul(den)
                .is_some_and(|f| num > 0 && f % num == 0);
            match (u32::try_from(num), u32::try_from(den)) {
                (Ok(num), Ok(den)) if whole => Some((num, den)),
                _ => return refuse("bad_rate", format!("{path}/quantize")),
            }
        }
    };
    timing.start_on = match p.get("start_on") {
        None => None,
        Some(Value::Object(o)) => Some(start_on_of(o, &format!("{path}/start_on"))?),
        Some(_) => return refuse("bad_doc", format!("{path}/start_on")),
    };
    let blending = blending_of(p, ctx, &path)?;
    let count = match p.get("repeat") {
        None => 1,
        Some(Value::Object(r)) => {
            match r.get("mode").and_then(Value::as_str) {
                None | Some("wrap") => {}
                Some("ping_pong") => timing.repeat = Repeat::PingPong,
                Some(_) => return refuse("bad_doc", format!("{path}/repeat/mode")),
            }
            match r.get("count").and_then(Value::as_u64) {
                Some(n) if n >= 1 => u32::try_from(n)
                    .or_else(|_| refuse("out_of_range", format!("{path}/repeat/count")))?,
                _ => return refuse("out_of_range", format!("{path}/repeat/count")),
            }
        }
        Some(_) => return refuse("bad_doc", format!("{path}/repeat")),
    };
    let (before, after) = match p.get("extend") {
        None => (Extend::None, Extend::None),
        Some(Value::Object(e)) => (
            extend_of(e.get("before"), &format!("{path}/extend/before"))?,
            extend_of(e.get("after"), &format!("{path}/extend/after"))?,
        ),
        Some(_) => return refuse("bad_doc", format!("{path}/extend")),
    };
    let lag = match p.get("stagger") {
        None => None,
        Some(Value::Object(st)) => {
            let (lag, order, reverse_on_close) = stagger_of(st, ctx, &format!("{path}/stagger"))?;
            if reverse_on_close {
                timing.reach = Some(0);
            }
            Some((lag, order))
        }
        Some(_) => return refuse("bad_doc", format!("{path}/stagger")),
    };
    Ok(Raw {
        placement: Placement {
            id: id.to_string(),
            clip: clip.clone(),
            bindings,
            start: 0,
            count,
            before,
            after,
            timing,
            blending,
            rank: (
                layer_key(doc_layers, p.get("layer")),
                p.get("order")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
            ),
            phase,
        },
        start,
        lag,
    })
}
