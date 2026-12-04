use std::{
    io::{BufRead as _, BufReader, Read as _, Write as _},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{mpsc, Arc, Mutex},
    time::Duration,
};

use serde_json::{json, Value};

use crate::panel_tree::{parse, Node};

pub(crate) const MAX_LINE: u64 = 32 << 20;
pub(crate) const STUCK: Duration = Duration::from_secs(60);

pub(crate) struct Host {
    pub(crate) child: Child,
    pub(crate) stdin: Arc<Mutex<ChildStdin>>,
    pub(crate) lines: mpsc::Receiver<String>,
    pub(crate) pid: u32,
    pub(crate) moves: Vec<Value>,
    pub(crate) unbound: Vec<Value>,
}

impl Host {
    pub(crate) fn start(
        path: &Path,
        panel: &Path,
        draw: bool,
        page: Option<&Value>,
    ) -> Result<Self, String> {
        let mut command = Command::new(path);
        command.env_clear().args(["serve", "--panel"]).arg(panel);
        if let Some(page) = page {
            command.arg("--page").arg(page.to_string());
        }
        let env = ["HOME", "USERPROFILE", "SystemRoot"]; // copy-exception: the variables the panel host keeps
        for kept in env {
            if let Some(value) = std::env::var_os(kept) {
                command.env(kept, value);
            }
        }
        if draw {
            command.arg("--draw");
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|error| format!("the panel host didn't start: {error}"))?;
        let stdin = child.stdin.take().expect("piped");
        let stdout = child.stdout.take().expect("piped");
        let (send, lines) = mpsc::channel();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            loop {
                let mut line = String::new();
                let read = (&mut reader).take(MAX_LINE).read_line(&mut line);
                if !matches!(read, Ok(n) if n > 0) || !line.ends_with('\n') {
                    break;
                }
                line.pop();
                if send.send(line).is_err() {
                    break;
                }
            }
        });
        let mut host = Host {
                    pid: child.id(),
            child,
            stdin: Arc::new(Mutex::new(stdin)),
            lines,
                    moves: Vec::new(),
                    unbound: Vec::new(),
        };
        let ready = host
            .next()
            .map_err(|_| "the panel host died before it was ready".to_owned())?;
        if ready["ready"] != true {
            return Err(format!("the panel host said {ready}"));
        }
        Ok(host)
    }

    pub(crate) fn pid(&self) -> u32 {
        self.pid
    }

    pub(crate) fn gone(&mut self) -> bool {
        !matches!(self.child.try_wait(), Ok(None))
    }

    pub(crate) fn send(&mut self, command: Value) -> Result<(), String> {
        write(&self.stdin, &command)
    }

    fn next(&mut self) -> Result<Value, String> {
        let line = self
            .lines
            .recv_timeout(STUCK)
            .map_err(|error| match error {
                mpsc::RecvTimeoutError::Timeout => "host_stuck".to_owned(),
                mpsc::RecvTimeoutError::Disconnected => "host_gone".to_owned(),
            })?;
        serde_json::from_str(&line).map_err(|_| format!("the panel host wrote {line:?}"))
    }

    pub(crate) fn reply(&mut self) -> Result<Value, String> {
        loop {
            let reply = self.next()?;
            if !reply["move"].is_null() {
                self.moves
                    .push(json!({ "serial": reply["move"]["serial"], "result": "refused" }));
                self.send(json!({ "granted": false }))?;
            } else if reply["released"].is_null()
                && reply["frame"].is_null()
                && reply["op"].is_null()
            {
                if let Some(unbound) = reply["unbound"].as_array() {
                    self.unbound.extend(unbound.iter().cloned());
                }
                return Ok(reply);
            }
        }
    }

    pub(crate) fn update(&mut self) -> Result<(Node, u64), String> {
        let (tree, nanos) = self.tree("invalidate")?;
        Ok((
            tree,
            nanos.ok_or("the panel host sent a tree with no scriptNs")?,
        ))
    }

    pub(crate) fn tree(&mut self, cmd: &str) -> Result<(Node, Option<u64>), String> {
        self.send(json!({ "cmd": cmd }))?;
        let reply = self.reply()?;
        match reply["tree"].as_str() {
            Some(text) => Ok((parse(text)?, reply["scriptNs"].as_u64())),
            None => Err(format!("the panel failed: {}", reply["error"])),
        }
    }
}

fn write(stdin: &Mutex<ChildStdin>, command: &Value) -> Result<(), String> {
    let mut stdin = stdin.lock().map_err(|_| "host_gone".to_owned())?;
    writeln!(stdin, "{command}")
        .and_then(|()| stdin.flush())
        .map_err(|_| "host_gone".to_owned())
}

impl Drop for Host {
    fn drop(&mut self) {
        let _ = self.child.kill();
        // blocking call: reaps the panel host it just killed, which exits at once on SIGKILL.
        let _ = self.child.wait();
    }
}
