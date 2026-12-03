use std::collections::BTreeMap;
use std::rc::Rc;

use deep_canvas::kinds::{Entry, ParamType, Version};
use deep_canvas::registry::fields::Closure;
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

pub mod masks;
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
    r.kind(server, &[], "").closes(
        "auth",
        Closure::closed(
            "record",
            "a host checks a client some other way than a token it holds",
            "auth: none, with the host behind its own gate",
        ),
    )
    .closes(
        "visibility",
        Closure::closed(
            "record",
            "a piece names who may see an element some other way than its owner, team or position",
            "all, with the element's bytes left out of the piece's logic arrays",
        ),
    );
    r.rule("net.server", host_rule);
    r.rule("net.server", players_rule);
    r.rule("net.server", snapshot_rule);
    r.rule("net.server", visibility_rule);
}

fn refusal(id: &str, field: &str, what: String) -> Vec<Raised> {
    vec![Raised {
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
        step: i64,
        baseline: bool,
        players: Vec<u8>,
        frame: Rc<[u8]>,
    },
    Refused(Value),
    Closed(Value),
}

enum Conn {
    Waiting { opened: i64 },
    Playing { player: u8, snapped: bool },
    Closed,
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
    pub next: i64,
    track: Vec<Value>,
    joins: Vec<(u8, i64)>,
    leaves: Vec<(u8, i64)>,
    pub trusts_positions: bool,
    pub broadcasts_full_state: bool,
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
            next: 0,
            track: Vec::new(),
            joins: Vec::new(),
            leaves: Vec::new(),
            trusts_positions: false,
            broadcasts_full_state: false,
            trap: None,
        }
    }

    pub fn runtime(&self) -> &str {
        &self.runtime
    }

    pub fn player_of(&self, conn: u32) -> Option<u8> {
        match self.conns.get(&conn) {
            Some(Conn::Playing { player, .. }) => Some(*player),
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
            Conn::Playing { player, .. } => {
                let player = *player;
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
        let state = Conn::Playing {
            player,
            snapped: false,
        };
        self.conns.insert(conn, state);
        self.joins.push((player, self.next));
        None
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
        let only = |v: &Value, keys: &[&str]| {
            v.as_object()
                .and_then(|o| o.keys().find(|k| !keys.contains(&k.as_str())).cloned())
        };
        let input = m.get("type").and_then(Value::as_str) == Some("input");
        let field = match only(m, &["type", "player_id", "entries"]) {
            Some(k) => Some(k),
            None if !input => Some("type".to_string()),
            None => None,
        };
        if let Some(field) = field {
            return refuse(CLIENT_STATE, json!({"field": field}));
        }
        let entries = m
            .get("entries")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let mut taken = Vec::new();
        for e in &entries {
            if let Some(k) = only(e, &["control", "value"]) {
                return refuse(CLIENT_STATE, json!({"field": k}));
            }
            let control = e.get("control").and_then(Value::as_str).unwrap_or_default();
            let value = e.get("value").cloned().unwrap_or(Value::Null);
            if control.starts_with(':') {
                return refuse(CLIENT_STATE, json!({"field": control}));
            }
            if let Err(why) = kind::admit(&self.cfg.controls, control, &value) {
                return refuse(
                    why["code"].as_str().unwrap_or("refused"),
                    json!({"why": why}),
                );
            }
            taken.push((control.to_string(), value));
        }
        self.pending.entry(player).or_default().extend(taken);
        None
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
            Conn::Playing { player, .. } => {
                self.players.remove(&player);
                self.pending.remove(&player);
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
        let pending = std::mem::take(&mut self.pending);
        let lists = Seats::of(&self.joins, &self.leaves);
        let entries = lists.step(k, |p| pending.get(&p).cloned().unwrap_or_default());
        for (player, seq, control, value) in entries {
            let entry = stamped(k * len, player, seq, &control, &value);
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
        let wants: Vec<(u32, bool)> = self
            .conns
            .iter()
            .filter_map(|(c, s)| match s {
                Conn::Playing { snapped, .. } if due || !snapped => Some((*c, !snapped)),
                _ => None,
            })
            .collect();
        if wants.is_empty() {
            return Vec::new();
        }
        let masks = self.masks();
        let players: Vec<u8> = self.players.keys().copied().collect();
        let whole = !masks.hides_any() || self.broadcasts_full_state;
        let full: Rc<[u8]> = masks::frame(k, &players, &masks.body(None)).into();
        let mut out = Vec::new();
        for (c, baseline) in wants {
            let player = match self.conns.get_mut(&c) {
                Some(Conn::Playing { snapped, player }) => {
                    *snapped = true;
                    *player
                }
                _ => continue,
            };
            let frame = match whole {
                true => full.clone(),
                false => masks::frame(k, &players, &masks.body(Some(&masks.eye(player)))).into(),
            };
            let snapshot = Out::Snapshot {
                step: k,
                baseline,
                players: players.clone(),
                frame,
            };
            out.push((c, snapshot));
        }
        out
    }

    pub fn state(&mut self) -> Vec<u8> {
        self.sim.state()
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
    }
    Ok(sim.hash())
}

#[cfg(test)]
mod tests;
