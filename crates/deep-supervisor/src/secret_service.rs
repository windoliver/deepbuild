use std::io::{self, Read, Write};
use std::os::linux::net::SocketAddrExt;
use std::os::unix::net::{SocketAddr, UnixStream};
use std::path::Path;
use std::time::Duration;

const BUS: &str = "org.freedesktop.DBus";
const BUS_PATH: &str = "/org/freedesktop/DBus";
const SECRETS: &str = "org.freedesktop.secrets";
const SERVICE_PATH: &str = "/org/freedesktop/secrets";
const SERVICE: &str = "org.freedesktop.Secret.Service";
const COLLECTION: &str = "org.freedesktop.Secret.Collection";
const ITEM: &str = "org.freedesktop.Secret.Item";
const PROMPT: &str = "org.freedesktop.Secret.Prompt";
const NO_PROMPT: &str = "/";
const WAIT: Duration = Duration::from_secs(10);
const LARGEST_MESSAGE: usize = 128 << 20;

const METHOD_CALL: u8 = 1;
const METHOD_RETURN: u8 = 2;
const ERROR: u8 = 3;
const SIGNAL: u8 = 4;

#[derive(Debug, Clone, PartialEq)]
enum Value {
    Byte(u8),
    Bool(bool),
    Int(i64),
    Float(f64),
    Str(String),
    Path(String),
    Sig(String),
    Array(String, Vec<Value>),
    Struct(Vec<Value>),
    Entry(Box<Value>, Box<Value>),
    Variant(Box<Value>),
}

impl Value {
    fn signature(&self) -> String {
        match self {
            Value::Byte(_) => "y".into(),
            Value::Bool(_) => "b".into(),
            Value::Int(_) => "x".into(),
            Value::Float(_) => "d".into(),
            Value::Str(_) => "s".into(),
            Value::Path(_) => "o".into(),
            Value::Sig(_) => "g".into(),
            Value::Array(element, _) => format!("a{element}"),
            Value::Struct(fields) => format!(
                "({})",
                fields.iter().map(Value::signature).collect::<String>()
            ),
            Value::Entry(key, value) => format!("{{{}{}}}", key.signature(), value.signature()),
            Value::Variant(_) => "v".into(),
        }
    }

    fn text(&self) -> io::Result<&str> {
        match self {
            Value::Str(s) | Value::Path(s) | Value::Sig(s) => Ok(s),
            _ => Err(malformed("a string")),
        }
    }

    fn items(&self) -> io::Result<&[Value]> {
        match self {
            Value::Array(_, items) | Value::Struct(items) => Ok(items),
            _ => Err(malformed("an array")),
        }
    }

    fn inner(&self) -> &Value {
        match self {
            Value::Variant(inner) => inner,
            other => other,
        }
    }

    fn bytes(&self) -> io::Result<Vec<u8>> {
        self.items()?
            .iter()
            .map(|b| match b {
                Value::Byte(b) => Ok(*b),
                _ => Err(malformed("bytes")),
            })
            .collect()
    }

    fn paths(&self) -> io::Result<Vec<String>> {
        self.items()?
            .iter()
            .map(|p| p.text().map(str::to_string))
            .collect()
    }
}

fn malformed(what: &str) -> io::Error {
    io::Error::new(
        io::ErrorKind::InvalidData,
        format!("the Secret Service's reply holds no {what} where one belongs"),
    )
}

fn alignment(code: u8) -> usize {
    match code {
        b'n' | b'q' => 2,
        b'b' | b'i' | b'u' | b'h' | b's' | b'o' | b'a' => 4,
        b'x' | b't' | b'd' | b'(' | b'{' => 8,
        _ => 1,
    }
}

