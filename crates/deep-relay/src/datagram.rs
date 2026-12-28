use std::collections::VecDeque;
use std::io::ErrorKind;
use std::sync::Arc;
use std::time::Duration;

use quinn_proto::{Connection, Dir, ReadError, StreamId, TransportConfig, VarInt, WriteError};
use serde_json::{json, Value};

use crate::webtransport;
use crate::wire::{PROTOCOL, PROTOCOL2};
use crate::ws::{Fault, Got};

pub const NAME: &str = "relay-datagram@1";
pub const CONTROL: u8 = 0;
pub const FRAME: u8 = 1;
pub const PACKET_BYTES: usize = 2048;

const HEAD_BYTES: usize = 5;
const READ_BYTES: usize = 65_536;
const SILENT_FOR_MS: u32 = 10_000;
const KEEP_ALIVE: Duration = Duration::from_secs(3);
const STREAM_WINDOW: u32 = 1 << 18;
const CONNECTION_WINDOW: u32 = 1 << 20;
const DATAGRAMS_WAITING_BYTES: usize = 1 << 16;
const STREAMS_EACH_WAY: u32 = 8;

pub fn transport(keeps_alive: bool) -> Arc<TransportConfig> {
    let mut transport = TransportConfig::default();
    transport
        .max_concurrent_bidi_streams(STREAMS_EACH_WAY.into())
        .max_concurrent_uni_streams(STREAMS_EACH_WAY.into())
        .max_idle_timeout(Some(VarInt::from_u32(SILENT_FOR_MS).into()))
        .keep_alive_interval(keeps_alive.then_some(KEEP_ALIVE))
        .stream_receive_window(STREAM_WINDOW.into())
        .receive_window(CONNECTION_WINDOW.into())
        .send_window(STREAM_WINDOW.into())
        .datagram_receive_buffer_size(Some(CONNECTION_WINDOW as usize))
        .datagram_send_buffer_size(DATAGRAMS_WAITING_BYTES)
        .mtu_discovery_config(None)
        .enable_segmentation_offload(false);
    Arc::new(transport)
}

pub fn ask(two: bool) -> Value {
    json!({ "ask": if two { PROTOCOL2 } else { PROTOCOL } })
}

pub fn asked(message: &str) -> Option<bool> {
    let message: Value = serde_json::from_str(message).ok()?;
    match message["ask"].as_str()? {
        PROTOCOL => Some(false),
        PROTOCOL2 => Some(true),
        _ => None,
    }
}

pub fn waiting() -> Fault {
    Fault::Io(ErrorKind::WouldBlock.into())
}

pub fn take(conn: &mut Connection, stream: StreamId, into: &mut Vec<u8>, most: usize) -> bool {
    let mut stream = conn.recv_stream(stream);
    let Ok(mut chunks) = stream.read(true) else {
        return false;
    };
    let mut taken = 0;
    let open = loop {
        if taken >= most {
            break true;
        }
        match chunks.next(most - taken) {
            Ok(Some(chunk)) => {
                taken += chunk.bytes.len();
                into.extend_from_slice(&chunk.bytes);
            }
            Err(ReadError::Blocked) => break true,
            Ok(None) | Err(ReadError::Reset(_)) => break false,
        }
    };
    let _ = chunks.finalize();
    open
}

pub struct Channel {
    pub stream: StreamId,
    pub session: Option<StreamId>,
    prefix: Vec<u8>,
    largest: usize,
    most_waiting: usize,
    held: Vec<u8>,
    open: bool,
    needless: usize,
    out: VecDeque<u8>,
}

impl Channel {
    pub fn new(stream: StreamId, largest: usize, most_waiting: usize) -> Channel {
        Channel {
            stream,
            session: None,
            prefix: Vec::new(),
            largest,
            most_waiting,
            held: Vec::new(),
            open: true,
            needless: 0,
            out: VecDeque::new(),
        }
    }

    pub fn opened(conn: &mut Connection, largest: usize) -> Option<Channel> {
        let stream = conn.streams().open(Dir::Bi)?;
        Some(Channel::new(stream, largest, usize::MAX))
    }

