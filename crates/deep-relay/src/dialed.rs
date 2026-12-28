use std::collections::VecDeque;
use std::io::{self, ErrorKind};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, UdpSocket};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use quinn_proto::crypto::rustls::QuicClientConfig;
use quinn_proto::{
    ClientConfig, Connection, ConnectionHandle, DatagramEvent, Endpoint, EndpointConfig, Event,
    StreamEvent, VarInt,
};

use crate::datagram::{self, Channel};
use crate::ws::{Fault, Got};

const LOOKS_EVERY: Duration = Duration::from_millis(50);
const LEAST_WAIT: Duration = Duration::from_millis(1);
const PACKETS_BEFORE_A_LOOK: usize = 64;

pub struct Dialed {
    line: Arc<Line>,
}

struct Line {
    socket: UdpSocket,
    state: Mutex<State>,
    changed: Condvar,
}

struct State {
    endpoint: Endpoint,
    at: ConnectionHandle,
    conn: Connection,
    channel: Option<Channel>,
    ask: Option<String>,
    largest: usize,
    got: VecDeque<Got>,
    ended: Option<String>,
    dropped: bool,
    packet: Vec<u8>,
}

impl Dialed {
    pub fn open(
        relay: SocketAddr,
        name: &str,
        tls: rustls::ClientConfig,
        ask: String,
        largest: usize,
    ) -> Result<Dialed, String> {
        let socket = socket_to(relay).map_err(|e| e.to_string())?;
        let mut tls = tls;
        tls.alpn_protocols = vec![datagram::NAME.as_bytes().to_vec()];
        let crypto = QuicClientConfig::try_from(tls).map_err(|e| e.to_string())?;
        let mut config = ClientConfig::new(Arc::new(crypto));
        config.transport_config(datagram::transport(false));
        let mut endpoint = Endpoint::new(Arc::new(EndpointConfig::default()), None, false, None);
        let (at, conn) =
            (endpoint.connect(Instant::now(), config, relay, name)).map_err(|e| e.to_string())?;
        let line = Arc::new(Line {
            socket,
            state: Mutex::new(State {
                endpoint,
                at,
                conn,
                channel: None,
                ask: Some(ask),
                largest,
                got: VecDeque::new(),
                ended: None,
                dropped: false,
                packet: Vec::new(),
            }),
            changed: Condvar::new(),
        });
        line.state().send(&line.socket);
        let reader = line.clone();
        std::thread::Builder::new()
            .name("relay-datagram".into())
            .spawn(move || reader.run())
            .map_err(|e| e.to_string())?;
        Ok(Dialed { line })
    }

    pub fn local_ip(&self) -> Option<IpAddr> {
        self.line.socket.local_addr().ok().map(|a| a.ip())
    }

    pub fn needlessly_streamed(&self) -> usize {
        let state = self.line.state();
        (state.channel.as_ref()).map_or(0, Channel::needlessly_streamed)
    }

    pub fn control(&mut self, text: String) -> Result<(), Fault> {
        self.say(|channel, conn| channel.control(conn, text))
    }

    pub fn frame(&mut self, frame: &[u8]) -> Result<(), Fault> {
        self.say(|channel, conn| channel.frame(conn, frame))
    }

    fn say(
        &mut self,
        say: impl FnOnce(&mut Channel, &mut Connection) -> Result<(), Fault>,
    ) -> Result<(), Fault> {
        let mut state = self.line.state();
        let State {
            channel,
            conn,
            ended: None,
            ..
        } = &mut *state
        else {
            return Err(state.fault());
        };
        let Some(channel) = channel else {
            return Err(Fault::Protocol("a message before its stream opened"));
        };
        say(channel, conn)?;
        state.send(&self.line.socket);
        Ok(())
    }

    pub fn next(&mut self, wait: Duration) -> Result<Got, Fault> {
        let until = Instant::now() + wait;
        let mut state = self.line.state();
        loop {
            if let Some(got) = state.got.pop_front() {
                return Ok(got);
            }
            if state.ended.is_some() {
                return Err(state.fault());
            }
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Err(datagram::waiting());
            }
            let changed = self.line.changed.wait_timeout(state, left);
            state = changed.unwrap_or_else(PoisonError::into_inner).0;
        }
    }

    pub fn leave(&mut self) {
        let _ = self.say(|channel, conn| {
            channel.finish(conn);
            Ok(())
        });
    }
}

