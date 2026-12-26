//! #551: the worlds a match's copy steps beside its logic items (canvas primitives: Net:
//! rollback), as the app and the web player both step them: each world of the document, live on
//! the pinned backend, its inputs derived from the input track, stepping every world step whose
//! time falls inside a match step. Its rollback checkpoint at a match step is the whole world, as
//! physics checkpoints; a rollback restores it with the steps it had run, drops the rows of the
//! steps it replaced and the entries from the step's start on, which join again as they run.

use std::collections::BTreeMap;

use deep_physics_rapier::runner::{Live, Run};
pub use deep_physics_rapier::source::sourced;
use deep_physics_rapier::{Recorder, RingPlant};
use serde_json::{json, Value};

struct One {
    id: String,
    live: Live,
    /// Its step, in flicks.
    h: i64,
    /// The rollback ring: at each match step, the world and the steps it had run.
    ring: Option<Recorder>,
    /// Each world step's occurrence rows.
    rows: BTreeMap<u64, Vec<Value>>,
    /// #280: the bodies whose poses net.feel reads, and their positions after each world step,
    /// by the world's time.
    bodies: Vec<String>,
    poses: BTreeMap<i64, Vec<Option<[f64; 3]>>>,
}

/// A document's worlds as a copy steps them.
pub struct Worlds {
    doc: Value,
    worlds: Vec<One>,
    /// The input track the worlds' inputs derive from: what came before the match, then each entry.
    entries: Vec<Value>,
    size: usize,
    /// The snapshot bytes the ring wrote, and the CPU time since last read, in ns.
    pub written: u64,
    pub ns: u64,
    /// #280: each item net.feel names: the world and the body whose pose a world output puts at
    /// its `at`.
    named: Vec<(String, usize, usize)>,
    /// #280: entries came since the worlds last derived their inputs from the track.
    stale: bool,
    full: bool,
    plant: RingPlant,
    pub saved: Vec<Value>,
}

impl Worlds {
    /// The worlds `doc` lists, at their start on `track`; none when it lists none.
    pub fn of(doc: &Value, track: &[Value]) -> Result<Option<Worlds>, Value> {
        let Some(listed) = doc
            .get("worlds")
            .and_then(Value::as_object)
            .filter(|w| !w.is_empty())
        else {
            return Ok(None);
        };
        let run = Run::new(None).ok_or_else(|| json!({"code": "physics_refused"}))?;
        let mut worlds = Vec::new();
        for id in listed.keys() {
            let mut live = run
                .live(&json!({"scene": doc, "world": id}))
                .map_err(|e| json!({"code": "physics_refused", "world": id, "what": e}))?;
            live.track(track);
            worlds.push(One {
                id: id.clone(),
                h: live.step_flicks(),
                live,
                ring: None,
                rows: BTreeMap::new(),
                bodies: Vec::new(),
                poses: BTreeMap::new(),
            });
        }
        Ok(Some(Worlds {
            doc: doc.clone(),
            worlds,
            entries: track.to_vec(),
            size: 0,
            written: 0,
            ns: 0,
            named: Vec::new(),
            stale: false,
            full: false,
            plant: RingPlant::None,
            saved: Vec::new(),
        }))
    }

    /// #280: the items of `paths` (`items/<id>`) whose `at` a world output puts a body's pose at,
    /// from now on recorded each world step; the paths none does.
    pub fn name(&mut self, paths: &[String]) -> Vec<String> {
        let mut left = Vec::new();
        for path in paths {
            let to = format!("{path}/at");
            let found = self.worlds.iter().enumerate().find_map(|(i, w)| {
                let outputs = self.doc.pointer(&format!("/worlds/{}/outputs", w.id))?;
                let o = outputs.as_object()?.values().find(|o| {
                    o["to"].as_str() == Some(&to) && o.get("read").is_none_or(|r| r == "pose")
                })?;
                Some((i, o["from"].as_str()?.to_string()))
            });
            let Some((i, body)) = found else {
                left.push(path.clone());
                continue;
            };
            let w = &mut self.worlds[i];
            let at = w.bodies.iter().position(|b| *b == body).unwrap_or_else(|| {
                w.bodies.push(body);
                w.bodies.len() - 1
            });
            self.named.push((path.clone(), i, at));
        }
        for w in &mut self.worlds {
            let now = w.live.positions(&w.bodies);
            w.poses.insert(w.live.steps as i64 * w.h, now);
        }
        left
    }

    /// #280: each named item's position at time `t`, as the last world step at or before it left
    /// it.
    pub fn positions(&self, t: i64) -> Vec<(String, [f64; 3])> {
        self.named
            .iter()
            .filter_map(|(path, i, at)| {
                let (_, poses) = self.worlds[*i].poses.range(..=t).next_back()?;
                Some((path.clone(), (*poses.get(*at)?)?))
            })
            .collect()
    }

    /// The same worlds at their start, on the track they started on.
    pub fn again(&self, track: &[Value]) -> Result<Option<Worlds>, Value> {
        let mut w = Worlds::of(&self.doc, track)?;
        if let Some(w) = w.as_mut() {
            w.size = self.size;
            w.ring(self.full, self.plant);
        }
        Ok(w)
    }

