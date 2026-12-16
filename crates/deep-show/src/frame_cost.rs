use serde_json::{json, Map, Value};

use crate::hub::flicks;

const WINDOW: u64 = 120;

pub fn request(c: &Map<String, Value>) -> Option<Value> {
    let of = match c.get("of")? {
        Value::String(track) if is_sha256(track) => json!({"track": track}),
        Value::String(t) => time(t)?,
        Value::Object(o) if o.len() == 1 => time(o.get("t")?.as_str()?)?,
        _ => return None,
    };
    let at = match c.get("at") {
        None | Some(Value::Number(_)) => "step",
        Some(Value::Array(a)) if a.len() == 1 => frame_unit(&a[0])?,
        Some(a) => frame_unit(a)?,
    };
    let window = match c.get("window") {
        None => WINDOW,
        Some(w) => w.as_u64().filter(|&w| w > 0)?,
    };
    let against = match c.get("against") {
        None => Value::Null,
        Some(r) => json!(r.as_u64()?),
    };
    let trace = match c.get("trace") {
        None => false,
        Some(t) => t.as_bool()?,
    };
    Some(json!({"of": of, "at": at, "window": window, "against": against, "trace": trace}))
}

pub fn reply(rev: u64, request: Value, machine: &Value, any_machine: bool) -> Value {
    let profile = crate::costs::build()["profile"].clone();
    let why = deep_gpu::machine::why_not_reference(machine).filter(|_| !any_machine);
    let (status, why) = match why {
        Some(why) => ("INCONCLUSIVE", why),
        None => (
            "BLOCKED",
            "frame_cost measures no pass, canvas module, logic item or world on this build yet"
                .to_string(),
        ),
    };
    json!({"rev": rev, "status": status, "why": why, "machine": machine, "profile": profile,
           "read": request})
}

fn time(t: &str) -> Option<Value> {
    flicks(t)?;
    Some(json!({"t": t}))
}

fn frame_unit(a: &Value) -> Option<&'static str> {
    match a.as_str()? {
        "step" => Some("step"),
        "flick" => Some("flick"),
        _ => None,
    }
}

fn is_sha256(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}
