use std::collections::{BTreeMap, VecDeque};
use std::rc::Rc;

use deep_canvas::kinds::{Entry, ParamType, Version};
use deep_canvas::registry::{Raised, Registrar};
use serde_json::{json, Value};

use crate::copy::{Change, Defect, Seat, Stepper, SEAT};
use crate::kind::{self, param, ranged, FLICKS};

pub const KIND: &str = "net.server@1";
pub const MAX_PLAYERS: u8 = 64;

pub const AUTH_FAILED: &str = "net.auth_failed";
pub const AUTH_TIMEOUT: &str = "net.auth_timeout";
pub const SERVER_FULL: &str = "net.server_full";
pub const DIGEST_MISMATCH: &str = "net.digest_mismatch";
pub const SPOOFED_PLAYER: &str = "net.spoofed_player";
pub const CLIENT_STATE: &str = "net.client_state";
pub const UNAUTHENTICATED: &str = "net.unauthenticated";

pub const VISIBILITY_LEAK: &str = "net.visibility_leak";

pub const TRUSTS_CLIENT_POSITIONS: &str = "server_trusts_client_positions";
pub const BROADCASTS_FULL_STATE: &str = "server_broadcasts_full_state";
pub const REPLAYS_ACKED_INPUTS: &str = "client_replays_acked_inputs";
pub const ORDERS_BY_ARRIVAL: &str = "host_orders_by_arrival";
pub const STRIPS_AFTER_SERIALIZING: &str = "host_strips_after_serializing";

pub mod client;
pub mod delta;
pub mod live;
pub mod masks;
use delta::{Header, State};
use masks::{Masks, Scope};

pub(crate) fn register(r: &mut Registrar) {
    let params = vec![
        param(
            "host",
            ParamType::Json("text (one https URL)"),
            "",
            json!(""),
        ),
        ranged("max_players", "", 64.0, [1.0, f64::from(MAX_PLAYERS)]),
        ranged("step_rate", "Hz", 60.0, [1.0, 240.0]),
        ranged("snapshot_rate", "Hz", 20.0, [1.0, 240.0]),
        param("auth", ParamType::Json("token | none"), "", json!("token")),
        ranged("auth_timeout", "s", 5.0, [0.05, 3600.0]),
        param("join_in_progress", ParamType::Json("bool"), "", json!(true)),
        ranged("delta_window", "snapshots", 16.0, [1.0, 255.0]),
        param(
            "visibility",
            ParamType::Json("{<logic>.<name> → all | owner | team | spatial}"),
            "",
            json!({}),
        ),
        param(
            "interest",
            ParamType::Json("{cell_size: m, radius: m}"),
            "",
            Value::Null,
        ),
    ];
    let server = Entry {
        family: "net",
        name: "server",
        versions: vec![Version {
            major: 1,
            minor: 0,
            params,
        }],
        migrations: vec![],
    };
    r.kind(server, &[], "").described(
        "the headless host of a net@1 match: it lets in players with its token, runs the step loop and serves each its snapshots",
    );
    r.rule("net.server", host_rule);
    r.rule("net.server", players_rule);
    r.rule("net.server", snapshot_rule);
    r.rule("net.server", visibility_rule);
}

fn refusal(id: &str, field: &str, what: String) -> Vec<Raised> {
    vec![Raised {
        actual: None,
        code: "out_of_range",
        severity: "error",
        path: format!("items/{id}/params/{field}"),
        what,
        fix_ops: None,
    }]
}

fn host_rule(_: &Value, id: &str, item: &Value) -> Vec<Raised> {
    match kind::host_of(&item["params"]["host"]) {
        Ok(_) => Vec::new(),
        Err(what) => refusal(id, "host", what.replace("relay", "host")),
    }
}

fn players_rule(_: &Value, id: &str, item: &Value) -> Vec<Raised> {
    let p = &item["params"]["max_players"];
    let ok = p.is_null()
        || p.as_f64()
            .is_some_and(|n| n.fract() == 0.0 && (1.0..=f64::from(MAX_PLAYERS)).contains(&n));
    match ok {
        true => Vec::new(),
        false => refusal(
            id,
            "max_players",
            format!("a server's max_players is a count from 1 to {MAX_PLAYERS}; {p} isn't"),
        ),
    }
}

