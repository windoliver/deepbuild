use serde_json::{json, Value};
use std::collections::VecDeque;
use std::fmt;
use std::fs::File;
use std::io::{BufRead, BufReader, Write};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

#[derive(Debug)]
pub enum Error {
    Closed,
    Deadline(String),
    Refused { method: String, message: String },
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Closed => write!(f, "the browser closed its pipe"),
            Error::Deadline(what) => write!(f, "no answer to {what} in time"),
            Error::Refused { method, message } => write!(f, "{method}: {message}"),
        }
    }
}

pub struct Pipe {
    tx: File,
    rx: Receiver<Value>,
    next: u64,
    events: VecDeque<Value>,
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
        }
    }

    pub(crate) fn send(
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

    pub fn call(
        &mut self,
        session: Option<&str>,
        method: &str,
        params: Value,
        within: Duration,
    ) -> Result<Value, Error> {
        let mut answers = self.calls(session, vec![(method, params)], within)?;
        Ok(answers.pop().unwrap_or_default())
    }

    pub fn calls(
        &mut self,
        session: Option<&str>,
        calls: Vec<(&str, Value)>,
        within: Duration,
    ) -> Result<Vec<Value>, Error> {
        let mut waiting = Vec::with_capacity(calls.len());
        for (method, params) in calls {
            waiting.push((method, self.send(session, method, params)?, None));
        }
        let until = Instant::now() + within;
        while let Some(method) = waiting.iter().find(|w| w.2.is_none()).map(|w| w.0) {
            let message = self.receive(until, method)?;
            let Some(slot) = waiting
                .iter_mut()
                .find(|w| message["id"].as_u64() == Some(w.1))
            else {
                if message.get("method").is_some() {
                    self.events.push_back(message);
                }
                continue;
            };
            if let Some(e) = message.get("error") {
                return Err(Error::Refused {
                    method: slot.0.into(),
                    message: e["message"].as_str().unwrap_or("refused").into(),
                });
            }
            slot.2 = Some(message["result"].clone());
        }
        Ok(waiting
            .into_iter()
            .map(|w| w.2.unwrap_or_default())
            .collect())
    }

    pub fn wait(
        &mut self,
        session: Option<&str>,
        method: &str,
        within: Duration,
    ) -> Result<Value, Error> {
        let matches = |e: &Value| e["method"] == method && e["sessionId"].as_str() == session;
        if let Some(i) = self.events.iter().position(matches) {
            return Ok(self.events.remove(i).unwrap_or_default());
        }
        let until = Instant::now() + within;
        loop {
            let message = self.receive(until, method)?;
            if matches(&message) {
                return Ok(message);
            }
            if message.get("method").is_some() {
                self.events.push_back(message);
            }
        }
    }

    fn receive(&mut self, until: Instant, what: &str) -> Result<Value, Error> {
        match self
            .rx
            .recv_timeout(until.saturating_duration_since(Instant::now()))
        {
            Ok(message) => Ok(message),
            Err(RecvTimeoutError::Timeout) => Err(Error::Deadline(what.into())),
            Err(RecvTimeoutError::Disconnected) => Err(Error::Closed),
        }
    }
}
