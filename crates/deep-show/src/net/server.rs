use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;
use std::time::Instant;

use deep_canvas::base64;
use deep_canvas::canon::sha256_hex;
use deep_net::server::client::Client;
use deep_net::server::delta::Taken;
use deep_net::server::{self, live, masks, Host, Out, Record, Server};
use deep_net::{Array, Stepper, FLICKS};
use deep_play::net::Logic;
use serde_json::{json, Map, Value};

use super::link::Link;
use crate::hub::Hub;

pub struct ServeCall {
    doc: String,
    steps: i64,
    tokens: Vec<String>,
    peers: Vec<PeerAsk>,
    packets: Vec<(u32, i64, Value)>,
    visible_at: BTreeSet<i64>,
    check: bool,
    watch: Option<String>,
}

pub struct ServerReplayCall {
    doc: String,
    record: Value,
}

struct PeerAsk {
    peer: u32,
    token: Option<String>,
    auth_at: Option<f64>,
    join_step: i64,
    leave_step: Option<i64>,
    plays: Vec<(i64, String, Value)>,
    link: Value,
}

pub fn parse_serve(c: &Map<String, Value>) -> Option<ServeCall> {
    let peers = c
        .get("peers")?
        .as_array()?
        .iter()
        .map(peer_of)
        .collect::<Option<Vec<_>>>()?;
    let packets = match c.get("packets") {
        None => Vec::new(),
        Some(p) => p
            .as_array()?
            .iter()
            .map(|p| {
                let peer = u32::try_from(p.get("peer")?.as_u64()?).ok()?;
                Some((peer, p.get("step")?.as_i64()?, p.get("packet")?.clone()))
            })
            .collect::<Option<Vec<_>>>()?,
    };
    let visible_at = match c.get("visible_at") {
        None => BTreeSet::new(),
        Some(v) => v
            .as_array()?
            .iter()
            .map(Value::as_i64)
            .collect::<Option<_>>()?,
    };
    let tokens = match c.get("tokens") {
        None => Vec::new(),
        Some(t) => t
            .as_array()?
            .iter()
            .map(|t| t.as_str().map(str::to_string))
            .collect::<Option<_>>()?,
    };
    let check = match c.get("check") {
        None | Some(Value::Null) => false,
        Some(k) => match k.as_str()? {
            server::VISIBILITY_LEAK => true,
            _ => return None,
        },
    };
    let watch = match c.get("watch") {
        None | Some(Value::Null) => None,
        Some(w) => Some(w.as_str().filter(|w| w.contains('.'))?.to_string()),
    };
    Some(ServeCall {
        check,
        watch,
        doc: c.get("doc")?.as_str()?.to_string(),
        steps: c
            .get("steps")?
            .as_i64()
            .filter(|n| (1..=100_000).contains(n))?,
        tokens,
        peers,
        packets,
        visible_at,
    })
}

pub fn parse_replay(c: &Map<String, Value>) -> Option<ServerReplayCall> {
    Some(ServerReplayCall {
        doc: c.get("doc")?.as_str()?.to_string(),
        record: c.get("record")?.clone(),
    })
}

fn peer_of(p: &Value) -> Option<PeerAsk> {
    let token = match p.get("token") {
        None | Some(Value::Null) => None,
        Some(t) => Some(t.as_str()?.to_string()),
    };
    let plays = match p.get("plays") {
        None => Vec::new(),
        Some(l) => l
            .as_array()?
            .iter()
            .map(|e| {
                let control = e.get("control")?.as_str()?.to_string();
                Some((e.get("step")?.as_i64()?, control, e.get("value")?.clone()))
            })
            .collect::<Option<_>>()?,
    };
    Link::of(p)?;
    Some(PeerAsk {
        link: p.clone(),
        peer: u32::try_from(p.get("peer")?.as_u64()?).ok()?,
        token,
        auth_at: match p.get("auth_at") {
            None | Some(Value::Null) => None,
            Some(a) => Some(a.as_f64().filter(|a| *a >= 0.0)?),
        },
        join_step: p.get("join_step").map_or(Some(0), Value::as_i64)?,
        leave_step: match p.get("leave_step") {
            None | Some(Value::Null) => None,
            Some(s) => Some(s.as_i64()?),
        },
        plays,
    })
}

