use deep_canvas_scene3d::look::Look3;
use serde_json::{json, Map, Value};

use crate::hub::Hub;

const CLAMPS_RATE: &str = "remap_clamps_rate";
pub(crate) const DROPS_CHILD_TIME: &str = "checkpoint_drops_child_time";

const FLICKS: f64 = deep_canvas::grammar::FLICKS_PER_SECOND as f64;

fn live_values(doc: &Value, look: &Look3, values: &mut Value, t: i64) {
    for (path, v) in values.as_object_mut().into_iter().flatten() {
        let Some(id) = path
            .strip_prefix("items/")
            .and_then(|p| p.strip_suffix("/live"))
        else {
            continue;
        };
        if doc.pointer(&format!("/items/{id}/kind")) != Some(&json!("particles@1")) {
            continue;
        }
        let local = deep_canvas_motion::remap::item_time(doc, id, t) as f64 / FLICKS;
        let live = deep_canvas_effects::particles::item::live(doc, id, look, t, local);
        *v = live.map_or(Value::Null, |n| json!(n));
    }
}

fn slowing<'d>(doc: &'d Value, world: &str) -> Option<&'d String> {
    let remaps = doc.get("time_remaps")?.as_object()?;
    let slows = |r: &Value| r["target"] == world && r.pointer("/map/logic").is_some();
    remaps.iter().find(|(_, r)| slows(r)).map(|(id, _)| id)
}

fn drop_children(doc: &Value, children: &mut Map<String, Value>) {
    for (world, held) in doc["world_steps"].as_object().into_iter().flatten() {
        let every = doc.pointer(&format!("/worlds/{world}/checkpoint/every"));
        let every = every.and_then(Value::as_i64).unwrap_or(60).max(1);
        let span = held["step"].as_i64().unwrap_or(1).max(1) * every;
        if let Some(c) = slowing(doc, world).and_then(|id| children.get_mut(id)) {
            *c = json!(c.as_i64().unwrap_or(0).rem_euclid(span));
        }
    }
}

impl Hub<'_> {
    pub(crate) fn slowed_reply(
        &mut self,
        id: &str,
        t: i64,
        carried: Option<&Value>,
        reply: &mut Value,
    ) {
        let planted = self.scenario.module_planted.as_deref();
        if planted == Some(CLAMPS_RATE) {
            if let Some(list) = reply.get_mut("issues").and_then(Value::as_array_mut) {
                let rate = |i: &Value| i["code"] == "column.out_of_range";
                let remap = |i: &Value| {
                    i["path"]
                        .as_str()
                        .is_some_and(|p| p.starts_with("time_remaps/"))
                };
                list.retain(|i| !(rate(i) && remap(i)));
            }
        }
        let last = self
            .shown_before
            .entry(id.to_string())
            .or_default()
            .seeked
            .replace(t);
        let sought = planted == Some(DROPS_CHILD_TIME) && last.is_some_and(|l| t < l);
        let Some(session) = self.sessions.get(id) else {
            return;
        };
        let Some(doc) = session.document() else {
            return;
        };
        let mut children = deep_play::read::remap_children(&self.sched, session, t);
        if sought {
            drop_children(doc, &mut children);
        }
        if let Some(values) = reply.get_mut("values") {
            let look = Look3::from_roles(self.look.light.clone());
            live_values(doc, &look, values, t);
            for (id, c) in children.iter().filter(|_| sought) {
                if let Some(v) = values.get_mut(format!("time_remaps/{id}/child")) {
                    *v = c.clone();
                }
            }
        }
        if let Some(carried) = carried {
            reply["full_hash"] = json!(self.full_hash(id, doc, t, carried, &children));
        }
    }

    pub(crate) fn checkpoints(&self, id: &str, times: &[i64], every: u64) -> Value {
        let session = self.sessions.get(id);
        let Some((session, doc)) = session.and_then(|s| Some((s, s.document()?))) else {
            return Value::Null;
        };
        let form = self.played_form(id);
        let at = |k: usize| {
            let t = times[k];
            let carried = form.as_ref().map(|f| self.carried_rows(f, t));
            let children = deep_play::read::remap_children(&self.sched, session, t);
            let hash = self.full_hash(id, doc, t, &json!(carried), &children);
            json!({"step": k, "full_hash": hash})
        };
        let every = every.max(1) as usize;
        (every..times.len()).step_by(every).map(at).collect()
    }

    pub(crate) fn carried_rows(&self, form: &Value, t: i64) -> Value {
        (self.carried_at(form, t).into_iter())
            .map(|c| json!({"owner": c.module, "kind": c.kind, "key": c.key, "hash": c.hash}))
            .collect()
    }

    fn full_hash(
        &self,
        id: &str,
        doc: &Value,
        t: i64,
        carried: &Value,
        children: &Map<String, Value>,
    ) -> String {
        let worlds = doc.get("worlds").and_then(Value::as_object);
        let state = |world: &String| {
            let child = slowing(doc, world).and_then(|r| children.get(r)?.as_i64());
            let child = child.unwrap_or(t);
            let held = doc.pointer(&format!("/world_steps/{world}")).cloned();
            let held = held.unwrap_or_else(|| {
                let bake = crate::physics::Bake {
                    doc: id.to_string(),
                    world: world.clone(),
                    track: Vec::new(),
                };
                let rate = doc.pointer(&format!("/worlds/{world}/step_rate"));
                let rate = rate.and_then(Value::as_f64).unwrap_or(120.0);
                let step = deep_canvas::time::step_length(rate).unwrap_or(1);
                deep_play::slowed::held(step, &self.physics_bake(&bake))
            });
            deep_play::slowed::state_at(&held, child, t)
        };
        let states: Map<String, Value> = (worlds.into_iter().flatten())
            .map(|(w, _)| (w.clone(), json!(state(w))))
            .collect();
        let all = json!({"carried": carried, "worlds": states, "remaps": children});
        deep_canvas::schedule::sha256_hex(&deep_canvas::schedule::canonical(&all))
    }
}
