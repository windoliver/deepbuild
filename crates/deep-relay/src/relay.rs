//! The relay DeepBuild ships, for you to run on one of your own hosts: it keeps only each match's
//! open connections and forwards each frame to that match's other copies, and keeps nothing once a
//! match's last copy leaves. DeepBuild runs no relay and no service. It speaks relay@1, and relay@2
//! (#277) to a copy that asks for it by the WebSocket subprotocol: then it also hands a copy's
//! `holds`, `seat` and `catch_up` on to its match's other copies, naming the sender. A match
//! whose opening join names `min` is a room (#278): the relay tells its copies who is seated,
//! starts it on the first player's `begin` with whoever is there, hands a Join that comes after
//! the start to the copies (`knock`) and seats it once one says the lobby is open (`admit`), and
//! after a copy says the match `finished` starts the next on the same connections.

use std::cell::Cell;
use std::collections::btree_map::Entry;
use std::collections::BTreeMap;
use std::io::ErrorKind;
use std::net::{TcpListener, TcpStream};
use std::os::fd::AsRawFd;
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

use rustls::{ServerConfig, ServerConnection, StreamOwned};
use serde_json::{json, Value};
use tungstenite::handshake::server::{Callback, ErrorResponse, Request, Response, ServerHandshake};
use tungstenite::handshake::{HandshakeError, MidHandshake};
use tungstenite::protocol::WebSocketConfig;
use tungstenite::{Message, WebSocket};

use crate::wire::{self, Limits, MatchId};

/// A wrong relay reachable only through `deep-relay --planted <name>`, which also prints each
/// message it receives.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Planted {
    /// Forwards one frame to another match's copies too.
    ForwardsToOtherMatch,
    /// Its hello names relay@2.
    HelloOtherProtocol,
    /// Its hello names relay@1 with another digest.
    HelloOtherDigest,
    OpensForClosedJoin,
    FullAfterFirstFrame,
    HelloNoLimits,
    NoLimits,
}

impl Planted {
    pub fn named(name: &str) -> Option<Planted> {
        Some(match name {
            "forwards_to_other_match" => Planted::ForwardsToOtherMatch,
            "hello_other_protocol" => Planted::HelloOtherProtocol,
            "hello_other_digest" => Planted::HelloOtherDigest,
            "opens_for_closed_join" => Planted::OpensForClosedJoin,
            "full_after_first_frame" => Planted::FullAfterFirstFrame,
            "hello_no_limits" => Planted::HelloNoLimits,
            "no_limits" => Planted::NoLimits,
            _ => return None,
        })
    }
}

/// A match the relay holds: its seats, each an open connection's number, and whether a frame went.
struct Held {
    players: u8,
    seats: Vec<Option<u64>>,
    forwarded: bool,
    /// #278: a room's `min`, the copies its match needs before the first player's Start.
    min: Option<u8>,
    /// The match ID its frames carry: the room's, or the one its last `begin` drew.
    game: MatchId,
    /// The seats its running match started with; empty in the lobby. And the seats whose copies
    /// said that match finished.
    started: Vec<u8>,
    finished: Vec<u8>,
    /// Joins made after the start, each waiting for a copy's word on the lobby, by seat, with
    /// its connection's number.
    knocking: BTreeMap<u8, u64>,
}

impl Held {
    fn taken(&self) -> Vec<u8> {
        let seats = self.seats.iter().enumerate();
        seats
            .filter_map(|(p, s)| s.as_ref().map(|_| p as u8))
            .collect()
    }

    fn tell(&self, out: &mut Outbox, message: &Value) {
        for to in self.seats.iter().flatten() {
            out.push((*to, Message::text(message.to_string())));
        }
    }

    /// The match starts with the seats taken now; a room's start names them and its match ID.
    fn start(&mut self, out: &mut Outbox) {
        self.started = self.taken();
        let mut start = json!({"players": self.players});
        if self.min.is_some() {
            start["seats"] = json!(self.started);
            start["match"] = json!(wire::hex(&self.game));
        }
        self.tell(out, &json!({ "start": start }));
    }
}