fn snapshot_rule(_: &Value, id: &str, item: &Value) -> Vec<Raised> {
    let p = &item["params"];
    let step = p["step_rate"].as_f64().unwrap_or(60.0);
    let snap = p["snapshot_rate"].as_f64().unwrap_or(20.0);
    let divides = snap >= 1.0 && snap <= step && (step / snap).fract() == 0.0;
    match divides {
        true => Vec::new(),
        false => refusal(
            id,
            "snapshot_rate",
            format!(
                "a server's snapshot_rate divides its step_rate of {step} Hz; {snap} Hz doesn't"
            ),
        ),
    }
}

fn visibility_rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    let params = &item["params"];
    let writes = |path: &str| {
        let (logic, name) = path.split_once('.')?;
        let l = doc["items"].get(logic).filter(|l| l["kind"] == "logic@1")?;
        let w = &l["params"]["writes"][name];
        Some((
            w["type"].as_str()?.to_string(),
            w["count"].as_u64().unwrap_or(1),
        ))
    };
    for (path, word) in params["visibility"].as_object().into_iter().flatten() {
        let Some(scope) = word.as_str().and_then(Scope::named) else {
            continue;
        };
        let Some((_, count)) = writes(path) else {
            return refusal(
                id,
                "visibility",
                format!("`{path}` names no logic item's array"),
            );
        };
        let logic = path.split_once('.').map_or("", |(l, _)| l);
        let reads: &[(&str, &str)] = match scope {
            Scope::All => &[],
            Scope::Owner => &[("owner", "i32")],
            Scope::Team => &[("team", "i32"), ("player_team", "i32")],
            Scope::Spatial => &[("owner", "i32"), ("pos", "vec3")],
        };
        for (name, ty) in reads {
            let ok = writes(&format!("{logic}.{name}"))
                .is_some_and(|(t, n)| t == *ty && (*name == "player_team" || n == count));
            if !ok {
                return refusal(
                    id,
                    "visibility",
                    format!("`{path}` scoped {word} reads `{logic}.{name}`, {ty} beside it, which the item doesn't write"),
                );
            }
        }
        if scope == Scope::Spatial
            && params["interest"]["radius"]
                .as_f64()
                .is_none_or(|r| r <= 0.0)
        {
            return refusal(
                id,
                "interest",
                format!("`{path}` scoped spatial needs an interest radius above 0 m"),
            );
        }
    }
    Vec::new()
}

pub fn item(form: &Value) -> Option<(&str, &Value)> {
    form.get("items")?
        .as_object()?
        .iter()
        .find(|(_, i)| i.get("kind").and_then(Value::as_str) == Some(KIND))
        .map(|(id, i)| (id.as_str(), i))
}

#[derive(Clone, Debug, PartialEq)]
pub struct Server {
    pub item: String,
    pub host: String,
    pub max_players: u8,
    pub step_rate: i64,
    pub snapshot_rate: i64,
    pub token: bool,
    pub auth_timeout: i64,
    pub join_in_progress: bool,
    pub delta_window: usize,
    pub controls: Value,
    pub visibility: Vec<(String, Scope)>,
    pub radius: f64,
}

impl Server {
    pub fn of(form: &Value) -> Option<Server> {
        let (id, item) = item(form)?;
        let p = &item["params"];
        let whole = |name: &str, default: i64, range: [i64; 2]| {
            p.get(name)
                .and_then(Value::as_f64)
                .map_or(default, |v| v as i64)
                .clamp(range[0], range[1])
        };
        let step_rate = whole("step_rate", 60, [1, 240]);
        let timeout = p.get("auth_timeout").and_then(Value::as_f64).unwrap_or(5.0);
        Some(Server {
            item: id.to_string(),
            host: kind::host_of(&p["host"]).unwrap_or_default(),
            max_players: whole("max_players", 64, [1, i64::from(MAX_PLAYERS)]) as u8,
            step_rate,
            snapshot_rate: whole("snapshot_rate", 20, [1, step_rate]),
            token: p.get("auth").and_then(Value::as_str) != Some("none"),
            auth_timeout: (timeout.max(0.05) * FLICKS as f64).round() as i64,
            join_in_progress: p.get("join_in_progress") != Some(&json!(false)),
            delta_window: whole("delta_window", 16, [1, 255]) as usize,
            controls: form.get("controls").cloned().unwrap_or(json!({})),
            visibility: p["visibility"]
                .as_object()
                .into_iter()
                .flatten()
                .filter_map(|(k, v)| Some((k.clone(), Scope::named(v.as_str()?)?)))
                .collect(),
            radius: p["interest"]["radius"].as_f64().unwrap_or(0.0),
        })
    }

