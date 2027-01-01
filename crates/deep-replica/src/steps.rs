use deep_canvas::camera::FLICKS_PER_SECOND;
use serde_json::Value;

fn per_step(hz: Option<f64>) -> i64 {
    (FLICKS_PER_SECOND as f64 / hz.unwrap_or(60.0)).round() as i64
}

pub fn grid(form: &Value) -> i64 {
    if let Some(world) = form["worlds"].as_object().and_then(|w| w.values().next()) {
        return per_step(world["step_rate"].as_f64());
    }
    let mut items = form["items"]
        .as_object()
        .into_iter()
        .flat_map(|i| i.values());
    let logic = items.find(|i| i["kind"].as_str().is_some_and(|k| k.starts_with("logic")));
    let rate = logic.and_then(|i| i.pointer("/params/step_rate"));
    per_step(rate.and_then(Value::as_f64))
}

fn step(e: &Value, h: i64) -> Option<u64> {
    let t = e["t"].as_i64().unwrap_or(0).max(0);
    e["control"]
        .is_string()
        .then(|| ((t + h - 1) / h.max(1)) as u64)
}

pub fn address(track: &[Value], h: i64, index: usize) -> Option<(u64, u64)> {
    let at = step(track.get(index)?, h)?;
    let before = track[..index].iter().filter(|e| step(e, h) == Some(at));
    Some((at, before.count() as u64))
}
