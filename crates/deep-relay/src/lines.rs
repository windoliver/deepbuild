use std::collections::{BTreeMap, BTreeSet};
use std::io::ErrorKind;
use std::net::{SocketAddr, UdpSocket};
use std::sync::Arc;
use std::time::Instant;

use quinn_proto::crypto::rustls::{HandshakeData, QuicServerConfig};
use quinn_proto::{
    Connection, ConnectionHandle, DatagramEvent, Dir, Endpoint, EndpointConfig, Event, Incoming,
    ServerConfig, StreamEvent, StreamId, VarInt,
};

use crate::datagram::{self, take, waiting, Channel};
use crate::host::{socket_of, Socket};
use crate::webtransport;
use crate::ws::{Fault, Got};

const PACKETS_A_TURN: usize = 256;

pub struct Bounds {
    pub largest: usize,
    pub most_waiting: usize,
}

pub struct Lines {
    socket: UdpSocket,
    config: Arc<EndpointConfig>,
    server: Arc<ServerConfig>,
    endpoint: Endpoint,
    bounds: Bounds,
    lines: BTreeMap<ConnectionHandle, Line>,
    due: BTreeSet<(Instant, ConnectionHandle)>,
    touched: Vec<ConnectionHandle>,
    packet: Vec<u8>,
}

struct Line {
    conn: Connection,
    copy: u64,
    due: Option<Instant>,
    stage: Stage,
    lost: bool,
}

enum Stage {
    Shaking,
    Session(Session),
    Open(Channel),
}

#[derive(Default)]
struct Session {
    heads: BTreeMap<StreamId, Vec<u8>>,
    of: Option<StreamId>,
}

impl Lines {
    pub fn new(socket: UdpSocket, tls: &rustls::ServerConfig, bounds: Bounds) -> Option<Lines> {
        socket.set_nonblocking(true).ok()?;
        let mut tls = tls.clone();
        tls.alpn_protocols = vec![
            datagram::NAME.as_bytes().to_vec(),
            webtransport::APPLICATION.to_vec(),
        ];
        let crypto = QuicServerConfig::try_from(tls).ok()?;
        let mut server = ServerConfig::with_crypto(Arc::new(crypto));
        server.transport_config(datagram::transport(true));
        let config = Arc::new(EndpointConfig::default());
        let server = Arc::new(server);
        Some(Lines {
            endpoint: Endpoint::new(config.clone(), Some(server.clone()), false, None),
            socket,
            config,
            server,
            bounds,
            lines: BTreeMap::new(),
            due: BTreeSet::new(),
            touched: Vec::new(),
            packet: Vec::new(),
        })
    }

    pub fn socket(&self) -> Socket {
        socket_of(&self.socket)
    }

    pub fn is_empty(&self) -> bool {
        self.lines.is_empty()
    }

    pub fn due(&self) -> Option<Instant> {
        self.due.first().map(|(at, _)| *at)
    }

    pub fn rest(&mut self) {
        self.endpoint = Endpoint::new(self.config.clone(), Some(self.server.clone()), false, None);
        self.touched = Vec::new();
        self.packet = Vec::new();
    }

    pub fn receive(
        &mut self,
        accepted: &mut u64,
        mut room: usize,
        turn: &mut Vec<u64>,
    ) -> Vec<(u64, ConnectionHandle)> {
        let mut opened = Vec::new();
        let mut bytes = [0; datagram::PACKET_BYTES];
        for _ in 0..PACKETS_A_TURN {
            let (size, from) = match self.socket.recv_from(&mut bytes) {
                Ok(got) => got,
                Err(e) if e.kind() == ErrorKind::WouldBlock => break,
                Err(_) => continue,
            };
            let now = Instant::now();
            self.packet.clear();
            let packet = (&bytes[..size]).into();
            let endpoint = &mut self.endpoint;
            match endpoint.handle(now, from, None, None, packet, &mut self.packet) {
                Some(DatagramEvent::ConnectionEvent(at, event)) => {
                    if let Some(line) = self.lines.get_mut(&at) {
                        line.conn.handle_event(event);
                        line.advance(&self.bounds);
                        turn.push(line.copy);
                        self.touched.push(at);
                    }
                }
                Some(DatagramEvent::NewConnection(incoming)) if room == 0 => {
                    let refusal = self.endpoint.refuse(incoming, &mut self.packet);
                    self.answer(refusal.destination, refusal.size);
                }
                Some(DatagramEvent::NewConnection(incoming)) => {
                    if let Some(at) = self.accept(incoming, *accepted, now) {
                        opened.push((*accepted, at));
                        *accepted += 1;
                        room -= 1;
                    }
                }
                Some(DatagramEvent::Response(answer)) => {
                    self.answer(answer.destination, answer.size);
                }
                None => {}
            }
        }
        opened
    }

