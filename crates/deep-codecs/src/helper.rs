use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{Caps, ENCODE_TOOL};

pub const HELPER_LIMIT: Duration = Duration::from_secs(300);

pub struct Helper {
    pub pid: u32,
    pub role: &'static str,
    pub jobs: Vec<(String, Option<String>)>,
    pub decodes: std::collections::BTreeMap<usize, u64>,
    pub(crate) child: Child,
    pub(crate) stdin: Option<ChildStdin>,
    pub(crate) stdout: Option<BufReader<ChildStdout>>,
}

impl Helper {
    pub fn start(
        exe: &Path,
        role: &'static str,
        caps: &Caps,
        planted: Option<&str>,
    ) -> std::io::Result<Helper> {
        let arg = if role == ENCODE_TOOL {
            "encode-tool"
        } else {
            "decode-worker"
        };
        let mut cmd = Command::new(exe);
        cmd.arg(arg).arg("--caps").arg(caps.json().to_string());
        if let Some(p) = planted {
            cmd.arg("--planted").arg(p);
        }
        let mut child = cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn()?;
        let stdin = child.stdin.take();
        let stdout = Some(BufReader::with_capacity(
            1 << 20,
            child.stdout.take().expect("piped"),
        ));
        Ok(Helper {
            pid: child.id(),
            role,
            jobs: Vec::new(),
            decodes: Default::default(),
            child,
            stdin,
            stdout,
        })
    }

    pub fn ask(&mut self, job: &Value) -> Result<Value, String> {
        let op = job["op"].as_str().unwrap_or_default().to_string();
        let line = self.exchange(job, &op)?;
        let mut v: Value = serde_json::from_str(&line).map_err(|e| {
            format!(
                "{} had a reply that isn't JSON ({e}): {line:?}",
                self.named(&op)
            )
        })?;
        self.jobs.push((op, v["file"].as_str().map(str::to_string)));
        self.count(&line);
        Ok(v.get_mut("reply").map(Value::take).unwrap_or_default())
    }

    pub fn ask_as<T: DeserializeOwned>(&mut self, job: &Value) -> Result<T, Value> {
        let op = job["op"].as_str().unwrap_or_default().to_string();
        let line = match self.exchange(job, &op) {
            Ok(line) => line,
            Err(e) => {
                self.jobs.push((op, None));
                return Err(json!({ "error": e }));
            }
        };
        #[derive(Deserialize)]
        struct Line<T> {
            reply: Option<T>,
            file: Option<String>,
        }
        let (reply, file) = match serde_json::from_str::<Line<T>>(&line) {
            Ok(l) => (l.reply, l.file),
            Err(_) => (None, None),
        };
        self.jobs.push((op, file));
        self.count(&line);
        reply.ok_or(Value::Null)
    }

    pub(crate) fn count(&mut self, line: &str) {
        #[derive(Deserialize)]
        struct Count {
            decodes: Option<u64>,
        }
        let n = serde_json::from_str::<Count>(line)
            .ok()
            .and_then(|c| c.decodes);
        if let (Some(n), Some(last)) = (n, self.jobs.len().checked_sub(1)) {
            self.decodes.insert(last, n);
        }
    }

    fn named(&self, op: &str) -> String {
        format!(
            "the request `{op}` to the {} process {}",
            self.role, self.pid
        )
    }

    fn exchange(&mut self, job: &Value, op: &str) -> Result<String, String> {
        let named = self.named(op);
        let (Some(stdin), Some(stdout), child) =
            (self.stdin.as_mut(), self.stdout.as_mut(), &mut self.child)
        else {
            return Err(format!("{named} found the process ended"));
        };
        let line = std::thread::scope(|s| {
            let (tx, rx) = mpsc::channel();
            s.spawn(move || {
                let mut line = String::new();
                let ok = writeln!(stdin, "{job}").is_ok()
                    && stdin.flush().is_ok()
                    && stdout.read_line(&mut line).is_ok();
                let _ = tx.send(ok.then_some(line));
            });
            let line = rx.recv_timeout(HELPER_LIMIT);
            if line.is_err() {
                let _ = child.kill();
            }
            line
        });
        let mut line = match line {
            Ok(Some(line)) => line,
            Ok(None) => return Err(format!("{named} found the process ended")),
            Err(_) => {
                drop(self.stdin.take());
                drop(self.stdout.take());
                let _ = self.child.wait();
                return Err(format!("{named} had no reply within {HELPER_LIMIT:?}"));
            }
        };
        if line.is_empty() {
            return Err(format!("{named} found the process ended"));
        }
        if !line.ends_with('\n') {
            return Err(format!("{named} had a reply cut at {line:?}"));
        }
        line.pop();
        if line.trim().is_empty() {
            return Err(format!("{named} had an empty reply"));
        }
        Ok(line)
    }

    pub fn json(&self) -> Value {
        json!({"pid": self.pid, "role": self.role,
            "jobs": self.jobs.iter().enumerate().map(|(i, (op, file))| json!({"op": op, "file": file,
                "decodes": self.decodes.get(&i)})).collect::<Vec<_>>()})
    }
}

impl Drop for Helper {
    fn drop(&mut self) {
        drop(self.stdin.take());
        drop(self.stdout.take());
        let started = Instant::now();
        let mut pause = Duration::from_micros(200);
        while matches!(self.child.try_wait(), Ok(None)) {
            if started.elapsed() >= HELPER_LIMIT {
                let _ = self.child.kill();
                break;
            }
            std::thread::sleep(pause);
            pause = (pause * 2).min(Duration::from_millis(20));
        }
        let _ = self.child.wait();
    }
}
