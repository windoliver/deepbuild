#![allow(dead_code)]

use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

pub const RULES: &str = r#"{"v":1,"entries":{"no-kill-by-name":{"match":"shell:pkill *","scope":"all_repos","mode":"block","reason":"r","next_step":"n","fail_closed":true}}}"#;
pub const PKILL: &[u8] = br#"{"session_id":"s","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"pkill -f node"}}"#;
pub const HELLO: &[u8] = b"{\"v\":1,\"hello\":\"hub\",\"features\":[]}\n";

pub fn fresh_home(home: PathBuf) -> PathBuf {
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(home.join(".deepbuild")).unwrap();
    home
}

pub fn short_home(name: &str) -> PathBuf {
    let home = fresh_home(format!("/tmp/dh315-{name}-{}", std::process::id()).into());
    std::fs::write(home.join(".deepbuild/rules.json"), RULES).unwrap();
    home
}

pub fn shipped_home(name: &str) -> PathBuf {
    let home = fresh_home(format!("/tmp/{name}-{}", std::process::id()).into());
    std::fs::write(
        home.join(".deepbuild/rules.json"),
        include_str!("../../default-rules.json"),
    )
    .unwrap();
    home
}

pub fn shipped_entry(name: &str) -> String {
    let rules = include_str!("../../default-rules.json");
    let at = rules
        .find(&format!("\"{name}\": {{"))
        .unwrap_or_else(|| panic!("default-rules.json ships no {name} entry"));
    let start = at + rules[at..].find('{').unwrap();
    let end = start + rules[start..].find('}').unwrap();
    rules[start..=end].to_string()
}

fn started(home: &Path, event: &str, stdout: Stdio) -> Child {
    Command::new(env!("CARGO_BIN_EXE_deep-hook"))
        .args(["claude-code", event])
        .env_clear()
        .env("HOME", home)
        .stdin(Stdio::piped())
        .stdout(stdout)
        .stderr(Stdio::piped())
        .spawn()
        .unwrap()
}

pub fn hook(home: &Path, event: &str) -> Child {
    started(home, event, Stdio::null())
}

pub fn feed(child: &mut Child, payload: &[u8]) {
    use std::io::Write;
    child.stdin.take().unwrap().write_all(payload).unwrap();
}

pub fn stderr_of(child: &mut Child) -> String {
    let mut stderr = String::new();
    std::io::Read::read_to_string(&mut child.stderr.take().unwrap(), &mut stderr).unwrap();
    stderr
}

pub fn empty_reply(id: &str) -> String {
    format!(
        "{{\"v\":1,\"ack\":\"{id}\",\"hold_until_ms\":null}}\n{{\"v\":1,\"exit\":0,\"stdout\":\"\",\"stderr\":\"\"}}\n"
    )
}

pub fn json_string(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

pub fn bash(command: &str) -> String {
    format!(r#"{{"command":{}}}"#, json_string(command))
}

pub fn decide(home: &Path, cwd: &Path, tool: &str, input: &str) -> (Option<i32>, String) {
    let mut child = started(home, "PreToolUse", Stdio::piped());
    let payload = format!(
        r#"{{"session_id":"s","hook_event_name":"PreToolUse","cwd":{},"tool_name":"{tool}","tool_input":{input}}}"#,
        json_string(&cwd.to_string_lossy())
    );
    feed(&mut child, payload.as_bytes());
    let output = child.wait_with_output().unwrap();
    let said = String::from_utf8_lossy(&output.stdout).to_string()
        + &String::from_utf8_lossy(&output.stderr);
    (output.status.code(), said)
}
