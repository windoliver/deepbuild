use std::collections::{BTreeMap, VecDeque};

use serde_json::{json, Value};

use deep_canvas::canon::sha256_hex;

use super::client::Client;
use super::delta::{Header, Taken};
use super::masks::Masks;
use super::Server;
use crate::copy::Stepper;
use crate::FLICKS;

const CATCH_UP: i64 = 8;
const MOST_LEAD: i64 = 60;

pub fn visible<S: Stepper>(cfg: &Server, sim: &mut S) -> String {
    sha256_hex(&Masks::new(cfg, sim.arrays()).body(None))
}

pub struct Live<S: Stepper> {
    pub cfg: Server,
    template: Option<S>,
    runtime: String,
    token: Option<String>,
    pub player: Option<u8>,
    pub client: Option<Client<S>>,
    pub refused: Option<Value>,
    pub fault: Option<Value>,
    last: Option<(i64, i64)>,
    queued: Vec<(String, Value)>,
    plays: BTreeMap<i64, Vec<(String, Value)>>,
    sent_at: BTreeMap<i64, i64>,
    ran_at: BTreeMap<i64, i64>,
    hello_at: Option<i64>,
    rtt: Option<i64>,
    late: i64,
    lags: VecDeque<(i64, i64)>,
    pub replays_acked: bool,
}

impl<S: Stepper> Live<S> {
    pub fn new(cfg: Server, template: S, runtime: String, token: Option<String>) -> Live<S> {
        Live {
            cfg,
            template: Some(template),
            runtime,
            token,
            player: None,
            client: None,
            refused: None,
            fault: None,
            last: None,
            queued: Vec::new(),
            plays: BTreeMap::new(),
            sent_at: BTreeMap::new(),
            ran_at: BTreeMap::new(),
            hello_at: None,
            rtt: None,
            late: 0,
            lags: VecDeque::new(),
            replays_acked: false,
        }
    }

    pub fn hello(&mut self, now: i64) -> Value {
        self.hello_at = Some(now);
        json!({"token": self.token, "runtime_digest": self.runtime})
    }

    pub fn control(&mut self, m: &Value, now: i64) {
        if let Some(p) = m.pointer("/seated/player").and_then(Value::as_u64) {
            self.player = u8::try_from(p).ok();
            self.rtt = self.hello_at.map(|at| now - at);
        } else if let Some(why) = m.get("closed").or(m.get("refused")) {
            if self.client.is_none() || m.get("closed").is_some() {
                self.refused.get_or_insert(why.clone());
            }
        }
    }

    pub fn frame(&mut self, frame: &[u8], now: i64) {
        let Some(h) = Header::read(frame) else {
            return;
        };
        if self.client.is_none() {
            let (Some(player), Some(sim)) = (self.player, self.template.take()) else {
                return;
            };
            let mut client = Client::new(
                player,
                sim,
                self.cfg.step(),
                self.cfg.delta_window,
                h.step + 1,
            );
            client.replays_acked = self.replays_acked;
            self.client = Some(client);
        }
        let Some(client) = self.client.as_mut() else {
            return;
        };
        match client.receive(frame) {
            Ok(Taken::Applied { .. }) => {}
            Ok(_) => return,
            Err(e) => {
                self.fault = Some(e);
                self.client = None;
                return;
            }
        }
        self.last = Some((h.step, now));
        if h.acked_input_step < h.step
            && self
                .sent_at
                .range(h.acked_input_step + 1..=h.step)
                .next()
                .is_some()
        {
            self.late = (self.late + 1).min(MOST_LEAD);
        }
        self.sent_at.retain(|s, _| *s > h.acked_input_step);
        if let Some(ran) = self.ran_at.get(&h.step) {
            self.lags.push_back((now, now - ran));
        }
        self.ran_at.retain(|s, _| *s > h.step);
    }

    pub fn press(&mut self, control: &str, value: Value) {
        self.queued.push((control.to_string(), value));
    }

    pub fn play(&mut self, step: i64, control: &str, value: Value) {
        let list = self.plays.entry(step).or_default();
        list.push((control.to_string(), value));
    }

    pub fn snapshot(&self) -> Option<(i64, String)> {
        let client = self.client.as_ref()?;
        let state = client.decoder.state()?;
        Some((client.decoder.applied?, sha256_hex(&state.body())))
    }

    fn lead(&self) -> i64 {
        let len = self.cfg.step();
        let rtt = self.rtt.unwrap_or(2 * len);
        ((rtt + len - 1) / len + 1 + self.late).min(MOST_LEAD)
    }

    pub fn tick(&mut self, now: i64, mut each: impl FnMut(i64, &mut S)) -> Option<Value> {
        let lead = self.lead();
        let len = self.cfg.step();
        let (step, at) = self.last?;
        let target = step + (now - at) / len + lead;
        let client = self.client.as_mut()?;
        let mut ran = false;
        let mut n = 0;
        while client.next <= target && n < CATCH_UP {
            let k = client.next;
            let mut entries = self.plays.remove(&k).unwrap_or_default();
            entries.append(&mut self.queued);
            if !entries.is_empty() {
                self.sent_at.entry(k).or_insert(now);
            }
            if let Err(e) = client.predict(entries) {
                self.fault = Some(e);
                self.client = None;
                return None;
            }
            each(k, client.sim());
            self.ran_at.insert(k, now);
            ran = true;
            n += 1;
        }
        ran.then(|| client.message())
    }

    pub fn lag_ms(&mut self, now: i64) -> Option<f64> {
        while self.lags.front().is_some_and(|(at, _)| now - at > FLICKS) {
            self.lags.pop_front();
        }
        let mut lags: Vec<i64> = self.lags.iter().map(|(_, l)| *l).collect();
        lags.sort_unstable();
        let mid = lags.len() / 2;
        let median = match lags.len() {
            0 => return None,
            n if n % 2 == 1 => lags[mid] as f64,
            _ => (lags[mid - 1] + lags[mid]) as f64 / 2.0,
        };
        Some(median * 1000.0 / FLICKS as f64)
    }
}
