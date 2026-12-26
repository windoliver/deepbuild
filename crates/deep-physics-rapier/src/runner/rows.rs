use crate::Rapier;
use deep_canvas_physics::backend::{Backend, WingState};
use deep_canvas_physics::bake::read::Poses;
use deep_canvas_physics::doc::World;
use serde_json::{json, Map, Value};

fn is_wing(w: &World, id: &str) -> bool {
    w.forces.get(id).is_some_and(|f| f.wing().is_some())
}

pub(super) fn wings(call: &Value, w: &World) -> Map<String, Value> {
    let read = call.get("read").and_then(Value::as_array);
    let wanted = |id: &String| read.is_none_or(|r| r.iter().any(|x| x == id.as_str()));
    let ids = w.forces.keys().filter(|id| is_wing(w, id) && wanted(id));
    ids.map(|id| (id.clone(), json!([]))).collect()
}

pub(super) fn wing(s: &WingState) -> Value {
    json!({"lift": s.lift_newtons, "drag": s.drag_newtons, "alpha": s.alpha_deg})
}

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
        .filter(|id| !super::dents::is_panel(w, id) && !is_wing(w, id))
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

pub(super) fn posed(call: &Value, b: &Rapier) -> Option<Poses> {
    let Some(named) = call.get("poses") else {
        return Some(Poses::default());
    };
    let all: Vec<String> = b.read().bodies.into_iter().map(|s| s.id).collect();
    let ids: Option<Vec<String>> = named
        .as_array()?
        .iter()
        .map(|id| {
            let id = id.as_str().filter(|id| all.iter().any(|a| a == id))?;
            Some(id.to_string())
        })
        .collect();
    Some(Poses::kept(ids?))
}