    pub fn in_session(mut self, session: StreamId, held: Vec<u8>) -> Channel {
        self.session = Some(session);
        self.prefix = webtransport::datagram_prefix(session.into());
        self.held = held;
        self
    }

    pub fn control(&mut self, conn: &mut Connection, text: String) -> Result<(), Fault> {
        self.queue(conn, CONTROL, text.as_bytes())
    }

    pub fn needlessly_streamed(&self) -> usize {
        self.needless
    }

    fn fits(&self, conn: &mut Connection, frame: &[u8]) -> bool {
        let room = conn.datagrams().max_size().unwrap_or(0);
        self.prefix.len() + frame.len() <= room
    }

    pub fn frame(&mut self, conn: &mut Connection, frame: &[u8]) -> Result<(), Fault> {
        if !self.fits(conn, frame) {
            return self.streamed_frame(conn, frame);
        }
        let datagram = [&self.prefix, frame].concat();
        let _ = conn.datagrams().send(datagram.into(), true);
        Ok(())
    }

    pub fn streamed_frame(&mut self, conn: &mut Connection, frame: &[u8]) -> Result<(), Fault> {
        self.queue(conn, FRAME, frame)
    }

    fn queue(&mut self, conn: &mut Connection, kind: u8, body: &[u8]) -> Result<(), Fault> {
        let size = u32::try_from(body.len()).map_err(|_| Fault::Size)?;
        if self.out.len() + HEAD_BYTES + body.len() > self.most_waiting {
            return Err(Fault::Ended);
        }
        self.out.push_back(kind);
        self.out.extend(size.to_le_bytes());
        self.out.extend(body);
        self.flush(conn)
    }

    pub fn flush(&mut self, conn: &mut Connection) -> Result<(), Fault> {
        while !self.out.is_empty() {
            match conn.send_stream(self.stream).write(self.out.as_slices().0) {
                Ok(written) => drop(self.out.drain(..written)),
                Err(WriteError::Blocked) => return Ok(()),
                Err(_) => return Err(Fault::Ended),
            }
        }
        Ok(())
    }

    pub fn finish(&mut self, conn: &mut Connection) {
        let _ = conn.send_stream(self.stream).finish();
    }

    pub fn read(&mut self, conn: &mut Connection) -> Result<Got, Fault> {
        loop {
            if let Some(got) = self.message()? {
                if let Got::Binary(frame) = &got {
                    self.needless += usize::from(self.fits(conn, frame));
                }
                return Ok(got);
            }
            let held = self.held.len();
            if self.open {
                self.open = take(conn, self.stream, &mut self.held, READ_BYTES);
            }
            if self.held.len() == held {
                break;
            }
        }
        while let Some(datagram) = conn.datagrams().recv() {
            if let Some(frame) = datagram.strip_prefix(self.prefix.as_slice()) {
                return match frame.len() > self.largest {
                    true => Err(Fault::Size),
                    false => Ok(Got::Binary(frame.to_vec())),
                };
            }
        }
        Err(if self.open { waiting() } else { Fault::Ended })
    }

    fn message(&mut self) -> Result<Option<Got>, Fault> {
        let Some((head, rest)) = self.held.split_first_chunk::<HEAD_BYTES>() else {
            return Ok(None);
        };
        let [kind, size @ ..] = *head;
        let size = u32::from_le_bytes(size) as usize;
        if size > self.largest {
            return Err(Fault::Size);
        }
        let Some(body) = rest.get(..size).map(<[u8]>::to_vec) else {
            return Ok(None);
        };
        self.held.drain(..HEAD_BYTES + size);
        match kind {
            CONTROL => String::from_utf8(body)
                .map(|text| Some(Got::Text(text)))
                .map_err(|_| Fault::Protocol("a control message that isn't UTF-8")),
            FRAME => Ok(Some(Got::Binary(body))),
            _ => Err(Fault::Protocol("a message of no kind it knows")),
        }
    }
}