type Outbox = Vec<(u64, Message)>;

struct State {
    matches: BTreeMap<MatchId, Held>,
    planted: Option<Planted>,
    limits: Limits,
    crossed: bool,
    out: Outbox,
}

pub struct Settings {
    pub limits: Limits,
    pub connections: usize,
}

impl Default for Settings {
    fn default() -> Settings {
        Settings {
            limits: Limits {
                frames_per_s: wire::FRAMES_PER_S,
                frame_bytes: wire::FRAME_BYTES,
            },
            connections: CONNECTIONS,
        }
    }
}

const CONNECTIONS: usize = 1024;
const JOIN_WITHIN: Duration = Duration::from_secs(10);
const OUTBOX_BYTES: usize = 1 << 20;
const READ_BUFFER_BYTES: usize = 4096;
const MESSAGES_A_TURN: usize = 64;
const ACCEPT_AGAIN_AFTER: Duration = Duration::from_millis(100);
/// Seconds running past frames_per_s that close a connection.
const RATE_SECONDS: u32 = 3;

#[repr(C)]
struct PollFd {
    fd: i32,
    events: i16,
    revents: i16,
}

const POLLIN: i16 = 1;
const POLLOUT: i16 = 4;

#[cfg(target_os = "linux")]
type PollCount = std::ffi::c_ulong;
#[cfg(not(target_os = "linux"))]
type PollCount = std::ffi::c_uint;

extern "C" {
    fn poll(fds: *mut PollFd, count: PollCount, timeout_ms: i32) -> i32;
}

fn wait_for(fds: &mut [PollFd], wait: Option<Duration>) {
    let ms = match wait {
        None => -1,
        Some(w) if w.is_zero() => 0,
        Some(w) => w.as_millis().min(60_000) as i32 + 1,
    };
    unsafe { poll(fds.as_mut_ptr(), fds.len() as PollCount, ms) };
}

type Tls = StreamOwned<ServerConnection, TcpStream>;

enum Link {
    Shaking(MidHandshake<ServerHandshake<Tls, Asked>>),
    Open(WebSocket<Tls>),
}

struct Conn {
    fd: i32,
    link: Option<Link>,
    two: Rc<Cell<bool>>,
    seat: Option<(MatchId, u8)>,
    knocked: Option<MatchId>,
    rate: Rate,
    opened: Instant,
    unsent: bool,
    unread: bool,
    gone: Option<&'static str>,
}

const UNJOINED: &str = "unjoined";

impl Conn {
    fn shaken(
        &mut self,
        shaken: Result<WebSocket<Tls>, HandshakeError<ServerHandshake<Tls, Asked>>>,
        state: &State,
    ) {
        let hello = hello(state, self.two.get());
        match shaken {
            Ok(ws) => {
                self.link = Some(Link::Open(ws));
                self.send(Message::text(hello.to_string()));
            }
            Err(HandshakeError::Interrupted(mid)) => self.link = Some(Link::Shaking(mid)),
            Err(HandshakeError::Failure(_)) => self.gone = Some("left"),
        }
    }

    fn wants_out(&self) -> bool {
        match &self.link {
            Some(Link::Shaking(mid)) => mid.get_ref().get_ref().conn.wants_write(),
            _ => self.unsent,
        }
    }

    fn sent(&mut self, sent: Result<(), tungstenite::Error>) {
        match sent {
            Ok(()) => self.unsent = false,
            Err(tungstenite::Error::Io(e)) if e.kind() == ErrorKind::WouldBlock => {
                self.unsent = true
            }
            Err(_) => self.gone = Some("left"),
        }
    }

    fn send(&mut self, message: Message) {
        if let (Some(Link::Open(ws)), None) = (self.link.as_mut(), self.gone) {
            let sent = ws.write(message).and_then(|()| ws.flush());
            self.sent(sent);
        }
    }

    fn flush(&mut self) {
        if let (Some(Link::Open(ws)), None) = (self.link.as_mut(), self.gone) {
            let sent = ws.flush();
            self.sent(sent);
        }
    }