    pub fn hold(&mut self, size: usize) {
        self.size = size;
    }

    pub fn ring(&mut self, full: bool, plant: RingPlant) {
        (self.full, self.plant) = (full, plant);
    }

    pub fn awake(&self) -> Value {
        let by: serde_json::Map<String, Value> = self
            .worlds
            .iter()
            .map(|w| (w.id.clone(), json!(w.live.awake())))
            .collect();
        Value::Object(by)
    }

    /// An entry joins the track; the worlds derive their inputs from it before they next step.
    pub fn enter(&mut self, entry: &Value) {
        self.entries.push(entry.clone());
        self.stale = true;
    }

    /// Every world step that starts before `until`.
    pub fn run(&mut self, until: i64) -> Result<(), Value> {
        let before = deep_logic::budget::cpu_ns();
        // #280: once a match step, not once an entry: eight players' entries a step each
        // deriving the whole track again made a match's cost grow with its length squared.
        let stale = std::mem::take(&mut self.stale);
        for w in &mut self.worlds {
            if stale {
                w.live.track(&self.entries);
            }
            while (w.live.steps as i64) * w.h < until {
                let rows = w.live.step()?;
                w.rows.insert(w.live.steps, rows);
                if !w.bodies.is_empty() {
                    let now = w.live.positions(&w.bodies);
                    w.poses.insert(w.live.steps as i64 * w.h, now);
                }
            }
        }
        self.ns += deep_logic::budget::cpu_ns() - before;
        Ok(())
    }

    pub fn keep(&mut self, step: i64) {
        let before = deep_logic::budget::cpu_ns();
        for w in &mut self.worlds {
            let (size, full, plant) = (self.size, self.full, self.plant);
            let ring = w
                .ring
                .get_or_insert_with(|| Recorder::new(size, full, plant));
            let s = w.live.keep(ring, step);
            self.written += s.bytes;
            self.saved.push(json!({
                "world": w.id, "step": s.step, "bytes": s.bytes, "save_ms": s.save_ms,
                "active_bodies": s.active_bodies, "state_changes": s.state_changes,
                "active_contacts": s.active_contacts, "dirty_constraints": s.dirty_constraints,
            }));
            // #280: a pose no rollback can reach again goes with the checkpoint before it.
            if let Some(oldest) = ring.oldest() {
                let from = (oldest as i64 - 1) * w.h;
                w.poses = w.poses.split_off(&from);
            }
        }
        self.ns += deep_logic::budget::cpu_ns() - before;
    }

    pub fn back(&mut self, step: i64, t: i64) -> Result<(), Value> {
        let before = deep_logic::budget::cpu_ns();
        self.entries
            .retain(|e| e["t"].as_i64().is_some_and(|x| x < t));
        self.stale = true;
        for w in &mut self.worlds {
            let past = || json!({"code": "past_window", "world": w.id, "step": step});
            let Some(ring) = w.ring.as_mut() else {
                return Err(past());
            };
            w.live.back(ring, step).ok_or_else(past)??;
            let steps = w.live.steps;
            w.rows.retain(|k, _| *k <= steps);
            w.poses.retain(|t, _| *t <= steps as i64 * w.h);
        }
        self.ns += deep_logic::budget::cpu_ns() - before;
        Ok(())
    }

    /// The same worlds at their start on every entry they've taken, stepped through `until`: what
    /// a seek has them at, since physics keeps no ring in a match beyond its rollback ring.
    pub fn replayed(&self, until: i64) -> Result<Option<Worlds>, Value> {
        let mut w = Worlds::of(&self.doc, &self.entries)?;
        if let Some(w) = w.as_mut() {
            w.size = self.size;
            w.run(until)?;
        }
        Ok(w)
    }

    /// Each world's ID and the deep hash of its whole state.
    pub fn hashes(&self) -> Vec<(String, String)> {
        self.worlds
            .iter()
            .map(|w| (w.id.clone(), w.live.deep_hash()))
            .collect()
    }

    /// Every world's occurrence rows, each with its world as `item` and the match step (of `len`
    /// flicks) its time falls in.
    pub fn occurrences(&self, len: i64) -> Vec<Value> {
        let mut out = Vec::new();
        for w in &self.worlds {
            for (k, rows) in &w.rows {
                for r in rows {
                    let mut r = r.clone();
                    let t = r["t"].as_i64().unwrap_or((*k as i64 - 1) * w.h);
                    r["item"] = json!(w.id);
                    r["step"] = json!(t / len.max(1));
                    out.push(r);
                }
            }
        }
        out
    }

    /// Each world's occurrence rows, by the match step (of `len` flicks) their world step falls in.
    pub fn made(&self, len: i64) -> BTreeMap<i64, Value> {
        let mut out = BTreeMap::<i64, Value>::new();
        for w in &self.worlds {
            for (k, rows) in w.rows.iter().filter(|(_, r)| !r.is_empty()) {
                let at = out
                    .entry((*k as i64 - 1) * w.h / len.max(1))
                    .or_insert_with(|| json!({}));
                at["physics"][&w.id][k.to_string()] = json!(rows);
            }
        }
        out
    }
}
