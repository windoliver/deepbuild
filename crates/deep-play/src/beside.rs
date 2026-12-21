use deep_canvas::canon::sha256_hex;
use deep_canvas_physics::occurrence::step_flicks;
use deep_canvas_physics::track::read;
use deep_logic::driver::Worlds;
use deep_logic::world::Given;
use deep_physics_rapier::runner::{Live, Run};
use serde_json::{json, Value};

use crate::derive::{kept, track_of, Fired};

struct One {
    id: String,
    live: Live,
    h: i64,
    doc: Value,
    bodies: Vec<String>,
    read: bool,
    fired: Vec<Fired>,
}

pub struct Beside {
    worlds: Vec<One>,
}

fn fired_into(doc: &Value, id: &str) -> bool {
    let items = doc.get("items").and_then(Value::as_object);
    items
        .into_iter()
        .flatten()
        .any(|(_, i)| i.pointer(&format!("/params/fires/{id}")).is_some())
}

fn read_by_logic(doc: &Value, list: &str) -> bool {
    let items = doc.get("items").and_then(Value::as_object);
    items.into_iter().flatten().any(|(_, i)| {
        let reads = i.pointer("/params/reads").and_then(Value::as_array);
        reads.is_some_and(|r| r.iter().any(|n| n == list))
    })
}

impl Beside {
    pub fn of(doc: &Value, piece: &mut Value) -> Result<Option<Beside>, Value> {
        let ids: Vec<&String> = doc
            .get("worlds")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .filter(|(id, w)| {
                fired_into(doc, id)
                    || crate::fires::starts(w).next().is_some()
                    || read_by_logic(doc, &format!("{id}.occurrences"))
            })
            .map(|(id, _)| id)
            .collect();
        if ids.is_empty() {
            return Ok(None);
        }
        crate::fires::expand(doc, piece).map_err(|i| i.to_json())?;
        let run = Run::new(None).ok_or_else(|| json!({"code": "physics_refused"}))?;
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
            });
        }
        Ok(Some(Beside { worlds }))
    }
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
        if !more {
            return Ok(());
        }
        let w = self.live.world();
        let refused = |r: Box<deep_canvas_physics::doc::Refusal>| json!({"code": "physics_refused", "world": self.id, "what": format!("{r:?}")});
        let rows = kept(
            &self.doc,
            &self.id,
            w,
            &[],
            &self.fired,
            false,
            Default::default(),
        )
        .map_err(refused)?;
        let entries = read(w, &track_of(&rows), false).map_err(refused)?;
        self.live.inputs(entries);
        Ok(())
    }
}

impl Worlds for Beside {
    fn step_to(&mut self, t: i64, fired: &[Value]) -> Result<Vec<(String, i64, Given)>, Value> {
        let mut out = Vec::new();
        for w in &mut self.worlds {
            w.take(fired)?;
            let list = format!("{}.occurrences", w.id);
            let bodies: Vec<&String> = w.bodies.iter().collect();
            while (w.live.steps as i64) * w.h < t {
                let rows = w.live.step()?;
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
}