    fn joined(&self) -> bool {
        self.seat.is_some() || self.knocked.is_some()
    }

    fn end(mut self, reason: &str) {
        if let Some(Link::Open(ws)) = self.link.as_mut() {
            if reason != "left" {
                let _ = ws.close(None);
            }
            let _ = ws.flush();
        }
    }
}

struct Relay {
    tls: Arc<ServerConfig>,
    state: State,
    conns: BTreeMap<u64, Conn>,
    accepted: u64,
    connections: usize,
}

impl Relay {
    fn accept(&mut self, listener: &TcpListener) -> bool {
        loop {
            match listener.accept() {
                Ok((stream, _)) => self.open(stream),
                Err(e) if e.kind() == ErrorKind::WouldBlock => return true,
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(_) => return false,
            }
        }
    }

    fn open(&mut self, stream: TcpStream) {
        let n = self.accepted;
        self.accepted += 1;
        if self.conns.len() >= self.connections
            || stream.set_nonblocking(true).is_err()
            || stream.set_nodelay(true).is_err()
        {
            return;
        }
        let Ok(tls) = ServerConnection::new(self.tls.clone()) else {
            return;
        };
        let largest = match self.state.planted {
            Some(Planted::NoLimits) => None,
            _ => Some(self.state.limits.frame_bytes as usize),
        };
        let config = WebSocketConfig::default()
            .read_buffer_size(READ_BUFFER_BYTES)
            .write_buffer_size(0)
            .max_write_buffer_size(OUTBOX_BYTES.max(2 * self.state.limits.frame_bytes as usize))
            .max_message_size(largest)
            .max_frame_size(largest);
        let two = Rc::new(Cell::new(false));
        let mut conn = Conn {
            fd: stream.as_raw_fd(),
            link: None,
            two: two.clone(),
            seat: None,
            knocked: None,
            rate: Rate::default(),
            opened: Instant::now(),
            unsent: false,
            unread: false,
            gone: None,
        };
        let shake = ServerHandshake::start(StreamOwned::new(tls, stream), Asked(two), Some(config));
        conn.shaken(shake.handshake(), &self.state);
        self.conns.insert(n, conn);
    }

    fn wait(&self, now: Instant, listen_from: Instant) -> Option<Duration> {
        if self.conns.values().any(|c| c.unread) {
            return Some(Duration::ZERO);
        }
        let unjoined = self.conns.values().filter(|c| !c.joined());
        let due = unjoined.map(|c| c.opened + JOIN_WITHIN);
        let due = due.chain((listen_from > now).then_some(listen_from)).min();
        due.map(|at| at.saturating_duration_since(now))
    }

    fn read(&mut self, n: u64, ready: bool) {
        let Relay { conns, state, .. } = self;
        let Some(conn) = conns.get_mut(&n) else {
            return;
        };
        if conn.gone.is_some() || !(ready || conn.unread) {
            return;
        }
        if let Some(Link::Shaking(mid)) = conn.link.take_if(|l| matches!(l, Link::Shaking(_))) {
            conn.shaken(mid.handshake(), state);
        }
        if conn.unsent {
            conn.flush();
        }
        conn.unread = false;
        for turn in 1..=MESSAGES_A_TURN {
            let Some(Link::Open(ws)) = conn.link.as_mut().filter(|_| conn.gone.is_none()) else {
                return;
            };
            match ws.read() {
                Ok(Message::Text(text)) => {
                    log(state, n, &text, text.as_bytes());
                    if conn.rate.passed(state) {
                        conn.gone = Some("rate");
                    } else if let Ok(message) = serde_json::from_str::<Value>(&text) {
                        let two = conn.two.get();
                        control(state, &message, n, &mut conn.seat, &mut conn.knocked, two);
                    }
                }
                Ok(Message::Binary(frame)) => {
                    log(state, n, r#"{"forward":0}"#, &frame);
                    if conn.rate.passed(state) {
                        conn.gone = Some("rate");
                    } else if let Some((game, player)) = conn.seat {
                        forward(state, game, player, &frame);
                    }
                }
                Ok(Message::Close(_)) => conn.gone = Some("left"),
                Ok(_) => {}
                Err(tungstenite::Error::Io(e))
                    if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) =>
                {
                    return
                }
                Err(tungstenite::Error::Capacity(_)) => conn.gone = Some("size"),
                Err(_) => conn.gone = Some("left"),
            }
            conn.unread = turn == MESSAGES_A_TURN;
        }
    }