fn first_type(sig: &str) -> io::Result<(&str, &str)> {
    let bytes = sig.as_bytes();
    let mut end = 0;
    while bytes.get(end) == Some(&b'a') {
        end += 1;
    }
    match bytes.get(end) {
        Some(b'(') | Some(b'{') => {
            let mut depth = 0usize;
            for (i, b) in bytes.iter().enumerate().skip(end) {
                match b {
                    b'(' | b'{' => depth += 1,
                    b')' | b'}' => {
                        depth -= 1;
                        if depth == 0 {
                            return Ok(sig.split_at(i + 1));
                        }
                    }
                    _ => {}
                }
            }
            Err(malformed("whole signature"))
        }
        Some(_) => Ok(sig.split_at(end + 1)),
        None => Err(malformed("signature")),
    }
}

struct Writer {
    buf: Vec<u8>,
}

impl Writer {
    fn pad(&mut self, n: usize) {
        while !self.buf.len().is_multiple_of(n) {
            self.buf.push(0);
        }
    }

    fn u32(&mut self, n: u32) {
        self.pad(4);
        self.buf.extend_from_slice(&n.to_le_bytes());
    }

    fn put(&mut self, value: &Value) {
        match value {
            Value::Byte(b) => self.buf.push(*b),
            Value::Bool(b) => self.u32(u32::from(*b)),
            Value::Int(n) => {
                self.pad(8);
                self.buf.extend_from_slice(&n.to_le_bytes());
            }
            Value::Float(f) => {
                self.pad(8);
                self.buf.extend_from_slice(&f.to_le_bytes());
            }
            Value::Str(s) | Value::Path(s) => {
                self.u32(s.len() as u32);
                self.buf.extend_from_slice(s.as_bytes());
                self.buf.push(0);
            }
            Value::Sig(s) => {
                self.buf.push(s.len() as u8);
                self.buf.extend_from_slice(s.as_bytes());
                self.buf.push(0);
            }
            Value::Array(element, items) => {
                self.u32(0);
                let length_at = self.buf.len() - 4;
                self.pad(alignment(element.as_bytes()[0]));
                let start = self.buf.len();
                for item in items {
                    self.put(item);
                }
                let length = (self.buf.len() - start) as u32;
                self.buf[length_at..length_at + 4].copy_from_slice(&length.to_le_bytes());
            }
            Value::Struct(fields) => {
                self.pad(8);
                for field in fields {
                    self.put(field);
                }
            }
            Value::Entry(key, value) => {
                self.pad(8);
                self.put(key);
                self.put(value);
            }
            Value::Variant(inner) => {
                self.put(&Value::Sig(inner.signature()));
                self.put(inner);
            }
        }
    }
}

struct Reader<'a> {
    buf: &'a [u8],
    pos: usize,
    big: bool,
}

