use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fmt;
use std::fs::File;
use std::io::{BufRead, BufReader, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

static STOPPED: AtomicBool = AtomicBool::new(false);

pub fn stop() {
    STOPPED.store(true, Ordering::SeqCst);
}

pub fn stopped() -> bool {
    STOPPED.load(Ordering::SeqCst)
}

const TICK: Duration = Duration::from_millis(20);

#[derive(Debug)]
pub enum Error {
    Closed,
    Deadline(String),
    Refused { method: String, message: String },
    Stopped,
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Closed => write!(f, "the browser closed its pipe"),
            Error::Deadline(what) => write!(f, "no answer to {what} in time"),
            Error::Refused { method, message } => write!(f, "{method}: {message}"),
            Error::Stopped => write!(f, "stopped"),
        }
    }
}

impl From<Error> for String {
    fn from(e: Error) -> String {
        e.to_string()
    }
}

pub type Outbox = Vec<(Option<String>, &'static str, Value)>;

pub trait Watcher {
    fn event(&mut self, event: &Value, out: &mut Outbox) -> bool;
    fn tick(&mut self, out: &mut Outbox);
}

pub struct Pipe {
    tx: File,
    rx: Receiver<Value>,
    next: u64,
    events: VecDeque<Value>,
    replies: HashMap<u64, Value>,
    unwanted: HashSet<u64>,
    watcher: Option<Box<dyn Watcher>>,
}

impl Pipe {
    pub(crate) fn new(tx: File, rx: File) -> Pipe {
        let (sink, rx_messages) = channel();
        std::thread::spawn(move || {
            let mut rx = BufReader::new(rx);
            let mut frame = Vec::new();
            loop {
                frame.clear();
                match rx.read_until(0, &mut frame) {
                    Ok(_) if frame.last() == Some(&0) => {
                        frame.pop();
                        let Ok(message) = serde_json::from_slice(&frame) else {
                            continue;
                        };
                        if sink.send(message).is_err() {
                            return;
                        }
                    }
                    _ => return,
                }
            }
        });
        Pipe {
            tx,
            rx: rx_messages,
            next: 0,
            events: VecDeque::new(),
            replies: HashMap::new(),
            unwanted: HashSet::new(),
            watcher: None,
        }
    }

    pub fn watch(&mut self, watcher: Option<Box<dyn Watcher>>) -> Option<Box<dyn Watcher>> {
        std::mem::replace(&mut self.watcher, watcher)
    }

    pub fn send(
        &mut self,
        session: Option<&str>,
        method: &str,
        params: Value,
    ) -> Result<u64, Error> {
        self.next += 1;
        let mut message = json!({ "id": self.next, "method": method, "params": params });
        if let Some(s) = session {
            message["sessionId"] = json!(s);
        }
        let mut bytes = serde_json::to_vec(&message).map_err(|e| Error::Refused {
            method: method.into(),
            message: e.to_string(),
        })?;
        bytes.push(0);
        self.tx.write_all(&bytes).map_err(|_| Error::Closed)?;
        Ok(self.next)
    }

    pub fn post(
        &mut self,
        session: Option<&str>,
        method: &str,
        params: Value,
    ) -> Result<(), Error> {
        let id = self.send(session, method, params)?;
        self.unwanted.insert(id);
        Ok(())
    }

    pub fn call(
        &mut self,
        session: Option<&str>,
        method: &str,
        params: Value,
        within: Duration,
    ) -> Result<Value, Error> {
        let id = self.send(session, method, params)?;
        self.reply(id, method, within)
    }

    pub fn attach(&mut self, target: Value, within: Duration) -> Result<String, Error> {
        let made = self.call(None, "Target.createTarget", target, within)?;
        let attach = json!({ "targetId": made["targetId"], "flatten": true });
        let answer = self.call(None, "Target.attachToTarget", attach, within)?;
        Ok(answer["sessionId"].as_str().unwrap_or_default().to_owned())
    }

    pub fn calls(
        &mut self,
        session: Option<&str>,
        calls: Vec<(&str, Value)>,
        within: Duration,
    ) -> Result<Vec<Value>, Error> {
        let mut ids = Vec::with_capacity(calls.len());
        for (method, params) in calls {
            ids.push((method, self.send(session, method, params)?));
        }
        let mut out = Vec::with_capacity(ids.len());
        let mut failed = None;
        for (method, id) in ids {
            match self.reply(id, method, within) {
                Ok(v) => out.push(v),
                Err(e) => {
                    failed.get_or_insert(e);
                }
            }
        }
        failed.map_or(Ok(out), Err)
    }

    pub fn reply(&mut self, id: u64, method: &str, within: Duration) -> Result<Value, Error> {
        let until = Instant::now() + within;
        loop {
            if let Some(message) = self.replies.remove(&id) {
                if let Some(e) = message.get("error") {
                    return Err(Error::Refused {
                        method: method.into(),
                        message: e["message"].as_str().unwrap_or("refused").into(),
                    });
                }
                return Ok(message["result"].clone());
            }
            self.receive(until, method)?;
        }
    }

    pub fn wait(
        &mut self,
        session: Option<&str>,
        method: &str,
        within: Duration,
    ) -> Result<Value, Error> {
        self.wait_for(
            |e| e["method"] == method && e["sessionId"].as_str() == session,
            method,
            within,
        )
    }

    pub fn wait_for(
        &mut self,
        matches: impl Fn(&Value) -> bool,
        what: &str,
        within: Duration,
    ) -> Result<Value, Error> {
        let until = Instant::now() + within;
        let mut seen = 0;
        loop {
            if let Some(i) = self.events.iter().skip(seen).position(&matches) {
                return Ok(self.events.remove(seen + i).unwrap_or_default());
            }
            seen = self.events.len();
            self.receive(until, what)?;
        }
    }

    pub fn events(&mut self) -> Vec<Value> {
        while let Ok(message) = self.rx.try_recv() {
            self.file(message);
        }
        self.events.drain(..).collect()
    }

    pub fn forget(&mut self, session: Option<&str>, method: &str) {
        while let Ok(message) = self.rx.try_recv() {
            self.file(message);
        }
        self.events
            .retain(|e| !(e["method"] == method && e["sessionId"].as_str() == session));
    }

    fn receive(&mut self, until: Instant, what: &str) -> Result<(), Error> {
        loop {
            if stopped() {
                return Err(Error::Stopped);
            }
            let left = until.saturating_duration_since(Instant::now());
            match self.rx.recv_timeout(left.min(TICK)) {
                Ok(message) => {
                    self.file(message);
                    self.tick();
                    return Ok(());
                }
                Err(RecvTimeoutError::Timeout) if left <= TICK => {
                    return Err(Error::Deadline(what.into()))
                }
                Err(RecvTimeoutError::Timeout) => self.tick(),
                Err(RecvTimeoutError::Disconnected) => return Err(Error::Closed),
            }
        }
    }

    fn file(&mut self, message: Value) {
        if let Some(id) = message["id"].as_u64() {
            if !self.unwanted.remove(&id) {
                self.replies.insert(id, message);
            }
            return;
        }
        let mut out = Outbox::new();
        let taken = self
            .watcher
            .as_mut()
            .is_some_and(|w| w.event(&message, &mut out));
        self.flush(out);
        if !taken {
            self.events.push_back(message);
        }
    }

    fn tick(&mut self) {
        let mut out = Outbox::new();
        if let Some(w) = self.watcher.as_mut() {
            w.tick(&mut out);
        }
        self.flush(out);
    }

    fn flush(&mut self, out: Outbox) {
        for (session, method, params) in out {
            let _ = self.post(session.as_deref(), method, params);
        }
    }
}
