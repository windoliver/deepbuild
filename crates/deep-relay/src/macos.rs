//! The network seam's macOS backend (#140, #309): a copy's connection over https to the one relay
//! it was given, the hello check, joining and forwarding; and its session, relay@1's repeat rule,
//! which the network seam's suite plays through its local test relay. It never reaches another
//! host and never moves to another relay on its own.

use std::collections::BTreeMap;
use std::io::{self, ErrorKind, Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::Arc;
use std::time::{Duration, Instant};

use deep_canvas_seams::network::{Frame as WireFrame, Transport, Wire};
use deep_canvas_seams::Backend;
use ring::rand::{SecureRandom, SystemRandom};
use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, ServerName};
use rustls::{ClientConfig, ClientConnection, RootCertStore, StreamOwned};
use serde_json::Value;

use crate::datagram;
use crate::dialed::Dialed;
#[cfg(test)]
use crate::wire;
pub use crate::wire::{check_hello, check_hello_as, host, Limits};
use crate::ws::{self, Fault, Got};

pub const BACKEND: Backend = Backend {
    name: "network.macos",
    version: "1.0.0",
};

/// How long a copy waits to connect and for the relay's hello.
const OPEN: Duration = Duration::from_secs(10);
const DATAGRAM_OPEN: Duration = Duration::from_secs(2);
const FRAME_BYTES: usize = 16 << 20;
const MESSAGE_BYTES: usize = 64 << 20;
const RESPONSE_READ_BYTES: usize = 1024;

/// What arrived on a connection.
pub enum Event {
    /// A control message.
    Control(Value),
    /// A frame another copy of the match sent.
    Frame(Vec<u8>),
}

pub(crate) fn platform_authorities() -> RootCertStore {
    let mut roots = RootCertStore::empty();
    for cert in rustls_native_certs::load_native_certs().certs {
        // A platform certificate rustls can't read is left out; the handshake names the rest.
        let _ = roots.add(cert);
    }
    roots
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Over {
    Datagram,
    WebSocket,
}

impl Over {
    pub fn name(self) -> &'static str {
        match self {
            Over::Datagram => "datagram",
            Over::WebSocket => "websocket",
        }
    }

    pub fn named(name: &str) -> Option<Over> {
        [Over::Datagram, Over::WebSocket]
            .into_iter()
            .find(|over| over.name() == name)
    }
}

/// A copy's connection to its relay: a WebSocket over https.
pub struct Connection {
    line: Line,
    pub host: String,
}

enum Line {
    Datagram(Dialed),
    WebSocket(Box<Socket>),
}

struct Socket {
    tls: StreamOwned<ClientConnection, TcpStream>,
    reader: ws::Reader,
    random: SystemRandom,
}

struct Dialing {
    host: String,
    name: String,
    authority: String,
    addr: SocketAddr,
    config: ClientConfig,
}

impl Connection {
    /// Connects to the relay `relay` names, trusting the PEM authorities `ca`, and reads its hello.
    pub fn open(relay: &str, ca: &[u8]) -> Result<(Connection, Value), String> {
        let roots = RootCertStore::empty();
        Connection::open_with(relay, ca, roots, None, Over::WebSocket)
    }

    /// #549: a Join's connection, which trusts the platform's own authorities beside `ca`.
    pub fn open_for_join(
        relay: &str,
        ca: &[u8],
        protocol: Option<&str>,
    ) -> Result<(Connection, Value), String> {
        let dialing = Dialing::to(relay, ca, platform_authorities())?;
        Connection::hello(&dialing, protocol, Over::Datagram)
            .or_else(|_| Connection::hello(&dialing, protocol, Over::WebSocket))
    }

    pub fn over(&self) -> Over {
        match self.line {
            Line::Datagram(_) => Over::Datagram,
            Line::WebSocket(_) => Over::WebSocket,
        }
    }

    pub(crate) fn needlessly_streamed(&self) -> usize {
        match &self.line {
            Line::Datagram(dialed) => dialed.needlessly_streamed(),
            Line::WebSocket(_) => 0,
        }
    }

    /// The address this copy reaches the relay from, which a direct path listens on.
    pub fn local_ip(&self) -> Option<std::net::IpAddr> {
        match &self.line {
            Line::Datagram(dialed) => dialed.local_ip(),
            Line::WebSocket(socket) => socket.tls.sock.local_addr().ok().map(|a| a.ip()),
        }
    }

