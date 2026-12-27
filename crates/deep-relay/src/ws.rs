use std::fmt;
use std::io::{self, ErrorKind, Read};

pub const TEXT: u8 = 0x1;
pub const BINARY: u8 = 0x2;
pub const CLOSE: u8 = 0x8;
pub const PING: u8 = 0x9;
pub const PONG: u8 = 0xa;
pub const HEAD_BYTES: usize = 16 * 1024;
pub const FRAME_HEAD_BYTES: usize = 14;

const ACCEPT_GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const READ_BYTES: usize = 4096;
const REQUEST_READ_BYTES: usize = 1024;
const CONTROL_BYTES: u64 = 125;

pub enum Got {
    Text(String),
    Binary(Vec<u8>),
    Ping(Vec<u8>),
    Close(Vec<u8>),
}

#[derive(Debug)]
pub enum Fault {
    Io(io::Error),
    Ended,
    Size,
    Protocol(&'static str),
}

impl Fault {
    pub fn waits(&self) -> bool {
        matches!(self, Fault::Io(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut))
    }
}

impl From<io::Error> for Fault {
    fn from(e: io::Error) -> Fault {
        Fault::Io(e)
    }
}

impl fmt::Display for Fault {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Fault::Io(e) => write!(f, "{e}"),
            Fault::Ended => write!(f, "the connection ended"),
            Fault::Size => write!(f, "a message past the size limit"),
            Fault::Protocol(what) => write!(f, "{what}"),
        }
    }
}

struct Frame {
    fin: bool,
    opcode: u8,
    key: [u8; 4],
    left: usize,
    done: usize,
}

pub struct Reader {
    from_client: bool,
    pub unmasks: bool,
    frame_limit: usize,
    message_limit: usize,
    raw: Vec<u8>,
    start: usize,
    end: usize,
    frame: Option<Frame>,
    message: Option<(u8, Vec<u8>)>,
    control: Vec<u8>,
}

impl Reader {
    pub fn new(from_client: bool, frame_limit: usize, message_limit: usize) -> Reader {
        Reader {
            from_client,
            unmasks: true,
            frame_limit,
            message_limit,
            raw: vec![0; READ_BYTES],
            start: 0,
            end: 0,
            frame: None,
            message: None,
            control: Vec::new(),
        }
    }

    pub fn holding(mut self, bytes: &[u8]) -> Reader {
        self.raw = bytes.to_vec();
        self.raw.resize(READ_BYTES.max(bytes.len()), 0);
        self.end = bytes.len();
        self
    }

    pub fn read(&mut self, stream: &mut impl Read) -> Result<Got, Fault> {
        loop {
            if let Some(got) = self.parse()? {
                return Ok(got);
            }
            if self.end == self.raw.len() {
                self.raw.copy_within(self.start..self.end, 0);
                self.end -= self.start;
                self.start = 0;
            }
            match stream.read(&mut self.raw[self.end..]) {
                Ok(0) => return Err(Fault::Ended),
                Ok(n) => self.end += n,
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(e) => return Err(Fault::Io(e)),
            }
        }
    }

    fn parse(&mut self) -> Result<Option<Got>, Fault> {
        loop {
            let mut frame = match self.frame.take() {
                Some(frame) => frame,
                None => match self.head()? {
                    Some(frame) => frame,
                    None => return Ok(None),
                },
            };
            let take = frame.left.min(self.end - self.start);
            let bytes = &self.raw[self.start..self.start + take];
            let into = match (frame.opcode >= CLOSE, self.message.as_mut()) {
                (false, Some((_, message))) => message,
                _ => &mut self.control,
            };
            match self.unmasks {
                true => into.extend(
                    (bytes.iter().enumerate()).map(|(i, b)| b ^ frame.key[(frame.done + i) & 3]),
                ),
                false => into.extend_from_slice(bytes),
            }
            self.start += take;
            frame.left -= take;
            frame.done += take;
            if self.start == self.end {
                (self.start, self.end) = (0, 0);
            }
            if frame.left > 0 {
                self.frame = Some(frame);
                return Ok(None);
            }
            if let Some(got) = self.finish(frame)? {
                return Ok(Some(got));
            }
        }
    }

