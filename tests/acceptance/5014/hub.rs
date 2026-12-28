#![allow(dead_code)]

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::{json, Value};

pub const AGENTS_SUBSCRIBE: &str = "agents.subscribe";
pub const TERMINAL_SUBSCRIBE: &str = "terminal.subscribe";

pub type Answer = Arc<dyn Fn(&str, &Value) -> Value + Send + Sync>;

#[derive(Clone, Debug)]
pub struct Call {
    pub method: String,
    pub params: Value,
}

type Writer = Arc<Mutex<UnixStream>>;

#[derive(Default)]
struct Log {
    calls: Vec<Call>,
    subscribers: HashMap<String, (Writer, Value)>,
}

pub struct StandIn {
    dir: PathBuf,
    pub socket: PathBuf,
    pub token_file: PathBuf,
    log: Arc<Mutex<Log>>,
}

impl Drop for StandIn {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

static HUBS: AtomicUsize = AtomicUsize::new(0);

impl StandIn {
    pub fn start(answer: Answer) -> StandIn {
        let n = HUBS.fetch_add(1, Ordering::SeqCst);
        let dir = PathBuf::from(format!("/tmp/da5014-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("the stand-in hub's folder");
        let socket = dir.join("hub.sock");
        let token_file = dir.join("control.token");
        let token = format!("stand-in-token-{}-{n}", std::process::id());
        std::fs::write(&token_file, format!("{token}\n")).expect("the control token");
        let listener = UnixListener::bind(&socket).expect("the stand-in hub's socket");
        let log: Arc<Mutex<Log>> = Arc::default();
        let kept = log.clone();
        thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(stream) = stream else { return };
                let (token, answer, log) = (token.clone(), answer.clone(), kept.clone());
                thread::spawn(move || serve(stream, &token, answer, log));
            }
        });
        StandIn {
            dir,
            socket,
            token_file,
            log,
        }
    }

    pub fn calls(&self) -> Vec<Call> {
        self.log.lock().unwrap().calls.clone()
    }

    pub fn count(&self, method: &str) -> usize {
        self.log
            .lock()
            .unwrap()
            .calls
            .iter()
            .filter(|call| call.method == method)
            .count()
    }

    pub fn subscribed(&self, method: &str) -> bool {
        self.log.lock().unwrap().subscribers.contains_key(method)
    }

    pub fn push(&self, method: &str, frame: Value) -> bool {
        let Some((writer, id)) = self.log.lock().unwrap().subscribers.get(method).cloned() else {
            return false;
        };
        let mut line = json!({ "v": 1, "id": id });
        if let (Some(line), Some(frame)) = (line.as_object_mut(), frame.as_object()) {
            line.extend(frame.clone());
        }
        let sent = writer
            .lock()
            .unwrap()
            .write_all(format!("{line}\n").as_bytes())
            .is_ok();
        sent
    }
}

fn hello() -> Value {
    let mut features: Vec<&str> = deep_app::hub::NEEDS.to_vec();
    for method in [AGENTS_SUBSCRIBE, TERMINAL_SUBSCRIBE] {
        if !features.contains(&method) {
            features.push(method);
        }
    }
    json!({
        "v": 1, "hello": "deep-hub", "start": crate::scripted::START, "contract": deep_app::hub::CONTRACT,
        "features": features,
    })
}

fn serve(stream: UnixStream, token: &str, answer: Answer, log: Arc<Mutex<Log>>) {
    let writer: Writer = Arc::new(Mutex::new(stream.try_clone().expect("the connection's writer")));
    let write = |line: &str| {
        writer
            .lock()
            .unwrap()
            .write_all(format!("{line}\n").as_bytes())
            .is_ok()
    };
    if !write(&hello().to_string()) {
        return;
    }
    let mut lines = BufReader::new(stream).lines();
    let Some(Ok(first)) = lines.next() else {
        return;
    };
    let said: Value = serde_json::from_str(&first).unwrap_or(Value::Null);
    if said["hello"] != "app" || said["token"] != token {
        write(&json!({ "v": 1, "id": null, "error": { "code": "credential", "retryable": false } }).to_string());
        return;
    }
    write(&json!({ "v": 1, "role": "app" }).to_string());
    for line in lines {
        let Ok(line) = line else { return };
        let Ok(call) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let method = call["method"].as_str().unwrap_or_default().to_owned();
        let params = call.get("params").cloned().unwrap_or(json!({}));
        let result = answer(&method, &params);
        let reply = json!({ "v": 1, "id": call["id"], "result": result }).to_string();
        {
            let mut log = log.lock().unwrap();
            if method.ends_with(".subscribe") {
                log.subscribers
                    .insert(method.clone(), (writer.clone(), call["id"].clone()));
            }
            log.calls.push(Call { method, params });
        }
        if !write(&reply) {
            return;
        }
    }
}