impl Drop for Dialed {
    fn drop(&mut self) {
        let mut state = self.line.state();
        state.dropped = true;
        (state.conn).close(Instant::now(), VarInt::from_u32(0), "left".into());
        state.send(&self.line.socket);
    }
}

fn socket_to(relay: SocketAddr) -> io::Result<UdpSocket> {
    let any: IpAddr = match relay {
        SocketAddr::V4(_) => Ipv4Addr::UNSPECIFIED.into(),
        SocketAddr::V6(_) => Ipv6Addr::UNSPECIFIED.into(),
    };
    let socket = UdpSocket::bind((any, 0))?;
    socket.connect(relay)?;
    Ok(socket)
}

impl Line {
    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn run(&self) {
        let mut bytes = [0; datagram::PACKET_BYTES];
        loop {
            let wait = {
                let mut state = self.state();
                state.expire(Instant::now());
                state.send(&self.socket);
                self.changed.notify_all();
                if state.dropped || state.ended.is_some() {
                    return;
                }
                state.wait(Instant::now())
            };
            let _ = self.socket.set_nonblocking(false);
            let _ = self.socket.set_read_timeout(Some(wait));
            for _ in 0..PACKETS_BEFORE_A_LOOK {
                match self.socket.recv(&mut bytes) {
                    Ok(size) => self.state().arrive(&bytes[..size]),
                    Err(e) if e.kind() == ErrorKind::ConnectionRefused => {
                        self.state().end("no answer on its UDP port".into());
                        break;
                    }
                    Err(_) => break,
                }
                let _ = self.socket.set_nonblocking(true);
            }
        }
    }
}

impl State {
    fn fault(&self) -> Fault {
        let why = self.ended.clone().unwrap_or_default();
        Fault::Io(io::Error::new(ErrorKind::ConnectionAborted, why))
    }

    fn end(&mut self, why: String) {
        self.ended.get_or_insert(why);
    }

    fn wait(&mut self, now: Instant) -> Duration {
        let due = self.conn.poll_timeout();
        let left = due.map_or(LOOKS_EVERY, |due| due.saturating_duration_since(now));
        left.clamp(LEAST_WAIT, LOOKS_EVERY)
    }

    fn expire(&mut self, now: Instant) {
        if self.conn.poll_timeout().is_some_and(|due| due <= now) {
            self.conn.handle_timeout(now);
            self.advance();
        }
    }

    fn arrive(&mut self, packet: &[u8]) {
        let (now, from) = (Instant::now(), self.conn.remote_address());
        self.packet.clear();
        let event = (self.endpoint).handle(now, from, None, None, packet.into(), &mut self.packet);
        if let Some(DatagramEvent::ConnectionEvent(_, event)) = event {
            self.conn.handle_event(event);
            self.advance();
        }
    }

    fn advance(&mut self) {
        while let Some(event) = self.conn.poll() {
            match event {
                Event::Connected => {
                    self.channel = Channel::opened(&mut self.conn, self.largest);
                    if let (Some(channel), Some(ask)) = (&mut self.channel, self.ask.take()) {
                        let _ = channel.control(&mut self.conn, ask);
                    }
                }
                Event::ConnectionLost { reason } => {
                    self.read();
                    self.end(reason.to_string());
                }
                Event::Stream(StreamEvent::Writable { .. }) => {
                    if let Some(channel) = &mut self.channel {
                        let _ = channel.flush(&mut self.conn);
                    }
                }
                _ => {}
            }
        }
        self.read();
    }

    fn read(&mut self) {
        let Some(channel) = &mut self.channel else {
            return;
        };
        loop {
            match channel.read(&mut self.conn) {
                Ok(got) => self.got.push_back(got),
                Err(fault) if fault.waits() => return,
                Err(fault) => return self.end(fault.to_string()),
            }
        }
    }

    fn send(&mut self, socket: &UdpSocket) {
        let now = Instant::now();
        loop {
            self.packet.clear();
            while let Some(packet) = self.conn.poll_transmit(now, 1, &mut self.packet) {
                let _ = socket.send(&self.packet[..packet.size]);
                self.packet.clear();
            }
            let mut answered = false;
            while let Some(event) = self.conn.poll_endpoint_events() {
                if let Some(answer) = self.endpoint.handle_event(self.at, event) {
                    self.conn.handle_event(answer);
                    answered = true;
                }
            }
            if !answered {
                return;
            }
        }
    }
}