    fn deliver(&mut self) {
        for (to, message) in std::mem::take(&mut self.state.out) {
            if let Some(conn) = self.conns.get_mut(&to) {
                answered(&message, &mut conn.seat, &mut conn.knocked);
                conn.send(message);
            }
        }
    }

    fn reap(&mut self, now: Instant) {
        let due = |c: &Conn| c.gone.is_some() || (!c.joined() && now >= c.opened + JOIN_WITHIN);
        let gone: Vec<u64> = self
            .conns
            .iter()
            .filter(|(_, c)| due(c))
            .map(|(n, _)| *n)
            .collect();
        for n in gone {
            let Some(conn) = self.conns.remove(&n) else {
                continue;
            };
            let reason = conn.gone.unwrap_or(UNJOINED);
            if let Some(held) = conn.knocked.and_then(|g| self.state.matches.get_mut(&g)) {
                held.knocking.retain(|_, knocker| *knocker != n);
            }
            if let Some((game, player)) = conn.seat {
                leave(&mut self.state, game, player, reason);
            }
            // A copy that left gets the relay's close back once its seat is gone; one closed for its
            // limits is closed here.
            conn.end(reason);
        }
    }
}

/// Serves relay@1 on `listener` until the process is stopped.
pub fn serve(
    listener: TcpListener,
    tls: ServerConfig,
    planted: Option<Planted>,
    settings: Settings,
) {
    if listener.set_nonblocking(true).is_err() {
        return;
    }
    let mut relay = Relay {
        tls: Arc::new(tls),
        state: State {
            matches: BTreeMap::new(),
            planted,
            limits: settings.limits,
            crossed: false,
            out: Vec::new(),
        },
        conns: BTreeMap::new(),
        accepted: 0,
        connections: settings.connections,
    };
    let mut listen_from = Instant::now();
    loop {
        let now = Instant::now();
        let listening = if now >= listen_from { POLLIN } else { 0 };
        let mut fds = vec![PollFd {
            fd: listener.as_raw_fd(),
            events: listening,
            revents: 0,
        }];
        let held: Vec<u64> = relay.conns.keys().copied().collect();
        fds.extend(relay.conns.values().map(|c| PollFd {
            fd: c.fd,
            events: POLLIN | if c.wants_out() { POLLOUT } else { 0 },
            revents: 0,
        }));
        wait_for(&mut fds, relay.wait(now, listen_from));
        if fds[0].revents != 0 && !relay.accept(&listener) {
            listen_from = Instant::now() + ACCEPT_AGAIN_AFTER;
        }
        for (n, fd) in held.iter().zip(&fds[1..]) {
            relay.read(*n, fd.revents != 0);
        }
        loop {
            relay.deliver();
            relay.reap(Instant::now());
            if relay.state.out.is_empty() {
                break;
            }
        }
    }
}

fn hello(state: &State, two: bool) -> Value {
    let (protocol, digest) = match state.planted {
        _ if two => (
            wire::PROTOCOL2.to_string(),
            wire::digest_of(wire::PROTOCOL2),
        ),
        Some(Planted::HelloOtherProtocol) => ("relay@2".to_string(), wire::digest()),
        Some(Planted::HelloOtherDigest) => (
            "relay@1".to_string(),
            format!("d1:{}", "0123456789abcdef".repeat(4)),
        ),
        _ => (wire::PROTOCOL.to_string(), wire::digest()),
    };
    let mut hello = json!({"protocol": protocol, "digest": digest});
    if state.planted != Some(Planted::HelloNoLimits) {
        let Limits {
            frames_per_s,
            frame_bytes,
        } = state.limits;
        hello["limits"] = json!({"frames_per_s": frames_per_s, "frame_bytes": frame_bytes});
    }
    json!({ "hello": hello })
}

