use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use serde_json::{json, Value};

const SESSION: &str = "sess-3828";
const DOC: &str = "01JC3828000000000000000001";

#[test]
fn a_render_back_that_panics_beside_the_line_ends_the_core_at_once() {
    let evidence = std::env::temp_dir().join(format!("deep-show-3828-{}", std::process::id()));
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("canvas")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .expect("deep-show starts");
    let mut stdin = child.stdin.take().expect("stdin");
    let mut lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
    let mut ask = |line: Value| -> Value {
        writeln!(stdin, "{line}").expect("written");
        let answer = lines.next().expect("an answer").expect("a line");
        serde_json::from_str(&answer).expect("JSON")
    };
    let world = json!({"world": {
        "evidence": evidence,
        "planted": "beside_panics",
        "sessions": {SESSION: {"thread": SESSION, "name": "Panics", "process": {"pid": 0, "start": 0}}},
        "record": {},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "packs": [],
    }});
    assert_eq!(ask(world)["ok"], json!(true), "the world is taken");
    let board = json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.", "size": [320, 200],
        "items": {"back": {"id": "back", "kind": "rect@1", "name": "Backdrop", "order": "a0",
                           "params": {"box": [0, 0, 320, 200], "paint": {"fill": {"role": "ground"}}}}}});
    let shown = ask(
        json!({"call": {"call": "deep_show", "session": SESSION, "doc": DOC, "t": "0s",
        "size": [320, 200], "include": ["issues"], "document": board}}),
    );
    assert_eq!(
        shown["reply"]["outcome"],
        json!("presented"),
        "the board is presented: {shown}"
    );
    let back = json!({"call": {"call": "render_back", "session": SESSION, "doc": DOC, "t": 0, "rev": 1, "size": [320, 200]}});
    writeln!(stdin, "{back}").expect("written");
    let pid = child.id();
    let (exited, exit) = mpsc::channel();
    std::thread::spawn(move || {
        let _ = exited.send(child.wait().expect("the core's state"));
    });
    let ended = exit.recv_timeout(Duration::from_secs(20)).ok();
    if ended.is_none() {
        stop(pid);
        exit.recv().ok();
    }
    std::fs::remove_dir_all(&evidence).ok();
    let status = ended.expect("the core ends within 20 s of a panic beside its line, rather than holding the render-back to the hub's 60 s deadline");
    assert_eq!(
        status.code(),
        Some(101),
        "the core ends as a panic ends it, with 101"
    );
}

#[cfg(unix)]
fn stop(pid: u32) {
    unsafe { libc::kill(pid as libc::pid_t, libc::SIGKILL) };
}

#[cfg(windows)]
fn stop(pid: u32) {
    let system = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:/Windows".into());
    let _ = Command::new(
        std::path::Path::new(&system)
            .join("System32")
            .join("taskkill.exe"),
    )
    .args(["/F", "/PID", &pid.to_string()])
    .output();
}
