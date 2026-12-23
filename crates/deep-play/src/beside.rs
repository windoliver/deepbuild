use std::collections::BTreeSet;
use std::rc::Rc;

use deep_canvas::canon::sha256_hex;
use deep_canvas_physics::backend::{BodyState, Checkpoint};
use deep_canvas_physics::occurrence::{step_flicks, Raw};
use deep_canvas_physics::track::read;
use deep_logic::driver::Worlds;
use deep_logic::piece::Piece;
use deep_logic::track::readings;
use deep_logic::world::{track_of, Entry, Given, Record, World};
use deep_physics_rapier::runner::{Live, Run};
use serde_json::{json, Value};

use crate::derive::{kept, track_of as inputs_of, Fired};
use crate::worlds::{read_by_items, readings_declared, values_read, Host};

struct One {
    id: String,
    live: Live,
    h: i64,
    doc: Value,
    bodies: Vec<String>,
    read: bool,
    fired: Vec<Fired>,
    core: Vec<Value>,
    modules_first: bool,
    names: Vec<[String; 3]>,
    before: Option<(Checkpoint, u64)>,
    left: Vec<(Vec<Raw>, Vec<BodyState>)>,
}

pub struct Beside {
    worlds: Vec<One>,
    outputs: BTreeSet<String>,
    watched: Option<String>,
}

fn fired_into(doc: &Value, id: &str) -> bool {
    let items = doc.get("items").and_then(Value::as_object);
    items
        .into_iter()
        .flatten()
        .any(|(_, i)| i.pointer(&format!("/params/fires/{id}")).is_some())
}

pub(crate) fn read_by_logic(doc: &Value, list: &str) -> bool {
    let items = doc.get("items").and_then(Value::as_object);
    items.into_iter().flatten().any(|(_, i)| {
        let reads = i.pointer("/params/reads").and_then(Value::as_array);
        reads.is_some_and(|r| r.iter().any(|n| n == list))
    })
}

fn played_with(doc: &Value, id: &str) -> bool {
    fired_into(doc, id)
        || read_by_logic(doc, &format!("{id}.occurrences"))
        || !read_by_items(doc, id).is_empty()
}

impl Beside {
    pub fn of(doc: &Value, piece: &mut Value) -> Result<Option<Beside>, Value> {
        let ids: Vec<&String> = doc
            .get("worlds")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .filter(|(id, w)| crate::fires::starts(w).next().is_some() || played_with(doc, id))
            .map(|(id, _)| id)
            .collect();
        if ids.is_empty() {
            return Ok(None);
        }
        crate::fires::expand(doc, piece).map_err(|i| i.to_json())?;
        let doc = deep_logic::play::with_outputs_unwritten(doc);
        Beside::built(&doc, ids, Default::default()).map(Some)
    }

    fn built(
        doc: &Value,
        ids: Vec<&String>,
        planted: deep_canvas_physics::Planted,
    ) -> Result<Beside, Value> {
        let run = Run::new(None)
            .ok_or_else(|| json!({"code": "physics_refused"}))?
            .planting(planted);
        let mut worlds = Vec::new();
        for id in ids {
            let live = run
                .live(&json!({"scene": doc, "world": id}))
                .map_err(|e| json!({"code": "physics_refused", "world": id, "what": e}))?;
            let mut bodies: Vec<String> = doc["worlds"][id]["bodies"]
                .as_object()
                .into_iter()
                .flatten()
                .map(|(b, _)| b.clone())
                .collect();
            bodies.sort();
            worlds.push(One {
                h: step_flicks(live.world()),
                live,
                doc: doc.clone(),
                read: read_by_logic(doc, &format!("{id}.occurrences")),
                id: id.clone(),
                bodies,
                fired: Vec::new(),
                core: Vec::new(),
                modules_first: false,
                names: readings_declared(doc, id),
                before: None,
                left: Vec::new(),
            });
        }
        let outputs = worlds.iter().flat_map(|w| w.live.outputs_read()).collect();
        Ok(Beside {
            worlds,
            outputs,
            watched: None,
        })
    }

    pub fn watching(self, world: &str) -> Option<Beside> {
        let steps_it = self.worlds.iter().any(|w| w.id == world);
        steps_it.then(|| Beside {
            watched: Some(world.to_string()),
            ..self
        })
    }

    pub fn each_step_left(&self) -> &[(Vec<Raw>, Vec<BodyState>)] {
        let mut worlds = self.worlds.iter();
        let watched = worlds.find(|w| self.watched.as_ref() == Some(&w.id));
        watched.map_or(&[], |w| &w.left)
    }
}

