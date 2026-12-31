//! The relay DeepBuild ships, for you to run on one of your own hosts: it keeps only each match's
//! open connections and forwards each frame to that match's other copies, and keeps nothing once a
//! match's last copy leaves. DeepBuild runs no relay and no service. It speaks relay@1, and relay@2
//! (#277) to a copy that asks for it by the WebSocket subprotocol: then it also hands a copy's
//! `holds`, `seat` and `catch_up` on to its match's other copies, naming the sender. A match
//! whose opening join names `min` is a room (#278): the relay tells its copies who is seated,
//! starts it on the first player's `begin` with whoever is there, hands a Join that comes after
//! the start to the copies (`knock`) and seats it once one says the lobby is open (`admit`), and
//! after a copy says the match `finished` starts the next on the same connections.

use std::collections::btree_map::Entry;
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::io::{ErrorKind, IoSlice, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

use quinn_proto::ConnectionHandle;
use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, PrivateKeyDer};
use rustls::{ServerConfig, ServerConnection, StreamOwned};
use serde_json::{json, Value};

use crate::datagram;
use crate::host::{socket_of, Ready, Socket};
use crate::lines::{Bounds, Lines};
use crate::wire::{self, Limits, MatchId};
use crate::ws::{self, Fault, Got};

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
    SkipsSeatCheck,
    JoinsAfterStartBeforeFrame,
    UnboundedOutbox,
    BusyPoll,
    SkipsUnmasking,
    AcceptsOversizedFrames,
    ForwardsBySeatAlone,
    ScansEverySocket,
    KeepsClosedBuffers,
    FramesOnStream,
    SeatsByArrival,
    KeepsClosedRooms,
    SpeaksNoRelay3,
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
            "skips_seat_check" => Planted::SkipsSeatCheck,
            "joins_after_start_before_frame" => Planted::JoinsAfterStartBeforeFrame,
            "unbounded_outbox" => Planted::UnboundedOutbox,
            "busy_poll" => Planted::BusyPoll,
            "skips_unmasking" => Planted::SkipsUnmasking,
            "accepts_oversized_frames" => Planted::AcceptsOversizedFrames,
            "forwards_by_seat_alone" => Planted::ForwardsBySeatAlone,
            "scans_every_socket" => Planted::ScansEverySocket,
            "keeps_closed_buffers" => Planted::KeepsClosedBuffers,
            "datagram_frames_on_stream" => Planted::FramesOnStream,
            "seats_by_arrival" => Planted::SeatsByArrival,
            "keeps_closed_rooms" => Planted::KeepsClosedRooms,
            "speaks_no_relay3" => Planted::SpeaksNoRelay3,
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
    card: Option<Card>,
    sized: bool,
    held_for: BTreeMap<u8, u64>,
    cards: BTreeMap<u8, String>,
}

impl Held {
    fn new(game: MatchId, players: u8, min: Option<u8>) -> Held {
        Held {
            players,
            seats: (0..players).map(|_| None).collect(),
            forwarded: false,
            min,
            game,
            started: Vec::new(),
            finished: Vec::new(),
            knocking: BTreeMap::new(),
            card: None,
            sized: true,
            held_for: BTreeMap::new(),
            cards: BTreeMap::new(),
        }
    }

    fn size(&mut self, players: u8, min: Option<u8>) {
        (self.players, self.min, self.sized) = (players, min, true);
        self.seats.truncate(players as usize);
        self.held_for.retain(|p, _| *p < players);
    }

    fn free(&self, p: u8) -> bool {
        self.seats[p as usize].is_none()
            && !self.knocking.contains_key(&p)
            && !self.held_for.contains_key(&p)
    }

    fn taken(&self) -> Vec<u8> {
        let seats = self.seats.iter().enumerate();
        seats
            .filter_map(|(p, s)| s.as_ref().map(|_| p as u8))
            .collect()
    }

