use std::time::{Duration, Instant};

use deep_canvas::base64;
use deep_net::prompt::{self, State};
use deep_net::server::live::{self, Live};
use deep_net::server::{self, masks, Server};
use deep_net::{Stepper, FLICKS};
use deep_play::net::Logic;
use deep_relay::macos::{Connection, Event};
use serde_json::{json, Map, Value};

use super::server::owned;
use super::PlayCall;
use crate::hub::Hub;

const ROUND: Duration = Duration::from_millis(1);
const SPARE: Duration = Duration::from_secs(600);

pub struct HostClientsCall {
    doc: String,
    steps: i64,
    clients: Vec<Scripted>,
}

struct Scripted {
    token: Option<String>,
    plays: Vec<(i64, String, Value)>,
    join_step: Option<i64>,
}

pub struct LeakCall {
    doc: String,
    captures: Vec<(u8, Vec<Vec<u8>>)>,
}

pub fn parse_host_clients(c: &Map<String, Value>) -> Option<HostClientsCall> {
    let clients = c.get("clients")?.as_array()?;
    Some(HostClientsCall {
        doc: c.get("doc")?.as_str()?.to_string(),
        steps: c
            .get("steps")?
            .as_i64()
            .filter(|n| (1..=1_000_000).contains(n))?,
        clients: clients
            .iter()
            .map(|s| {
                Some(Scripted {
                    token: match s.get("token") {
                        None | Some(Value::Null) => None,
                        Some(t) => Some(t.as_str()?.to_string()),
                    },
                    plays: match s.get("plays") {
                        None => Vec::new(),
                        Some(p) => p
                            .as_array()?
                            .iter()
                            .map(|e| {
                                Some((
                                    e.get("step")?.as_i64()?,
                                    e.get("control")?.as_str()?.to_string(),
                                    e.get("value")?.clone(),
                                ))
                            })
                            .collect::<Option<_>>()?,
                    },
                    join_step: match s.get("join_step") {
                        None => None,
                        Some(k) => Some(k.as_i64().filter(|k| *k >= 0)?),
                    },
                })
            })
            .collect::<Option<_>>()?,
    })
}

pub fn parse_leak(c: &Map<String, Value>) -> Option<LeakCall> {
    let captures = c.get("captures")?.as_array()?;
    Some(LeakCall {
        doc: c.get("doc")?.as_str()?.to_string(),
        captures: captures
            .iter()
            .map(|k| {
                let player = u8::try_from(k.get("player")?.as_u64()?).ok()?;
                let frames = k
                    .get("frames")?
                    .as_array()?
                    .iter()
                    .map(|f| base64::decode(f.as_str()?))
                    .collect::<Option<_>>()?;
                Some((player, frames))
            })
            .collect::<Option<_>>()?,
    })
}

fn token_of(link: &str) -> Option<String> {
    let (_, fragment) = link.split_once('#')?;
    fragment
        .split('&')
        .find_map(|p| p.strip_prefix("token="))
        .map(str::to_string)
}

fn since(origin: Instant) -> i64 {
    (origin.elapsed().as_secs_f64() * FLICKS as f64).round() as i64
}

struct Copy {
    live: Live<Logic>,
    conn: Option<Connection>,
    end: Option<i64>,
    first: Option<(i64, String)>,
    gone: Option<String>,
    done: bool,
    said: bool,
    rows: Vec<Value>,
}

impl Copy {
    fn open(live: Live<Logic>, host: &str, ca: &[u8], origin: Instant) -> Copy {
        let mut copy = Copy::connect(live, host, ca);
        copy.hello(origin);
        copy
    }

    fn connect(live: Live<Logic>, host: &str, ca: &[u8]) -> Copy {
        let mut copy = Copy {
            live,
            conn: None,
            end: None,
            first: None,
            gone: None,
            done: false,
            said: false,
            rows: Vec::new(),
        };
        match Connection::open_to_host(host, ca) {
            Ok(c) => copy.conn = Some(c),
            Err(why) => copy.stop(Some(why)),
        }
        copy
    }

    fn hello(&mut self, origin: Instant) {
        let Some(conn) = self.conn.as_mut().filter(|_| !self.said) else {
            return;
        };
        self.said = true;
        if let Err(why) = conn.send_control(&self.live.hello(since(origin))) {
            self.conn = None;
            self.stop(Some(why));
        }
    }

    fn stop(&mut self, why: Option<String>) {
        self.gone = self.gone.take().or(why);
        self.done = true;
        if let Some(c) = self.conn.take() {
            c.close();
        }
    }

