use deep_canvas::document::expands::{Lowered, Refusal, Request};
use deep_canvas::grammar::{Handle, Scheme, Time, TimeContext, FLICKS_PER_SECOND};
use serde_json::{json, Map, Value};

pub const KIND: &str = "record.timeline";

const HOLD_END: f64 = 1.2;

struct Event {
    id: String,
    ts: i64,
}

pub fn expand(req: &Request<'_>) -> Result<Lowered, Vec<Refusal>> {
    lower(req.doc, req.id, req.item)
}

fn refusal(code: &'static str, path: &str, actual: Value, what: String) -> Vec<Refusal> {
    vec![Refusal {
        code,
        path: path.to_string(),
        actual: Box::new(actual),
        what,
    }]
}

fn seconds(v: Option<&Value>, default: f64, path: &str) -> Result<i64, Vec<Refusal>> {
    let bad = || {
        refusal(
            "bad_time",
            path,
            v.cloned().unwrap_or(Value::Null),
            "not a time in seconds".into(),
        )
    };
    let flicks = |s: f64| (s * FLICKS_PER_SECOND as f64).round() as i64;
    match v {
        None => Ok(flicks(default)),
        Some(Value::Number(n)) => n.as_f64().filter(|s| *s >= 0.0).map(flicks).ok_or_else(bad),
        Some(Value::String(s)) => match Time::parse(s) {
            Ok(Time::Span(span)) => span.resolve(&TimeContext::default()).map_err(|_| bad()),
            _ => Err(bad()),
        },
        Some(_) => Err(bad()),
    }
}

fn handle(v: &Value, scheme: Scheme, path: &str) -> Result<String, Vec<Refusal>> {
    let text = v.as_str().unwrap_or_default();
    match Handle::parse(text) {
        Ok(h) if h.scheme() == scheme => Ok(text.to_string()),
        _ => Err(refusal(
            "bad_handle",
            path,
            v.clone(),
            format!("not a handle `{}:<ulid>`", scheme.as_str()),
        )),
    }
}

fn events(record: &Map<String, Value>) -> Result<Vec<Event>, Vec<Refusal>> {
    let subject = handle(
        record.get("subject").unwrap_or(&Value::Null),
        Scheme::Task,
        "record/subject",
    )?;
    let read: Vec<&str> = record
        .get("read")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let mut out = Vec::new();
    for (n, e) in record
        .get("events")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
    {
        let path = format!("record/events/{n}");
        let id = handle(&e["id"], Scheme::Ev, &format!("{path}/id"))?;
        let Some(ts) = e["ts"].as_i64() else {
            return Err(refusal(
                "out_of_range",
                &format!("{path}/ts"),
                e["ts"].clone(),
                "an event's ts is whole milliseconds".into(),
            ));
        };
        let kind = e["kind"].as_str().unwrap_or_default();
        if e["subject"].as_str() == Some(subject.as_str()) && read.contains(&kind) {
            out.push(Event { id, ts });
        }
    }
    out.sort_by_key(|e| e.ts);
    if out.is_empty() {
        return Err(refusal(
            "out_of_range",
            "record/events",
            record.get("events").cloned().unwrap_or(Value::Null),
            format!("no event of `{subject}` is of a kind `read` names"),
        ));
    }
    Ok(out)
}

pub fn lower(doc: &Value, id: &str, item: &Value) -> Result<Lowered, Vec<Refusal>> {
    let Some(record) = doc.get("record").and_then(Value::as_object) else {
        return Err(refusal(
            "out_of_range",
            "record",
            Value::Null,
            format!("`{id}` builds its timeline from the document's record, which it lacks"),
        ));
    };
    let Some(fit_to) = record.get("fit_to") else {
        return Err(refusal(
            "bad_time",
            "record/fit_to",
            Value::Null,
            "the record names no fit_to".into(),
        ));
    };
    let fit_to = seconds(Some(fit_to), 0.0, "record/fit_to")?;
    let lead_in = seconds(record.get("lead_in"), 0.0, "record/lead_in")?;
    let end = fit_to - seconds(record.get("hold_end"), HOLD_END, "record/hold_end")?;
    if end < lead_in {
        return Err(refusal(
            "out_of_range",
            "record/fit_to",
            record["fit_to"].clone(),
            "fit_to is shorter than lead_in and hold_end together".into(),
        ));
    }
    let events = events(record)?;
    let (first, last) = (events[0].ts, events[events.len() - 1].ts);
    let at = |ts: i64| -> i64 {
        if last == first {
            return lead_in;
        }
        let num = (ts - first) as i128 * (end - lead_in) as i128;
        let den = (last - first) as i128;
        lead_in + ((2 * num + den) / (2 * den)) as i64
    };
    let mut markers = Map::new();
    let mut keys = Map::new();
    let p = item.get("params").unwrap_or(&Value::Null);
    let (from, to) = (p["from"].as_f64(), p["to"].as_f64());
    let steps = (events.len() - 1).max(1) as f64;
    for (n, e) in events.iter().enumerate() {
        let t = at(e.ts);
        markers.insert(
            format!("record.{n}"),
            json!({"kind": "record", "t": t, "events": [e.id]}),
        );
        if let (Some(from), Some(to)) = (from, to) {
            keys.insert(
                format!("k{n:04}"),
                json!({"t": t, "value": from + (to - from) * n as f64 / steps, "interp": "linear"}),
            );
        }
    }
    let mut out = Lowered::default();
    out.sections
        .insert("markers".into(), Value::Object(markers));
    if let Some(target) = p["target"].as_str().filter(|_| !keys.is_empty()) {
        out.sections.insert(
            "channels".into(),
            json!({ format!("record.{id}"): {"target": target, "type": "f32", "keys": keys} }),
        );
    }
    Ok(out)
}

pub(crate) fn register(r: &mut deep_canvas::registry::Registrar) {
    use deep_canvas::kinds::{Entry, Param, ParamType, Version};
    let param = |(name, form, default): (&'static str, &'static str, Value)| Param {
        name,
        ty: ParamType::Json(form),
        unit: "",
        default,
        min: None,
        max: None,
        minor: 0,
        module: "",
        operator: "",
    };
    let fields = [
        ("target", "path", Value::Null),
        ("from", "number", Value::Null),
        ("to", "number", Value::Null),
    ];
    r.kind(
        Entry {
            family: "record",
            name: "timeline",
            versions: vec![Version {
                major: 1,
                minor: 0,
                params: fields.into_iter().map(param).collect(),
            }],
            migrations: vec![],
        },
        &[],
        "",
    )
    .described("a timeline from the document's record: one marker per event its subject and read kinds pick, fit to fit_to in order, each carrying its event, and a target stepped from `from` to `to` through them");
    r.expands(KIND, expand);
}
