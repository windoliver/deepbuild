use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::show::Writer;
use deep_canvas_input::track::Track;
use deep_canvas_physics::doc::World;
use deep_canvas_physics::occurrence::step_flicks;
use deep_canvas_physics::track;
use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use crate::hub::{Hub, Planted};
use crate::physics::{replaces_its_slot, same_slot, Bake, Series};
use crate::query::{fitted, reply_room, Query};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Twin {
    AppliesEveryEntry,
    FromLiveSession,
    RouterLogsEveryKey,
}

pub fn twin(name: &str) -> Option<Twin> {
    match name {
        "input_read_applies_every_entry" => Some(Twin::AppliesEveryEntry),
        "input_read_from_live_session" => Some(Twin::FromLiveSession),
        "router_logs_every_key" => Some(Twin::RouterLogsEveryKey),
        _ => None,
    }
}

#[derive(Clone, Debug)]
pub struct Asked {
    pub of: String,
    pub step: u64,
    pub seq: u64,
}

pub fn asked(c: &Map<String, Value>) -> Option<Asked> {
    let of = c.get("of")?.as_str()?;
    let entry = c.get("entry")?;
    Some(Asked {
        of: of.to_string(),
        step: entry.get("step")?.as_u64()?,
        seq: entry.get("seq")?.as_u64()?,
    })
}

const STEP: i64 = FLICKS_PER_SECOND / 60;

fn stamped(t: i64, h: i64) -> u64 {
    ((t.max(0) + h - 1) / h.max(1)) as u64
}

fn world_step(world: &Value) -> i64 {
    let hz = world
        .get("step_rate")
        .and_then(Value::as_f64)
        .unwrap_or(60.0);
    (FLICKS_PER_SECOND as f64 / hz).round() as i64
}

fn logic_step(item: &Value) -> i64 {
    let hz = item
        .pointer("/params/step_rate")
        .and_then(Value::as_f64)
        .unwrap_or(60.0);
    (FLICKS_PER_SECOND as f64 / hz).round() as i64
}

fn grid(form: &Value) -> i64 {
    let worlds = form.get("worlds").and_then(Value::as_object);
    match worlds.and_then(|w| w.values().next()) {
        Some(w) => world_step(w),
        None => logic_items(form)
            .first()
            .map_or(STEP, |(_, i)| logic_step(i)),
    }
}