    fn accept(&mut self, incoming: Incoming, copy: u64, now: Instant) -> Option<ConnectionHandle> {
        match (self.endpoint).accept(incoming, now, &mut self.packet, None) {
            Ok((at, conn)) => {
                let mut line = Line {
                    conn,
                    copy,
                    due: None,
                    stage: Stage::Shaking,
                    lost: false,
                };
                line.advance(&self.bounds);
                self.lines.insert(at, line);
                self.touched.push(at);
                Some(at)
            }
            Err(refused) => {
                if let Some(answer) = refused.response {
                    self.answer(answer.destination, answer.size);
                }
                None
            }
        }
    }

    fn answer(&self, to: SocketAddr, size: usize) {
        let _ = self.socket.send_to(&self.packet[..size], to);
    }

    pub fn expire(&mut self, now: Instant, turn: &mut Vec<u64>) {
        while self.due().is_some_and(|due| due <= now) {
            let Some((_, at)) = self.due.pop_first() else {
                return;
            };
            if let Some(line) = self.lines.get_mut(&at) {
                line.due = None;
                line.conn.handle_timeout(now);
                line.advance(&self.bounds);
                turn.push(line.copy);
                self.touched.push(at);
            }
        }
    }

    fn channel(&mut self, at: ConnectionHandle) -> Option<(&mut Channel, &mut Connection, bool)> {
        self.touched.push(at);
        let line = self.lines.get_mut(&at)?;
        match &mut line.stage {
            Stage::Open(channel) => Some((channel, &mut line.conn, line.lost)),
            _ => None,
        }
    }

    pub fn read(&mut self, at: ConnectionHandle) -> Result<Got, Fault> {
        let opening = self.lines.get(&at).is_some_and(|line| !line.lost);
        match self.channel(at) {
            Some((channel, conn, lost)) => match channel.read(conn) {
                Err(fault) if fault.waits() && lost => Err(Fault::Ended),
                got => got,
            },
            None if opening => Err(waiting()),
            None => Err(Fault::Ended),
        }
    }

    pub fn control(&mut self, at: ConnectionHandle, text: String) -> Result<(), Fault> {
        match self.channel(at) {
            Some((channel, conn, _)) => channel.control(conn, text),
            None => Ok(()),
        }
    }

    pub fn tell(&mut self, at: ConnectionHandle, text: String) -> Result<(), Fault> {
        self.control(at, text)?;
        self.settle(at, Instant::now());
        Ok(())
    }

    pub fn frame(&mut self, at: ConnectionHandle, frame: &[u8]) -> Result<(), Fault> {
        match self.channel(at) {
            Some((channel, conn, _)) => channel.frame(conn, frame),
            None => Ok(()),
        }
    }

    pub fn streamed_frame(&mut self, at: ConnectionHandle, frame: &[u8]) -> Result<(), Fault> {
        match self.channel(at) {
            Some((channel, conn, _)) => channel.streamed_frame(conn, frame),
            None => Ok(()),
        }
    }

    pub fn close(&mut self, at: ConnectionHandle, reason: &'static str) {
        if let Some(line) = self.lines.get_mut(&at) {
            let reason = reason.as_bytes().into();
            line.conn.close(Instant::now(), VarInt::from_u32(0), reason);
            self.touched.push(at);
        }
    }

    pub fn send(&mut self, now: Instant) {
        let mut touched = std::mem::take(&mut self.touched);
        touched.sort_unstable();
        touched.dedup();
        for at in touched.drain(..) {
            self.settle(at, now);
        }
        self.touched = touched;
    }

