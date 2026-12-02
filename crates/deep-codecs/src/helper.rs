use std::io::BufReader;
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