impl Reader<'_> {
    fn take(&mut self, n: usize) -> io::Result<&[u8]> {
        let end = self
            .pos
            .checked_add(n)
            .filter(|&end| end <= self.buf.len())
            .ok_or_else(|| malformed("value inside its length"))?;
        let bytes = &self.buf[self.pos..end];
        self.pos = end;
        Ok(bytes)
    }

    fn align(&mut self, n: usize) -> io::Result<()> {
        let padding = (n - self.pos % n) % n;
        self.take(padding).map(|_| ())
    }

    fn number(&mut self, n: usize) -> io::Result<u64> {
        self.align(n)?;
        let big = self.big;
        let bytes = self.take(n)?;
        let fold = |value: u64, b: &u8| (value << 8) | u64::from(*b);
        Ok(if big {
            bytes.iter().fold(0, fold)
        } else {
            bytes.iter().rev().fold(0, fold)
        })
    }

    fn text(&mut self, length: usize) -> io::Result<String> {
        let bytes = self.take(length + 1)?;
        String::from_utf8(bytes[..length].to_vec()).map_err(|_| malformed("UTF-8 string"))
    }

    fn get(&mut self, sig: &str) -> io::Result<Value> {
        let code = sig.as_bytes()[0];
        Ok(match code {
            b'y' => Value::Byte(self.take(1)?[0]),
            b'b' => Value::Bool(self.number(4)? != 0),
            b'n' => Value::Int(i64::from(self.number(2)? as u16 as i16)),
            b'q' => Value::Int(self.number(2)? as i64),
            b'i' => Value::Int(i64::from(self.number(4)? as u32 as i32)),
            b'u' | b'h' => Value::Int(self.number(4)? as i64),
            b'x' | b't' => Value::Int(self.number(8)? as i64),
            b'd' => Value::Float(f64::from_bits(self.number(8)?)),
            b's' => {
                let length = self.number(4)? as usize;
                Value::Str(self.text(length)?)
            }
            b'o' => {
                let length = self.number(4)? as usize;
                Value::Path(self.text(length)?)
            }
            b'g' => {
                let length = usize::from(self.take(1)?[0]);
                Value::Sig(self.text(length)?)
            }
            b'v' => {
                let length = usize::from(self.take(1)?[0]);
                let inner = self.text(length)?;
                let (one, rest) = first_type(&inner)?;
                if !rest.is_empty() {
                    return Err(malformed("single type in a variant"));
                }
                Value::Variant(Box::new(self.get(one)?))
            }
            b'a' => {
                let length = self.number(4)? as usize;
                let element = &sig[1..];
                self.align(alignment(element.as_bytes()[0]))?;
                let end = self
                    .pos
                    .checked_add(length)
                    .filter(|&end| end <= self.buf.len())
                    .ok_or_else(|| malformed("array inside its length"))?;
                let mut items = Vec::new();
                while self.pos < end {
                    items.push(self.get(element)?);
                }
                Value::Array(element.to_string(), items)
            }
            b'(' => {
                self.align(8)?;
                let mut fields = Vec::new();
                let mut rest = &sig[1..sig.len() - 1];
                while !rest.is_empty() {
                    let (one, after) = first_type(rest)?;
                    fields.push(self.get(one)?);
                    rest = after;
                }
                Value::Struct(fields)
            }
            b'{' => {
                self.align(8)?;
                let (key, rest) = first_type(&sig[1..sig.len() - 1])?;
                Value::Entry(Box::new(self.get(key)?), Box::new(self.get(rest)?))
            }
            _ => return Err(malformed("type it knows")),
        })
    }

    fn all(&mut self, mut sig: &str) -> io::Result<Vec<Value>> {
        let mut values = Vec::new();
        while !sig.is_empty() {
            let (one, rest) = first_type(sig)?;
            values.push(self.get(one)?);
            sig = rest;
        }
        Ok(values)
    }
}

struct Message {
    kind: u8,
    reply_to: Option<u32>,
    path: String,
    interface: String,
    member: String,
    error: String,
    body: Vec<Value>,
}

struct Bus {
    stream: UnixStream,
    serial: u32,
    signals: Vec<Message>,
}

