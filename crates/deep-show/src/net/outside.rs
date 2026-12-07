use std::collections::BTreeMap;

use deep_net::play::Play;
use deep_net::{kind, Config, FLICKS};
use serde_json::{json, Map, Value};

use crate::hub::Hub;
use crate::input::device::readers;
use crate::ports::{decls, list_item};

pub(crate) const SENDS_PREDICTED: &str = "net_port_sends_predicted";
pub(crate) const COPY1_FETCHES: &str = "net_copy1_fetches_too";
pub(crate) const READINGS_EVERY_COPY: &str = "net_port_readings_every_copy";
pub(crate) const PLANTED: [&str; 3] = [SENDS_PREDICTED, COPY1_FETCHES, READINGS_EVERY_COPY];

#[derive(Default)]
pub struct Ask {
    connect: Vec<String>,
    feeds: BTreeMap<String, Vec<(i64, Value)>>,
    bridge: Vec<Bridge>,
}

struct Bridge {
    player: u8,
    at: i64,
    plugin: String,
    payload: Value,
}

pub fn parse(c: &Map<String, Value>) -> Option<Ask> {
    let player = |v: &Value| v.as_u64().filter(|p| (1..=8).contains(p)).map(|p| p as u8);
    let step = |v: Option<&Value>| v?.as_i64().filter(|s| *s >= 0);
    Some(Ask {
        connect: match c.get("connect") {
            None => Vec::new(),
            Some(v) => (v.as_array()?.iter())
                .map(|n| n.as_str().map(str::to_string))
                .collect::<Option<_>>()?,
        },
        feeds: match c.get("feeds") {
            None => BTreeMap::new(),
            Some(f) => (f.as_object()?.iter())
                .map(|(source, list)| {
                    let values = (list.as_array()?.iter())
                        .map(|v| Some((step(v.get("step"))?, v.get("value")?.clone())))
                        .collect::<Option<Vec<_>>>()?;
                    Some((source.clone(), values))
                })
                .collect::<Option<_>>()?,
        },
        bridge: match c.get("bridge") {
            None => Vec::new(),
            Some(b) => (b.as_array()?.iter())
                .map(|b| {
                    Some(Bridge {
                        player: player(b.get("player")?)?,
                        at: step(b.get("at"))?,
                        plugin: b.get("plugin")?.as_str()?.to_string(),
                        payload: b.get("payload")?.clone(),
                    })
                })
                .collect::<Option<_>>()?,
        },
    })
}

pub struct Port {
    name: String,
    controls: Vec<String>,
    items: Vec<String>,
}

#[derive(Default)]
pub struct Outside {
    pub plays: BTreeMap<u8, Vec<Play>>,
    pub calls: Option<Vec<Value>>,
    ports: Vec<Port>,
    taken: BTreeMap<(u8, String), Vec<Value>>,
}

impl Outside {
    pub fn outs(&self, len: i64, early: bool) -> Vec<PortOut> {
        (self.ports.iter())
            .map(|p| PortOut {
                name: p.name.clone(),
                controls: p.controls.clone(),
                items: p.items.clone(),
                len,
                early,
                entries: BTreeMap::new(),
                next: 0,
                received: Vec::new(),
            })
            .collect()
    }

    pub fn report(&self, me: u8, outs: &[PortOut]) -> Option<Value> {
        if self.ports.is_empty() {
            return None;
        }
        let ports: Map<String, Value> = (self.ports.iter())
            .map(|p| {
                let received = outs.iter().find(|o| o.name == p.name).map(|o| &o.received);
                let taken = self.taken.get(&(me, p.name.clone()));
                (
                    p.name.clone(),
                    json!({"state": "open", "received": received.cloned().unwrap_or_default(),
                           "in": taken.cloned().unwrap_or_default()}),
                )
            })
            .collect();
        Some(Value::Object(ports))
    }
}

pub struct PortOut {
    name: String,
    controls: Vec<String>,
    items: Vec<String>,
    len: i64,
    early: bool,
    entries: BTreeMap<i64, Vec<Value>>,
    next: i64,
    received: Vec<Value>,
}

impl PortOut {
    pub fn entered(&mut self, entry: &Value) {
        let (Some(control), Some(t)) = (entry["control"].as_str(), entry["t"].as_i64()) else {
            return;
        };
        if self.controls.iter().any(|c| c == control) {
            let mut e = entry.clone();
            if let Some(o) = e.as_object_mut() {
                o.remove("writer");
            }
            self.entries.entry(t).or_default().push(e);
        }
    }

    pub fn back(&mut self, t: i64) {
        self.entries.split_off(&t);
    }

    pub fn owes(&self, upto: i64) -> bool {
        !self.early && self.next < upto
    }

    pub fn early(&self) -> bool {
        self.early
    }

