use deep_canvas::document::entries_in;
use deep_canvas::grammar::FLICKS_PER_SECOND;
use serde_json::Value;

use super::arrows::flow_of;
use super::{follow_spec, follows, is_field, seconds_of, table_of, Method};

fn reads_time(item: &Value) -> bool {
    let vars = item.pointer("/params/vars").and_then(Value::as_object);
    vars.is_some_and(|vars| vars.values().any(|v| v == "time"))
}

fn flows(item: &Value) -> bool {
    let params = &item["params"];
    let flow = params.get("flow").filter(|_| !params["streams"].is_null());
    flow.is_some_and(|flow| flow_of(flow, "").is_ok_and(|flow| flow.speed != 0.0))
}

pub fn next_flow(doc: &Value, t: i64) -> Option<i64> {
    let fields = entries_in(doc.get("items")).filter(|(id, item)| is_field(doc, id, item));
    let mut flowing = fields.filter(|(_, item)| reads_time(item) || flows(item));
    match flowing.next() {
        Some(_) => Some(t + 1),
        None => follows(doc)
            .filter_map(|(id, c)| next_followed(doc, id, c, t))
            .min(),
    }
}

fn next_followed(doc: &Value, id: &str, c: &Value, t: i64) -> Option<i64> {
    let spec = follow_spec(id, c).ok().filter(|spec| spec.speed != 0.0)?;
    let table = table_of(doc, &spec, seconds_of(t), "", Method::Rk4, &mut |_| {}).ok()?;
    let long = (table.points.len() - 1) as f64 * table.step / spec.speed;
    let (begins, ends) = (spec.offset + long.min(0.0), spec.offset + long.max(0.0));
    let begins = (begins * FLICKS_PER_SECOND as f64).floor() as i64;
    (seconds_of(t) < ends).then(|| begins.max(t + 1))
}