fn unescape(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = bytes
            .get(i + 1..i + 3)
            .and_then(|h| std::str::from_utf8(h).ok())
            .and_then(|h| u8::from_str_radix(h, 16).ok());
        match (bytes[i], hex) {
            (b'%', Some(b)) => {
                out.push(b);
                i += 3;
            }
            (b, _) => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn connect(address: &str) -> io::Result<UnixStream> {
    let mut last = io::Error::new(
        io::ErrorKind::NotFound,
        format!("no unix socket in the session bus address {address}"),
    );
    for entry in address.split(';') {
        let Some(keys) = entry.strip_prefix("unix:") else {
            continue;
        };
        for pair in keys.split(',') {
            let attempt = match pair.split_once('=') {
                Some(("path", path)) => UnixStream::connect(unescape(path)),
                Some(("abstract", name)) => {
                    SocketAddr::from_abstract_name(unescape(name).as_bytes())
                        .and_then(|a| UnixStream::connect_addr(&a))
                }
                _ => continue,
            };
            match attempt {
                Ok(stream) => return Ok(stream),
                Err(e) => last = e,
            }
        }
    }
    Err(last)
}

fn session_bus() -> io::Result<UnixStream> {
    if let Ok(address) = std::env::var("DBUS_SESSION_BUS_ADDRESS") {
        return connect(&address);
    }
    let runtime = std::env::var("XDG_RUNTIME_DIR").map_err(|_| {
        io::Error::new(
            io::ErrorKind::NotFound,
            "no session bus: neither DBUS_SESSION_BUS_ADDRESS nor XDG_RUNTIME_DIR is set",
        )
    })?;
    UnixStream::connect(Path::new(&runtime).join("bus"))
}

impl Bus {
    fn open() -> io::Result<Bus> {
        let mut stream = session_bus()?;
        stream.set_read_timeout(Some(WAIT))?;
        stream.set_write_timeout(Some(WAIT))?;
        let uid = unsafe { libc::geteuid() }.to_string();
        let hex: String = uid.bytes().map(|b| format!("{b:02x}")).collect();
        stream.write_all(format!("\0AUTH EXTERNAL {hex}\r\n").as_bytes())?;
        let mut line = Vec::new();
        let mut byte = [0u8; 1];
        while !line.ends_with(b"\r\n") {
            stream.read_exact(&mut byte)?;
            line.push(byte[0]);
            if line.len() > 4096 {
                return Err(malformed("authentication line"));
            }
        }
        if !line.starts_with(b"OK ") {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                format!(
                    "the session bus refused this user: {}",
                    String::from_utf8_lossy(&line).trim()
                ),
            ));
        }
        stream.write_all(b"BEGIN\r\n")?;
        let mut bus = Bus {
            stream,
            serial: 0,
            signals: Vec::new(),
        };
        bus.call(BUS, BUS_PATH, BUS, "Hello", &[])?;
        Ok(bus)
    }

    fn send(
        &mut self,
        destination: &str,
        path: &str,
        interface: &str,
        member: &str,
        args: &[Value],
    ) -> io::Result<u32> {
        self.serial += 1;
        let mut body = Writer { buf: Vec::new() };
        for arg in args {
            body.put(arg);
        }
        let signature: String = args.iter().map(Value::signature).collect();
        let field = |code: u8, value: Value| {
            Value::Struct(vec![Value::Byte(code), Value::Variant(Box::new(value))])
        };
        let mut fields = vec![
            field(1, Value::Path(path.into())),
            field(2, Value::Str(interface.into())),
            field(3, Value::Str(member.into())),
            field(6, Value::Str(destination.into())),
        ];
        if !signature.is_empty() {
            fields.push(field(8, Value::Sig(signature)));
        }
        let mut message = Writer {
            buf: vec![b'l', METHOD_CALL, 0, 1],
        };
        message.u32(body.buf.len() as u32);
        message.u32(self.serial);
        message.put(&Value::Array("(yv)".into(), fields));
        message.pad(8);
        message.buf.extend_from_slice(&body.buf);
        self.stream.write_all(&message.buf)?;
        Ok(self.serial)
    }

    fn receive(&mut self) -> io::Result<Message> {
        let mut fixed = [0u8; 16];
        self.stream.read_exact(&mut fixed)?;
        let big = match fixed[0] {
            b'l' => false,
            b'B' => true,
            _ => return Err(malformed("byte order")),
        };
        let word = |at: usize| {
            let b = [fixed[at], fixed[at + 1], fixed[at + 2], fixed[at + 3]];
            (if big {
                u32::from_be_bytes(b)
            } else {
                u32::from_le_bytes(b)
            }) as usize
        };
        let (body_length, fields_length) = (word(4), word(12));
        let header = (16 + fields_length).div_ceil(8) * 8;
        let total = header
            .checked_add(body_length)
            .filter(|&t| t <= LARGEST_MESSAGE)
            .ok_or_else(|| malformed("message under the size limit"))?;
        let mut buf = vec![0u8; total];
        buf[..16].copy_from_slice(&fixed);
        self.stream.read_exact(&mut buf[16..])?;
        let mut reader = Reader {
            buf: &buf[..header],
            pos: 12,
            big,
        };
        let mut message = Message {
            kind: fixed[1],
            reply_to: None,
            path: String::new(),
            interface: String::new(),
            member: String::new(),
            error: String::new(),
            body: Vec::new(),
        };
        let mut signature = String::new();
        for field in reader.get("a(yv)")?.items()? {
            let [Value::Byte(code), value] = field.items()? else {
                return Err(malformed("header field"));
            };
            let value = value.inner();
            match code {
                1 => message.path = value.text()?.to_string(),
                2 => message.interface = value.text()?.to_string(),
                3 => message.member = value.text()?.to_string(),
                4 => message.error = value.text()?.to_string(),
                5 => {
                    if let Value::Int(n) = value {
                        message.reply_to = Some(*n as u32);
                    }
                }
                8 => signature = value.text()?.to_string(),
                _ => {}
            }
        }
        if matches!(message.kind, METHOD_RETURN | ERROR | SIGNAL) {
            let mut body = Reader {
                buf: &buf[header..],
                pos: 0,
                big,
            };
            message.body = body.all(&signature)?;
        }
        Ok(message)
    }

    fn call(
        &mut self,
        destination: &str,
        path: &str,
        interface: &str,
        member: &str,
        args: &[Value],
    ) -> io::Result<Vec<Value>> {
        let serial = self.send(destination, path, interface, member, args)?;
        loop {
            let message = self.receive()?;
            if message.kind == SIGNAL {
                self.signals.push(message);
                continue;
            }
            if message.reply_to != Some(serial) {
                continue;
            }
            if message.kind == ERROR {
                let why = message
                    .body
                    .first()
                    .and_then(|v| v.text().ok())
                    .unwrap_or_default();
                return Err(io::Error::other(format!("{}: {}", message.error, why)));
            }
            return Ok(message.body);
        }
    }

    fn signal(&mut self, path: &str, interface: &str, member: &str) -> io::Result<Vec<Value>> {
        let wanted = |m: &Message| m.path == path && m.interface == interface && m.member == member;
        if let Some(at) = self.signals.iter().position(wanted) {
            return Ok(self.signals.remove(at).body);
        }
        loop {
            let message = self.receive()?;
            if message.kind == SIGNAL && wanted(&message) {
                return Ok(message.body);
            }
        }
    }

    fn prompted(&mut self, prompt: &str) -> io::Result<Option<Value>> {
        if prompt == NO_PROMPT {
            return Ok(None);
        }
        let rule = format!("type='signal',interface='{PROMPT}',member='Completed',path='{prompt}'");
        self.call(BUS, BUS_PATH, BUS, "AddMatch", &[Value::Str(rule)])?;
        self.call(
            SECRETS,
            prompt,
            PROMPT,
            "Prompt",
            &[Value::Str(String::new())],
        )?;
        match self.signal(prompt, PROMPT, "Completed")?.as_slice() {
            [Value::Bool(false), result] => Ok(Some(result.inner().clone())),
            [Value::Bool(true), _] => Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "the Secret Service's prompt was dismissed",
            )),
            _ => Err(malformed("prompt result")),
        }
    }

    fn session(&mut self) -> io::Result<String> {
        let reply = self.call(
            SECRETS,
            SERVICE_PATH,
            SERVICE,
            "OpenSession",
            &[
                Value::Str("plain".into()),
                Value::Variant(Box::new(Value::Str(String::new()))),
            ],
        )?;
        Ok(reply
            .get(1)
            .ok_or_else(|| malformed("session"))?
            .text()?
            .to_string())
    }

    fn search(&mut self, attributes: &[(&str, &str)]) -> io::Result<(Vec<String>, Vec<String>)> {
        let reply = self.call(
            SECRETS,
            SERVICE_PATH,
            SERVICE,
            "SearchItems",
            &[attribute_map(attributes)],
        )?;
        match reply.as_slice() {
            [unlocked, locked] => Ok((unlocked.paths()?, locked.paths()?)),
            _ => Err(malformed("search result")),
        }
    }

    fn unlock(&mut self, objects: &[String]) -> io::Result<Vec<String>> {
        let list = Value::Array(
            "o".into(),
            objects.iter().cloned().map(Value::Path).collect(),
        );
        let reply = self.call(SECRETS, SERVICE_PATH, SERVICE, "Unlock", &[list])?;
        let [unlocked, prompt] = reply.as_slice() else {
            return Err(malformed("unlock result"));
        };
        let mut unlocked = unlocked.paths()?;
        if let Some(more) = self.prompted(prompt.text()?)? {
            unlocked.extend(more.paths()?);
        }
        Ok(unlocked)
    }
}