    fn head(&mut self) -> Result<Option<Frame>, Fault> {
        let bytes = &self.raw[self.start..self.end];
        let [b0, b1, ..] = *bytes else {
            return Ok(None);
        };
        let masked = b1 & 0x80 != 0;
        let extra = match b1 & 0x7f {
            126 => 2,
            127 => 8,
            _ => 0,
        };
        let size = 2 + extra + if masked { 4 } else { 0 };
        if bytes.len() < size {
            return Ok(None);
        }
        let len = match extra {
            2 => u16::from_be_bytes([bytes[2], bytes[3]]) as u64,
            8 => u64::from_be_bytes(bytes[2..10].try_into().unwrap_or_default()),
            _ => (b1 & 0x7f) as u64,
        };
        let mut key = [0; 4];
        if masked {
            key.copy_from_slice(&bytes[2 + extra..size]);
        }
        let (fin, opcode) = (b0 & 0x80 != 0, b0 & 0x0f);
        if b0 & 0x70 != 0 {
            return Err(Fault::Protocol("a frame sets a reserved bit"));
        }
        if masked != self.from_client {
            return Err(Fault::Protocol(match masked {
                true => "a frame from the server is masked",
                false => "a frame from the client isn't masked",
            }));
        }
        match opcode {
            CLOSE | PING | PONG if !fin || len > CONTROL_BYTES => {
                return Err(Fault::Protocol(
                    "a control frame is split or past 125 bytes",
                ))
            }
            CLOSE | PING | PONG => self.control.clear(),
            0 if self.message.is_none() => {
                return Err(Fault::Protocol("a continuation frame continues no message"))
            }
            TEXT | BINARY if self.message.is_some() => {
                return Err(Fault::Protocol("a message starts inside another"))
            }
            0 | TEXT | BINARY => {
                let held = self.message.as_ref().map_or(0, |(_, m)| m.len()) as u64;
                if len > self.frame_limit as u64 || held + len > self.message_limit as u64 {
                    return Err(Fault::Size);
                }
                match self.message.as_mut() {
                    Some((_, message)) => message.reserve_exact(len as usize),
                    None => self.message = Some((opcode, Vec::with_capacity(len as usize))),
                }
            }
            _ => return Err(Fault::Protocol("a frame has an unknown opcode")),
        }
        self.start += size;
        Ok(Some(Frame {
            fin,
            opcode,
            key,
            left: len as usize,
            done: 0,
        }))
    }

    fn finish(&mut self, frame: Frame) -> Result<Option<Got>, Fault> {
        match frame.opcode {
            PING => Ok(Some(Got::Ping(std::mem::take(&mut self.control)))),
            PONG => Ok(None),
            CLOSE if self.control.len() == 1 => {
                Err(Fault::Protocol("a close frame holds one byte"))
            }
            CLOSE => Ok(Some(Got::Close(std::mem::take(&mut self.control)))),
            _ if !frame.fin => Ok(None),
            _ => match self.message.take() {
                Some((TEXT, bytes)) => String::from_utf8(bytes)
                    .map(|text| Some(Got::Text(text)))
                    .map_err(|_| Fault::Protocol("a text message isn't UTF-8")),
                Some((_, bytes)) => Ok(Some(Got::Binary(bytes))),
                None => Ok(None),
            },
        }
    }
}

pub fn head(opcode: u8, len: usize, key: Option<[u8; 4]>) -> ([u8; FRAME_HEAD_BYTES], usize) {
    let mut head = [0; FRAME_HEAD_BYTES];
    head[0] = 0x80 | opcode;
    let mask = if key.is_some() { 0x80 } else { 0 };
    let mut n = match len {
        0..=125 => {
            head[1] = mask | len as u8;
            2
        }
        126..=0xffff => {
            head[1] = mask | 126;
            head[2..4].copy_from_slice(&(len as u16).to_be_bytes());
            4
        }
        _ => {
            head[1] = mask | 127;
            head[2..10].copy_from_slice(&(len as u64).to_be_bytes());
            10
        }
    };
    if let Some(key) = key {
        head[n..n + 4].copy_from_slice(&key);
        n += 4;
    }
    (head, n)
}