    fn settle(&mut self, at: ConnectionHandle, now: Instant) {
        let Some(line) = self.lines.get_mut(&at) else {
            return;
        };
        loop {
            self.packet.clear();
            while let Some(packet) = line.conn.poll_transmit(now, 1, &mut self.packet) {
                let bytes = &self.packet[..packet.size];
                let _ = self.socket.send_to(bytes, packet.destination);
                self.packet.clear();
            }
            let mut answered = false;
            while let Some(event) = line.conn.poll_endpoint_events() {
                if let Some(answer) = self.endpoint.handle_event(at, event) {
                    line.conn.handle_event(answer);
                    answered = true;
                }
            }
            if !answered {
                break;
            }
        }
        let due = line.conn.poll_timeout();
        if line.due != due {
            if let Some(was) = line.due {
                self.due.remove(&(was, at));
            }
            if let Some(due) = due {
                self.due.insert((due, at));
            }
            line.due = due;
        }
        if line.conn.is_drained() {
            if let Some(due) = line.due {
                self.due.remove(&(due, at));
            }
            self.lines.remove(&at);
        }
    }
}

impl Line {
    fn advance(&mut self, bounds: &Bounds) {
        while let Some(event) = self.conn.poll() {
            match event {
                Event::Connected => self.connected(),
                Event::ConnectionLost { .. } => self.lost = true,
                Event::Stream(StreamEvent::Opened { dir }) => {
                    while let Some(stream) = self.conn.streams().accept(dir) {
                        self.readable(stream, bounds);
                    }
                }
                Event::Stream(StreamEvent::Readable { id }) => self.readable(id, bounds),
                Event::Stream(StreamEvent::Writable { .. }) => {
                    if let Stage::Open(channel) = &mut self.stage {
                        self.lost |= channel.flush(&mut self.conn).is_err();
                    }
                }
                _ => {}
            }
        }
    }

    fn connected(&mut self) {
        let shaken = self.conn.crypto_session().handshake_data();
        let shaken = shaken.and_then(|data| data.downcast::<HandshakeData>().ok());
        let protocol = shaken.and_then(|data| data.protocol);
        if protocol.as_deref() != Some(webtransport::APPLICATION) {
            return;
        }
        self.stage = Stage::Session(Session::default());
        if let Some(control) = self.conn.streams().open(Dir::Uni) {
            let _ = (self.conn.send_stream(control)).write(&webtransport::control_stream());
        }
    }

    fn readable(&mut self, stream: StreamId, bounds: &Bounds) {
        let channel = |stream| Channel::new(stream, bounds.largest, bounds.most_waiting);
        match &mut self.stage {
            Stage::Shaking => {
                if stream.dir() == Dir::Bi {
                    self.stage = Stage::Open(channel(stream));
                }
            }
            Stage::Open(channel) => {
                if channel.stream != stream {
                    let open = take(&mut self.conn, stream, &mut Vec::new(), usize::MAX);
                    self.lost |= !open && channel.session == Some(stream);
                }
            }
            Stage::Session(_) if stream.dir() == Dir::Uni => {
                take(&mut self.conn, stream, &mut Vec::new(), usize::MAX);
            }
            Stage::Session(session) => {
                let head = session.heads.entry(stream).or_default();
                let open = take(&mut self.conn, stream, head, webtransport::HEAD_BYTES);
                if !open || head.len() >= webtransport::HEAD_BYTES {
                    self.lost = true;
                    return;
                }
                if session.of.is_none() {
                    match webtransport::asks_a_session(head) {
                        Some(true) => {
                            session.of = Some(stream);
                            let accepted = webtransport::accepted();
                            let _ = self.conn.send_stream(stream).write(&accepted);
                        }
                        Some(false) => self.lost = true,
                        None => {}
                    }
                }
                let Some(of) = session.of else { return };
                let first = session.heads.iter().find_map(|(stream, head)| {
                    let held = webtransport::in_session(head, of.into())?;
                    Some((*stream, held.to_vec()))
                });
                if let Some((stream, held)) = first {
                    self.stage = Stage::Open(channel(stream).in_session(of, held));
                }
            }
        }
    }
}