fn attribute_map(attributes: &[(&str, &str)]) -> Value {
    let entries = attributes
        .iter()
        .map(|(k, v)| {
            Value::Entry(
                Box::new(Value::Str((*k).into())),
                Box::new(Value::Str((*v).into())),
            )
        })
        .collect();
    Value::Array("{ss}".into(), entries)
}

pub fn get(attributes: &[(&str, &str)]) -> io::Result<Option<Vec<u8>>> {
    let mut bus = Bus::open()?;
    let session = bus.session()?;
    let (mut unlocked, locked) = bus.search(attributes)?;
    if unlocked.is_empty() && !locked.is_empty() {
        unlocked = bus.unlock(&locked)?;
    }
    let Some(item) = unlocked.first() else {
        return Ok(None);
    };
    let reply = bus.call(SECRETS, item, ITEM, "GetSecret", &[Value::Path(session)])?;
    let secret = reply.first().ok_or_else(|| malformed("secret"))?.items()?;
    secret
        .get(2)
        .ok_or_else(|| malformed("secret value"))?
        .bytes()
        .map(Some)
}

pub fn set(attributes: &[(&str, &str)], label: &str, value: &[u8]) -> io::Result<()> {
    let mut bus = Bus::open()?;
    let session = bus.session()?;
    let reply = bus.call(
        SECRETS,
        SERVICE_PATH,
        SERVICE,
        "ReadAlias",
        &[Value::Str("default".into())],
    )?;
    let collection = reply
        .first()
        .ok_or_else(|| malformed("collection"))?
        .text()?
        .to_string();
    if collection == NO_PROMPT {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            "the Secret Service has no default collection",
        ));
    }
    if !bus
        .unlock(std::slice::from_ref(&collection))?
        .contains(&collection)
    {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "the Secret Service's default collection stayed locked",
        ));
    }
    let property = |name: &str, value: Value| {
        Value::Entry(
            Box::new(Value::Str(format!("{ITEM}.{name}"))),
            Box::new(Value::Variant(Box::new(value))),
        )
    };
    let properties = Value::Array(
        "{sv}".into(),
        vec![
            property("Label", Value::Str(label.into())),
            property("Attributes", attribute_map(attributes)),
        ],
    );
    let bytes = |b: &[u8]| Value::Array("y".into(), b.iter().copied().map(Value::Byte).collect());
    let secret = Value::Struct(vec![
        Value::Path(session),
        bytes(&[]),
        bytes(value),
        Value::Str("text/plain".into()),
    ]);
    let reply = bus.call(
        SECRETS,
        &collection,
        COLLECTION,
        "CreateItem",
        &[properties, secret, Value::Bool(true)],
    )?;
    let prompt = reply
        .get(1)
        .ok_or_else(|| malformed("prompt"))?
        .text()?
        .to_string();
    bus.prompted(&prompt)?;
    Ok(())
}

pub fn delete(attributes: &[(&str, &str)]) -> io::Result<()> {
    let mut bus = Bus::open()?;
    let (unlocked, _) = bus.search(attributes)?;
    for item in unlocked {
        let reply = bus.call(SECRETS, &item, ITEM, "Delete", &[])?;
        let prompt = reply
            .first()
            .ok_or_else(|| malformed("prompt"))?
            .text()?
            .to_string();
        bus.prompted(&prompt)?;
    }
    Ok(())
}
