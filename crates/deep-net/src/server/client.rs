use std::collections::VecDeque;

use serde_json::{json, Value};

use super::delta::{Decoder, Taken};
use crate::copy::Stepper;

pub const RING: usize = 64;
pub const MAX_UNACKED: usize = 64;

pub struct Client<S: Stepper> {
    pub player: u8,
    sim: S,
    len: i64,
    pub next: i64,
    pub decoder: Decoder,
    inputs: VecDeque<(i64, Vec<(String, Value)>)>,
    pub replays_acked: bool,
}

impl<S: Stepper> Client<S> {
    pub fn new(player: u8, mut sim: S, len: i64, window: usize, start: i64) -> Client<S> {
        sim.hold(RING);
        if start > 0 {
            sim.jump(start, start * len);
        }
        Client {
            player,
            sim,
            len,
            next: start,
            decoder: Decoder::new(window),
            inputs: VecDeque::new(),
            replays_acked: false,
        }
    }

    pub fn unacked(&self) -> usize {
        self.inputs.len()
    }

    pub fn sim(&mut self) -> &mut S {
        &mut self.sim
    }

    fn enter(&mut self, k: i64, entries: &[(String, Value)]) {
        for (seq, (control, value)) in entries.iter().enumerate() {
            let e = json!({"t": k * self.len, "seq": seq, "control": control, "value": value,
                           "writer": "peer", "player": self.player});
            let _ = self.sim.enter(&e);
        }
    }

    fn inputs_at(&self, at: impl Fn(i64) -> bool) -> Vec<(String, Value)> {
        self.inputs
            .iter()
            .filter(|(s, _)| at(*s))
            .flat_map(|(_, e)| e.iter().cloned())
            .collect()
    }

    fn run(&mut self, k: i64, early: bool) -> Result<(), Value> {
        self.sim.keep(k);
        let list = self.inputs_at(|s| s == k || early && s < k);
        self.enter(k, &list);
        self.sim.run(k, (k + 1) * self.len)
    }

    pub fn predict(&mut self, entries: Vec<(String, Value)>) -> Result<i64, Value> {
        let k = self.next;
        if !entries.is_empty() {
            self.inputs.push_back((k, entries));
        }
        while self.inputs.len() > MAX_UNACKED {
            self.inputs.pop_front();
        }
        self.run(k, false)?;
        self.next += 1;
        Ok(k)
    }

    pub fn message(&self) -> Value {
        let inputs: Vec<Value> = self
            .inputs
            .iter()
            .map(|(s, e)| {
                let entries: Vec<Value> = e
                    .iter()
                    .map(|(c, v)| json!({"control": c, "value": v}))
                    .collect();
                json!({"step": s, "entries": entries})
            })
            .collect();
        json!({"type": "input", "player_id": self.player, "ack": self.decoder.applied, "inputs": inputs})
    }

    pub fn receive(&mut self, frame: &[u8]) -> Result<Taken, Value> {
        let (header, taken) = self.decoder.take(frame);
        let (Some(h), Taken::Applied { .. }) = (header, taken) else {
            return Ok(taken);
        };
        if !self.replays_acked {
            self.inputs.retain(|(s, _)| *s > h.acked_input_step);
        }
        self.reconcile(h.step)?;
        Ok(taken)
    }

    fn reconcile(&mut self, step: i64) -> Result<(), Value> {
        let from = step + 1;
        let now = self.next.max(from);
        if from < self.next {
            if self.sim.back(from, from * self.len).is_err() {
                self.restart(from)?;
            }
        } else if from > self.next {
            self.restart(from)?;
        }
        self.load()?;
        let late = self.inputs_at(|s| s < from);
        if from == now {
            self.enter(from, &late);
        }
        for k in from..now {
            self.run(k, k == from)?;
        }
        self.next = now;
        Ok(())
    }

    fn restart(&mut self, from: i64) -> Result<(), Value> {
        self.sim = self.sim.again()?;
        self.sim.hold(RING);
        self.sim.jump(from, from * self.len);
        Ok(())
    }

    fn load(&mut self) -> Result<(), Value> {
        let Some(state) = self.decoder.state() else {
            return Ok(());
        };
        for (path, index, values) in state.elements() {
            self.sim.put(&path, index, &values)?;
        }
        Ok(())
    }
}