pub fn masked_frame(opcode: u8, payload: &[u8], key: [u8; 4]) -> Vec<u8> {
    let (head, n) = head(opcode, payload.len(), Some(key));
    let mut frame = Vec::with_capacity(n + payload.len());
    frame.extend_from_slice(&head[..n]);
    frame.extend(payload.iter().enumerate().map(|(i, b)| b ^ key[i & 3]));
    frame
}

pub fn accept(key: &str) -> String {
    let hashed = ring::digest::digest(
        &ring::digest::SHA1_FOR_LEGACY_USE_ONLY,
        format!("{key}{ACCEPT_GUID}").as_bytes(),
    );
    base64(hashed.as_ref())
}

pub fn base64(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = (chunk.iter().enumerate()).fold(0u32, |n, (i, b)| n | (*b as u32) << (16 - 8 * i));
        for i in 0..4 {
            out.push(match i <= chunk.len() {
                true => ALPHABET[(n >> (18 - 6 * i) & 63) as usize] as char,
                false => '=',
            });
        }
    }
    out
}

pub fn read_head(from: &mut impl Read, head: &mut Vec<u8>) -> io::Result<Option<usize>> {
    let mut chunk = [0; REQUEST_READ_BYTES];
    loop {
        if let Some(end) = head_end(head) {
            return Ok(Some(end));
        }
        if head.len() > HEAD_BYTES {
            return Err(ErrorKind::InvalidData.into());
        }
        match from.read(&mut chunk) {
            Ok(0) => return Err(ErrorKind::UnexpectedEof.into()),
            Ok(n) => head.extend_from_slice(&chunk[..n]),
            Err(e) if e.kind() == ErrorKind::Interrupted => {}
            Err(e) if e.kind() == ErrorKind::WouldBlock => return Ok(None),
            Err(e) => return Err(e),
        }
    }
}

pub fn head_end(bytes: &[u8]) -> Option<usize> {
    bytes
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .map(|at| at + 4)
}

fn headers(head: &str) -> (&str, Vec<(&str, &str)>) {
    let mut lines = head.split("\r\n");
    let first = lines.next().unwrap_or_default();
    let fields = lines.filter_map(|l| l.split_once(':'));
    (first, fields.map(|(n, v)| (n.trim(), v.trim())).collect())
}

fn field<'a>(fields: &[(&str, &'a str)], name: &str) -> Option<&'a str> {
    fields
        .iter()
        .find(|(n, _)| n.eq_ignore_ascii_case(name))
        .map(|(_, v)| *v)
}

fn has_token(value: Option<&str>, token: &str) -> bool {
    value.is_some_and(|v| v.split([' ', ',']).any(|p| p.eq_ignore_ascii_case(token)))
}

pub fn upgrade(request: &str, subprotocol: &str) -> Option<(String, bool)> {
    let (first, fields) = headers(request);
    let mut parts = first.split(' ');
    let (method, _, version) = (parts.next()?, parts.next()?, parts.next()?);
    let upgrades = method == "GET"
        && version == "HTTP/1.1"
        && has_token(field(&fields, "Connection"), "Upgrade")
        && field(&fields, "Upgrade").is_some_and(|v| v.eq_ignore_ascii_case("websocket"))
        && field(&fields, "Sec-WebSocket-Version") == Some("13");
    let key = field(&fields, "Sec-WebSocket-Key").filter(|_| upgrades)?;
    let offered = fields
        .iter()
        .filter(|(n, _)| n.eq_ignore_ascii_case("Sec-WebSocket-Protocol"))
        .flat_map(|(_, v)| v.split(','));
    let two = offered.into_iter().any(|p| p.trim() == subprotocol);
    let mut response = format!(
        "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: {}\r\n",
        accept(key)
    );
    if two {
        response.push_str(&format!("Sec-WebSocket-Protocol: {subprotocol}\r\n"));
    }
    response.push_str("\r\n");
    Some((response, two))
}

pub fn request(host: &str, key: &str, subprotocol: Option<&str>) -> String {
    let asked = subprotocol.map_or(String::new(), |p| {
        format!("Sec-WebSocket-Protocol: {p}\r\n")
    });
    format!("GET / HTTP/1.1\r\nHost: {host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {key}\r\n{asked}\r\n")
}

