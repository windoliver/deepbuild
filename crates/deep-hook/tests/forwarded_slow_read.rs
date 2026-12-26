#![cfg(target_os = "linux")]

use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const PAST_THE_WATCHDOG: u64 = 51;

fn forwarded_home(name: &str) -> PathBuf {
    let home = PathBuf::from(format!("/tmp/dh6216-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(home.join(".deepbuild")).unwrap();
    std::fs::write(
        home.join(".deepbuild/rules.json"),
        r#"{"v":1,"entries":{}}"#,
    )
    .unwrap();
    std::fs::write(
        home.join(".deepbuild/config.json"),
        format!(
            r#"{{"hub":{{"address":"unix:{}","forwarded":true}}}}"#,
            home.join("hub.sock").display()
        ),
    )
    .unwrap();
    home
}

fn exited(pid: u32) -> bool {
    !std::fs::read_to_string(format!("/proc/{pid}/stat")).is_ok_and(|stat| {
        stat.rsplit_once(')')
            .and_then(|(_, rest)| rest.split_whitespace().next())
            .is_some_and(|state| state != "Z" && state != "X")
    })
}

fn watchdog_naps(pid: u32) -> u64 {
    let Ok(tasks) = std::fs::read_dir(format!("/proc/{pid}/task")) else {
        return 0;
    };
    tasks
        .filter_map(Result::ok)
        .filter(|task| task.file_name().to_str() != Some(pid.to_string().as_str()))
        .filter_map(|task| std::fs::read_to_string(task.path().join("status")).ok())
        .filter_map(|status| {
            status.lines().find_map(|line| {
                line.strip_prefix("voluntary_ctxt_switches:")
                    .and_then(|n| n.trim().parse::<u64>().ok())
            })
        })
        .max()
        .unwrap_or(0)
}

fn until_the_watchdog_naps(pid: u32, naps: u64) -> u64 {
    let give_up = Instant::now() + Duration::from_secs(20);
    loop {
        let seen = watchdog_naps(pid);
        if seen >= naps || exited(pid) || Instant::now() >= give_up {
            return seen;
        }
        std::thread::yield_now();
    }
}

fn hub_that_acks_after_the_watchdog_looks(home: &Path, pid: u32) -> std::thread::JoinHandle<bool> {
    let listener = UnixListener::bind(home.join("hub.sock")).unwrap();
    std::thread::spawn(move || {
        let Ok((mut stream, _)) = listener.accept() else {
            return false;
        };
        let _ = stream.write_all(b"{\"v\":1,\"hello\":\"hub\",\"features\":[]}\n");
        stream
            .set_read_timeout(Some(Duration::from_secs(30)))
            .unwrap();
        let mut request = String::new();
        if BufReader::new(&stream).read_line(&mut request).is_err() {
            return false;
        }
        let Some(id) = request
            .find("\"id\":\"")
            .and_then(|at| request.get(at + 6..at + 32))
        else {
            return false;
        };
        let read_at = watchdog_naps(pid);
        until_the_watchdog_naps(pid, read_at + 2);
        let _ = stream.write_all(
            format!(
                "{{\"v\":1,\"ack\":\"{id}\",\"hold_until_ms\":null}}\n{{\"v\":1,\"exit\":3,\"stdout\":\"\",\"stderr\":\"the hub ruled\"}}\n"
            )
            .as_bytes(),
        );
        true
    })
}

#[test]
fn a_hook_whose_watchdog_passed_48_ms_before_its_call_came_still_gets_the_forwarded_hubs_ruling() {
    let home = forwarded_home("late-call");
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-hook"))
        .args(["claude-code", "PreToolUse"])
        .env_clear()
        .env("HOME", &home)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let pid = child.id();
    let hub = hub_that_acks_after_the_watchdog_looks(&home, pid);
    let napped = until_the_watchdog_naps(pid, PAST_THE_WATCHDOG);
    let mut stdin = child.stdin.take().unwrap();
    let _ = stdin.write_all(
        br#"{"session_id":"s","cwd":"/tmp","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"true"}}"#,
    );
    drop(stdin);
    let out = child.wait_with_output().unwrap();
    let _ = UnixStream::connect(home.join("hub.sock"));
    let asked = hub.join().unwrap();
    let _ = std::fs::remove_dir_all(&home);
    let stderr = String::from_utf8_lossy(&out.stderr);
    assert_eq!(
        (napped >= PAST_THE_WATCHDOG, out.status.code(), stderr.as_ref(), asked),
        (true, Some(3), "the hub ruled", true),
        "a forwarded call that comes after the watchdog's 48 ms gets the hub's reply within the route's time, not the hub-away decision: (the watchdog napped {PAST_THE_WATCHDOG} times before the call, exit, stderr, the hub was sent the call)"
    );
}