    pub fn open_to_host(host: &str, ca: &[u8]) -> Result<Connection, String> {
        Dialing::to(host, ca, platform_authorities())?.websocket(None)
    }

    pub(crate) fn open_with(
        relay: &str,
        ca: &[u8],
        roots: RootCertStore,
        protocol: Option<&str>,
        over: Over,
    ) -> Result<(Connection, Value), String> {
        Connection::hello(&Dialing::to(relay, ca, roots)?, protocol, over)
    }

    fn hello(
        dialing: &Dialing,
        protocol: Option<&str>,
        over: Over,
    ) -> Result<(Connection, Value), String> {
        let (mut conn, within) = match over {
            Over::Datagram => (dialing.datagram(protocol)?, DATAGRAM_OPEN),
            Over::WebSocket => (dialing.websocket(protocol)?, OPEN),
        };
        match conn.next(within)? {
            Some(Event::Control(hello)) if hello.get("hello").is_some() => {
                Ok((conn, hello["hello"].clone()))
            }
            _ => Err(conn.fail("sent no hello")),
        }
    }
}

impl Dialing {
    fn to(relay: &str, ca: &[u8], mut roots: RootCertStore) -> Result<Dialing, String> {
        let host = host(relay);
        let fail = |what: String| format!("the relay {host} {what}");
        for cert in CertificateDer::pem_slice_iter(ca) {
            let cert = cert.map_err(|e| format!("the authority for {host} can't be read: {e}"))?;
            roots
                .add(cert)
                .map_err(|e| format!("the authority for {host}: {e}"))?;
        }
        let config =
            ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
                .with_safe_default_protocol_versions()
                .map_err(|e| e.to_string())?
                .with_root_certificates(roots)
                .with_no_client_auth();
        let name = host.rsplit_once(':').map_or(host.as_str(), |(n, _)| n);
        // https's own port when the URL names none.
        let authority = if name == host {
            format!("{host}:443")
        } else {
            host.clone()
        };
        let addr: SocketAddr = authority
            .to_socket_addrs()
            .map_err(|e| fail(format!("can't be resolved: {e}")))?
            .next()
            .ok_or_else(|| fail("resolves to no address".into()))?;
        Ok(Dialing {
            name: name.to_string(),
            host,
            authority,
            addr,
            config,
        })
    }

    fn datagram(&self, protocol: Option<&str>) -> Result<Connection, String> {
        let ask = datagram::ask(protocol == Some(crate::wire::PROTOCOL2)).to_string();
        let config = self.config.clone();
        let dialed = Dialed::open(self.addr, &self.name, config, ask, FRAME_BYTES)
            .map_err(|e| format!("the relay {} can't be asked by datagram: {e}", self.host))?;
        Ok(Connection {
            line: Line::Datagram(dialed),
            host: self.host.clone(),
        })
    }

    fn websocket(&self, protocol: Option<&str>) -> Result<Connection, String> {
        let Dialing {
            host, authority, ..
        } = self;
        let fail = |what: String| format!("the relay {host} {what}");
        let server = ServerName::try_from(self.name.clone())
            .map_err(|e| fail(format!("isn't a host name: {e}")))?;
        let tcp = TcpStream::connect_timeout(&self.addr, OPEN)
            .map_err(|e| fail(format!("is unreachable at {authority}: {e}")))?;
        tcp.set_read_timeout(Some(OPEN))
            .map_err(|e| e.to_string())?;
        tcp.set_nodelay(true).map_err(|e| e.to_string())?;
        let config = Arc::new(self.config.clone());
        let tls = ClientConnection::new(config, server).map_err(|e| e.to_string())?;
        let mut tls = StreamOwned::new(tls, tcp);
        let random = SystemRandom::new();
        let mut nonce = [0; 16];
        (random.fill(&mut nonce)).map_err(|_| fail("can't be asked: no random key".into()))?;
        let key = ws::base64(&nonce);
        let refused = |what: String| fail(format!("refused the https connection: {what}"));
        // #277: relay@2 is asked for by its subprotocol, an HTTP token.
        let asked = (protocol == Some(crate::wire::PROTOCOL2)).then_some(crate::wire::SUBPROTOCOL2);
        let request = ws::request(host, &key, asked);
        let sent = tls.write_all(request.as_bytes()).and_then(|()| tls.flush());
        sent.map_err(|e| refused(e.to_string()))?;
        let mut response = Vec::new();
        let mut chunk = [0; RESPONSE_READ_BYTES];
        let end = loop {
            if let Some(end) = ws::head_end(&response) {
                break end;
            }
            if response.len() > ws::HEAD_BYTES {
                return Err(refused("an answer past its size limit".into()));
            }
            match tls.read(&mut chunk) {
                Ok(0) => return Err(refused("no answer".into())),
                Ok(n) => response.extend_from_slice(&chunk[..n]),
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(e) => return Err(refused(e.to_string())),
            }
        };
        let answer = std::str::from_utf8(&response[..end]).map_err(|e| refused(e.to_string()))?;
        ws::upgraded(answer, &key, asked).map_err(refused)?;
        let reader = ws::Reader::new(false, FRAME_BYTES, MESSAGE_BYTES).holding(&response[end..]);
        let socket = Socket {
            tls,
            reader,
            random,
        };
        Ok(Connection {
            line: Line::WebSocket(Box::new(socket)),
            host: host.clone(),
        })
    }
}

