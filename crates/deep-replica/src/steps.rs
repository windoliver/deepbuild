use deep_canvas::camera::FLICKS_PER_SECOND;
use serde_json::Value;

const STEP: i64 = FLICKS_PER_SECOND / 60;

pub fn stamped(t: i64, h: i64) -> u64 {
    ((t.max(0) + h - 1) / h.max(1)) as u64
}

pub fn world_step(world: &Value) -> i64 {
    let hz = world
        .get("step_rate")
        .and_then(Value::as_f64)
        .unwrap_or(60.0);
    (FLICKS_PER_SECOND as f64 / hz).round() as i64
}

pub fn logic_step(item: &Value) -> i64 {
    let hz = item
        .pointer("/params/step_rate")
        .and_then(Value::as_f64)
        .unwrap_or(60.0);
    (FLICKS_PER_SECOND as f64 / hz).round() as i64
}

pub fn logic_items(form: &Value) -> Vec<(String, Value)> {
    let items = form
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    items
        .filter(|(_, i)| i["kind"].as_str().is_some_and(|k| k.starts_with("logic")))
        .map(|(id, i)| (id.clone(), i.clone()))
        .collect()
}

pub fn grid(form: &Value) -> i64 {
    let worlds = form.get("worlds").and_then(Value::as_object);
    match worlds.and_then(|w| w.values().next()) {
        Some(w) => world_step(w),
        None => logic_items(form)
            .first()
            .map_or(STEP, |(_, i)| logic_step(i)),
    }
}

fn step_of(e: &Value, h: i64) -> Option<u64> {
    let t = e["t"].as_i64().unwrap_or(0);
    e["control"].is_string().then(|| stamped(t, h))
}

pub fn entry_at(track: &[Value], h: i64, step: u64, seq: u64) -> Option<usize> {
    let mut entries = track
        .iter()
        .enumerate()
        .filter(|(_, e)| step_of(e, h) == Some(step));
    entries.nth(seq as usize).map(|(at, _)| at)
}

pub fn address(track: &[Value], h: i64, index: usize) -> Option<(u64, u64)> {
    let step = step_of(track.get(index)?, h)?;
    let before = track[..index]
        .iter()
        .filter(|e| step_of(e, h) == Some(step));
    Some((step, before.count() as u64))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn each_entry_s_address_finds_that_entry_again() {
        let track = [(1, "gas"), (5, "gas"), (12, "gas"), (15, "brake")]
            .map(|(t, c)| json!({"t": t, "control": c, "value": 1.0}));
        let found = (0..track.len()).map(|i| {
            address(&track, 10, i).and_then(|(step, seq)| entry_at(&track, 10, step, seq))
        });
        assert_eq!(
            found.collect::<Vec<_>>(),
            [Some(0), Some(1), Some(2), Some(3)]
        );
        assert_eq!(address(&track, 10, 3), Some((2, 1)));
    }
}