    pub fn ran(&mut self, step: i64, rows: &[Value]) {
        if self.early && step >= self.next {
            self.send(step, rows);
            self.next = step + 1;
        }
    }

    pub fn confirmed(&mut self, upto: i64, rows: &[Value]) {
        while self.owes(upto) {
            self.send(self.next, rows);
            self.next += 1;
        }
        self.entries = self.entries.split_off(&(upto * self.len));
    }

    fn send(&mut self, k: i64, rows: &[Value]) {
        let t = k * self.len;
        let entries = self.entries.get(&t).cloned().unwrap_or_default();
        let rows: Vec<Value> = (rows.iter())
            .filter(|r| r["step"].as_i64() == Some(k))
            .filter(|r| {
                r["item"]
                    .as_str()
                    .is_some_and(|i| self.items.iter().any(|x| x == i))
            })
            .cloned()
            .collect();
        if entries.is_empty() && rows.is_empty() {
            return;
        }
        let mut message = json!({"port": self.name, "step": k, "t": t});
        if !entries.is_empty() {
            message["entries"] = json!(entries);
        }
        if !rows.is_empty() {
            message["rows"] = json!(rows);
        }
        self.received.push(json!({"at": t, "message": message}));
    }
}

fn reading(cfg: &Config, source: &str, step: i64, value: &Value) -> Play {
    Play {
        step: step + 1,
        control: kind::READING.to_string(),
        value: json!({"reading": format!("reading:{source}"), "value": value,
                      "as_of": step * cfg.step() * 1_000_000 / FLICKS}),
        to: None,
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

impl Hub<'_> {
    pub(crate) fn outside(&self, doc: &str, cfg: &Config, ask: &Ask) -> Result<Outside, Value> {
        let planted = self.scenario.module_planted.as_deref();
        let rev = self.presented_doc(doc).unwrap_or_default();
        let mut declared = decls(&rev);
        let mut out = Outside::default();
        let mut fed_by = BTreeMap::new();
        for name in &ask.connect {
            let Some(decl) = declared.remove(name) else {
                return Err(json!({"code": "unknown_port", "port": name}));
            };
            for source in &self.plugin_port(name, &decl)?.sources {
                let source = source.strip_prefix("reading:").unwrap_or(source);
                fed_by.insert(source.to_string(), name.clone());
            }
            out.ports.push(Port {
                name: name.clone(),
                controls: (decl.out.iter())
                    .filter(|o| list_item(o).is_none())
                    .cloned()
                    .collect(),
                items: decl
                    .out
                    .iter()
                    .filter_map(|o| list_item(o))
                    .map(str::to_string)
                    .collect(),
            });
        }
        let sources = rev.get("sources").and_then(Value::as_object);
        let from = cfg.readings_from;
        let mut calls = Vec::new();
        for (source, values) in &ask.feeds {
            let port = fed_by.get(source);
            if port.is_none() && !sources.is_some_and(|s| s.contains_key(source)) {
                return Err(json!({"code": "bad_input", "path": format!("feeds/{source}")}));
            }
            for (step, value) in values {
                for p in 1..=cfg.players {
                    let mine = Some(p) == from;
                    match port {
                        Some(name) if mine || planted == Some(READINGS_EVERY_COPY) => {
                            (out.taken.entry((p, name.clone())).or_default())
                                .push(json!({"step": step, "reading": source, "value": value}));
                            (out.plays.entry(p).or_default())
                                .push(reading(cfg, source, *step, value));
                        }
                        None if mine || (p == 1 && planted == Some(COPY1_FETCHES)) => {
                            let why = (!mine).then(|| {
                                let named = from.map_or("no player".into(), |n| format!("player {n}"));
                                format!("the hub answers {source} for {named}'s copy alone, and copy {p} called it")
                            });
                            calls.push(json!({"player": p, "source": source, "step": step,
                                              "outcome": if mine { "answered" } else { "refused" }, "why": why}));
                            if mine {
                                (out.plays.entry(p).or_default())
                                    .push(reading(cfg, source, *step, value));
                            }
                        }
                        _ => {}
                    }
                }
            }
        }
        if !ask.feeds.is_empty() {
            calls.sort_by_key(|c| c["step"].as_i64());
            out.calls = Some(calls);
        }
        let form = self.forms.get(doc).cloned().unwrap_or_default();
        for b in &ask.bridge {
            let (class, _, bytes, value) = self.bridged(&b.plugin, &b.payload)?;
            for (id, _) in readers(&form, &class, Some(&b.plugin))
                .into_iter()
                .filter(|(_, viewer)| !viewer)
            {
                out.plays.entry(b.player).or_default().push(Play {
                    step: b.at + 1,
                    control: kind::BRIDGE.to_string(),
                    value: json!({"control": id, "value": value, "bytes": hex(&bytes),
                                  "plugin": b.plugin, "class": class}),
                    to: None,
                });
            }
        }
        Ok(out)
    }
}
