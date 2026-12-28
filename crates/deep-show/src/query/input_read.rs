use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::show::Writer;
use deep_canvas_input::track::Track;
use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use crate::hub::{Hub, Planted};
use crate::physics::{Bake, Series};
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

fn bodies_of(with: &Value, world: &Value, target: &str) -> Vec<String> {
    let ran = |body: &String| with["bodies"].get(body).is_some();
    if ran(&target.to_string()) {
        return vec![target.to_string()];
    }
    let described = world["bodies"].as_object();
    let in_group = |group: &str| {
        let member = |shape: &Value| match shape["member"].as_array() {
            Some(groups) => groups.iter().any(|g| g == group),
            None => true,
        };
        let bodies = described.into_iter().flatten();
        let shaped = |b: &Value| b["shapes"].as_array().is_some_and(|s| s.iter().any(member));
        let members = bodies.filter(|(_, b)| shaped(b));
        members.map(|(id, _)| id.clone()).collect::<Vec<_>>()
    };
    let listed = world["forces"][target]["applies_to"].as_array();
    let listed = listed.into_iter().flatten().filter_map(Value::as_str);
    let pushed = listed.flat_map(
        |name| match described.is_some_and(|d| d.contains_key(name)) {
            true => vec![name.to_string()],
            false => in_group(name),
        },
    );
    let bones = with["bodies"].as_object().into_iter().flatten();
    let bones = bones.filter(|_| world["ragdolls"].get(target).is_some());
    let bones = bones.filter(|(id, _)| id.starts_with(&format!("{target}#")));
    pushed
        .chain(bones.map(|(id, _)| id.clone()))
        .filter(ran)
        .collect()
}

fn named(with: &Value, world: &Value, target: &str) -> bool {
    !bodies_of(with, world, target).is_empty()
}

fn moved(with: &Value, without: &Value, world: &Value, target: &str) -> bool {
    let differs = |body: &String| with["bodies"][body] != without["bodies"][body];
    bodies_of(with, world, target).iter().any(differs)
}

fn replaces(world: &Value, control: &str) -> bool {
    let inputs = world["inputs"].as_object().into_iter().flatten();
    inputs.into_iter().any(|(_, i)| {
        let kind = i["kind"].as_str().unwrap_or_default();
        ["set", "thrust", "lift"].contains(&kind)
            && i.pointer("/on/control").and_then(Value::as_str) == Some(control)
    })
}

fn only_on_change(world: &Value, row: &Value) -> bool {
    let input = row["input"].as_str().unwrap_or_default();
    world["inputs"][input]["on"]["each"] == "change"
}

fn slot(row: &Value) -> [&Value; 4] {
    [
        &row["kind"],
        &row["step"],
        &row["target"],
        &row["data"]["path"],
    ]
}

fn later_controls(track: &[Value], at: usize, h: i64) -> Vec<String> {
    let step = |e: &Value| stamped(e["t"].as_i64().unwrap_or(0), h);
    let after = track.iter().skip(at + 1);
    let same_step = after.filter(|e| step(e) == step(&track[at]));
    same_step
        .filter_map(|e| e["control"].as_str())
        .map(|control| format!("control:{control}"))
        .collect()
}