/// Messages counted per whole second since the connection's first.
#[derive(Default)]
struct Rate {
    start: Option<Instant>,
    second: u64,
    count: u64,
    over: u32,
}

impl Rate {
    /// Counts one message; true once frames_per_s was passed in each of 3 seconds running.
    fn passed(&mut self, state: &State) -> bool {
        let start = *self.start.get_or_insert_with(Instant::now);
        self.count_at(start.elapsed().as_secs(), state.limits.frames_per_s)
            && state.planted != Some(Planted::NoLimits)
    }

    fn count_at(&mut self, second: u64, frames_per_s: u64) -> bool {
        if second != self.second {
            // A quiet second, or one with no frame at all, ends the run.
            if second != self.second + 1 || self.count <= frames_per_s {
                self.over = 0;
            }
            self.second = second;
            self.count = 0;
        }
        self.count += 1;
        if self.count == frames_per_s + 1 {
            self.over += 1;
        }
        self.over >= RATE_SECONDS
    }
}

/// #277: the handshake's answer to a copy that offers relay@2's WebSocket subprotocol: the
/// subprotocol, and `true` in the flag it holds.
struct Asked(Rc<Cell<bool>>);

impl Callback for Asked {
    fn on_request(self, req: &Request, mut res: Response) -> Result<Response, ErrorResponse> {
        let offered = req.headers().get_all("Sec-WebSocket-Protocol");
        let offers = offered.iter().filter_map(|v| v.to_str().ok());
        if offers
            .flat_map(|v| v.split(','))
            .any(|p| p.trim() == wire::SUBPROTOCOL2)
        {
            if let Ok(v) = wire::SUBPROTOCOL2.parse() {
                res.headers_mut().insert("Sec-WebSocket-Protocol", v);
                self.0.set(true);
            }
        }
        Ok(res)
    }
}

/// #278: the relay's answer to a knock, as it goes out: `joined` seats the connection, `refused`
/// ends the knock.
fn answered(message: &Message, seat: &mut Option<(MatchId, u8)>, knocked: &mut Option<MatchId>) {
    let (Some(game), Message::Text(text)) = (*knocked, message) else {
        return;
    };
    let Ok(m) = serde_json::from_str::<Value>(text) else {
        return;
    };
    if let Some(player) = m.pointer("/joined/player").and_then(Value::as_u64) {
        *seat = Some((game, player as u8));
        *knocked = None;
    } else if m.get("refused").is_some() {
        *knocked = None;
    }
}

/// With --planted, one stdout line per message received: its name and bytes.
fn log(state: &State, n: u64, text: &str, bytes: &[u8]) {
    if state.planted.is_none() {
        return;
    }
    let name = serde_json::from_str::<Value>(text)
        .ok()
        .and_then(|v| v.as_object().and_then(|o| o.keys().next().cloned()))
        .unwrap_or_else(|| "unknown".into());
    println!(
        "{}",
        json!({"conn": n, "received": name, "bytes": wire::hex(bytes)})
    );
}

