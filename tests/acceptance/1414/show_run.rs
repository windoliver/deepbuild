use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use serde_json::Value;

pub const LEASE: &str = "~/.cache/deepbuild-gpu/lease";

pub struct World {
    pub home: PathBuf,
}

impl World {
    pub fn new(name: &str) -> World {
        let home = std::env::temp_dir().join(format!("deep-1414-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(&home).expect("the test's HOME");
        World { home }
    }

    pub fn evidence(&self) -> PathBuf {
        self.home.join("evidence")
    }

    fn lease_file(&self) -> PathBuf {
        self.home.join(".cache").join("deepbuild-gpu").join("lease")
    }
}

impl Drop for World {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.home);
    }
}

pub struct Answered {
    pub replies: Vec<Value>,
    pub lease_after: Option<String>,
}

pub fn answered_within(id: &str, world: &World, scenario: &Value, within: Duration, what: &str) -> Answered {
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .env("HOME", &world.home)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("the scenario is written");
    let stdout = child.stdout.take().expect("stdout");
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut line = String::new();
        let read = BufReader::new(stdout).read_line(&mut line);
        let _ = tx.send(read.map(|_| line));
    });
    let answer = rx.recv_timeout(within);
    let lease_after = std::fs::read_to_string(world.lease_file()).ok();
    let _ = child.kill();
    let status = child.wait();
    let line = match answer {
        Ok(Ok(line)) if !line.trim().is_empty() => line,
        Ok(_) | Err(mpsc::RecvTimeoutError::Disconnected) => {
            panic!("{id}: deep-show run ended with no answer ({status:?}): {what}")
        }
        Err(mpsc::RecvTimeoutError::Timeout) => {
            panic!("{id}: deep-show run gave no answer within {within:?}, so it still waits: {what}")
        }
    };
    let answer: Value = serde_json::from_str(&line)
        .unwrap_or_else(|e| panic!("{id}: deep-show's answer isn't one JSON line ({e}): {line}"));
    let replies = answer["replies"]
        .as_array()
        .cloned()
        .unwrap_or_else(|| panic!("{id}: deep-show answered no replies: {answer}"));
    Answered { replies, lease_after }
}