pub fn fires(
    form: &Value,
    piece: &Rc<Piece>,
    track: &[Entry],
    core: &[Value],
    host: &Host<'_>,
    (steps, planted): (i64, deep_logic::Planted),
) -> Option<Vec<Value>> {
    let step = piece.items.first()?.step;
    let ids: Vec<&String> = (form.get("worlds")?.as_object()?.iter())
        .map(|(id, _)| id)
        .filter(|id| played_with(form, id))
        .collect();
    let alone = ids.iter().all(|id| read_by_items(form, id).is_empty());
    if alone || crate::slowed::any(form) || piece.items.iter().any(|i| i.step != step) {
        return None;
    }
    let mut doc = match host.assets {
        Some(read) => deep_physics_rapier::source::sourced(form, read).into_owned(),
        None => form.clone(),
    };
    doc.as_object_mut()?.remove("logic_fires");
    let mut beside = Beside::built(&doc, ids, host.planted).ok()?;
    for w in &mut beside.worlds {
        w.core = core.to_vec();
        w.modules_first = host.modules_first;
        w.fired = (host.fired)(form);
        w.feed().ok()?;
    }
    let none = &mut Record::default();
    let mut world = World::new(piece.clone(), track_of(track), false, planted, none, None).ok()?;
    let (mut out, mut fired) = (Vec::new(), Vec::new());
    for k in 0..steps {
        deep_logic::play::worlds_to(&mut beside, &mut world, k * step, &fired).ok()?;
        let mut rec = Record::default();
        world.run_through(k * step, &mut rec);
        fired = deep_logic::piece::fires::of(&rec, &piece.items);
        out.extend(fired.iter().cloned());
    }
    Some(out)
}

impl One {
    fn take(&mut self, fired: &[Value]) -> Result<(), Value> {
        let mut more = false;
        for f in fired.iter().filter(|f| f["world"] == json!(self.id)) {
            let (Some(item), Some(input), Some(t)) =
                (f["item"].as_str(), f["input"].as_str(), f["t"].as_i64())
            else {
                continue;
            };
            let Some(declared) = self.live.world().inputs.get(input) else {
                continue;
            };
            self.fired.push(Fired {
                module: "logic".into(),
                item: item.into(),
                step: ((t.max(0) + self.h - 1) / self.h) as u64,
                kind: declared.kind.clone(),
                data: f["data"].clone(),
                input: Some(input.into()),
            });
            more = true;
        }
        match more {
            true => self.feed(),
            false => Ok(()),
        }
    }

    fn feed(&mut self) -> Result<(), Value> {
        let next = self.live.steps;
        self.fired.retain(|f| f.step >= next);
        let w = self.live.world();
        let refused = |r: Box<deep_canvas_physics::doc::Refusal>| json!({"code": "physics_refused", "world": self.id, "what": format!("{r:?}")});
        let rows = kept(
            &self.doc,
            &self.id,
            w,
            &self.core,
            &self.fired,
            self.modules_first,
            Default::default(),
        )
        .map_err(refused)?;
        let entries = read(w, &inputs_of(&rows), false).map_err(refused)?;
        self.live.inputs(entries);
        Ok(())
    }

    fn reads(&self) -> Vec<(String, i64, Given)> {
        if self.names.is_empty() {
            return Vec::new();
        }
        let bodies: Vec<&str> = self.names.iter().map(|[_, b, _]| b.as_str()).collect();
        let states = self.live.states(&bodies);
        let from = self.live.steps as i64;
        (self.names.iter())
            .flat_map(|[n, b, r]| readings(n, self.h, from, values_read(&states, b, r)))
            .map(|e| (e.control, e.t, e.value))
            .collect()
    }
}

impl Worlds for Beside {
    fn step_to(&mut self, t: i64, fired: &[Value]) -> Result<Vec<(String, i64, Given)>, Value> {
        let mut out = Vec::new();
        let steps_back = !self.outputs.is_empty();
        for w in &mut self.worlds {
            w.before = steps_back.then(|| (w.live.checkpoint(), w.live.steps));
            w.left.clear();
            w.take(fired)?;
            let list = format!("{}.occurrences", w.id);
            if w.live.steps == 0 && t == 0 {
                out.extend(w.reads());
            }
            while (w.live.steps as i64) * w.h < t {
                let rows = w.live.step()?;
                if self.watched.as_ref() == Some(&w.id) {
                    w.left.push((w.live.raws(), w.live.bodies()));
                }
                out.extend(w.reads());
                let bodies: Vec<&String> = w.bodies.iter().collect();
                for row in rows.iter().filter(|_| w.read) {
                    let at = row["t"].as_i64().unwrap_or(w.live.steps as i64 * w.h);
                    let bytes = deep_logic::track::row_bytes(row, &bodies);
                    out.push((list.clone(), at, Given::Record(bytes)));
                }
            }
        }
        Ok(out)
    }

    fn hash(&self) -> String {
        let mut b = Vec::new();
        for w in &self.worlds {
            b.extend(format!("{}={}\n", w.id, w.live.deep_hash()).into_bytes());
        }
        sha256_hex(&b)
    }

    fn outputs_read(&self) -> BTreeSet<String> {
        self.outputs.clone()
    }

    fn write_outputs(&mut self, t: i64, outputs: &[(String, Vec<Value>)]) -> Result<(), Value> {
        let mut worlds = self.worlds.iter_mut();
        worlds.try_for_each(|w| w.live.write_outputs(t, outputs))
    }

    fn step_back(&mut self) -> Result<(), Value> {
        for w in &mut self.worlds {
            if let Some((before, steps)) = w.before.take() {
                w.live.restore(&before, steps)?;
            }
        }
        Ok(())
    }
}