fn control(
    state: &mut State,
    message: &Value,
    conn: u64,
    seat: &mut Option<(MatchId, u8)>,
    knocked: &mut Option<MatchId>,
    two: bool,
) {
    let State {
        matches,
        out,
        planted,
        ..
    } = state;
    let text = |v: Value| Message::text(v.to_string());
    if let Some(join) = message.get("join") {
        let game = join["match"].as_str().and_then(wire::match_id);
        let players = join["players"].as_u64().filter(|p| (2..=8).contains(p));
        let (Some(game), Some(players), None, None) = (game, players, *seat, *knocked) else {
            return;
        };
        // #278: a room's opening join names `min`, on relay@2 alone.
        let min = join["min"]
            .as_u64()
            .filter(|m| two && (1..=players).contains(m))
            .map(|m| m as u8);
        let held = match matches.entry(game) {
            Entry::Occupied(held) => held.into_mut(),
            Entry::Vacant(_)
                if join["open"] != Value::Bool(true)
                    && *planted != Some(Planted::OpensForClosedJoin) =>
            {
                out.push((conn, text(json!({"refused": "unknown"}))));
                return;
            }
            Entry::Vacant(at) => at.insert(Held {
                players: players as u8,
                seats: (0..players).map(|_| None).collect(),
                forwarded: false,
                min,
                game,
                started: Vec::new(),
                finished: Vec::new(),
                knocking: BTreeMap::new(),
            }),
        };
        let free = (0..held.players)
            .find(|p| held.seats[*p as usize].is_none() && !held.knocking.contains_key(p));
        let running = match held.min {
            Some(_) => !held.started.is_empty(),
            None => held.forwarded,
        };
        let player = match (free, running) {
            (Some(player), false) => player as usize,
            // #278: a Join to a room's running match waits for a copy's word on its lobby.
            (Some(player), true) if two && held.min.is_some() => {
                held.knocking.insert(player, conn);
                *knocked = Some(game);
                let knock = json!({"knock": {"match": wire::hex(&held.game), "player": player}});
                held.tell(out, &knock);
                return;
            }
            _ => {
                let started = running && *planted != Some(Planted::FullAfterFirstFrame);
                let why = if started { "started" } else { "full" };
                out.push((conn, text(json!({"refused": why}))));
                return;
            }
        };
        held.seats[player] = Some(conn);
        *seat = Some((game, player as u8));
        out.push((conn, text(json!({"joined": {"player": player}}))));
        match held.min {
            // A room tells its copies who is seated; one of a single count starts when full.
            Some(min) => {
                let seated = json!({"seated": {"match": wire::hex(&game), "seats": held.taken()}});
                held.tell(out, &seated);
                if min == held.players && held.seats.iter().all(Option::is_some) {
                    held.start(out);
                }
            }
            None if held.seats.iter().all(Option::is_some) => held.start(out),
            None => {}
        }
    } else if let (true, Some((game, from)), Some(room)) = (
        two,
        *seat,
        ["begin", "admit", "finished"]
            .into_iter()
            .find(|k| message.get(*k).is_some()),
    ) {
        let Some(held) = matches.get_mut(&game).filter(|h| h.min.is_some()) else {
            return;
        };
        let m = &message[room];
        match room {
            // #278: the first player's Start: the match starts with the seats taken, under the
            // match ID that copy drew for it.
            "begin" => {
                let first = held.taken().first() == Some(&from);
                let enough = held.taken().len() >= held.min.unwrap_or(held.players) as usize;
                if first && enough && held.started.is_empty() {
                    if let Some(next) = m["next"].as_str().and_then(wire::match_id) {
                        held.game = next;
                    }
                    held.start(out);
                }
            }
            // A copy's word on a knock: the lobby is open, and the Join takes its seat and the
            // running match's start, or it is refused as a Join after the start is.
            "admit" => {
                let player = m["player"].as_u64().unwrap_or(u64::MAX) as u8;
                let Some(knocker) = held.knocking.remove(&player) else {
                    return;
                };
                if m["open"] != Value::Bool(true) {
                    out.push((knocker, text(json!({"refused": "started"}))));
                    return;
                }
                out.push((knocker, text(json!({"joined": {"player": player}}))));
                let start = json!({"players": held.players, "seats": held.started,
                                   "match": wire::hex(&held.game), "late": true, "at": m["at"]});
                out.push((knocker, text(json!({ "start": start }))));
                held.seats[player as usize] = Some(knocker);
            }
            // The match finished: once every copy still seated says so, the room is a lobby
            // again, on the same connections, and forwards no more of that match's frames.
            _ => {
                if m["match"].as_str() != Some(&wire::hex(&held.game)) || held.started.is_empty() {
                    return;
                }
                held.finished.push(from);
                if held.taken().iter().all(|p| held.finished.contains(p)) {
                    held.started.clear();
                    held.finished.clear();
                    let seated = json!({"match": wire::hex(&game), "seats": held.taken()});
                    held.tell(out, &json!({ "seated": seated }));
                }
            }
        }
    } else if let (true, Some((game, from)), Some(key)) = (
        two,
        *seat,
        ["holds", "seat", "catch_up"]
            .into_iter()
            .find(|k| message.get(*k).is_some()),
    ) {
        // #277: relay@2's messages go to the match's other copies, naming the sender, and
        // nowhere else.
        let mut handed = message[key].clone();
        handed["sender"] = json!(from);
        let text = json!({ key: handed }).to_string();
        if let Some(held) = matches.get(&game) {
            for (player, to) in held.seats.iter().enumerate() {
                if let (Some(to), true) = (to, player != from as usize) {
                    out.push((*to, Message::text(text.clone())));
                }
            }
        }
    } else if let (Some(signal), Some((game, from))) = (message.get("signal"), *seat) {
        let to = signal["to"].as_u64().unwrap_or(u64::MAX) as usize;
        let mut handed = signal.clone();
        handed["from"] = json!(from);
        if let Some(map) = handed.as_object_mut() {
            map.remove("to");
        }
        if let Some(Some(to)) = matches.get(&game).and_then(|h| h.seats.get(to)) {
            out.push((*to, text(json!({"signal": handed}))));
        }
    }
}