impl Socket {
    fn send(&mut self, opcode: u8, payload: &[u8]) -> Result<(), Fault> {
        let mut key = [0; 4];
        (self.random.fill(&mut key)).map_err(|_| io::Error::other("no random mask"))?;
        let frame = ws::masked_frame(opcode, payload, key);
        self.tls.write_all(&frame)?;
        Ok(self.tls.flush()?)
    }

    fn next(&mut self, wait: Duration) -> Result<Got, Fault> {
        self.tls.sock.set_read_timeout(Some(wait))?;
        let until = Instant::now() + wait;
        loop {
            match self.reader.read(&mut self.tls) {
                Ok(Got::Ping(payload)) => self.send(ws::PONG, &payload)?,
                Err(fault) if fault.waits() && Instant::now() < until => {}
                got => return got,
            }
        }
    }
}

impl Connection {
    fn fail(&self, what: impl std::fmt::Display) -> String {
        format!("the relay {} {what}", self.host)
    }

    fn sent(&self, sent: Result<(), Fault>) -> Result<(), String> {
        sent.map_err(|e| self.fail(format!("dropped the connection: {e}")))
    }

    pub fn send_control(&mut self, message: &Value) -> Result<(), String> {
        let sent = match &mut self.line {
            Line::Datagram(dialed) => dialed.control(message.to_string()),
            Line::WebSocket(socket) => socket.send(ws::TEXT, message.to_string().as_bytes()),
        };
        self.sent(sent)
    }

    pub fn send_frame(&mut self, frame: Vec<u8>) -> Result<(), String> {
        let sent = match &mut self.line {
            Line::Datagram(dialed) => dialed.frame(&frame),
            Line::WebSocket(socket) => socket.send(ws::BINARY, &frame),
        };
        self.sent(sent)
    }

    fn got(&mut self, wait: Duration) -> Result<Got, Fault> {
        match &mut self.line {
            Line::Datagram(dialed) => dialed.next(wait),
            Line::WebSocket(socket) => socket.next(wait),
        }
    }

    /// The next message within `wait`, or None.
    pub fn next(&mut self, wait: Duration) -> Result<Option<Event>, String> {
        match self.got(wait.max(Duration::from_millis(1))) {
            Ok(Got::Text(text)) => {
                let value = serde_json::from_str(&text)
                    .map_err(|e| self.fail(format!("sent a message that isn't JSON: {e}")))?;
                Ok(Some(Event::Control(value)))
            }
            Ok(Got::Binary(bytes)) => Ok(Some(Event::Frame(bytes))),
            Ok(Got::Ping(_) | Got::Close(_)) => Err(self.fail("closed the connection")),
            Err(fault) if fault.waits() => Ok(None),
            Err(e) => Err(self.fail(format!("dropped the connection: {e}"))),
        }
    }

    /// Leaves: sends the close and waits for the relay's, by which time it has let the seat go.
    pub fn close(mut self) {
        match &mut self.line {
            Line::Datagram(dialed) => dialed.leave(),
            Line::WebSocket(socket) => drop(socket.send(ws::CLOSE, &[])),
        }
        let until = Instant::now() + OPEN;
        while let Ok(Got::Text(_) | Got::Binary(_)) =
            self.got(until.saturating_duration_since(Instant::now()))
        {}
    }
}

