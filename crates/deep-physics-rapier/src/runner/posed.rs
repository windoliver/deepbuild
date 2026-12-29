use deep_canvas_physics::bake::read::{packed, Poses};
use serde_json::{json, Value};

use super::{rate, reads, stored, vehicle, Plan, Run};

impl Run {
    pub fn answer_posed(&self, call: &Value) -> Option<(Value, Poses)> {
        match call.get("call")?.as_str()? {
            "bake" => self.bake_answer(call, false),
            _ => self.answer(call).map(|reply| (reply, Poses::default())),
        }
    }

    pub(super) fn bake_answer(&self, call: &Value, pack: bool) -> Option<(Value, Poses)> {
        let bare = |reply: Value| Some((reply, Poses::default()));
        let (world, scene) = match self.subject(call)? {
            Ok(x) => x,
            Err(e) => return bare(e),
        };
        let track = match self.build(&world).and_then(|(w, _)| self.track(&w, call)) {
            Ok(t) => t,
            Err(e) => return bare(e),
        };
        let plan = Plan {
            scene: scene.as_ref(),
            every: call.get("every").map_or(Some(1), Value::as_u64)?.max(1),
            ..Plan::of(call.get("steps").and_then(Value::as_u64)?, &track)
        };
        let with_checkpoints = call
            .get("checkpoints")
            .map_or(Some(false), Value::as_bool)?;
        let dir = call.get("store").map(Value::as_str);
        if let Some(None) = dir {
            return None;
        }
        if let Some(Some(dir)) = dir {
            let (rate, _) = match rate(call) {
                Ok(r) => r,
                Err(e) => return bare(e),
            };
            let key = self.key(
                &world,
                &reads(&plan, plan.steps),
                &track.json(),
                &rate,
                plan.steps,
                Some(&self.build.target),
            );
            if let Some(r) = stored(&self.cache, dir, &key) {
                self.cache.read(dir, &key, &super::cache::names(call)?);
                return bare(
                    json!({"ok": true, "key": key, "step_hashes": r["step_hashes"],
                           "outputs": r["outputs"], "occurrences": r["occurrences"],
                           "occurrences_hash": r["occurrences_hash"], "ring": r["ring"], "reused": true,
                           "written": false, "removed": []}),
                );
            }
        }
        let (key, mut t, record) = match self.bake(call, &world, &plan) {
            Ok(baked) => baked,
            Err(e) => return bare(e),
        };
        let issues = [t.fast.issues(), std::mem::take(&mut t.written)].concat();
        let mut reply = json!({"ok": true, "key": key, "bodies": t.bodies, "particles": t.particles,
                               "issues": issues,
                               "step_hashes": t.step_hashes, "outputs": record["outputs"],
                               "occurrences": record["occurrences"],
                               "occurrences_hash": record["occurrences_hash"], "ring": record["ring"],
                               "threads": t.threads.0, "threads_used": t.threads.1, "islands": t.islands});
        super::breaking::reply(&mut reply, &t);
        t.crash.reply(&mut reply, call);
        if !t.ragdolls.is_empty() {
            reply["ragdolls"] = Value::Object(std::mem::take(&mut t.ragdolls));
        }
        if let Some(document) = super::clock::Clock::document(&t.clock) {
            reply["document"] = document;
        }
        if with_checkpoints || dir.is_some() {
            reply["checkpoints"] = record["checkpoints"].clone();
        }
        let poses = std::mem::take(&mut t.poses);
        if pack && call.get("poses").is_some() {
            let rows = poses.iter();
            let rows = rows.map(|(id, r)| {
                let bytes = deep_canvas::base64::encode(&packed(r));
                (id.to_string(), json!(bytes))
            });
            reply["poses"] = Value::Object(rows.collect());
        }
        if call.get("occurrences") == Some(&json!(true)) {
            reply["occurrences"] = Value::Array(t.shaped);
        }
        if call.get("values") == Some(&json!(true)) {
            reply["values"] = record["values"].clone();
        }
        if let Some(moved) = record.get("moved") {
            reply["moved"] = moved.clone();
        }
        if dir.is_some() {
            reply["reused"] = json!(false);
        }
        if let (Some(r), Value::Object(o)) =
            (reply.as_object_mut(), std::mem::take(&mut t.admitted))
        {
            r.extend(o);
        }
        vehicle::wheel_states(&mut reply, &t.posed, &t.wheels);
        if !t.vehicles.is_empty() {
            reply["vehicles"] = Value::Object(t.vehicles);
        }
        if !t.wings.is_empty() {
            reply["wings"] = Value::Object(t.wings);
        }
        if let Some(s) = scene.as_ref().filter(|s| !s.frames.is_empty()) {
            reply["frames"] = Value::Object(s.frames.clone());
        }
        Some((reply, poses))
    }
}
