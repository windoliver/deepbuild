use std::collections::BTreeMap;

use crate::Rapier;
use deep_canvas_physics::backend::{Backend, BodyState};
use deep_canvas_physics::doc::World;
use serde_json::{json, Map, Value};

pub(super) fn series(
    call: &Value,
    b: &Rapier,
    w: &World,
) -> Option<(Map<String, Value>, Map<String, Value>)> {
    let all: Vec<String> = b.read().bodies.into_iter().map(|s| s.id).collect();
    let named: Option<Vec<&str>> = match call.get("read") {
        None => None,
        Some(r) => Some(
            r.as_array()?
                .iter()
                .map(Value::as_str)
                .collect::<Option<_>>()?,
        ),
    };
    let wants = |id: &str| named.as_ref().is_none_or(|n| n.contains(&id));
    if named
        .iter()
        .flatten()
        .any(|id| !all.iter().any(|a| a == id) && !w.soft.contains_key(*id))
    {
        return None;
    }
    let bodies = all
        .into_iter()
        .filter(|id| wants(id))
        .map(|id| (id, json!([])))
        .collect();
    let soft = w.soft.iter().filter(|(id, _)| wants(id));
    let empty =
        |s: &deep_canvas_physics::doc::Soft| json!({"addresses": s.addresses, "positions": []});
    Some((bodies, soft.map(|(id, s)| (id.clone(), empty(s))).collect()))
}

pub(super) fn posed(call: &Value, b: &Rapier, rows: u64) -> Option<BTreeMap<String, Vec<u8>>> {
    let Some(named) = call.get("poses") else {
        return Some(BTreeMap::new());
    };
    let all: Vec<String> = b.read().bodies.into_iter().map(|s| s.id).collect();
    named
        .as_array()?
        .iter()
        .map(|id| {
            let id = id.as_str().filter(|id| all.iter().any(|a| a == id))?;
            Some((id.to_string(), Vec::with_capacity(28 * rows as usize)))
        })
        .collect()
}

pub(super) fn pose_row(s: &BodyState, row: &mut Vec<u8>) {
    for x in s.pos.iter().chain(&s.rot) {
        row.extend_from_slice(&(*x as f32).to_le_bytes());
    }
}
