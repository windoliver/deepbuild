use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::{Caps, ENCODE_TOOL};

pub const HELPER_LIMIT: Duration = Duration::from_secs(300);

pub struct Helper {
    pub pid: u32,
    pub role: &'static str,
    pub jobs: Vec<(String, Option<String>)>,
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
            child,
            stdin,
            stdout,
        })
    }

    pub fn ask(&mut self, job: &Value) -> Result<Value, String> {
        let op = job["op"].as_str().unwrap_or_default().to_string();
        let named = format!(
            "the request `{op}` to the {} process {}",
            self.role, self.pid
        );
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
        let line = match line {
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
        let Some(line) = line.strip_suffix('\n') else {
            return Err(format!("{named} had a reply cut at {line:?}"));
        };
        if line.trim().is_empty() {
            return Err(format!("{named} had an empty reply"));
        }
        let mut v: Value = serde_json::from_str(line)
            .map_err(|e| format!("{named} had a reply that isn't JSON ({e}): {line:?}"))?;
        self.jobs.push((op, v["file"].as_str().map(str::to_string)));
        Ok(v.get_mut("reply").map(Value::take).unwrap_or_default())
    }

    pub fn json(&self) -> Value {
        json!({"pid": self.pid, "role": self.role,
            "jobs": self.jobs.iter().map(|(op, file)| json!({"op": op, "file": file})).collect::<Vec<_>>()})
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