/// The macOS backend's session as the network seam's suite plays it: each frame repeats this copy's
/// steps from the lowest one its peer confirmed and carries its own `confirmed`, so a frame the
/// relay drops is recovered from the next one; steps that arrive early wait, and a step already
/// handed on is never handed on again. On the seam's wire a relay@1 frame's steps travel as `Data`
/// (each step and its message) and its `confirmed` as `Ack`.
#[derive(Default)]
pub struct Session {
    next: u64,
    /// Steps sent and not yet confirmed by the peer: step → message.
    unconfirmed: BTreeMap<u64, u64>,
    /// The lowest step this copy holds every message for: everything before it was handed on.
    confirmed: u64,
    early: BTreeMap<u64, u64>,
    owe_confirm: bool,
}

/// Steps one frame repeats at most, well inside the shipped relay's frame_bytes.
const STEPS_PER_FRAME: usize = 1024;

impl Transport for Session {
    fn backend(&self) -> Backend {
        BACKEND
    }

    fn connect(&mut self, wire: &mut dyn Wire, relay: &str) {
        wire.connect(relay);
    }

    fn join(&mut self, wire: &mut dyn Wire) {
        wire.send(WireFrame::Join);
    }

    fn send(&mut self, id: u64) {
        self.unconfirmed.insert(self.next, id);
        self.next += 1;
    }

    fn step(&mut self, wire: &mut dyn Wire) -> Vec<u64> {
        for frame in wire.receive() {
            match frame {
                WireFrame::Join => {}
                WireFrame::Data(steps) => {
                    for (step, id) in steps {
                        if step >= self.confirmed {
                            self.early.entry(step).or_insert(id);
                        }
                    }
                    self.owe_confirm = true;
                }
                WireFrame::Ack(confirmed) => {
                    self.unconfirmed = self.unconfirmed.split_off(&confirmed)
                }
            }
        }
        let mut arrived = Vec::new();
        while let Some(id) = self.early.remove(&self.confirmed) {
            arrived.push(id);
            self.confirmed += 1;
        }
        let repeat: Vec<(u64, u64)> = self
            .unconfirmed
            .iter()
            .take(STEPS_PER_FRAME)
            .map(|(s, id)| (*s, *id))
            .collect();
        if !repeat.is_empty() {
            wire.send(WireFrame::Data(repeat));
        }
        if self.owe_confirm {
            wire.send(WireFrame::Ack(self.confirmed));
            self.owe_confirm = false;
        }
        arrived
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_seams::network::suite;

    #[test]
    fn the_session_passes_the_network_seams_suite() {
        let r = suite(10_000, 2, &mut || Box::new(Session::default()));
        assert_eq!(r.faults, Vec::<&str>::new());
        assert_eq!(r.delivered, r.sent);
    }

    #[test]
    fn the_hello_check_names_the_host_and_what_it_answered() {
        let limits = serde_json::json!({"frames_per_s": 240, "frame_bytes": 65536});
        let other =
            serde_json::json!({"protocol": "relay@2", "digest": wire::digest(), "limits": limits});
        let why = check_hello("127.0.0.1:9", &other).unwrap_err();
        assert!(
            why.contains("127.0.0.1:9") && why.contains("relay@2"),
            "{why}"
        );
        let digest = format!("d1:{}", "0".repeat(64));
        let other = serde_json::json!({"protocol": "relay@1", "digest": digest, "limits": limits});
        assert!(check_hello("h:1", &other).unwrap_err().contains(&digest));
        let good =
            serde_json::json!({"protocol": "relay@1", "digest": wire::digest(), "limits": limits});
        assert!(check_hello("h:1", &good).is_ok());
    }

    #[test]
    fn a_relay_url_with_no_port_is_reached_on_https_s_own() {
        // No authority is trusted, so this ends at the connection or the handshake, never at the address.
        let Err(why) = Connection::open("https://localhost", b"") else {
            panic!("a relay was trusted with no authority");
        };
        assert!(
            why.starts_with("the relay localhost ") && !why.contains("can't be resolved"),
            "{why}"
        );
    }
}
