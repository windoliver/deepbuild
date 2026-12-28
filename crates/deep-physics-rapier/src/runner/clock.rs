use std::collections::BTreeMap;

use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas_physics::backend::{Backend, BodyState, Input, State};
use deep_canvas_physics::cut::Cuts;
use deep_canvas_physics::doc::World;
use deep_canvas_physics::occurrence::step_flicks;
use deep_canvas_physics::reading::{self, Change};
use serde_json::{json, Value};

use super::walk::with_character;
use crate::Rapier;

pub(super) struct Clock {
    runs: Vec<u64>,
    steps: u64,
    scale: Vec<f64>,
    walkers: Vec<String>,
    dt: f32,
    at: Option<u64>,
    from: u64,
    track: BTreeMap<u64, Vec<Input>>,
    rate: (String, i64),
    change: Change,
    values: BTreeMap<String, Vec<Vec<f64>>>,
    outputs: Value,
    walked: BTreeMap<String, Vec<Value>>,
    placed: BTreeMap<String, Value>,
    cuts: Cuts,
}

impl Clock {
    pub(super) fn of(call: &Value, change: Change) -> Option<Clock> {
        let c = call.get("clock")?;
        let mut track: BTreeMap<u64, Vec<Input>> = BTreeMap::new();
        for e in c["track"].as_array().into_iter().flatten() {
            let (Some(step), Some(kind), Some(target)) =
                (e["step"].as_u64(), e["kind"].as_str(), e["target"].as_str())
            else {
                continue;
            };
            track.entry(step).or_default().push(Input {
                kind: kind.to_string(),
                target: target.to_string(),
                data: e["data"].clone(),
            });
        }
        Some(Clock {
            runs: c["runs"]
                .as_array()?
                .iter()
                .filter_map(Value::as_u64)
                .collect(),
            steps: c["steps"].as_u64()?,
            scale: c["scale"]
                .as_array()?
                .iter()
                .filter_map(Value::as_f64)
                .collect(),
            walkers: c["walkers"]
                .as_array()?
                .iter()
                .filter_map(|w| w.as_str().map(Into::into))
                .collect(),
            dt: 0.0,
            at: None,
            from: c["from"].as_u64().unwrap_or(0),
            track,
            rate: deep_canvas_physics::bake::frame_rate(&c["frame_rate"]).ok()?,
            change,
            values: BTreeMap::new(),
            outputs: json!({}),
            walked: BTreeMap::new(),
            placed: BTreeMap::new(),
            cuts: Cuts::new(),
        })
    }

    pub(super) fn resumed(call: &Value, run: &super::Run) -> Option<Clock> {
        let (_, frame) = super::rate(call).ok()?;
        Clock::of(call, Change::new(run.acceleration, run.module, frame))
    }

    fn record(&mut self, b: &Rapier, w: &World) {
        if self.walkers.is_empty() {
            return;
        }
        let characters = b.characters();
        let step = step_flicks(w) as f64 / FLICKS_PER_SECOND as f64;
        let mut read = State {
            step: 0,
            bodies: Vec::new(),
            soft: Vec::new(),
            wings: Vec::new(),
            panels: Vec::new(),
        };
        let walked = |s: &BodyState| self.walkers.contains(&s.id);
        for mut s in b.read().bodies.into_iter().filter(walked) {
            let mut row = with_character(super::state(&s), &s.id, &characters, w);
            let rows = self.walked.entry(s.id.clone()).or_default();
            let from = self.placed.remove(&s.id);
            let from = from.or_else(|| rows.last().map(|r| r["pos"].clone()));
            if let Some(from) = from {
                let moved = |i: usize| s.pos[i] - from[i].as_f64().unwrap_or(s.pos[i]);
                s.linear = [0, 1, 2].map(|i| moved(i) / step);
                row["linear"] = json!(s.linear);
            }
            rows.push(row);
            read.bodies.push(s);
        }
        let before = self.at.and_then(|at| at.checked_sub(1));
        let inputs = before.and_then(|at| self.track.get(&at));
        let inputs = inputs.map_or(&[][..], Vec::as_slice);
        let change = self.change.after(w, &read, inputs);
        let own = w.outputs.iter().filter(|(_, o)| o.all_from(&self.walkers));
        for (id, o) in own {
            let module = Default::default();
            if let Some(v) = reading::value(o, w, &read, &[], &characters, &change, module) {
                self.values.entry(id.clone()).or_default().push(v);
            }
        }
    }

    fn enter(&mut self, b: &mut Rapier) {
        let at = self.at.unwrap_or(0);
        for Input { kind, target, data } in self.track.get(&at).into_iter().flatten() {
            b.character_input(kind, target, data);
            if kind == "place" {
                deep_canvas_physics::cut::note(
                    &mut self.cuts,
                    std::slice::from_ref(target),
                    at + 1,
                );
                if let Some(pos) = data.pointer("/pose/pos") {
                    self.placed.insert(target.clone(), pos.clone());
                }
            }
        }
    }

    fn moved(&mut self, b: &Rapier, w: &World) {
        self.at = self.at.map(|at| at + 1);
        self.record(b, w);
    }

    fn to(&mut self, b: &mut Rapier, w: &World, m: u64) {
        if self.at.is_none() {
            self.dt = b.world.integration_parameters.dt;
            b.clock_walkers(&self.walkers);
            self.at = Some(self.from);
            self.record(b, w);
        }
        if self.walkers.is_empty() {
            self.at = self.at.max(Some(m));
        }
        while self.at < Some(m) {
            self.enter(b);
            b.walk_document();
            self.moved(b, w);
        }
    }

    pub(super) fn before(clock: &mut Option<Clock>, b: &mut Rapier, w: &World, s: u64) {
        let Some(c) = clock else {
            return;
        };
        let Some(&m) = c.runs.get(s as usize) else {
            return;
        };
        c.to(b, w, m.saturating_sub(1));
        c.enter(b);
        if let Some(r) = c.scale.get(s as usize) {
            b.world.integration_parameters.dt = c.dt * *r as f32;
        }
    }

    pub(super) fn after(clock: &mut Option<Clock>, b: &Rapier, w: &World) {
        if let Some(c) = clock {
            c.moved(b, w);
        }
    }

    pub(super) fn rest(clock: &mut Option<Clock>, b: &mut Rapier, w: &World) {
        if let Some(c) = clock {
            c.to(b, w, c.steps);
            reading::series(&mut c.outputs, w, &c.values, c.rate.1, &c.cuts);
            c.outputs["frame_rate"] = json!(c.rate.0);
        }
    }

    pub(super) fn keyed(clock: &Option<Clock>, track: &Value) -> Value {
        match clock.as_ref().filter(|c| !c.walkers.is_empty()) {
            Some(c) => json!([
                track,
                c.runs,
                c.steps,
                tracked(&c.track),
                c.walkers,
                c.rate.0
            ]),
            None => track.clone(),
        }
    }

    pub(super) fn document(clock: &Option<Clock>) -> Option<Value> {
        let c = clock.as_ref()?;
        let cuts = deep_canvas_physics::cut::json(&c.cuts, c.steps);
        Some(json!({"bodies": c.walked, "cuts": cuts, "outputs": c.outputs, "values": c.values}))
    }
}

fn tracked(track: &BTreeMap<u64, Vec<Input>>) -> Value {
    let rows = track.iter().map(|(step, entries)| {
        let entries = entries.iter().map(|i| json!([i.kind, i.target, i.data]));
        json!([step, entries.collect::<Vec<_>>()])
    });
    rows.collect()
}