fn logic_items(form: &Value) -> Vec<(String, Value)> {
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

fn reads_control(item: &Value, control: &str) -> bool {
    let reads = item.pointer("/params/reads").and_then(Value::as_array);
    reads
        .into_iter()
        .flatten()
        .any(|r| r.as_str() == Some(control))
}

fn worlds_on(form: &Value, control: &str) -> Vec<String> {
    let worlds = form
        .get("worlds")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    let takes = |w: &Value| {
        let inputs = w
            .get("inputs")
            .and_then(Value::as_object)
            .into_iter()
            .flatten();
        inputs
            .into_iter()
            .any(|(_, i)| i.pointer("/on/control").and_then(Value::as_str) == Some(control))
    };
    worlds
        .filter(|(_, w)| takes(w))
        .map(|(id, _)| id.clone())
        .collect()
}

const FIELD_NAMES: [(&str, &str); 4] = [
    ("linear", "velocity"),
    ("pos", "position"),
    ("rot", "rotation"),
    ("angular", "angular_velocity"),
];

fn field_name(field: &str) -> &str {
    FIELD_NAMES
        .iter()
        .find(|(f, _)| *f == field)
        .map_or(field, |(_, n)| n)
}

fn soft_changes(world: &str, with: &Value, without: &Value, steps: [u64; 2], out: &mut Vec<Value>) {
    for (soft, p) in with["particles"].as_object().into_iter().flatten() {
        for step in steps {
            let at = |p: &Value| p["positions"].get(step as usize + 1).cloned();
            if at(p) != at(&without["particles"][soft]) {
                out.push(json!({"path": format!("{world}.{soft}.positions"), "step": step}));
            }
        }
    }
}

fn body_changes(world: &str, with: &Value, without: &Value, steps: [u64; 2], out: &mut Vec<Value>) {
    for (body, series) in with["bodies"].as_object().into_iter().flatten() {
        for step in steps {
            let at = |s: &Value| s.get(step as usize + 1).cloned().unwrap_or(Value::Null);
            let (a, b) = (at(series), at(&without["bodies"][body]));
            let fields = a.as_object().into_iter().flatten();
            for (field, _) in fields.filter(|(f, v)| b.get(f.as_str()) != Some(*v)) {
                out.push(
                    json!({"path": format!("{world}.{body}.{}", field_name(field)), "step": step}),
                );
            }
        }
    }
}

fn entry_at(track: &[Value], h: i64, step: u64, seq: u64) -> Option<usize> {
    let of_step =
        |e: &Value| e["control"].is_string() && stamped(e["t"].as_i64().unwrap_or(0), h) == step;
    let mut entries = track.iter().enumerate().filter(|(_, e)| of_step(e));
    entries.nth(seq as usize).map(|(at, _)| at)
}

fn bodies_of(with: &Value, pushed: &[String], kind: &str, target: &str) -> Vec<String> {
    let ran = |body: &String| {
        let soft = with["particles"].get(body);
        with["bodies"].get(body).or(soft).is_some()
    };
    let bones = with["bodies"].as_object().into_iter().flatten();
    let bones = bones.filter(|(id, _)| id.starts_with(&format!("{target}#")));
    let all = match kind {
        "set" => pushed.to_vec(),
        "start" => bones.map(|(id, _)| id.clone()).collect(),
        _ => vec![target.to_string()],
    };
    all.into_iter().filter(ran).collect()
}

fn named(with: &Value, pushed: &[String], kind: &str, target: &str) -> bool {
    !bodies_of(with, pushed, kind, target).is_empty()
}

fn moved(with: &Value, without: &Value, pushed: &[String], kind: &str, target: &str) -> bool {
    let differs = |body: &String| {
        with["bodies"][body] != without["bodies"][body]
            || with["particles"][body] != without["particles"][body]
    };
    bodies_of(with, pushed, kind, target).iter().any(differs)
}

const READ_BYTES: usize = 8_000;

const CURSOR_BYTES: usize = 32;

fn set_by_module(with: &Value, row: &Value) -> bool {
    let rows = with["inputs"].as_array().into_iter().flatten();
    let module = |r: &Value| {
        let from = r["from"].as_str().unwrap_or_default();
        !from.starts_with("control:")
    };
    replaces_its_slot(row) && rows.into_iter().any(|r| same_slot(r, row) && module(r))
}

fn applied_row(row: &Value) -> Value {
    json!({"input": row["input"], "target": row["target"], "step": row["step"], "applied": true, "why": null})
}

fn not_applied(row: &Value, why: &str) -> Value {
    let (step, target) = (&row["step"], &row["target"]);
    let why = json!({"kind": "not_applied", "why": why, "step": step, "body": target});
    json!({"input": row["input"], "target": target, "step": step, "applied": false, "why": why})
}

impl Hub<'_> {
    fn stamped_as_read(&self, doc: &str, step: u64, h: i64) -> u64 {
        match self.scenario.planted {
            Some(Planted::InputRead(Twin::FromLiveSession)) => {
                let playhead = self.sessions.get(doc).map_or(0, |s| s.t());
                stamped(playhead, h)
            }
            _ => step,
        }
    }

    fn baked_series(&self, doc: &str, world: &str, track: Vec<Value>, adding: &[Value]) -> Value {
        let bake = Bake {
            doc: doc.into(),
            world: world.into(),
            track,
        };
        self.bake_adding(&bake, Series::Read, false, adding)
    }

    fn world_of(&self, doc: &str, world: &str) -> Option<(Value, World)> {
        let form = self.sessions.get(doc).and_then(|s| s.document())?;
        let form = self.sourced(form).into_owned();
        let described = form.pointer(&format!("/worlds/{world}"))?;
        let w = crate::physics::checked(&form, described).ok()?;
        Some((form, w))
    }

    fn pushed_by(&self, doc: &str, world: &str) -> BTreeMap<String, Vec<String>> {
        let world = self.world_of(doc, world).map(|(_, w)| w);
        let forces = world.into_iter().flat_map(|w| w.forces);
        forces.map(|(id, force)| (id, force.applies_to)).collect()
    }

    fn derived_by(
        &self,
        doc: &str,
        world: &str,
        track: &[Value],
        index: usize,
        with: &Value,
    ) -> (Vec<Value>, Vec<Value>) {
        let Some((form, w)) = self.world_of(doc, world) else {
            return (Vec::new(), Vec::new());
        };
        let document = track::Document {
            planted: self.physics_planted(),
            ..track::Document::of(&form)
        };
        let indexed = deep_play::derive::indexed(&form, track);
        let order = |i: usize| (indexed[i]["t"].as_i64(), indexed[i]["seq"].as_i64(), i);
        let mut before = indexed.clone();
        for (i, e) in before.iter_mut().enumerate() {
            if order(i) > order(index) {
                e["control"] = Value::Null;
            }
        }
        let h = step_flicks(&w);
        let of = |t: &[Value]| -> Vec<Value> {
            let rows = track::from_controls(&w, h, t, &document);
            let ours = rows.into_iter().filter(|(i, _)| *i == index);
            ours.map(|(_, e)| e.json()).collect()
        };
        let kept = of(&indexed);
        let mut replaced = of(&before);
        for k in &kept {
            if let Some(n) = replaced.iter().position(|r| r == k) {
                replaced.remove(n);
            }
        }
        let (by_module, kept): (Vec<Value>, Vec<Value>) =
            kept.into_iter().partition(|k| set_by_module(with, k));
        replaced.extend(by_module);
        (kept, replaced)
    }

    pub(crate) fn input_read(
        &mut self,
        q: &Query,
        rev: u64,
        form: &Value,
        reader: &Writer,
        hidden: &BTreeMap<String, String>,
    ) -> Value {
        let Some(asked) = q.input.clone() else {
            return json!({"code": "bad_input", "what": "input: of and entry {step, seq}"});
        };
        let rows = self.revisions.get(&q.doc).into_iter().flatten();
        let shown =
            rows.into_iter().any(|r| r.writer == *reader) || self.shared.contains_key(&q.doc);
        if !shown {
            return json!({"rev": rev, "code": "not_shown", "doc": q.doc});
        }
        let track = self.track_read(&q.doc);
        let hash = self
            .tracks
            .get(&q.doc)
            .map_or_else(|| Track::default().hash(), Track::hash);
        if asked.of != hash {
            return json!({"rev": rev, "code": "track_unknown", "of": asked.of, "held": hash});
        }
        let h = grid(form);
        let Some(index) = entry_at(&track, h, asked.step, asked.seq) else {
            return json!({"rev": rev, "code": "no_entry", "entry": {"step": asked.step, "seq": asked.seq}});
        };
        let entry = track[index].clone();
        let control = entry["control"].as_str().unwrap_or_default().to_string();
        let mut without = track.clone();
        without.remove(index);
        let mut inputs = Vec::new();
        let mut changed = Vec::new();
        for world in worlds_on(form, &control) {
            let with = self.baked_series(&q.doc, &world, track.clone(), &[]);
            let wo = self.baked_series(&q.doc, &world, without.clone(), &[]);
            if let Some(r) = [&with, &wo].into_iter().find(|r| r["ok"] == false) {
                return json!({"rev": rev, "code": r.get("code").cloned().unwrap_or(json!("physics_refused")), "world": world, "issues": r["issues"]});
            }
            let described = &form["worlds"][&world];
            let pushes = self.pushed_by(&q.doc, &world);
            let at = stamped(entry["t"].as_i64().unwrap_or(0), world_step(described));
            let (kept, replaced) = self.derived_by(&q.doc, &world, &track, index, &with);
            inputs.extend(replaced.iter().map(|r| not_applied(r, "replaced")));
            for (n, d) in kept.iter().enumerate() {
                let others: Vec<Value> = kept
                    .iter()
                    .enumerate()
                    .filter(|(m, _)| *m != n)
                    .map(|(_, r)| r.clone())
                    .collect();
                let alone = match others.is_empty() {
                    true => wo.clone(),
                    false => self.baked_series(&q.doc, &world, without.clone(), &others),
                };
                if alone["ok"] == false {
                    return json!({"rev": rev, "code": alone.get("code").cloned().unwrap_or(json!("physics_refused")), "world": world, "issues": alone["issues"]});
                }
                let target = d["target"].as_str().unwrap_or_default();
                let kind = d["kind"].as_str().unwrap_or_default();
                let pushed = pushes.get(target).cloned().unwrap_or_default();
                let applied = moved(&with, &alone, &pushed, kind, target)
                    || self.scenario.planted == Some(Planted::InputRead(Twin::AppliesEveryEntry));
                let row = match (applied, named(&with, &pushed, kind, target), kind) {
                    (true, _, _) => applied_row(d),
                    (false, false, _) => not_applied(d, "no_target"),
                    (false, true, "jump") => not_applied(d, "not_grounded"),
                    (false, true, _) => not_applied(d, "no_effect"),
                };
                inputs.push(row);
            }
            body_changes(&world, &with, &wo, [at, at + 1], &mut changed);
            soft_changes(&world, &with, &wo, [at, at + 1], &mut changed);
        }
        let readers: Vec<(String, Value)> = logic_items(form)
            .into_iter()
            .filter(|(id, i)| reads_control(i, &control) && !hidden.contains_key(id))
            .collect();
        for (id, item) in &readers {
            let k = stamped(entry["t"].as_i64().unwrap_or(0), logic_step(item)) as i64;
            let ids = [id.clone()];
            let with = self.logic_read(form, &ids, &[k, k + 1], &track);
            let wo = self.logic_read(form, &ids, &[k, k + 1], &without);
            if let Some(r) = [&with, &wo].into_iter().find(|r| r.get("code").is_some()) {
                return json!({"rev": rev, "code": r["code"], "item": id, "issues": r["issues"]});
            }
            let rows = |r: &Value| {
                r["logic"][id]["steps"]
                    .as_array()
                    .cloned()
                    .unwrap_or_default()
            };
            for (a, b) in rows(&with).iter().zip(rows(&wo).iter()) {
                let arrays = a["arrays"].as_object().into_iter().flatten();
                for (path, _) in arrays.filter(|(p, v)| b["arrays"].get(p.as_str()) != Some(*v)) {
                    changed.push(json!({"path": path, "step": a["step"]}));
                }
            }
        }
        let read_by: Vec<&String> = readers.iter().map(|(id, _)| id).collect();
        let applied = inputs.iter().any(|i| i["applied"] == true);
        let logic_changed = changed.iter().any(|c| {
            let p = c["path"].as_str().unwrap_or_default();
            readers
                .iter()
                .any(|(id, _)| p.starts_with(&format!("{id}.")))
        });
        let (dropped, why) = match (inputs.first(), read_by.first()) {
            _ if applied || logic_changed => ("none", Value::Null),
            (Some(first), _) => ("world_input", first["why"].clone()),
            (None, Some(item)) => ("logic", json!({"kind": "read_no_change", "item": item})),
            (None, None) => ("logic", json!({"kind": "not_read"})),
        };
        changed.sort_by_key(|c| (c["step"].as_u64(), c["path"].as_str().map(String::from)));
        changed.dedup();
        let mut reply = json!({"rev": rev, "of": hash, "entry": {"step": asked.step, "seq": asked.seq, "control": control, "value": entry["value"]},
            "stamped": self.stamped_as_read(&q.doc, asked.step, h), "inputs": inputs, "read_by": read_by, "changed": [], "dropped": dropped, "why": why});
        let end = changed.len().min(q.cursor.saturating_add(q.cap.max(1)));
        let mut sent = reply.clone();
        self.stamp(&mut sent);
        let rest = sent.to_string().len() + CURSOR_BYTES;
        let room = reply_room(&reply).min((READ_BYTES - 1).saturating_sub(rest));
        let (page, next) = fitted(&changed[..end], q.cursor, room);
        let next = next.or((end < changed.len()).then_some(end));
        reply["changed"] = json!(page);
        if let Some(n) = next {
            reply["cursor"] = json!(n.to_string());
        }
        reply
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_second_entry_of_a_step_is_its_seq_one_though_its_flick_differs() {
        let track = [
            json!({"control": "gas", "t": 1, "seq": 0, "value": 1}),
            json!({"control": "gas", "t": 5, "seq": 0, "value": 2}),
            json!({"control": "gas", "t": 15, "seq": 0, "value": 3}),
        ];
        assert_eq!(
            [(1, 0), (1, 1), (2, 0), (1, 2)].map(|(step, seq)| entry_at(&track, 10, step, seq)),
            [Some(0), Some(1), Some(2), None]
        );
    }

    #[test]
    fn a_module_row_on_a_control_slot_reads_replaced_for_each_kind_the_bake_replaces() {
        let read = |kind: &str, from: &str| {
            let slot = |from: &str| json!({"kind": kind, "step": 3, "target": "puck", "data": {"path": "force"}, "from": from});
            let control = slot("control:gas");
            set_by_module(&json!({"inputs": [control.clone(), slot(from)]}), &control)
        };
        assert_eq!(
            [
                read("set", "logic:burn"),
                read("thrust", "logic:burn"),
                read("lift", "logic:burn"),
                read("thrust", "control:gas"),
                read("poke", "logic:burn"),
            ],
            [true, true, true, false, false]
        );
    }

    #[test]
    fn a_target_is_applied_through_the_bodies_its_kind_names() {
        let (rest, fast) = (json!({"linear": [0, 0, 0]}), json!({"linear": [1, 0, 0]}));
        let run = |mover: &str| {
            let series = |body: &str| match body == mover {
                true => json!([rest, fast]),
                false => json!([rest, rest]),
            };
            json!({"bodies": {"puck": series("puck"), "crate": series("crate"),
                              "push": series("push"), "doll#hip": series("doll#hip")}})
        };
        let still = run("");
        let read = |mover: &str, pushed: &[&str], kind: &str, target: &str| {
            let with = run(mover);
            let pushed: Vec<String> = pushed.iter().map(|body| body.to_string()).collect();
            (
                named(&with, &pushed, kind, target),
                moved(&with, &still, &pushed, kind, target),
            )
        };
        assert_eq!(
            [
                read("puck", &["puck"], "set", "push"),
                read("crate", &["puck"], "set", "push"),
                read("push", &["puck"], "set", "push"),
                read("crate", &[], "set", "wind"),
                read("doll#hip", &["doll#hip"], "set", "sweep"),
                read("doll#hip", &[], "start", "doll"),
                read("crate", &[], "start", "doll"),
                read("crate", &[], "poke", "nothing"),
                read("puck", &[], "poke", "puck"),
                read("crate", &["cloth"], "set", "gale"),
                read("puck", &["puck"], "poke", "doll"),
            ],
            [
                (true, true),
                (true, false),
                (true, false),
                (false, false),
                (true, true),
                (true, true),
                (true, false),
                (false, false),
                (true, true),
                (false, false),
                (false, false),
            ]
        );
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn the_replica_s_copy_gives_each_entry_the_step_and_seq_deep_show_reads() {
        use deep_replica::steps;
        let docs = [
            json!({"worlds": {"level": {"step_rate": 30}}}),
            json!({"items": {"rules": {"kind": "logic@1", "params": {"step_rate": 50}}}}),
            json!({}),
            json!({"worlds": {"level": {"step_rate": 24.0}}, "items": {"rules": {"kind": "logic@1", "params": {"step_rate": 50}}}}),
            json!({"items": {"rules": {"kind": "logic@1"}}}),
        ];
        for doc in docs {
            let h = grid(&doc);
            assert_eq!(steps::grid(&doc), h, "the step of {doc}");
            let entry = |t: i64, control: Value| json!({"t": t, "control": control});
            let track = [
                entry(-h, json!("moves")),
                entry(0, json!("moves")),
                entry(2 * h, json!("moves")),
                entry(2 * h + 1, json!("moves")),
                entry(3 * h, json!(7)),
                entry(3 * h, json!("moves")),
            ];
            let read = |i: usize| {
                let at = stamped(track[i]["t"].as_i64().unwrap_or(0), h);
                let seq =
                    (0..track.len() as u64).find(|seq| entry_at(&track, h, at, *seq) == Some(i));
                seq.map(|seq| (at, seq))
            };
            for i in 0..track.len() {
                let said = steps::address(&track, h, i);
                assert_eq!(said, read(i), "entry {i} of {doc}");
            }
        }
    }
}