#[derive(Default)]
struct View {
    player: Option<u8>,
    code: Option<Value>,
    closed_at: Option<i64>,
    received: Vec<Value>,
    baseline: Option<Value>,
    known: BTreeSet<u8>,
    spawns: Vec<Value>,
    held: Option<(i64, Rc<[u8]>)>,
    visible: Vec<Value>,
    wire: Vec<Value>,
    link: Link,
    client: Option<Client<Logic>>,
    up: Vec<Value>,
    rows: Vec<Value>,
    fault: Option<Value>,
}

impl View {
    fn take(&mut self, k: i64, out: Out, lost: bool) -> Option<Value> {
        match out {
            Out::Snapshot {
                header,
                players,
                frame,
                ..
            } => {
                let step = header.step;
                let kind = if header.baseline() {
                    "baseline"
                } else {
                    "snapshot"
                };
                let none = |v: i64| (v != server::delta::NONE).then_some(v);
                self.received.push(json!({"type": kind, "step": step}));
                self.wire.push(
                    json!({"step": step, "bytes": base64::encode(&frame), "lost": lost,
                    "header": {"step": step, "base_step": none(header.base_step),
                               "acked_input_step": none(header.acked_input_step),
                               "delta_bytes": header.delta_bytes}}),
                );
                let now: BTreeSet<u8> = players.into_iter().collect();
                for p in now.difference(&self.known) {
                    if Some(*p) != self.player {
                        self.spawns.push(json!({"player": p, "step": step}));
                    }
                }
                self.known = now;
                self.held = Some((step, frame));
                None
            }
            Out::Refused(why) => {
                if self.player.is_some() {
                    self.received.push(json!({"type": "refused", "step": k}));
                }
                Some(why)
            }
            Out::Closed(why) => {
                self.code = why.get("code").cloned();
                self.closed_at = Some(k);
                None
            }
        }
    }

    fn arrive(&mut self, frame: &[u8]) {
        let Some(client) = self.client.as_mut() else {
            return;
        };
        match client.receive(frame) {
            Ok(Taken::Applied { baseline: true }) if self.baseline.is_none() => {
                let step = client.decoder.applied;
                let hash = self.shown();
                self.baseline = Some(json!({"step": step, "visible_hash": hash}));
            }
            Ok(_) => {}
            Err(e) => self.fail(e),
        }
    }

    fn fail(&mut self, e: Value) {
        self.fault.get_or_insert(e);
        self.client = None;
    }

    fn shown(&self) -> Option<String> {
        let state = self.client.as_ref()?.decoder.state()?;
        Some(visible(&state.body()))
    }

    fn predict(
        &mut self,
        ask: &PeerAsk,
        upto: i64,
        steps: i64,
        watch: Option<&str>,
        server_held: usize,
    ) {
        let Some(client) = self.client.as_mut() else {
            return;
        };
        let mut faults = None;
        while client.next <= upto {
            let at = client.next;
            let entries = ask
                .plays
                .iter()
                .filter(|(s, _, _)| *s == at)
                .map(|(_, c, v)| (c.clone(), v.clone()))
                .collect();
            if let Err(e) = client.predict(entries) {
                faults = Some(e);
                break;
            }
            if at >= steps {
                continue;
            }
            let player = client.player;
            let pos = watch.and_then(|w| owned(&client.sim().arrays(), w, player));
            let snapshot = client.decoder.applied.map(|s| {
                let hash = client.decoder.state().map(|st| visible(&st.body()));
                json!({"step": s, "hash": hash})
            });
            self.rows
                .push(json!({"step": at, "pos": pos, "snapshot": snapshot,
                "unacked": client.unacked(), "held": client.decoder.held(),
                "server_held": server_held}));
        }
        if let Some(e) = faults {
            self.fail(e);
        }
    }
}

pub(super) fn owned(arrays: &[Array], watch: &str, player: u8) -> Option<Vec<f64>> {
    let (item, _) = watch.split_once('.')?;
    let owner = arrays.iter().find(|a| a.path == format!("{item}.owner"))?;
    let i = owner
        .values
        .iter()
        .position(|v| *v as i64 == i64::from(player))?;
    let a = arrays.iter().find(|a| a.path == watch)?;
    a.values
        .get(a.width * i..a.width * (i + 1))
        .map(<[f64]>::to_vec)
}

fn visible(state: &[u8]) -> String {
    sha256_hex(state)
}