    fn tell(&self, out: &mut Outbox, message: &Value) {
        for to in self.seats.iter().flatten() {
            out.push((*to, Message::Text(message.to_string())));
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

type Card = [u8; 32];

const FINDS: &str = "finds";

enum Message {
    Text(String),
    Binary(Rc<Vec<u8>>),
}

struct State {
    matches: BTreeMap<MatchId, Held>,
    rooms: BTreeMap<Card, Vec<MatchId>>,
    planted: Option<Planted>,
    limits: Limits,
    finds_per_s: u64,
    crossed: bool,
    out: Outbox,
}

pub struct Settings {
    pub limits: Limits,
    pub finds_per_s: u64,
    pub connections: usize,
    pub datagrams: Option<UdpSocket>,
}

impl Default for Settings {
    fn default() -> Settings {
        Settings {
            limits: wire::SHIPPED,
            finds_per_s: wire::FINDS_PER_S,
            connections: CONNECTIONS,
            datagrams: None,
        }
    }
}

const CONNECTIONS: usize = 1024;
const JOIN_WITHIN: Duration = Duration::from_secs(10);
const OUTBOX_BYTES: usize = 1 << 20;
const MESSAGES_A_TURN: usize = 64;
const ACCEPT_AGAIN_AFTER: Duration = Duration::from_millis(100);
const BUSY_POLL: Duration = Duration::from_millis(2);
const LISTENER: u64 = u64::MAX;
const DATAGRAMS: u64 = u64::MAX - 1;

type Tls = StreamOwned<ServerConnection, TcpStream>;

enum Body {
    Bytes(Vec<u8>),
    Shared(Rc<Vec<u8>>),
}

struct Chunk {
    head: [u8; ws::FRAME_HEAD_BYTES],
    head_len: usize,
    body: Body,
}

impl Chunk {
    fn of(opcode: Option<u8>, body: Body) -> Chunk {
        let mut chunk = Chunk {
            head: [0; ws::FRAME_HEAD_BYTES],
            head_len: 0,
            body,
        };
        if let Some(opcode) = opcode {
            (chunk.head, chunk.head_len) = ws::head(opcode, chunk.parts().1.len(), None);
        }
        chunk
    }

    fn parts(&self) -> (&[u8], &[u8]) {
        let body = match &self.body {
            Body::Bytes(bytes) => bytes.as_slice(),
            Body::Shared(bytes) => bytes.as_slice(),
        };
        (&self.head[..self.head_len], body)
    }

    fn len(&self) -> usize {
        self.head_len + self.parts().1.len()
    }
}

struct Stream {
    fd: Socket,
    tls: Tls,
    request: Option<Vec<u8>>,
    reader: ws::Reader,
    out: VecDeque<Chunk>,
    out_at: usize,
    out_bytes: usize,
    outbox: usize,
    watched_out: bool,
}

enum Line {
    Stream(Box<Stream>),
    Datagram { at: ConnectionHandle, asked: bool },
}

struct Conn {
    line: Line,
    two: bool,
    three: bool,
    seat: Option<(MatchId, u8)>,
    knocked: Option<MatchId>,
    found: Option<MatchId>,
    rate: Rate,
    finds: Rate,
    opened: Instant,
    unread: bool,
    gone: Option<&'static str>,
}

const UNJOINED: &str = "unjoined";

impl Stream {
    fn shake(&mut self, state: &State) -> Result<Option<&'static str>, ()> {
        let Some(request) = self.request.as_mut() else {
            return Ok(None);
        };
        let Some(end) = ws::read_head(&mut self.tls, request).map_err(drop)? else {
            return Ok(None);
        };
        let asked = std::str::from_utf8(&request[..end]).ok();
        let answer = asked.filter(|_| end == request.len());
        let upgraded = answer.and_then(|r| upgrade(r, state));
        let (response, protocol) = upgraded.ok_or(())?;
        self.request = None;
        self.queue(Chunk::of(None, Body::Bytes(response.into_bytes())));
        self.send(Message::Text(hello(state, protocol).to_string()))?;
        Ok(Some(protocol))
    }

    fn wants_out(&self) -> bool {
        !self.out.is_empty() || self.tls.conn.wants_write()
    }

    fn queue(&mut self, chunk: Chunk) {
        self.out_bytes += chunk.len();
        self.out.push_back(chunk);
    }

    fn push(&mut self, opcode: u8, body: Body) {
        self.queue(Chunk::of(Some(opcode), body));
    }

    fn send(&mut self, message: Message) -> Result<(), ()> {
        if self.request.is_some() {
            return Ok(());
        }
        let (opcode, body) = match message {
            Message::Text(text) => (ws::TEXT, Body::Bytes(text.into_bytes())),
            Message::Binary(frame) => (ws::BINARY, Body::Shared(frame)),
        };
        let chunk = Chunk::of(Some(opcode), body);
        if self.out_bytes + chunk.len() > self.outbox {
            return Err(());
        }
        self.queue(chunk);
        self.write_out()
    }

    fn write_out(&mut self) -> Result<(), ()> {
        loop {
            while let Some(chunk) = self.out.front() {
                let ((head, body), at) = (chunk.parts(), self.out_at);
                let whole = head.len() + body.len();
                let mut writer = self.tls.conn.writer();
                let written = match at < head.len() {
                    true => writer.write_vectored(&[IoSlice::new(&head[at..]), IoSlice::new(body)]),
                    false => writer.write(&body[at - head.len()..]),
                };
                let n = written.map_err(|_| ())?;
                if n == 0 {
                    break;
                }
                self.out_bytes -= n;
                self.out_at += n;
                if self.out_at == whole {
                    self.out.pop_front();
                    self.out_at = 0;
                }
            }
            if !self.tls.conn.wants_write() {
                return Ok(());
            }
            match self.tls.conn.write_tls(&mut self.tls.sock) {
                Ok(0) => return Err(()),
                Ok(_) => {}
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(e) if e.kind() == ErrorKind::WouldBlock => return Ok(()),
                Err(_) => return Err(()),
            }
        }
    }

    fn end(mut self, reason: &str) {
        if self.request.is_none() {
            if reason != "left" {
                self.push(ws::CLOSE, Body::Bytes(Vec::new()));
            }
            let _ = self.write_out();
        }
    }
}

impl Conn {
    fn new(line: Line) -> Conn {
        Conn {
            line,
            two: false,
            three: false,
            seat: None,
            knocked: None,
            found: None,
            rate: Rate::default(),
            finds: Rate::default(),
            opened: Instant::now(),
            unread: false,
            gone: None,
        }
    }

    fn joined(&self) -> bool {
        self.seat.is_some() || self.knocked.is_some()
    }

    fn keep<T>(&mut self, done: Result<T, impl Sized>) -> Option<T> {
        if done.is_err() && self.gone.is_none() {
            self.gone = Some("left");
        }
        done.ok()
    }

    fn shake(&mut self, state: &State) {
        if let Line::Stream(stream) = &mut self.line {
            let shaken = stream.shake(state);
            if let Some(Some(protocol)) = self.keep(shaken) {
                self.speak(protocol);
            }
        }
    }

    fn flush(&mut self) {
        if let (Line::Stream(stream), None) = (&mut self.line, self.gone) {
            let written = stream.write_out();
            self.keep(written);
        }
    }

    fn send(&mut self, message: Message, lines: &mut Option<Lines>, planted: Option<Planted>) {
        if self.gone.is_some() {
            return;
        }
        let sent = match (&mut self.line, lines) {
            (Line::Stream(stream), _) => stream.send(message),
            (Line::Datagram { at, .. }, Some(lines)) => match message {
                Message::Text(text) => lines.control(*at, text),
                Message::Binary(frame) if planted == Some(Planted::FramesOnStream) => {
                    lines.streamed_frame(*at, &frame)
                }
                Message::Binary(frame) => lines.frame(*at, &frame),
            }
            .map_err(drop),
            (Line::Datagram { .. }, None) => Err(()),
        };
        self.keep(sent);
    }

    fn speak(&mut self, protocol: &str) {
        self.two = protocol != wire::PROTOCOL;
        self.three = protocol == wire::PROTOCOL3;
    }

    fn greet(&mut self, state: &State, lines: &mut Option<Lines>, protocol: &'static str) {
        if let Line::Datagram { asked, .. } = &mut self.line {
            *asked = true;
            self.speak(protocol);
            let hello = Message::Text(hello(state, protocol).to_string());
            self.send(hello, lines, state.planted);
        }
    }

    fn next(&mut self, lines: &mut Option<Lines>) -> Result<Got, Fault> {
        match (&mut self.line, lines) {
            (Line::Stream(stream), _) => match stream.request {
                None => stream.reader.read(&mut stream.tls),
                Some(_) => Err(datagram::waiting()),
            },
            (Line::Datagram { at, .. }, Some(lines)) => lines.read(*at),
            (Line::Datagram { .. }, None) => Err(Fault::Ended),
        }
    }

    fn answer(&mut self, opcode: u8, payload: Vec<u8>) {
        if let Line::Stream(stream) = &mut self.line {
            stream.push(opcode, Body::Bytes(payload));
        }
    }
}

struct Relay {
    tls: Arc<ServerConfig>,
    state: State,
    conns: BTreeMap<u64, Box<Conn>>,
    ready: Ready,
    touched: Vec<u64>,
    unread: Vec<u64>,
    unjoined: BTreeSet<u64>,
    accepted: u64,
    connections: usize,
    lines: Option<Lines>,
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
        let Bounds {
            largest,
            most_waiting,
        } = bounds(&self.state);
        let fd = socket_of(&stream);
        let mut stream = Stream {
            fd,
            tls: StreamOwned::new(tls, stream),
            request: Some(Vec::new()),
            reader: ws::Reader::new(true, largest, largest),
            out: VecDeque::new(),
            out_at: 0,
            out_bytes: 0,
            outbox: most_waiting,
            watched_out: false,
        };
        stream.reader.unmasks = self.state.planted != Some(Planted::SkipsUnmasking);
        let mut conn = Conn::new(Line::Stream(Box::new(stream)));
        conn.shake(&self.state);
        if self.ready.watch(fd, n, true, false).is_ok() {
            self.conns.insert(n, Box::new(conn));
            self.touched.push(n);
        }
    }

    fn receive(&mut self, turn: &mut Vec<u64>) {
        let room = self.connections.saturating_sub(self.conns.len());
        let Some(lines) = &mut self.lines else {
            return;
        };
        for (n, at) in lines.receive(&mut self.accepted, room, turn) {
            let line = Line::Datagram { at, asked: false };
            self.conns.insert(n, Box::new(Conn::new(line)));
            turn.push(n);
        }
    }

    fn wait(&self, now: Instant, listen_from: Instant) -> Option<Duration> {
        if self.state.planted == Some(Planted::BusyPoll) {
            return Some(BUSY_POLL);
        }
        if !self.unread.is_empty() {
            return Some(Duration::ZERO);
        }
        let first = self.unjoined.first().and_then(|n| self.conns.get(n));
        let due = first.map(|c| c.opened + JOIN_WITHIN).into_iter();
        let due = due.chain((listen_from > now).then_some(listen_from));
        let due = due.chain(self.lines.as_ref().and_then(Lines::due)).min();
        due.map(|at| at.saturating_duration_since(now))
    }

    fn read(&mut self, n: u64) {
        let Relay {
            conns,
            state,
            lines,
            ..
        } = self;
        let Some(conn) = conns.get_mut(&n).filter(|c| c.gone.is_none()) else {
            return;
        };
        self.touched.push(n);
        conn.shake(state);
        conn.flush();
        conn.unread = false;
        for turn in 1..=MESSAGES_A_TURN {
            if conn.gone.is_some() {
                return;
            }
            match conn.next(lines) {
                Ok(Got::Text(text)) if matches!(conn.line, Line::Datagram { asked: false, .. }) => {
                    match datagram::asked(&text) {
                        Some(wire::PROTOCOL3) if state.planted == Some(Planted::SpeaksNoRelay3) => {
                            conn.greet(state, lines, wire::PROTOCOL)
                        }
                        Some(protocol) => conn.greet(state, lines, protocol),
                        None => conn.gone = Some("left"),
                    }
                }
                Ok(Got::Text(text)) => {
                    log(state, n, &text, text.as_bytes());
                    let message = serde_json::from_str::<Value>(&text);
                    let finding =
                        conn.three && message.as_ref().is_ok_and(|m| m.get("find").is_some());
                    if conn.rate.passed(state, state.limits.frames_per_s) {
                        conn.gone = Some("rate");
                    } else if finding && conn.finds.passed(state, state.finds_per_s) {
                        conn.gone = Some(FINDS);
                    } else if let (true, Ok(message)) = (finding, &message) {
                        find(state, &message["find"], n, conn);
                    } else if let (true, Ok(Some(card)), Some(seat)) =
                        (conn.three, message.as_ref().map(|m| m.get("card")), conn.seat)
                    {
                        hand_card(state, card, seat);
                    } else if let Ok(message) = message {
                        let two = conn.two;
                        let (seat, knocked, was) = (&mut conn.seat, &mut conn.knocked, conn.found);
                        control(state, &message, n, seat, knocked, &mut conn.found, two);
                        let joined = conn.seat.map(|(game, _)| game).or(conn.knocked);
                        if let (Some(was), Some(game)) = (was, joined) {
                            if was != game {
                                release(state, was, n);
                                conn.found = None;
                            }
                        }
                    }
                }
                Ok(Got::Binary(frame)) => {
                    log(state, n, r#"{"forward":0}"#, &frame);
                    if conn.rate.passed(state, state.limits.frames_per_s) {
                        conn.gone = Some("rate");
                    } else if let Some((game, player)) = conn.seat {
                        forward(state, game, player, &Rc::new(frame), conn.two);
                    }
                }
                Ok(Got::Ping(payload)) => {
                    conn.answer(ws::PONG, payload);
                    conn.flush();
                }
                Ok(Got::Close(payload)) => {
                    conn.answer(ws::CLOSE, payload);
                    conn.gone = Some("left");
                }
                Err(fault) if fault.waits() => return,
                Err(Fault::Size) => conn.gone = Some("size"),
                Err(_) => conn.gone = Some("left"),
            }
            conn.unread = turn == MESSAGES_A_TURN;
        }
    }

    fn deliver(&mut self) {
        for (to, message) in std::mem::take(&mut self.state.out) {
            if let Some(conn) = self.conns.get_mut(&to) {
                answered(&message, &mut conn.seat, &mut conn.knocked);
                conn.send(message, &mut self.lines, self.state.planted);
                self.touched.push(to);
            }
        }
    }

    fn settle(&mut self, now: Instant) {
        let late = |n: &&u64| (self.conns.get(n)).is_some_and(|c| now >= c.opened + JOIN_WITHIN);
        let late = self.unjoined.iter().take_while(late);
        let mut touched = std::mem::take(&mut self.touched);
        touched.extend(late);
        touched.sort_unstable();
        touched.dedup();
        for n in touched.drain(..) {
            let Some(conn) = self.conns.get_mut(&n) else {
                continue;
            };
            let joined = conn.joined();
            if let (Line::Stream(stream), None) = (&mut conn.line, conn.gone) {
                let writes = stream.wants_out();
                if writes != stream.watched_out {
                    match self.ready.watch(stream.fd, n, true, writes) {
                        Ok(()) => stream.watched_out = writes,
                        Err(_) => conn.gone = Some("left"),
                    }
                }
            }
            if conn.gone.is_some() || (!joined && now >= conn.opened + JOIN_WITHIN) {
                self.unjoined.remove(&n);
                self.close(n);
                continue;
            }
            match joined {
                true => self.unjoined.remove(&n),
                false => self.unjoined.insert(n),
            };
            if conn.unread {
                self.unread.push(n);
            }
        }
        self.touched = touched;
    }

    fn close(&mut self, n: u64) {
        let Some(mut conn) = self.conns.remove(&n) else {
            return;
        };
        if let (Line::Stream(stream), Some(Planted::KeepsClosedBuffers)) =
            (&mut conn.line, self.state.planted)
        {
            std::mem::forget(std::mem::replace(
                &mut stream.reader,
                ws::Reader::new(true, 0, 0),
            ));
        }
        let reason = conn.gone.unwrap_or(UNJOINED);
        if let Some(held) = conn.knocked.and_then(|g| self.state.matches.get_mut(&g)) {
            held.knocking.retain(|_, knocker| *knocker != n);
        }
        if let Some(game) = conn.found {
            release(&mut self.state, game, n);
        }
        if reason == FINDS {
            let closed = json!({"closed": {"reason": FINDS}}).to_string();
            let _ = match (&mut conn.line, &mut self.lines) {
                (Line::Stream(stream), _) => stream.send(Message::Text(closed)),
                (Line::Datagram { at, .. }, Some(lines)) => lines.tell(*at, closed).map_err(drop),
                (Line::Datagram { .. }, None) => Ok(()),
            };
        }
        if let Some((game, player)) = conn.seat {
            leave(&mut self.state, game, player, reason);
        }
        // A copy that left gets the relay's close back once its seat is gone; one closed for its
        // limits is closed here.
        match (conn.line, &mut self.lines) {
            (Line::Stream(stream), _) => stream.end(reason),
            (Line::Datagram { at, .. }, Some(lines)) => lines.close(at, reason),
            (Line::Datagram { .. }, None) => {}
        }
    }

    fn is_empty(&self) -> bool {
        self.conns.is_empty() && self.lines.as_ref().is_none_or(Lines::is_empty)
    }

    fn rest(&mut self) {
        self.conns = BTreeMap::new();
        if self.state.planted != Some(Planted::KeepsClosedRooms) {
            self.state.matches = BTreeMap::new();
            self.state.rooms = BTreeMap::new();
        }
        self.state.out = Vec::new();
        self.unjoined = BTreeSet::new();
        self.touched = Vec::new();
        self.unread = Vec::new();
        if let Some(lines) = &mut self.lines {
            lines.rest();
        }
        #[cfg(unix)]
        crate::memory::give_back();
    }
}

fn upgrade(request: &str, state: &State) -> Option<(String, &'static str)> {
    let speaks_three = state.planted != Some(Planted::SpeaksNoRelay3);
    let three = ws::upgrade(request, wire::SUBPROTOCOL3);
    if let (Some((response, true)), true) = (three, speaks_three) {
        return Some((response, wire::PROTOCOL3));
    }
    let (response, two) = ws::upgrade(request, wire::SUBPROTOCOL2)?;
    let protocol = if two { wire::PROTOCOL2 } else { wire::PROTOCOL };
    Some((response, protocol))
}

pub fn tls(cert: &str, key: &str) -> Result<ServerConfig, String> {
    let chain = CertificateDer::pem_file_iter(cert)
        .and_then(|certs| certs.collect::<Result<Vec<_>, _>>())
        .map_err(|e| format!("{cert}: {e}"))?;
    let key = PrivateKeyDer::from_pem_file(key).map_err(|e| format!("{key}: {e}"))?;
    ServerConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .with_safe_default_protocol_versions()
        .map_err(|e| e.to_string())?
        .with_no_client_auth()
        .with_single_cert(chain, key)
        .map_err(|e| e.to_string())
}

fn bounds(state: &State) -> Bounds {
    let frame_bytes = state.limits.frame_bytes as usize;
    Bounds {
        largest: match state.planted {
            Some(Planted::NoLimits | Planted::AcceptsOversizedFrames) => usize::MAX,
            _ => frame_bytes,
        },
        most_waiting: match state.planted {
            Some(Planted::UnboundedOutbox) => usize::MAX,
            _ => OUTBOX_BYTES.max(2 * frame_bytes),
        },
    }
}

/// Serves relay@1 on `listener` until the process is stopped.
pub fn serve(
    listener: TcpListener,
    tls: ServerConfig,
    planted: Option<Planted>,
    settings: Settings,
) {
    let Ok(ready) = Ready::new() else {
        return;
    };
    if listener.set_nonblocking(true).is_err() {
        return;
    }
    let state = State {
        matches: BTreeMap::new(),
        rooms: BTreeMap::new(),
        planted,
        limits: settings.limits,
        finds_per_s: settings.finds_per_s,
        crossed: false,
        out: Vec::new(),
    };
    let lines = settings
        .datagrams
        .and_then(|socket| Lines::new(socket, &tls, bounds(&state)));
    let mut relay = Relay {
        lines,
        tls: Arc::new(tls),
        state,
        conns: BTreeMap::new(),
        ready,
        touched: Vec::new(),
        unread: Vec::new(),
        unjoined: BTreeSet::new(),
        accepted: 0,
        connections: settings.connections,
    };
    if let Some(lines) = &relay.lines {
        let watched = relay.ready.watch(lines.socket(), DATAGRAMS, true, false);
        if watched.is_err() {
            return;
        }
    }
    let scans = matches!(planted, Some(Planted::BusyPoll | Planted::ScansEverySocket));
    let mut listen_from = Instant::now();
    let mut listening = false;
    let mut turn = Vec::new();
    #[cfg(unix)]
    crate::memory::serving();
    loop {
        let now = Instant::now();
        if listening != (now >= listen_from) {
            let watched = relay
                .ready
                .watch(socket_of(&listener), LISTENER, !listening, false);
            if watched.is_err() {
                return;
            }
            listening = !listening;
        }
        let wait = relay.wait(now, listen_from);
        turn.append(&mut relay.unread);
        relay.ready.wait(wait, &mut turn);
        turn.sort_unstable();
        turn.dedup();
        if turn.last() == Some(&LISTENER) {
            turn.pop();
            if !relay.accept(&listener) {
                listen_from = Instant::now() + ACCEPT_AGAIN_AFTER;
            }
        }
        let held = !relay.is_empty();
        if turn.last() == Some(&DATAGRAMS) {
            turn.pop();
            relay.receive(&mut turn);
        }
        if let Some(lines) = &mut relay.lines {
            lines.expire(Instant::now(), &mut turn);
        }
        turn.sort_unstable();
        turn.dedup();
        if scans {
            turn = relay.conns.keys().copied().collect();
        }
        for n in turn.drain(..) {
            relay.read(n);
        }
        loop {
            relay.deliver();
            relay.settle(Instant::now());
            if relay.state.out.is_empty() {
                break;
            }
        }
        if let Some(lines) = &mut relay.lines {
            lines.send(Instant::now());
        }
        if held && relay.is_empty() {
            turn = Vec::new();
            relay.rest();
        }
    }
}

fn hello(state: &State, asked: &str) -> Value {
    let (protocol, digest) = match state.planted {
        _ if asked != wire::PROTOCOL => (asked.to_string(), wire::digest_of(asked)),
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
        if asked == wire::PROTOCOL3 {
            hello["limits"]["finds_per_s"] = json!(state.finds_per_s);
        }
    }
    json!({ "hello": hello })
}

#[derive(Default)]
struct Rate {
    start: Option<Instant>,
    counted: wire::Rate,
}

impl Rate {
    fn passed(&mut self, state: &State, per_s: u64) -> bool {
        let start = *self.start.get_or_insert_with(Instant::now);
        let second = start.elapsed().as_secs();
        self.counted.passed(second, per_s) && state.planted != Some(Planted::NoLimits)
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
    found: &mut Option<MatchId>,
    two: bool,
) {
    let State {
        matches,
        out,
        planted,
        ..
    } = state;
    let text = |v: Value| Message::Text(v.to_string());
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
            Entry::Vacant(at) => at.insert(Held::new(game, players as u8, min)),
        };
        if !held.sized {
            held.size(players as u8, min);
        }
        let mine = held
            .held_for
            .iter()
            .find(|(_, c)| **c == conn)
            .map(|(p, _)| *p);
        let free = mine.or_else(|| (0..held.players).find(|p| held.free(*p)));
        let running = match held.min {
            Some(_) => !held.started.is_empty(),
            None => held.forwarded,
        };
        let begun = running
            || (!held.started.is_empty() && *planted != Some(Planted::JoinsAfterStartBeforeFrame));
        let player = match (free, begun) {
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
                let started =
                    (running || free.is_some()) && *planted != Some(Planted::FullAfterFirstFrame);
                let why = if started { "started" } else { "full" };
                out.push((conn, text(json!({"refused": why}))));
                return;
            }
        };
        held.seats[player] = Some(conn);
        held.held_for.remove(&(player as u8));
        *seat = Some((game, player as u8));
        *found = None;
        out.push((conn, text(json!({"joined": {"player": player}}))));
        for (from, start) in &held.cards {
            let card = json!({"card": {"match": wire::hex(&game), "start": start, "from": from}});
            out.push((conn, text(card)));
        }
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
                    out.push((*to, Message::Text(text.clone())));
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

/// A frame goes to the sender's match's other copies alone; on relay@1, only if it names its seat.
fn forward(state: &mut State, game: MatchId, from: u8, frame: &Rc<Vec<u8>>, two: bool) {
    let seat_checked = state.planted != Some(Planted::SkipsSeatCheck);
    if frame.len() < wire::HEADER || !(two || frame[16] == from || !seat_checked) {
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
    let mut hand = |held: &Held| {
        for (player, to) in held.seats.iter().enumerate() {
            if let (Some(to), true) = (to, player != from as usize) {
                out.push((*to, Message::Binary(frame.clone())));
            }
        }
    };
    hand(held);
    if *planted == Some(Planted::ForwardsBySeatAlone) {
        let others = matches.iter().filter(|(id, _)| **id != game);
        others.for_each(|(_, other)| hand(other));
    }
    if *planted == Some(Planted::ForwardsToOtherMatch) && !*crossed {
        if let Some((_, other)) = matches
            .iter()
            .find(|(id, h)| **id != game && h.seats.iter().any(Option::is_some))
        {
            for to in other.seats.iter().flatten() {
                out.push((*to, Message::Binary(frame.clone())));
            }
            *crossed = true;
        }
    }
}

/// A copy's seat goes; the match's other copies hear why, and a match with no copy left is gone.
fn leave(state: &mut State, game: MatchId, player: u8, reason: &str) {
    let State { matches, out, .. } = &mut *state;
    let Some(held) = matches.get_mut(&game) else {
        return;
    };
    held.seats[player as usize] = None;
    held.cards.remove(&player);
    let closed = json!({"closed": {"match": wire::hex(&game), "player": player, "reason": reason}});
    held.tell(out, &closed);
    // #278: a room's lobby hears who is still seated.
    if held.min.is_some() && held.started.is_empty() {
        let seated = json!({"seated": {"match": wire::hex(&game), "seats": held.taken()}});
        held.tell(out, &seated);
    }
    if held.seats.iter().all(Option::is_none) && held.held_for.is_empty() {
        forget(state, game);
    }
}

fn hand_card(state: &mut State, card: &Value, (game, from): (MatchId, u8)) {
    let named = card["match"].as_str().and_then(wire::match_id);
    let start = card["start"].as_str().filter(|s| !s.is_empty() && named == Some(game));
    let held = state.matches.get_mut(&game).filter(|h| h.card.is_some());
    let (Some(start), Some(held)) = (start, held) else {
        return;
    };
    held.cards.insert(from, start.to_string());
    let handed = json!({"card": {"match": wire::hex(&game), "start": start, "from": from}});
    for (seat, to) in held.seats.iter().enumerate() {
        if let (Some(to), true) = (to, seat != from as usize) {
            state.out.push((*to, Message::Text(handed.to_string())));
        }
    }
}

fn forget(state: &mut State, game: MatchId) {
    if state.planted == Some(Planted::KeepsClosedRooms) {
        return;
    }
    let Some(card) = state.matches.remove(&game).and_then(|held| held.card) else {
        return;
    };
    if let Entry::Occupied(mut rooms) = state.rooms.entry(card) {
        rooms.get_mut().retain(|g| *g != game);
        if rooms.get().is_empty() {
            rooms.remove();
        }
    }
}

fn release(state: &mut State, game: MatchId, conn: u64) {
    let Some(held) = state.matches.get_mut(&game) else {
        return;
    };
    held.held_for.retain(|_, c| *c != conn);
    if held.seats.iter().all(Option::is_none) && held.held_for.is_empty() {
        forget(state, game);
    }
}

fn card_of(text: &str) -> Option<Card> {
    let lower = |b: u8| matches!(b, b'0'..=b'9' | b'a'..=b'f');
    if text.len() != 64 || !text.bytes().all(lower) {
        return None;
    }
    let mut card = [0; 32];
    for (i, byte) in card.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[2 * i..2 * i + 2], 16).ok()?;
    }
    Some(card)
}

fn drawn(state: &State) -> Option<MatchId> {
    let random = ring::rand::SystemRandom::new();
    loop {
        let mut game = [0; 16];
        ring::rand::SecureRandom::fill(&random, &mut game).ok()?;
        if !state.matches.contains_key(&game) {
            return Some(game);
        }
    }
}

fn find(state: &mut State, asked: &Value, n: u64, conn: &mut Conn) {
    if conn.seat.is_some() || conn.knocked.is_some() {
        return;
    }
    let Some(card) = asked["card"].as_str().and_then(card_of) else {
        state
            .out
            .push((n, Message::Text(json!({"refused": "card"}).to_string())));
        return;
    };
    if let Some(game) = conn.found.take() {
        release(state, game, n);
    }
    let arrival = state.planted == Some(Planted::SeatsByArrival);
    let every: Vec<MatchId> = if arrival {
        state.rooms.values().flatten().copied().collect()
    } else {
        state.rooms.get(&card).cloned().unwrap_or_default()
    };
    let rooms = every.iter();
    let open = rooms.filter_map(|game| {
        let held = state.matches.get(game).filter(|h| h.started.is_empty())?;
        Some((*game, (0..held.players).find(|p| held.free(*p))?))
    });
    let room = open.min_by_key(|(_, seat)| *seat);
    let (game, seat) = match room {
        Some(room) => room,
        None => {
            let Some(game) = drawn(state) else {
                return;
            };
            let mut held = Held::new(game, 8, None);
            (held.card, held.sized) = (Some(card), false);
            state.matches.insert(game, held);
            state.rooms.entry(card).or_default().push(game);
            (game, 0)
        }
    };
    if let Some(held) = state.matches.get_mut(&game) {
        held.held_for.insert(seat, n);
    }
    conn.found = Some(game);
    let found = json!({"found": {"match": wire::hex(&game), "seat": seat}});
    state.out.push((n, Message::Text(found.to_string())));
}
