use std::rc::Rc;

use serde_json::{json, Value};

use crate::piece::{carried, h64, Item, Piece};
use crate::play::play;
use crate::track::Entry;
use crate::world::{track_of, Record, World};
use crate::{bad, Planted};

pub(crate) struct Seeded<'a> {
    pub piece: &'a Piece,
    pub piece_v: &'a Value,
    pub track: &'a [Entry],
    pub clock: &'a Value,
    pub planted: Planted,
    pub steps: i64,
}

pub(crate) struct Ran {
    pub count: u32,
    pub trap: Option<Value>,
}

fn run_seed(seed: u64, run: u32) -> u64 {
    let mut b = seed.to_le_bytes().to_vec();
    b.extend(run.to_le_bytes());
    h64(&b) >> 11
}

impl Seeded<'_> {
    pub fn declared(&self, item: &Item) -> &Value {
        &self.piece_v["items"][&item.id]["params"]
    }

    pub fn runs(
        &self,
        item: &Item,
        params: &Value,
        each: &mut dyn FnMut(u32, i64, &mut World, usize),
    ) -> Result<Ran, Value> {
        let count = match params.get("runs") {
            None => 20,
            Some(n) => (n.as_u64().and_then(|n| u32::try_from(n).ok()))
                .filter(|n| *n > 0)
                .ok_or_else(|| bad("runs is 1 or more"))?,
        };
        let seed = match params.get("seed") {
            None => self.piece.seed as u64,
            Some(Value::String(s)) => s.parse().map_err(|_| bad("seed is a u64"))?,
            Some(v) => v.as_u64().ok_or_else(|| bad("seed is a u64"))?,
        };
        let at = self.piece.items.iter().position(|i| i.id == item.id);
        let at = at.expect("the item is the piece's");
        let mut trap = None;
        for run in 0..count {
            let seed = run_seed(seed, run);
            let entries = match params.get("bot").filter(|b| !b.is_null()) {
                None => self.track.to_vec(),
                Some(_) => self.played(params, seed)?,
            };
            let mut piece = self.piece.clone();
            piece.seed = seed as i64;
            let mut rec = Record::none();
            let mut world = World::new(
                Rc::new(piece),
                track_of(&entries),
                true,
                self.planted,
                &mut rec,
                None,
            )?;
            for step in 0..self.steps {
                world.run_through(step * item.step, &mut rec);
                each(run, step, &mut world, at);
            }
            let trapped = rec.traps.iter().find(|t| t["item"] == json!(item.id));
            trap = trap.or_else(|| trapped.map(|t| json!({"run": run, "trap": t})));
        }
        Ok(Ran { count, trap })
    }

    fn played(&self, params: &Value, seed: u64) -> Result<Vec<Entry>, Value> {
        let mut call = params.clone();
        call["seed"] = json!(seed);
        call["piece_seed"] = json!("run");
        call["clock"] = self.clock.clone();
        call["span"] = json!({"steps": self.steps});
        let played = play(
            self.piece_v,
            &carried(self.piece_v),
            &call,
            Default::default(),
            &mut |_, _| None,
        )?;
        (played["entries"].as_array().into_iter().flatten())
            .map(Entry::parse)
            .collect::<Option<_>>()
            .ok_or_else(|| bad("track"))
    }
}

impl Ran {
    pub fn rule(&self, fails: Vec<Value>) -> Value {
        let verdict = if fails.is_empty() { "PASS" } else { "FAIL" };
        self.unless_trapped(json!({"verdict": verdict, "runs": self.count, "fails": fails}))
    }

    pub fn unless_trapped(&self, mut out: Value) -> Value {
        if let (true, Some(trap)) = (out["verdict"] == "PASS", &self.trap) {
            out["verdict"] = json!("BLOCKED");
            out["why"] = json!(format!(
                "a run trapped, so it says nothing of the steps after: {trap}"
            ));
        }
        out
    }
}