impl Hub<'_> {
    pub(super) fn server_setup(&mut self, doc: &str) -> Result<(Server, Logic, String), Value> {
        let rev = self.presented_doc(doc);
        let Some(cfg) = rev.as_ref().and_then(Server::of) else {
            return Err(
                json!({"code": "no_server", "what": format!("the document has no {} item", server::KIND)}),
            );
        };
        let (card, piece, track, doc) = self.played_piece(doc)?;
        let sim = Logic::new(piece, &track, false).and_then(|mut l| l.worlds(&doc).map(|()| l))?;
        Ok((cfg, sim, card.runtime))
    }

    pub(crate) fn serve(&mut self, c: &ServeCall) -> Value {
        let (cfg, sim, runtime) = match self.server_setup(&c.doc) {
            Ok(s) => s,
            Err(e) => return e,
        };
        let template = match sim.again() {
            Ok(t) => t,
            Err(e) => return e,
        };
        let len = cfg.step();
        let window = cfg.delta_window;
        let mut host = Host::new(cfg, sim, c.tokens.clone(), runtime.clone());
        let planted = self.scenario.module_planted.as_deref();
        host.trusts_positions = planted == Some(server::TRUSTS_CLIENT_POSITIONS);
        host.broadcasts_full_state = planted == Some(server::BROADCASTS_FULL_STATE);
        let replays_acked = planted == Some(server::REPLAYS_ACKED_INPUTS);
        let mut views: BTreeMap<u32, View> = c
            .peers
            .iter()
            .map(|p| {
                let link = Link::of(&p.link).unwrap_or_default();
                (
                    p.peer,
                    View {
                        link,
                        ..View::default()
                    },
                )
            })
            .collect();
        let mut packets: BTreeMap<i64, Vec<(u32, Value)>> = BTreeMap::new();
        for (peer, step, packet) in &c.packets {
            packets
                .entry(*step)
                .or_default()
                .push((*peer, packet.clone()));
        }
        let mut server_pos: BTreeMap<(u8, i64), Vec<f64>> = BTreeMap::new();
        let (mut rejected, mut hashes, mut shown, mut ticks, mut leaks) =
            (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
        for k in 0..c.steps {
            let now = k * len;
            let end = now + len;
            let began = Instant::now();
            let mut outs: Vec<(u32, Out, Option<Value>)> = Vec::new();
            for (conn, out) in host.tick(now) {
                outs.push((conn, out, None));
            }
            for p in &c.peers {
                if p.join_step == k {
                    host.open(p.peer, now);
                }
                if p.leave_step == Some(k) {
                    if let Some(out) = host.leave(p.peer) {
                        outs.push((p.peer, out, None));
                    }
                }
                let hello_at = p
                    .auth_at
                    .map(|a| p.join_step * len + (a * FLICKS as f64).round() as i64);
                let due = hello_at.filter(|t| *t <= now && *t > now - len);
                if let (Some(_), Some(token)) = (due, &p.token) {
                    let hello = json!({"token": token, "runtime_digest": runtime});
                    if let Some(out) = host.message(p.peer, now, &hello) {
                        outs.push((p.peer, out, None));
                    }
                }
            }
            let clients = Instant::now();
            for p in &c.peers {
                let (Some(player), Some(view)) = (host.player_of(p.peer), views.get_mut(&p.peer))
                else {
                    continue;
                };
                if view.client.is_none() && view.fault.is_none() {
                    match template.again() {
                        Ok(sim) => {
                            let mut client = Client::new(player, sim, len, window, k);
                            client.replays_acked = replays_acked;
                            view.client = Some(client);
                        }
                        Err(e) => view.fail(e),
                    }
                }
                let lead = view.link.lead(len);
                let upto = k + lead;
                let countdown = k == 0;
                for stop in (if countdown { 0 } else { upto })..=upto {
                    view.predict(p, stop, c.steps, c.watch.as_deref(), host.held(p.peer));
                    let Some(client) = view.client.as_ref() else {
                        break;
                    };
                    let m = client.message();
                    let step = client.next - 1;
                    let sent = if countdown { (stop - lead) * len } else { now };
                    let lost = view.link.send_up(sent, m);
                    view.up.push(json!({"step": step, "lost": lost}));
                }
            }
            let clients = clients.elapsed();
            for (peer, view) in &mut views {
                for m in view.link.arrived_up(end) {
                    if let Some(out) = host.message(*peer, now, &m) {
                        outs.push((*peer, out, Some(m)));
                    }
                }
            }
            for (peer, packet) in packets.get(&k).into_iter().flatten() {
                if let Some(out) = host.message(*peer, now, packet) {
                    outs.push((*peer, out, Some(packet.clone())));
                }
            }
            let stepped = host.step();
            ticks.push((began.elapsed() - clients).as_secs_f64() * 1000.0);
            hashes.push(json!({"step": k, "hash": server::hex(host.hash())}));
            for (conn, out, sent) in outs
                .into_iter()
                .chain(stepped.into_iter().map(|(c, o)| (c, o, None)))
            {
                let Some(view) = views.get_mut(&conn) else {
                    continue;
                };
                view.player = host.player_of(conn).or(view.player);
                let lost = match &out {
                    Out::Snapshot { header, frame, .. } => {
                        view.link.send_down(end, header.step, frame.clone())
                    }
                    _ => false,
                };
                if let Some(why) = view.take(k, out, lost) {
                    let kind = sent
                        .as_ref()
                        .and_then(|m| m.get("type"))
                        .cloned()
                        .unwrap_or(json!("input"));
                    rejected.push(json!({"peer": conn, "step": k, "type": kind, "code": why["code"], "why": why}));
                }
            }
            if let Some(w) = c.watch.as_deref() {
                let arrays = host.arrays();
                for view in views.values() {
                    if let Some(at) = view.player.and_then(|p| owned(&arrays, w, p)) {
                        server_pos.insert((view.player.unwrap_or_default(), k), at);
                    }
                }
            }
            for view in views.values_mut() {
                for frame in view.link.arrived_down(end) {
                    view.arrive(&frame);
                }
            }
            if c.check {
                let masks = host.masks();
                for view in views.values_mut() {
                    if let (Some(player), Some((step, frame))) = (view.player, &view.held) {
                        if *step == k {
                            leaks.extend(masks::leaks(&masks.eye(player), frame));
                        }
                    }
                }
            }
            if c.visible_at.contains(&k) {
                shown.push(json!({"step": k, "hash": visible(&host.masks().body(None))}));
                for view in views.values_mut() {
                    if let Some(hash) = view.shown() {
                        view.visible.push(json!({"step": k, "hash": hash}));
                    }
                }
            }
        }
        let peers: Vec<Value> = views
            .into_iter()
            .map(|(peer, mut v)| {
                for row in &mut v.rows {
                    let at = (
                        v.player.unwrap_or_default(),
                        row["step"].as_i64().unwrap_or(-1),
                    );
                    row["server_pos"] = json!(server_pos.get(&at));
                }
                json!({"peer": peer, "player": v.player, "code": v.code, "closed_at": v.closed_at,
                       "received": v.received, "baseline": v.baseline, "spawns": v.spawns,
                       "visible": v.visible, "wire": v.wire, "up": v.up, "client": v.rows,
                       "fault": v.fault})
            })
            .collect();
        let record = host.record();
        let mut reply = json!({"peers": peers, "rejected": rejected, "hashes": hashes, "visible": shown,
               "record": record.to_json(), "end_state_hash": server::hex(record.end_state_hash),
               "tick_ms": ticks, "trap": host.trap});
        if c.check {
            let verdict = if leaks.is_empty() { "PASS" } else { "FAIL" };
            reply["check"] =
                json!({"kind": server::VISIBILITY_LEAK, "verdict": verdict, "failures": leaks});
        }
        reply
    }

    pub(crate) fn server_replay(&mut self, c: &ServerReplayCall) -> Value {
        let (cfg, mut sim, _) = match self.server_setup(&c.doc) {
            Ok(s) => s,
            Err(e) => return e,
        };
        let Some(record) = Record::from_json(&c.record) else {
            return json!({"code": "bad_input", "path": "record",
                          "what": "a record is {steps, track, joins, leaves, end_state_hash}"});
        };
        let mut shown = Vec::new();
        let each = |k: i64, sim: &mut Logic| {
            shown.push(json!({"step": k, "hash": live::visible(&cfg, sim)}));
        };
        match server::replay_each(&mut sim, &record, cfg.step(), each) {
            Ok(h) => json!({"end_state_hash": server::hex(h), "visible": shown}),
            Err(e) => e,
        }
    }
}
