#![cfg(unix)]

use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

struct Served {
    serve: Option<Child>,
    to_serve: Option<ChildStdin>,
    replies: Receiver<String>,
}

impl Served {
    fn with_terminal_panel() -> Served {
        let mut serve = Command::new(env!("CARGO_BIN_EXE_deep-show"))
            .arg("serve")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("serve starts");
        let to_serve = serve.stdin.take();
        let (lines, replies) = mpsc::channel();
        let out = serve.stdout.take().expect("stdout");
        thread::spawn(move || {
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                let _ = lines.send(line);
            }
        });
        let mut served = Served {
            serve: Some(serve),
            to_serve,
            replies,
        };
        served
            .call(json!({"panels": {"term": {"rect": [0, 0, 960, 576]}}}), 20)
            .expect("setup");
        served
            .call(
                json!({"call": "install", "manifest": {"panels": {"term": {"raw_input": true,
                "tree": [{"id": "s", "component": "cells", "terminal": "T1"}]}}}}),
                20,
            )
            .expect("install");
        served
    }

    fn call(&mut self, c: Value, secs: u64) -> Option<Value> {
        writeln!(self.to_serve.as_mut()?, "{c}").ok()?;
        let line = self.replies.recv_timeout(Duration::from_secs(secs)).ok()?;
        serde_json::from_str(&line).ok()
    }

    fn open(&mut self, script: &str) -> Value {
        self.call(
            json!({"call": "terminal_open", "terminal": "T1", "panel": "term", "cols": 80, "rows": 24,
            "program": {"argv": ["/bin/sh", "-c", script]}}),
            20,
        )
        .expect("terminal_open")
    }

    fn close_and_wait(mut self) {
        self.to_serve.take();
        let mut serve = self.serve.take().expect("serve");
        let pid = serve.id() as libc::pid_t;
        let (exited, exit) = mpsc::channel();
        thread::spawn(move || {
            let _ = exited.send(serve.wait());
        });
        if exit.recv_timeout(Duration::from_secs(20)).is_err() {
            unsafe { libc::kill(pid, libc::SIGKILL) };
            panic!("serve did not exit within 20 s of its input closing");
        }
    }

    fn host_gone(&mut self) -> Option<Value> {
        self.call(json!({"call": "cells", "terminal": "T1"}), 2)
    }
}

impl Drop for Served {
    fn drop(&mut self) {
        if let Some(serve) = self.serve.as_mut() {
            let _ = serve.kill();
            let _ = serve.wait();
        }
    }
}

fn pid_of(reply: &Value, part: &str) -> libc::pid_t {
    reply[part]["pid"]
        .as_i64()
        .unwrap_or_else(|| panic!("{part}.pid in {reply}")) as libc::pid_t
}

fn still_running(pid: libc::pid_t) -> bool {
    unsafe { libc::kill(pid, 0) == 0 }
}

#[test]
fn a_query_to_a_terminal_whose_host_was_killed_answers_host_gone_at_once() {
    let mut served = Served::with_terminal_panel();
    let opened = served.open("sleep 120");
    assert_eq!(opened["opened"], true, "{opened}");
    unsafe { libc::kill(pid_of(&opened, "host"), libc::SIGKILL) };
    assert_eq!(
        served.host_gone(),
        Some(json!({"code": "host_gone"})),
        "no host_gone within 2 s"
    );
    served.close_and_wait();
    assert!(
        !still_running(pid_of(&opened, "program")),
        "the program outlived serve"
    );
}

#[test]
fn a_second_open_of_one_terminal_is_refused_and_nothing_outlives_serve() {
    let mut served = Served::with_terminal_panel();
    let ignores_hangup = "trap '' HUP; sleep 120";
    let first = served.open(ignores_hangup);
    assert_eq!(first["opened"], true, "{first}");
    let second = served.open(ignores_hangup);
    assert_eq!(
        second,
        json!({"code": "already_open", "terminal": "T1"}),
        "the second open"
    );
    served.close_and_wait();
    for reply in [&first, &second] {
        for part in ["host", "program"] {
            if reply[part]["pid"].is_null() {
                continue;
            }
            let pid = pid_of(reply, part);
            assert!(!still_running(pid), "{part} {pid} outlived serve: {reply}");
        }
    }
}

#[test]
fn a_terminal_whose_host_was_killed_opens_again_and_its_first_program_ends() {
    let mut served = Served::with_terminal_panel();
    let first = served.open("trap '' HUP; sleep 120");
    assert_eq!(first["opened"], true, "{first}");
    unsafe { libc::kill(pid_of(&first, "host"), libc::SIGKILL) };
    assert_eq!(served.host_gone(), Some(json!({"code": "host_gone"})));
    let again = served.open("sleep 120");
    assert_eq!(
        again["opened"], true,
        "the open after the host was killed: {again}"
    );
    assert!(
        !still_running(pid_of(&first, "program")),
        "the first program outlived its reopened terminal"
    );
    served.close_and_wait();
}