    fn pump(&mut self, origin: Instant, steps: i64, every: i64, watch: Option<&str>) {
        let Some(conn) = self.conn.as_mut() else {
            return;
        };
        loop {
            match conn.next(ROUND) {
                Ok(Some(Event::Control(m))) => self.live.control(&m, since(origin)),
                Ok(Some(Event::Frame(f))) => self.live.frame(&f, since(origin)),
                Ok(None) => break,
                Err(why) => {
                    self.conn = None;
                    return self.stop(Some(why));
                }
            }
        }
        if self.live.refused.is_some() || self.live.fault.is_some() {
            return self.stop(None);
        }
        let snapshot = self.live.snapshot();
        if let (None, Some((step, hash))) = (&self.first, &snapshot) {
            self.first = Some((*step, hash.clone()));
            self.end = Some(step + steps);
        }
        if let (Some(end), Some((applied, _))) = (self.end, &snapshot) {
            if *applied >= end - every {
                return self.stop(None);
            }
        }
        let (cfg, end, player) = (self.live.cfg.clone(), self.end, self.live.player);
        let mut shown = None;
        let sent = self.live.tick(since(origin), |k, sim| {
            let (Some(w), Some(end), Some(p)) = (watch, end, player) else {
                return;
            };
            if k < end {
                let pos = owned(&sim.arrays(), w, p);
                shown = Some(json!({"step": k, "pos": pos, "visible": live::visible(&cfg, sim)}));
            }
        });
        self.rows.extend(shown);
        if let (Some(m), Some(conn)) = (sent, self.conn.as_mut()) {
            if let Err(why) = conn.send_control(&m) {
                self.conn = None;
                self.stop(Some(why));
            }
        }
    }

    fn code(&self) -> Value {
        self.live
            .refused
            .as_ref()
            .and_then(|r| r.get("code"))
            .cloned()
            .unwrap_or(Value::Null)
    }

    fn report(&self) -> Value {
        let snap = |s: &Option<(i64, String)>| {
            s.as_ref()
                .map_or(Value::Null, |(k, h)| json!({"step": k, "hash": h}))
        };
        json!({"player": self.live.player, "code": self.code(),
               "first_snapshot": snap(&self.first), "snapshot": snap(&self.live.snapshot()),
               "fault": self.live.fault, "gone": self.gone})
    }
}

