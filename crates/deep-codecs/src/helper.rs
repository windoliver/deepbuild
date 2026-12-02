use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

use serde_json::{json, Value};

use crate::{Caps, ENCODE_TOOL};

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

    pub fn ask(&mut self, job: &Value) -> Value {
        let op = job["op"].as_str().unwrap_or_default().to_string();
        let mut line = String::new();
        let answered = self
            .stdin
            .as_mut()
            .is_some_and(|s| writeln!(s, "{job}").is_ok() && s.flush().is_ok())
            && (self.stdout.as_mut()).is_some_and(|o| o.read_line(&mut line).is_ok_and(|n| n > 0));
        let mut v: Value = match answered {
            true => serde_json::from_str(&line).unwrap_or_default(),
            false => {
                json!({"reply": {"error": format!("the {} process {} ended", self.role, self.pid)}})
            }
        };
        self.jobs.push((op, v["file"].as_str().map(str::to_string)));
        v.get_mut("reply").map(Value::take).unwrap_or_default()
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
        let _ = self.child.wait();
    }
}