fn replaced(alone: &[Value], derived: &[Value], with: &[Value], later: &[String]) -> Vec<Value> {
    let after = |w: &Value| {
        let from = w["from"].as_str().unwrap_or_default();
        !from.starts_with("control:") || later.iter().any(|control| control == from)
    };
    let held = |a: &&Value| !derived.iter().any(|d| slot(d) == slot(a));
    let taken = |a: &&Value| with.iter().any(|w| slot(w) == slot(a) && after(w));
    let rows = alone.iter().filter(held).filter(taken);
    rows.map(|a| {
        let (step, target) = (&a["step"], &a["target"]);
        let why = json!({"kind": "not_applied", "why": "replaced", "step": step, "body": target});
        json!({"input": a["input"], "target": target, "step": step, "applied": false, "why": why})
    })
    .collect()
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

    fn baked_series(&self, doc: &str, world: &str, track: Vec<Value>) -> Value {
        let bake = Bake {
            doc: doc.into(),
            world: world.into(),
            track,
        };
        self.physics_bake_read(&bake, Series::All)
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
            let with = self.baked_series(&q.doc, &world, track.clone());
            let wo = self.baked_series(&q.doc, &world, without.clone());
            if let Some(r) = [&with, &wo].into_iter().find(|r| r["ok"] == false) {
                return json!({"rev": rev, "code": r.get("code").cloned().unwrap_or(json!("physics_refused")), "world": world, "issues": r["issues"]});
            }
            let described = &form["worlds"][&world];
            let world_h = world_step(described);
            let at = stamped(entry["t"].as_i64().unwrap_or(0), world_h);
            let from = format!("control:{control}");
            let ours = |r: &Value| -> Vec<Value> {
                let rows = r["inputs"].as_array().into_iter().flatten();
                let rows =
                    rows.filter(|v| v["from"] == from.as_str() && v["step"].as_u64() == Some(at));
                rows.map(|v| {
                    let mut v = v.clone();
                    v.as_object_mut().map(|o| o.remove("written"));
                    v
                })
                .collect()
            };
            let mut kept_without = ours(&wo);
            let alone = match replaces(described, &control) {
                true => self.baked_series(&q.doc, &world, vec![entry.clone()]),
                false => Value::Null,
            };
            if alone["ok"] == false {
                return json!({"rev": rev, "code": alone.get("code").cloned().unwrap_or(json!("physics_refused")), "world": world, "issues": alone["issues"]});
            }
            let derived: Vec<Value> = ours(&with)
                .into_iter()
                .filter(|v| match kept_without.iter().position(|w| w == v) {
                    Some(n) => {
                        kept_without.remove(n);
                        false
                    }
                    None => true,
                })
                .collect();
            let all = with["inputs"].as_array().cloned().unwrap_or_default();
            let later = later_controls(&track, index, world_h);
            let mut alone = ours(&alone);
            alone.retain(|row| !only_on_change(described, row));
            inputs.extend(replaced(&alone, &derived, &all, &later));
            for d in derived {
                let target = d["target"].as_str().unwrap_or_default();
                let step = d["step"].as_u64().unwrap_or(asked.step);
                let applied = moved(&with, &wo, described, target)
                    || self.scenario.planted == Some(Planted::InputRead(Twin::AppliesEveryEntry));
                let why = match (applied, named(&with, described, target), d["kind"].as_str()) {
                    (true, _, _) => Value::Null,
                    (false, false, _) => {
                        json!({"kind": "not_applied", "why": "no_target", "step": step, "body": target})
                    }
                    (false, true, Some("jump")) => {
                        json!({"kind": "not_applied", "why": "not_grounded", "step": step, "body": target})
                    }
                    (false, true, _) => {
                        json!({"kind": "not_applied", "why": "replaced", "step": step, "body": target})
                    }
                };
                inputs.push(json!({"input": d["input"], "target": target, "step": step, "applied": applied, "why": why}));
            }
            body_changes(&world, &with, &wo, [at, at + 1], &mut changed);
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
        let room = reply_room(&reply);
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
    fn a_target_is_applied_only_through_the_bodies_the_engine_gives_it() {
        let world = json!({
            "bodies": {
                "puck": {"shapes": [{"shape": "disc", "member": ["movers"]}]},
                "crate": {"shapes": [{"shape": "box", "member": ["walls"]}]},
                "loose": {"shapes": [{"shape": "box"}]},
            },
            "forces": {
                "push": {"applies_to": ["puck"]},
                "wind": {},
                "calm": {"applies_to": []},
                "sweep": {"applies_to": ["movers"]},
                "both": {"applies_to": ["crate", "movers"]},
            },
            "ragdolls": {"doll": {}},
            "solver": {"iterations": 4},
        });
        let (rest, fast) = (json!({"linear": [0, 0, 0]}), json!({"linear": [1, 0, 0]}));
        let run = |mover: &str| {
            let series = |body: &str| match body == mover {
                true => json!([rest, fast]),
                false => json!([rest, rest]),
            };
            json!({"bodies": {"puck": series("puck"), "crate": series("crate"),
                              "loose": series("loose"), "doll#hip": series("doll#hip")}})
        };
        let still = run("");
        let read = |mover: &str, target: &str| {
            let with = run(mover);
            (
                named(&with, &world, target),
                moved(&with, &still, &world, target),
            )
        };
        assert_eq!(
            [
                read("puck", "push"),
                read("crate", "push"),
                read("crate", "wind"),
                read("crate", "calm"),
                read("puck", "sweep"),
                read("loose", "sweep"),
                read("crate", "sweep"),
                read("puck", "both"),
                read("doll#hip", "doll"),
                read("crate", "doll"),
                read("crate", "iterations"),
                read("crate", "nothing"),
                read("puck", "puck"),
                read("crate", "puck"),
            ],
            [
                (true, true),
                (true, false),
                (false, false),
                (false, false),
                (true, true),
                (true, true),
                (true, false),
                (true, true),
                (true, true),
                (true, false),
                (false, false),
                (false, false),
                (true, true),
                (true, false),
            ]
        );
    }

    #[test]
    fn an_input_derived_only_on_a_change_is_never_listed_as_replaced() {
        let world = json!({"inputs": {
            "throttle": {"kind": "set", "on": {"control": "gas", "each": "change"}},
            "steer": {"kind": "set", "on": {"control": "wheel"}},
            "coast": {"kind": "set", "on": {"control": "gas", "each": "entry"}},
        }});
        let asked = |input: &str| only_on_change(&world, &json!({"input": input}));
        assert_eq!(
            [
                asked("throttle"),
                asked("steer"),
                asked("coast"),
                asked("gone")
            ],
            [true, false, false, false]
        );
    }

    #[test]
    fn an_input_is_replaced_only_by_a_row_written_after_it_on_its_step_target_and_path() {
        let row = |kind: &str, from: &str, value: u8| {
            json!({"input": "throttle", "from": from, "step": 1, "kind": kind, "target": "push",
                   "data": {"path": "strength", "value": value}})
        };
        let why = json!({"kind": "not_applied", "why": "replaced", "step": 1, "body": "push"});
        let listed = vec![
            json!({"input": "throttle", "target": "push", "step": 1, "applied": false, "why": why}),
        ];
        let track = [
            json!({"control": "boost", "t": 1, "seq": 0, "value": 1}),
            json!({"control": "gas", "t": 2, "seq": 0, "value": 1}),
            json!({"control": "gas", "t": 5, "seq": 0, "value": 1}),
            json!({"control": "gas", "t": 15, "seq": 0, "value": 1}),
        ];
        let (first, last) = (later_controls(&track, 1, 10), later_controls(&track, 2, 10));
        let set = [row("set", "control:gas", 1)];
        let thrust = [row("thrust", "control:gas", 1)];
        let elsewhere = json!({"input": "throttle", "from": "control:gas", "step": 2, "kind": "set",
                               "target": "push", "data": {"path": "strength", "value": 2}});
        assert_eq!(
            [
                replaced(&set, &[], &[row("set", "control:gas", 1)], &first),
                replaced(&set, &[], &[row("set", "control:gas", 1)], &last),
                replaced(&set, &[], &[row("set", "control:boost", 2)], &first),
                replaced(&set, &[], &[row("set", "logic:coach", 2)], &last),
                replaced(&thrust, &[], &[row("thrust", "control:gas", 2)], &first),
                replaced(&set, &set, &[row("set", "control:gas", 1)], &first),
                replaced(&set, &[], &[elsewhere], &first),
                replaced(&set, &[], &[], &first),
            ],
            [
                listed.clone(),
                vec![],
                vec![],
                listed.clone(),
                listed,
                vec![],
                vec![],
                vec![]
            ]
        );
    }
}