impl Hub<'_> {
    fn host_ca(&self) -> Result<Vec<u8>, Value> {
        match &self.scenario.net.relay_ca {
            None => Ok(Vec::new()),
            Some(path) => std::fs::read(path).map_err(
                |e| json!({"code": "bad_input", "path": "relay_ca", "why": e.to_string()}),
            ),
        }
    }

    fn server_doc(&self, panel: &str) -> Option<(String, Server)> {
        let doc = self.panel_doc(panel)?;
        let cfg = Server::of(&self.presented_doc(&doc)?)?;
        Some((doc, cfg))
    }

    pub(super) fn host_of_panel(&self, panel: &str) -> Option<Server> {
        self.server_doc(panel).map(|(_, cfg)| cfg)
    }

    pub(super) fn host_prompt(&self, panel: &str, cfg: &Server) -> Value {
        let state = self.scopes.get(panel).and_then(|s| s.join.state.clone());
        let mut p =
            prompt::server_prompt(&cfg.host, cfg.max_players, &state.unwrap_or(State::Open));
        p["button"] = json!(self.join_button(panel));
        p
    }

    pub(super) fn play_host(&mut self, p: &PlayCall) -> Option<Value> {
        let (doc, _) = self.server_doc(&p.panel)?;
        if let Err(reply) = self.joined(&p.panel) {
            return Some(reply);
        }
        let ca = match self.host_ca() {
            Ok(ca) => ca,
            Err(e) => return Some(e),
        };
        let (cfg, sim, runtime) = match self.server_setup(&doc) {
            Ok(s) => s,
            Err(e) => return Some(e),
        };
        let token = self.scenario.net.links.get(&doc).and_then(|l| token_of(l));
        let mut live = Live::new(cfg.clone(), sim, runtime, token);
        live.replays_acked =
            self.scenario.module_planted.as_deref() == Some(server::REPLAYS_ACKED_INPUTS);
        for play in &p.plays {
            live.play(play.step, &play.control, play.value.clone());
        }
        let entry =
            json!({"kind": "host", "host": cfg.host, "grant": cfg.host, "opened_by": "join"});
        if let Some(join) = self.join_mut(&p.panel) {
            join.log.push(entry);
        }
        let origin = Instant::now();
        let until = origin + match_time(&cfg, p.steps) + SPARE;
        let mut copy = Copy::open(live, &cfg.host, &ca, origin);
        while !copy.done && Instant::now() < until {
            copy.pump(origin, p.steps, cfg.snapshot_every(), p.watch.as_deref());
            let lag = copy.live.lag_ms(since(origin));
            if let Some(join) = self.join_mut(&p.panel) {
                join.host_lag = lag;
            }
        }
        if !copy.done {
            copy.stop(Some(format!(
                "the match on {} didn't end in time",
                cfg.host
            )));
        }
        if let Some(why) = copy.live.refused.clone() {
            let state = prompt::refused_by_host(&cfg.host, &why);
            let text = match &state {
                State::Refused(_, text) => text.clone(),
                _ => String::new(),
            };
            if let Some(join) = self.join_mut(&p.panel) {
                join.state = Some(state);
            }
            return Some(json!({"code": "refused", "refused": why["code"], "why": text}));
        }
        if copy.first.is_none() {
            let why = copy
                .gone
                .clone()
                .unwrap_or_else(|| format!("the host {} sent no snapshot", cfg.host));
            return Some(self.refuse(&p.panel, json!("unreachable"), why));
        }
        let shown = self.copy_shown(&doc, &mut copy, cfg.step());
        if let Some(join) = self.join_mut(&p.panel) {
            join.shown = shown;
        }
        let mut reply = copy.report();
        if let Some(o) = reply.as_object_mut().filter(|o| o["code"].is_null()) {
            o.remove("code");
        }
        if p.watch.is_some() {
            reply["client"] = json!(copy.rows);
        }
        Some(reply)
    }

    fn copy_shown(&mut self, doc: &str, copy: &mut Copy, len: i64) -> Option<(Value, i64)> {
        let player = copy.live.player?;
        let client = copy.live.client.as_mut()?;
        let step = client.next - 1;
        let Value::Object(arrays) = client.sim().drawn_at(step) else {
            return None;
        };
        let mut form = self.copy_form(doc, &[], &json!(player)).ok()?;
        let held = form["arrays"].as_object().cloned().unwrap_or_default();
        form["arrays"] = Value::Object(held.into_iter().chain(arrays).collect());
        Some((form, step * len))
    }

    pub(crate) fn host_clients(&mut self, c: &HostClientsCall) -> Value {
        let ca = match self.host_ca() {
            Ok(ca) => ca,
            Err(e) => return e,
        };
        let (cfg, template, runtime) = match self.server_setup(&c.doc) {
            Ok(s) => s,
            Err(e) => return e,
        };
        let origin = Instant::now();
        let until = origin + match_time(&cfg, c.steps) + SPARE;
        let every = cfg.snapshot_every();
        let mut copies: Vec<Option<Copy>> = c.clients.iter().map(|_| None).collect();
        loop {
            let reached = copies
                .first()
                .and_then(|c| c.as_ref())
                .and_then(|c| c.live.snapshot())
                .map(|(k, _)| k);
            for (i, s) in c.clients.iter().enumerate() {
                let by = |ahead: i64| {
                    s.join_step
                        .is_none_or(|k| i == 0 || reached.is_some_and(|r| r >= k - ahead))
                };
                if copies[i].is_none() && by(cfg.step_rate) {
                    let sim = match template.again() {
                        Ok(sim) => sim,
                        Err(e) => return e,
                    };
                    let mut live = Live::new(cfg.clone(), sim, runtime.clone(), s.token.clone());
                    for (step, control, value) in &s.plays {
                        live.play(*step, control, value.clone());
                    }
                    copies[i] = Some(Copy::connect(live, &cfg.host, &ca));
                }
                if let Some(copy) = copies[i].as_mut().filter(|_| by(0)) {
                    copy.hello(origin);
                }
            }
            for copy in copies.iter_mut().flatten().filter(|c| c.said) {
                copy.pump(origin, c.steps, every, None);
            }
            let first_done = copies[0].as_ref().is_some_and(|c| c.done);
            let settled = copies
                .iter()
                .flatten()
                .all(|c| c.done || (first_done && !c.said));
            let more = copies.iter().any(Option::is_none) && !first_done;
            if settled && !more || Instant::now() >= until {
                break;
            }
        }
        let rows: Vec<Value> = c
            .clients
            .iter()
            .zip(copies.iter_mut())
            .map(|(s, copy)| {
                let mut row = match copy {
                    Some(copy) => {
                        if !copy.done {
                            copy.stop(Some("the match didn't end in time".into()));
                        }
                        copy.report()
                    }
                    None => json!({"player": null, "code": null, "first_snapshot": null,
                                   "snapshot": null, "gone": "never opened"}),
                };
                row["token"] = json!(s.token);
                row
            })
            .collect();
        json!({ "clients": rows })
    }

    pub(crate) fn visibility_leak(&mut self, c: &LeakCall) -> Value {
        let Some(cfg) = self.presented_doc(&c.doc).as_ref().and_then(Server::of) else {
            return json!({"code": "no_server", "what": format!("the document has no {} item", server::KIND)});
        };
        let failures: Vec<Value> = c
            .captures
            .iter()
            .flat_map(|(player, frames)| masks::captured(&cfg, *player, frames))
            .collect();
        let verdict = if failures.is_empty() { "PASS" } else { "FAIL" };
        json!({"check": {"kind": server::VISIBILITY_LEAK, "verdict": verdict, "failures": failures}})
    }
}

fn match_time(cfg: &Server, steps: i64) -> Duration {
    Duration::from_secs_f64(steps as f64 / cfg.step_rate.max(1) as f64)
}
