use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use serde_json::{json, Value};

pub struct Folder(pub PathBuf);

impl Folder {
    pub fn new(name: &str) -> Folder {
        let dir = std::env::temp_dir().join(format!("deep-1414-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("the test's folder");
        Folder(dir)
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub fn replies_within(
    id: &str,
    planted: &str,
    out: &Path,
    calls: Vec<Value>,
    within: Duration,
    what: &str,
) -> Vec<Value> {
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .args(["run", "--backend", "noop", "--planted", planted])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu starts");
    let count = calls.len();
    let scenario = json!({"out": out, "calls": calls});
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("the scenario is written");
    let stdout = child.stdout.take().expect("stdout");
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut line = String::new();
        let read = BufReader::new(stdout).read_line(&mut line);
        let _ = tx.send(read.map(|_| line));
    });
    let answer = rx.recv_timeout(within);
    let _ = child.kill();
    let status = child.wait();
    let line = match answer {
        Ok(Ok(line)) if !line.trim().is_empty() => line,
        Ok(_) | Err(mpsc::RecvTimeoutError::Disconnected) => panic!(
            "{id}: deep-gpu run --planted {planted} ended with no answer ({status:?}): {what}"
        ),
        Err(mpsc::RecvTimeoutError::Timeout) => panic!(
            "{id}: deep-gpu run --planted {planted} gave no answer within {within:?}, so it still waits: {what}"
        ),
    };
    let answer: Value = serde_json::from_str(&line)
        .unwrap_or_else(|e| panic!("{id}: deep-gpu's answer isn't one JSON line ({e}): {line}"));
    match answer["replies"].as_array() {
        Some(replies) if replies.len() == count => replies.clone(),
        _ => panic!("{id}: deep-gpu run --planted {planted} answered no reply for each call: {answer}"),
    }
}

pub fn reason_of(id: &str, reply: &Value, what: &str) -> String {
    reply["reason"]
        .as_str()
        .map(str::to_string)
        .unwrap_or_else(|| panic!("{id}: {what} answered with no error reason: {reply}"))
}
