use std::collections::VecDeque;
use std::io::{ErrorKind, Read, Write};
use std::net::TcpStream;
use std::sync::Arc;
use std::time::Instant;

use deep_relay::ws::{self, Got};
use rustls::{ServerConfig, ServerConnection, StreamOwned};
use serde_json::Value;

#[cfg(unix)]
pub type Socket = i32;
#[cfg(windows)]
pub type Socket = usize;

#[repr(C)]
pub struct PollFd {
    pub fd: Socket,
    pub events: i16,
    pub revents: i16,
}

#[cfg(unix)]
pub const POLLIN: i16 = 1;
#[cfg(unix)]
pub const POLLOUT: i16 = 4;
#[cfg(windows)]
pub const POLLIN: i16 = 0x300;
#[cfg(windows)]
pub const POLLOUT: i16 = 0x10;

#[cfg(target_os = "linux")]
type PollCount = std::ffi::c_ulong;
#[cfg(not(target_os = "linux"))]
type PollCount = std::ffi::c_uint;

#[cfg(unix)]
extern "C" {
    fn poll(fds: *mut PollFd, count: PollCount, timeout_ms: i32) -> i32;
}

#[cfg(windows)]
#[link(name = "ws2_32")]
extern "system" {
    #[link_name = "WSAPoll"]
    fn poll(fds: *mut PollFd, count: PollCount, timeout_ms: i32) -> i32;
}

#[cfg(unix)]
pub fn socket_of(socket: &impl std::os::fd::AsRawFd) -> Socket {
    socket.as_raw_fd()
}

#[cfg(windows)]
pub fn socket_of(socket: &impl std::os::windows::io::AsRawSocket) -> Socket {
    socket.as_raw_socket() as Socket
}

pub fn wait_for(fds: &mut [PollFd], wait: Option<std::time::Duration>) {
    let ms = match wait {
        None => -1,
        Some(w) if w.is_zero() => 0,
        Some(w) => w.as_millis().min(60_000) as i32,
    };
    unsafe { poll(fds.as_mut_ptr(), fds.len() as PollCount, ms) };
}

const MESSAGE_BYTES: usize = 1 << 20;
const OUTBOX_BYTES: usize = 4 << 20;
const MESSAGES_A_TURN: usize = 64;

pub enum In {
    Message(Value),
    Gone,
}

pub struct Conn {
    pub fd: Socket,
    tls: StreamOwned<ServerConnection, TcpStream>,
    request: Option<Vec<u8>>,
    reader: ws::Reader,
    out: VecDeque<Vec<u8>>,
    out_at: usize,
    out_bytes: usize,
    pub opened: Instant,
    pub gone: bool,
    pub closing: bool,
}

impl Conn {
    pub fn new(stream: TcpStream, tls: &Arc<ServerConfig>) -> Option<Conn> {
        stream.set_nonblocking(true).ok()?;
        stream.set_nodelay(true).ok()?;
        let server = ServerConnection::new(tls.clone()).ok()?;
        Some(Conn {
            fd: socket_of(&stream),
            tls: StreamOwned::new(server, stream),
            request: Some(Vec::new()),
            reader: ws::Reader::new(true, MESSAGE_BYTES, MESSAGE_BYTES),
            out: VecDeque::new(),
            out_at: 0,
            out_bytes: 0,
            opened: Instant::now(),
            gone: false,
            closing: false,
        })
    }

    pub fn upgraded(&self) -> bool {
        self.request.is_none()
    }

    fn shake(&mut self) {
        let Some(request) = self.request.as_mut() else {
            return;
        };
        let mut chunk = [0; 1024];
        let end = loop {
            if let Some(end) = ws::head_end(request) {
                break end;
            }
            if request.len() > ws::HEAD_BYTES {
                self.gone = true;
                return;
            }
            match self.tls.read(&mut chunk) {
                Ok(0) => {
                    self.gone = true;
                    return;
                }
                Ok(n) => request.extend_from_slice(&chunk[..n]),
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(e) if e.kind() == ErrorKind::WouldBlock => return,
                Err(_) => {
                    self.gone = true;
                    return;
                }
            }
        };
        let asked = std::str::from_utf8(&request[..end])
            .ok()
            .filter(|_| end == request.len());
        let Some((response, _)) = asked.and_then(|r| ws::upgrade(r, "")) else {
            self.gone = true;
            return;
        };
        self.request = None;
        self.queue(response.into_bytes());
    }

    pub fn wants_out(&self) -> bool {
        !self.out.is_empty() || self.tls.conn.wants_write()
    }

    fn queue(&mut self, bytes: Vec<u8>) {
        self.out_bytes += bytes.len();
        self.out.push_back(bytes);
        self.flush();
    }

    fn frame(&mut self, opcode: u8, payload: &[u8]) {
        if self.gone || self.closing || !self.upgraded() {
            return;
        }
        if self.out_bytes + payload.len() > OUTBOX_BYTES {
            self.gone = true;
            return;
        }
        let (head, n) = ws::head(opcode, payload.len(), None);
        let mut bytes = Vec::with_capacity(n + payload.len());
        bytes.extend_from_slice(&head[..n]);
        bytes.extend_from_slice(payload);
        self.queue(bytes);
    }

    pub fn text(&mut self, message: &Value) {
        self.frame(ws::TEXT, message.to_string().as_bytes());
    }

    pub fn binary(&mut self, bytes: &[u8]) {
        self.frame(ws::BINARY, bytes);
    }

    pub fn close(&mut self, reason: &str) {
        let mut payload = 4000u16.to_be_bytes().to_vec();
        payload.extend_from_slice(reason.as_bytes());
        self.frame(ws::CLOSE, &payload);
        self.closing = true;
    }

    pub fn flush(&mut self) {
        if !self.gone && self.write_out().is_err() {
            self.gone = true;
        }
    }

    fn write_out(&mut self) -> Result<(), ()> {
        loop {
            while let Some(front) = self.out.front() {
                let n = (self.tls.conn.writer().write(&front[self.out_at..])).map_err(|_| ())?;
                if n == 0 {
                    break;
                }
                self.out_bytes -= n;
                self.out_at += n;
                if self.out_at == front.len() {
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

    pub fn read(&mut self) -> Vec<In> {
        let mut got = Vec::new();
        self.shake();
        self.flush();
        for _ in 0..MESSAGES_A_TURN {
            if self.gone || !self.upgraded() {
                break;
            }
            match self.reader.read(&mut self.tls) {
                Ok(Got::Text(text)) => got.push(In::Message(
                    serde_json::from_str(&text).unwrap_or(Value::String(text)),
                )),
                Ok(Got::Binary(bytes)) => {
                    got.push(In::Message(serde_json::json!({"binary": bytes.len()})))
                }
                Ok(Got::Ping(payload)) => self.frame(ws::PONG, &payload),
                Ok(Got::Close(payload)) => {
                    if !self.closing {
                        self.frame(ws::CLOSE, &payload);
                    }
                    self.flush();
                    self.gone = true;
                }
                Err(fault) if fault.waits() => break,
                Err(_) => self.gone = true,
            }
        }
        if self.gone {
            got.push(In::Gone);
        }
        got
    }
}