/// A frame of the sender's match goes to that match's other copies, and nowhere else.
fn forward(state: &mut State, game: MatchId, from: u8, frame: &[u8]) {
    if frame.len() < wire::HEADER {
        return;
    }
    let State {
        matches,
        out,
        planted,
        crossed,
        ..
    } = state;
    // #278: a room's frames carry the ID of the match it plays now, and none crosses its lobby.
    let running = |h: &Held| h.min.is_none() || !h.started.is_empty();
    let Some(held) = (matches.get_mut(&game)).filter(|h| frame[..16] == h.game && running(h))
    else {
        return;
    };
    held.forwarded = true;
    for (player, to) in held.seats.iter().enumerate() {
        if let (Some(to), true) = (to, player != from as usize) {
            out.push((*to, Message::binary(frame.to_vec())));
        }
    }
    if *planted == Some(Planted::ForwardsToOtherMatch) && !*crossed {
        if let Some((_, other)) = matches
            .iter()
            .find(|(id, h)| **id != game && h.seats.iter().any(Option::is_some))
        {
            for to in other.seats.iter().flatten() {
                out.push((*to, Message::binary(frame.to_vec())));
            }
            *crossed = true;
        }
    }
}

/// A copy's seat goes; the match's other copies hear why, and a match with no copy left is gone.
fn leave(state: &mut State, game: MatchId, player: u8, reason: &str) {
    let State { matches, out, .. } = state;
    let Some(held) = matches.get_mut(&game) else {
        return;
    };
    held.seats[player as usize] = None;
    let closed = json!({"closed": {"match": wire::hex(&game), "player": player, "reason": reason}});
    held.tell(out, &closed);
    // #278: a room's lobby hears who is still seated.
    if held.min.is_some() && held.started.is_empty() {
        let seated = json!({"seated": {"match": wire::hex(&game), "seats": held.taken()}});
        held.tell(out, &seated);
    }
    if held.seats.iter().all(Option::is_none) {
        matches.remove(&game);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn three_seconds_running_past_the_rate_close_a_connection() {
        let flood = |rate: &mut Rate, second: u64, frames: u64| {
            (0..frames).any(|_| rate.count_at(second, 240))
        };
        let mut rate = Rate::default();
        assert!(!flood(&mut rate, 0, 300) && !flood(&mut rate, 1, 300));
        assert!(
            flood(&mut rate, 2, 300),
            "the third second running closes it"
        );
        // A quiet second in between starts the run again.
        let mut rate = Rate::default();
        assert!(!flood(&mut rate, 0, 300) && !flood(&mut rate, 1, 300));
        assert!(
            !flood(&mut rate, 2, 100) && !flood(&mut rate, 3, 300) && !flood(&mut rate, 4, 300)
        );
        assert!(flood(&mut rate, 5, 300));
    }
}