    pub fn step(&self) -> i64 {
        FLICKS / self.step_rate
    }

    pub fn snapshot_every(&self) -> i64 {
        (self.step_rate / self.snapshot_rate).max(1)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Out {
    Snapshot {
        header: Header,
        players: Vec<u8>,
        frame: Rc<[u8]>,
    },
    Refused(Value),
    Closed(Value),
}

enum Conn {
    Waiting { opened: i64 },
    Playing(Box<Seated>),
    Closed,
}

struct Seated {
    player: u8,
    ack: Option<i64>,
    sent: VecDeque<(i64, Rc<State>)>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Record {
    pub track: Vec<Value>,
    pub joins: Vec<(u8, i64)>,
    pub leaves: Vec<(u8, i64)>,
    pub steps: i64,
    pub end_state_hash: u64,
}

impl Record {
    pub fn to_json(&self) -> Value {
        let at = |v: &[(u8, i64)]| -> Vec<Value> {
            v.iter()
                .map(|(p, s)| json!({"player": p, "step": s}))
                .collect()
        };
        json!({"steps": self.steps, "track": self.track, "joins": at(&self.joins),
               "leaves": at(&self.leaves), "end_state_hash": hex(self.end_state_hash)})
    }

    pub fn from_json(v: &Value) -> Option<Record> {
        let at = |k: &str| -> Option<Vec<(u8, i64)>> {
            v.get(k)?
                .as_array()?
                .iter()
                .map(|j| {
                    let p = u8::try_from(j.get("player")?.as_u64()?).ok()?;
                    Some((p, j.get("step")?.as_i64()?))
                })
                .collect()
        };
        Some(Record {
            track: v.get("track")?.as_array()?.clone(),
            joins: at("joins")?,
            leaves: at("leaves")?,
            steps: v.get("steps")?.as_i64().filter(|n| *n >= 0)?,
            end_state_hash: v
                .get("end_state_hash")
                .and_then(Value::as_str)
                .and_then(|h| u64::from_str_radix(h, 16).ok())
                .unwrap_or(0),
        })
    }
}

pub fn hex(h: u64) -> String {
    format!("{h:016x}")
}

pub struct Host<S: Stepper> {
    pub cfg: Server,
    sim: S,
    tokens: Vec<String>,
    runtime: String,
    conns: BTreeMap<u32, Conn>,
    players: BTreeMap<u8, u32>,
    pending: BTreeMap<u8, Vec<(String, Value)>>,
    stamped: BTreeMap<u8, BTreeMap<i64, Vec<(String, Value)>>>,
    applied_input: BTreeMap<u8, i64>,
    arrived: BTreeMap<(u8, i64), u64>,
    arrivals: u64,
    pub next: i64,
    track: Vec<Value>,
    joins: Vec<(u8, i64)>,
    leaves: Vec<(u8, i64)>,
    pub trusts_positions: bool,
    pub broadcasts_full_state: bool,
    pub orders_by_arrival: bool,
    pub strips_after_serializing: bool,
    pub trap: Option<Value>,
}

impl<S: Stepper> Host<S> {
    pub fn new(cfg: Server, sim: S, tokens: Vec<String>, runtime: String) -> Host<S> {
        Host {
            cfg,
            sim,
            tokens,
            runtime,
            conns: BTreeMap::new(),
            players: BTreeMap::new(),
            pending: BTreeMap::new(),
            stamped: BTreeMap::new(),
            applied_input: BTreeMap::new(),
            arrived: BTreeMap::new(),
            arrivals: 0,
            next: 0,
            track: Vec::new(),
            joins: Vec::new(),
            leaves: Vec::new(),
            trusts_positions: false,
            broadcasts_full_state: false,
            orders_by_arrival: false,
            strips_after_serializing: false,
            trap: None,
        }
    }

    pub fn runtime(&self) -> &str {
        &self.runtime
    }

    pub fn player_of(&self, conn: u32) -> Option<u8> {
        match self.conns.get(&conn) {
            Some(Conn::Playing(s)) => Some(s.player),
            _ => None,
        }
    }

    pub fn open(&mut self, conn: u32, now: i64) {
        self.conns.insert(conn, Conn::Waiting { opened: now });
    }

    pub fn tick(&mut self, now: i64) -> Vec<(u32, Out)> {
        let late: Vec<u32> = self
            .conns
            .iter()
            .filter_map(|(c, s)| match s {
                Conn::Waiting { opened } if now - opened >= self.cfg.auth_timeout => Some(*c),
                _ => None,
            })
            .collect();
        late.into_iter()
            .map(|c| (c, self.close(c, json!({"code": AUTH_TIMEOUT}))))
            .collect()
    }

    fn close(&mut self, conn: u32, why: Value) -> Out {
        self.conns.insert(conn, Conn::Closed);
        Out::Closed(why)
    }

    pub fn message(&mut self, conn: u32, now: i64, m: &Value) -> Option<Out> {
        match self.conns.get(&conn)? {
            Conn::Waiting { opened } if now - opened >= self.cfg.auth_timeout => {
                Some(self.close(conn, json!({"code": AUTH_TIMEOUT})))
            }
            Conn::Waiting { .. } if m.get("token").or(m.get("runtime_digest")).is_some() => {
                self.hello(conn, m)
            }
            Conn::Waiting { .. } => Some(Out::Refused(json!({"code": UNAUTHENTICATED}))),
            Conn::Playing(s) => {
                let player = s.player;
                self.acked(conn, m);
                self.input(player, m).map(Out::Refused)
            }
            Conn::Closed => None,
        }
    }

    fn hello(&mut self, conn: u32, m: &Value) -> Option<Out> {
        let token = m.get("token").and_then(Value::as_str);
        if self.cfg.token && !token.is_some_and(|t| self.tokens.iter().any(|k| k == t)) {
            return Some(self.close(conn, json!({"code": AUTH_FAILED})));
        }
        let digest = m.get("runtime_digest").and_then(Value::as_str);
        if digest != Some(self.runtime.as_str()) {
            let why = json!({"code": DIGEST_MISMATCH, "here": self.runtime, "theirs": digest});
            return Some(self.close(conn, why));
        }
        let late = self.next > 0 && !self.cfg.join_in_progress;
        let full = self.players.len() >= usize::from(self.cfg.max_players);
        let seat = u8::try_from(conn)
            .ok()
            .filter(|p| *p > 0 && !self.players.contains_key(p));
        let Some(player) = seat.filter(|_| !full && !late) else {
            let why = json!({"code": SERVER_FULL, "max_players": self.cfg.max_players});
            return Some(self.close(conn, why));
        };
        self.players.insert(player, conn);
        let seated = Seated {
            player,
            ack: None,
            sent: VecDeque::new(),
        };
        self.conns.insert(conn, Conn::Playing(Box::new(seated)));
        self.joins.push((player, self.next));
        None
    }

    fn acked(&mut self, conn: u32, m: &Value) {
        let Some(ack) = m.get("ack").and_then(Value::as_i64) else {
            return;
        };
        if let Some(Conn::Playing(s)) = self.conns.get_mut(&conn) {
            if ack < self.next && s.ack.is_none_or(|a| ack > a) {
                s.ack = Some(ack);
                s.sent.retain(|(k, _)| *k >= ack);
            }
        }
    }

    fn input(&mut self, player: u8, m: &Value) -> Option<Value> {
        let refuse = |code: &str, extra: Value| {
            let mut r = json!({"code": code, "player": player});
            for (k, v) in extra.as_object().into_iter().flatten() {
                r[k] = v.clone();
            }
            Some(r)
        };
        let named = m.get("player_id").and_then(Value::as_u64);
        if named != Some(u64::from(player)) {
            return refuse(SPOOFED_PLAYER, json!({"named": m.get("player_id")}));
        }
        if m.get("type").and_then(Value::as_str) == Some("position") && self.trusts_positions {
            self.teleport(m);
            return None;
        }
        let input = m.get("type").and_then(Value::as_str) == Some("input");
        let field = match only(m, &["type", "player_id", "entries", "inputs", "ack"]) {
            Some(k) => Some(k),
            None if !input => Some("type".to_string()),
            None => None,
        };
        if let Some(field) = field {
            return refuse(CLIENT_STATE, json!({"field": field}));
        }
        let mut stamped = Vec::new();
        for i in m
            .get("inputs")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let step = i.get("step").and_then(Value::as_i64);
            let field = only(i, &["step", "entries"]).or(step.is_none().then(|| "step".into()));
            if let Some(field) = field {
                return refuse(CLIENT_STATE, json!({"field": field}));
            }
            match self.admitted(&i["entries"]) {
                Ok(list) => stamped.push((step.unwrap_or_default(), list)),
                Err((code, why)) => return refuse(&code, why),
            }
        }
        let taken = match self.admitted(&m["entries"]) {
            Ok(list) => list,
            Err((code, why)) => return refuse(&code, why),
        };
        self.pending.entry(player).or_default().extend(taken);
        let done = self.applied_input.get(&player).copied();
        let ahead = self.next + self.cfg.step_rate;
        let held = self.stamped.entry(player).or_default();
        for (step, list) in stamped {
            if done.is_none_or(|d| step > d) && step <= ahead && !held.contains_key(&step) {
                held.insert(step, list);
                self.arrivals += 1;
                self.arrived.insert((player, step), self.arrivals);
            }
        }
        None
    }

    fn admitted(&self, entries: &Value) -> Result<Vec<(String, Value)>, (String, Value)> {
        let mut taken = Vec::new();
        for e in entries.as_array().into_iter().flatten() {
            if let Some(k) = only(e, &["control", "value"]) {
                return Err((CLIENT_STATE.into(), json!({"field": k})));
            }
            let control = e.get("control").and_then(Value::as_str).unwrap_or_default();
            let value = e.get("value").cloned().unwrap_or(Value::Null);
            if control.starts_with(':') {
                return Err((CLIENT_STATE.into(), json!({"field": control})));
            }
            if let Err(why) = kind::admit(&self.cfg.controls, control, &value) {
                let code = why["code"].as_str().unwrap_or("refused").to_string();
                return Err((code, json!({"why": why})));
            }
            taken.push((control.to_string(), value));
        }
        Ok(taken)
    }

    fn teleport(&mut self, m: &Value) {
        let field = format!(
            "{}.{}",
            m["item"].as_str().unwrap_or_default(),
            m["array"].as_str().unwrap_or_default()
        );
        let (item, array) = field.split_once('.').unwrap_or_default();
        let now = self.sim.value(item, array).unwrap_or(0.0);
        let to = m["value"].as_f64().unwrap_or(0.0);
        let defect = Defect {
            step: self.next,
            field: field.clone(),
            at: None,
            change: Change::Add(to - now),
        };
        let _ = self.sim.plant(&defect);
    }

    pub fn leave(&mut self, conn: u32) -> Option<Out> {
        match self.conns.insert(conn, Conn::Closed)? {
            Conn::Playing(seated) => {
                let player = seated.player;
                self.players.remove(&player);
                self.pending.remove(&player);
                self.stamped.remove(&player);
                self.applied_input.remove(&player);
                self.leaves.push((player, self.next));
                None
            }
            Conn::Waiting { .. } => Some(Out::Closed(json!({"code": AUTH_FAILED}))),
            Conn::Closed => None,
        }
    }

    pub fn step(&mut self) -> Vec<(u32, Out)> {
        let k = self.next;
        let len = self.cfg.step();
        let mut pending = std::mem::take(&mut self.pending);
        for (player, held) in &mut self.stamped {
            let due: Vec<i64> = held.range(..=k).map(|(s, _)| *s).collect();
            for s in due {
                let list = held.remove(&s).unwrap_or_default();
                pending.entry(*player).or_default().extend(list);
                self.applied_input.insert(*player, s);
            }
        }
        let lists = Seats::of(&self.joins, &self.leaves);
        let entries = lists.step(k, |p| pending.get(&p).cloned().unwrap_or_default());
        let mut arrivals: Vec<(u64, u8)> = entries
            .iter()
            .filter(|e| self.orders_by_arrival && e.2 != SEAT)
            .map(|e| (self.arrived.get(&(e.0, k)).copied().unwrap_or(0), e.0))
            .collect();
        arrivals.sort_unstable();
        arrivals.dedup();
        let rank = |player: u8| {
            arrivals
                .iter()
                .position(|(_, p)| *p == player)
                .map_or(0, |r| r as i64 + 1)
        };
        self.arrived.retain(|(_, s), _| *s > k);
        for (player, seq, control, value) in entries {
            let at = k * len + if control == SEAT { 0 } else { rank(player) };
            let entry = stamped(at, player, seq, &control, &value);
            let entered = self.sim.enter(&entry);
            if entered.is_ok() && control != SEAT {
                self.track.push(entry);
            }
        }
        if self.trap.is_none() {
            if let Err(t) = self.sim.run(k, (k + 1) * len) {
                self.trap = Some(json!({"step": k, "trap": t}));
            }
        }
        self.next += 1;
        self.snapshots(k)
    }

    fn snapshots(&mut self, k: i64) -> Vec<(u32, Out)> {
        let due = k % self.cfg.snapshot_every() == 0;
        let wants: Vec<u32> = self
            .conns
            .iter()
            .filter_map(|(c, s)| match s {
                Conn::Playing(s) if due || s.sent.is_empty() && s.ack.is_none() => Some(*c),
                _ => None,
            })
            .collect();
        if wants.is_empty() {
            return Vec::new();
        }
        let masks = self.masks();
        let players: Vec<u8> = self.players.keys().copied().collect();
        let whole = !masks.hides_any() || self.broadcasts_full_state;
        let full = Rc::new(State::of_body(&masks.body(None)).unwrap_or_default());
        let mut out = Vec::new();
        for c in wants {
            let Some(Conn::Playing(seat)) = self.conns.get_mut(&c) else {
                continue;
            };
            let state = match whole {
                true => full.clone(),
                false => {
                    let body = masks.body(Some(&masks.eye(seat.player)));
                    Rc::new(State::of_body(&body).unwrap_or_default())
                }
            };
            let serialized = match self.strips_after_serializing {
                true => full.clone(),
                false => state.clone(),
            };
            let base = seat
                .ack
                .and_then(|a| seat.sent.iter().find(|(s, _)| *s == a).cloned());
            let (base_step, payload) = match &base {
                Some((b, then)) => (*b, serialized.delta(then)),
                None => (delta::NONE, serialized.body()),
            };
            let header = Header {
                step: k,
                base_step,
                acked_input_step: self
                    .applied_input
                    .get(&seat.player)
                    .copied()
                    .unwrap_or(delta::NONE),
                delta_bytes: payload.len() as u32,
            };
            seat.sent.push_back((k, state));
            while seat.sent.len() > self.cfg.delta_window {
                seat.sent.pop_front();
            }
            let frame: Rc<[u8]> = delta::frame(header, &players, &payload).into();
            out.push((
                c,
                Out::Snapshot {
                    header,
                    players: players.clone(),
                    frame,
                },
            ));
        }
        out
    }

    pub fn state(&mut self) -> Vec<u8> {
        self.sim.state()
    }

    pub fn arrays(&mut self) -> Vec<crate::copy::Array> {
        self.sim.arrays()
    }

    pub fn held(&self, conn: u32) -> usize {
        match self.conns.get(&conn) {
            Some(Conn::Playing(s)) => s.sent.len(),
            _ => 0,
        }
    }

    pub fn masks(&mut self) -> Masks {
        Masks::new(&self.cfg, self.sim.arrays())
    }

    pub fn hash(&mut self) -> u64 {
        self.sim.hash()
    }

    pub fn record(&mut self) -> Record {
        Record {
            track: self.track.clone(),
            joins: self.joins.clone(),
            leaves: self.leaves.clone(),
            steps: self.next,
            end_state_hash: self.sim.hash(),
        }
    }
}

fn only(v: &Value, keys: &[&str]) -> Option<String> {
    v.as_object()
        .and_then(|o| o.keys().find(|k| !keys.contains(&k.as_str())).cloned())
}

struct Seats {
    joins: BTreeMap<i64, Vec<u8>>,
    leaves: BTreeMap<i64, Vec<u8>>,
}

impl Seats {
    fn of(joins: &[(u8, i64)], leaves: &[(u8, i64)]) -> Seats {
        let by_step = |v: &[(u8, i64)]| {
            let mut m: BTreeMap<i64, Vec<u8>> = BTreeMap::new();
            for (p, k) in v {
                m.entry(*k).or_default().push(*p);
            }
            m
        };
        Seats {
            joins: by_step(joins),
            leaves: by_step(leaves),
        }
    }

    fn step(
        &self,
        k: i64,
        inputs: impl Fn(u8) -> Vec<(String, Value)>,
    ) -> Vec<(u8, usize, String, Value)> {
        let joined = self.joins.get(&k).map_or(&[][..], Vec::as_slice);
        let left = self.leaves.get(&k).map_or(&[][..], Vec::as_slice);
        let seated = |p: u8| {
            let joins = self
                .joins
                .iter()
                .filter(|(s, ps)| **s <= k && ps.contains(&p))
                .count();
            let leaves = self
                .leaves
                .iter()
                .filter(|(s, ps)| **s <= k && ps.contains(&p))
                .count();
            joins > leaves
        };
        let mut players: Vec<u8> = joined.iter().chain(left).copied().collect();
        players.extend(
            self.joins
                .values()
                .flatten()
                .copied()
                .filter(|p| seated(*p)),
        );
        players.sort_unstable();
        players.dedup();
        let mut out = Vec::new();
        for p in players {
            let mut list = Vec::new();
            if joined.contains(&p) {
                list.push((SEAT.to_string(), json!(Seat::Joined.name())));
            }
            if seated(p) {
                list.extend(inputs(p));
            }
            if left.contains(&p) {
                list.push((SEAT.to_string(), json!(Seat::Left.name())));
            }
            out.extend(
                list.into_iter()
                    .enumerate()
                    .map(|(seq, (c, v))| (p, seq, c, v)),
            );
        }
        out
    }
}

fn stamped(t: i64, player: u8, seq: usize, control: &str, value: &Value) -> Value {
    if control == SEAT {
        return json!({"t": t, "seq": seq, "seat": {"player": player, "state": value},
                      "writer": "net", "player": player});
    }
    json!({"t": t, "seq": seq, "control": control, "value": value, "writer": "peer", "player": player})
}

pub fn replay<S: Stepper>(sim: &mut S, record: &Record, step_len: i64) -> Result<u64, Value> {
    replay_each(sim, record, step_len, |_, _| {})
}

pub fn replay_each<S: Stepper>(
    sim: &mut S,
    record: &Record,
    step_len: i64,
    mut each: impl FnMut(i64, &mut S),
) -> Result<u64, Value> {
    let mut inputs: BTreeMap<(i64, u8), Vec<(String, Value)>> = BTreeMap::new();
    for e in &record.track {
        let (Some(t), Some(p), Some(c)) = (
            e["t"].as_i64(),
            e["player"].as_u64().and_then(|p| u8::try_from(p).ok()),
            e["control"].as_str(),
        ) else {
            return Err(
                json!({"code": "bad_input", "entry": e, "what": "a track entry is {t, player, control, value}"}),
            );
        };
        let list = inputs.entry((t.div_euclid(step_len), p)).or_default();
        list.push((c.to_string(), e["value"].clone()));
    }
    let seats = Seats::of(&record.joins, &record.leaves);
    for k in 0..record.steps {
        let entries = seats.step(k, |p| inputs.get(&(k, p)).cloned().unwrap_or_default());
        for (player, seq, control, value) in entries {
            let entry = stamped(k * step_len, player, seq, &control, &value);
            let _ = sim.enter(&entry);
        }
        sim.run(k, (k + 1) * step_len)
            .map_err(|trap| json!({"step": k, "trap": trap}))?;
        each(k, sim);
    }
    Ok(sim.hash())
}

#[cfg(test)]
mod tests;
