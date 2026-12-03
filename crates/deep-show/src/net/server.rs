use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;
use std::time::Instant;

use deep_canvas::base64;
use deep_canvas::canon::sha256_hex;
use deep_net::server::{self, masks, Host, Out, Record, Server};
use deep_net::FLICKS;
use deep_play::net::Logic;
use serde_json::{json, Map, Value};

use crate::hub::Hub;

pub struct ServeCall {
    doc: String,
    steps: i64,
    tokens: Vec<String>,
    peers: Vec<PeerAsk>,
    packets: Vec<(u32, i64, Value)>,
    visible_at: BTreeSet<i64>,
    check: bool,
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
    Some(ServeCall {
        check,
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
    Some(PeerAsk {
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
}

impl View {
    fn take(&mut self, k: i64, out: Out) -> Option<Value> {
        match out {
            Out::Snapshot {
                step,
                baseline,
                players,
                frame,
            } => {
                let kind = if baseline { "baseline" } else { "snapshot" };
                self.received.push(json!({"type": kind, "step": step}));
                self.wire
                    .push(json!({"step": step, "bytes": base64::encode(&frame)}));
                if baseline {
                    let hash = visible(masks::body(&frame));
                    self.baseline = Some(json!({"step": step, "visible_hash": hash}));
                }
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
}

fn visible(state: &[u8]) -> String {
    sha256_hex(state)
}

impl Hub<'_> {
    fn server_setup(&mut self, doc: &str) -> Result<(Server, Logic, String), Value> {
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
        let len = cfg.step();
        let mut host = Host::new(cfg, sim, c.tokens.clone(), runtime.clone());
        let planted = self.scenario.module_planted.as_deref();
        host.trusts_positions = planted == Some(server::TRUSTS_CLIENT_POSITIONS);
        host.broadcasts_full_state = planted == Some(server::BROADCASTS_FULL_STATE);
        let mut views: BTreeMap<u32, View> =
            c.peers.iter().map(|p| (p.peer, View::default())).collect();
        let mut packets: BTreeMap<i64, Vec<(u32, Value)>> = BTreeMap::new();
        for (peer, step, packet) in &c.packets {
            packets
                .entry(*step)
                .or_default()
                .push((*peer, packet.clone()));
        }
        let (mut rejected, mut hashes, mut shown, mut ticks, mut leaks) =
            (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
        for k in 0..c.steps {
            let now = k * len;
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
            for p in &c.peers {
                let Some(player) = host.player_of(p.peer) else {
                    continue;
                };
                let entries: Vec<Value> = p
                    .plays
                    .iter()
                    .filter(|(s, _, _)| *s == k)
                    .map(|(_, control, value)| json!({"control": control, "value": value}))
                    .collect();
                if !entries.is_empty() {
                    let m = json!({"type": "input", "player_id": player, "entries": entries});
                    if let Some(out) = host.message(p.peer, now, &m) {
                        outs.push((p.peer, out, Some(m)));
                    }
                }
            }
            for (peer, packet) in packets.get(&k).into_iter().flatten() {
                if let Some(out) = host.message(*peer, now, packet) {
                    outs.push((*peer, out, Some(packet.clone())));
                }
            }
            let stepped = host.step();
            ticks.push(began.elapsed().as_secs_f64() * 1000.0);
            hashes.push(json!({"step": k, "hash": server::hex(host.hash())}));
            for (conn, out, sent) in outs
                .into_iter()
                .chain(stepped.into_iter().map(|(c, o)| (c, o, None)))
            {
                let Some(view) = views.get_mut(&conn) else {
                    continue;
                };
                view.player = host.player_of(conn).or(view.player);
                if let Some(why) = view.take(k, out) {
                    let kind = sent
                        .as_ref()
                        .and_then(|m| m.get("type"))
                        .cloned()
                        .unwrap_or(json!("input"));
                    rejected.push(json!({"peer": conn, "step": k, "type": kind, "code": why["code"], "why": why}));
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
                    if let Some((_, held)) = &view.held {
                        let hash = visible(masks::body(held));
                        view.visible.push(json!({"step": k, "hash": hash}));
                    }
                }
            }
        }
        let peers: Vec<Value> = views
            .into_iter()
            .map(|(peer, v)| {
                json!({"peer": peer, "player": v.player, "code": v.code, "closed_at": v.closed_at,
                       "received": v.received, "baseline": v.baseline, "spawns": v.spawns,
                       "visible": v.visible, "wire": v.wire})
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
        match server::replay(&mut sim, &record, cfg.step()) {
            Ok(h) => json!({"end_state_hash": server::hex(h)}),
            Err(e) => e,
        }
    }
}