pub fn upgraded(response: &str, key: &str, asked: Option<&str>) -> Result<(), String> {
    let (status, fields) = headers(response);
    if status.split(' ').nth(1) != Some("101") {
        return Err(format!("it answered {status}"));
    }
    if !field(&fields, "Upgrade").is_some_and(|v| v.eq_ignore_ascii_case("websocket")) {
        return Err("it answered no Upgrade: websocket".into());
    }
    if !has_token(field(&fields, "Connection"), "Upgrade") {
        return Err("it answered no Connection: Upgrade".into());
    }
    if field(&fields, "Sec-WebSocket-Accept") != Some(accept(key).as_str()) {
        return Err("its Sec-WebSocket-Accept doesn't match the key".into());
    }
    match (field(&fields, "Sec-WebSocket-Protocol"), asked) {
        (None, None) => Ok(()),
        (Some(p), Some(a)) if p == a => Ok(()),
        (None, Some(a)) => Err(format!("it answered no subprotocol for {a}")),
        (Some(p), _) => Err(format!(
            "it answered the subprotocol {p}, which wasn't asked for"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read_all(reader: &mut Reader, bytes: &[u8]) -> Vec<Result<Got, Fault>> {
        let mut stream = bytes;
        let mut got = Vec::new();
        loop {
            match reader.read(&mut stream) {
                Err(Fault::Ended) => return got,
                Err(fault) => {
                    got.push(Err(fault));
                    return got;
                }
                ok => got.push(ok),
            }
        }
    }

    #[test]
    fn the_handshake_answers_rfc_6455_s_sample_key() {
        assert_eq!(
            accept("dGhlIHNhbXBsZSBub25jZQ=="),
            "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
        );
        assert_eq!(
            [&b""[..], &b"f"[..], &b"fo"[..], &b"foo"[..], &b"foob"[..]].map(base64),
            ["", "Zg==", "Zm8=", "Zm9v", "Zm9vYg=="]
        );
        let request = request("h:1", "dGhlIHNhbXBsZSBub25jZQ==", Some("relay.2"));
        let (response, two) = upgrade(&request, "relay.2").expect("an upgrade");
        assert!(two);
        let key = "dGhlIHNhbXBsZSBub25jZQ==";
        assert_eq!(upgraded(&response, key, Some("relay.2")), Ok(()));
        assert!(upgraded(&response, key, None).is_err());
        assert!(upgrade(&request.replace(": 13", ": 8"), "relay.2").is_none());
    }

    #[test]
    fn a_server_unmasks_rfc_6455_s_samples_and_joins_fragments_around_a_ping() {
        let hello_masked = [
            0x81, 0x85, 0x37, 0xfa, 0x21, 0x3d, 0x7f, 0x9f, 0x4d, 0x51, 0x58,
        ];
        let key = [1, 2, 3, 4];
        let mut wire = hello_masked.to_vec();
        let first = masked_frame(BINARY, b"Hel", key);
        wire.extend(
            first
                .iter()
                .enumerate()
                .map(|(i, b)| if i == 0 { b & 0x7f } else { *b }),
        );
        wire.extend(masked_frame(PING, b"Hi", key));
        wire.extend(masked_frame(0, b"lo", key));
        let mut reader = Reader::new(true, 8, 8);
        let got = read_all(&mut reader, &wire);
        assert!(
            matches!(&got[..], [Ok(Got::Text(t)), Ok(Got::Ping(p)), Ok(Got::Binary(b))]
            if t == "Hello" && p == b"Hi" && b == b"Hello")
        );
    }

    #[test]
    fn a_server_refuses_an_unmasked_frame_and_one_past_its_limit() {
        let got = read_all(&mut Reader::new(true, 8, 8), &[0x82, 0x01, 0x00]);
        assert!(matches!(&got[..], [Err(Fault::Protocol(_))]));
        let got = read_all(
            &mut Reader::new(true, 4, 4),
            &masked_frame(BINARY, b"Hello", [9; 4]),
        );
        assert!(matches!(&got[..], [Err(Fault::Size)]));
        let mut split = masked_frame(TEXT, b"Hel", [9; 4]);
        split[0] &= 0x7f;
        split.extend(masked_frame(0, b"lo", [9; 4]));
        let got = read_all(&mut Reader::new(true, 4, 4), &split);
        assert!(matches!(&got[..], [Err(Fault::Size)]));
    }
}
