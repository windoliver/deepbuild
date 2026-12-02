use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::net::UnixListener;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;

fn shipped_entry(name: &str) -> String {
    let rules = include_str!("../default-rules.json");
    let at = rules
        .find(&format!("\"{name}\": {{"))
        .unwrap_or_else(|| panic!("default-rules.json ships no {name} entry"));
    let start = at + rules[at..].find('{').unwrap();
    let end = start + rules[start..].find('}').unwrap();
    rules[start..=end].to_string()
}

fn home_with(name: &str, entries: &[&str]) -> PathBuf {
    let home = PathBuf::from(format!("/tmp/dh3920-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(home.join(".deepbuild")).unwrap();
    let entries = entries
        .iter()
        .map(|e| format!("\"{e}\":{}", shipped_entry(e)))
        .collect::<Vec<_>>()
        .join(",");
    std::fs::write(
        home.join(".deepbuild/rules.json"),
        format!(r#"{{"v":1,"entries":{{{entries}}}}}"#),
    )
    .unwrap();
    home
}

fn hub_that_reads_and_never_acknowledges(home: &Path) -> std::thread::JoinHandle<()> {
    let listener = UnixListener::bind(home.join(".deepbuild/hub.sock")).unwrap();
    std::thread::spawn(move || {
        let Ok((mut stream, _)) = listener.accept() else {
            return;
        };
        let _ = stream.write_all(b"{\"v\":1,\"hello\":\"hub\",\"features\":[]}\n");
        stream
            .set_read_timeout(Some(Duration::from_secs(5)))
            .unwrap();
        let mut reader = BufReader::new(&stream);
        let mut request = String::new();
        let _ = reader.read_line(&mut request);
        let _ = reader.read_to_end(&mut Vec::new());
    })
}

fn hub_that_acknowledges_a_hold_then_hangs_up(home: &Path) -> std::thread::JoinHandle<()> {
    let listener = UnixListener::bind(home.join(".deepbuild/hub.sock")).unwrap();
    std::thread::spawn(move || {
        let Ok((mut stream, _)) = listener.accept() else {
            return;
        };
        let _ = stream.write_all(b"{\"v\":1,\"hello\":\"hub\",\"features\":[]}\n");
        stream
            .set_read_timeout(Some(Duration::from_secs(5)))
            .unwrap();
        let mut request = String::new();
        let _ = BufReader::new(&stream).read_line(&mut request);
        let Some(at) = request.find("\"id\":\"").map(|at| at + 6) else {
            return;
        };
        let held_until = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis()
            + 5000;
        let _ = stream.write_all(
            format!(
                "{{\"v\":1,\"ack\":\"{}\",\"hold_until_ms\":{held_until}}}\n",
                &request[at..at + 26]
            )
            .as_bytes(),
        );
    })
}

fn pre_tool_use(home: &Path, command: &str) -> (Option<i32>, String) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-hook"))
        .args(["claude-code", "PreToolUse"])
        .env_clear()
        .env("HOME", home)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let payload = format!(
        r#"{{"session_id":"s","cwd":"/tmp","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{{"command":"{command}"}}}}"#
    );
    let mut stdin = child.stdin.take().unwrap();
    stdin.write_all(payload.as_bytes()).unwrap();
    drop(stdin);
    let out = child.wait_with_output().unwrap();
    (
        out.status.code(),
        String::from_utf8_lossy(&out.stderr).into_owned(),
    )
}

fn with_late_hub(name: &str, entries: &[&str], command: &str) -> (Option<i32>, String) {
    let home = home_with(name, entries);
    let hub = hub_that_reads_and_never_acknowledges(&home);
    let decided = pre_tool_use(&home, command);
    hub.join().unwrap();
    std::fs::remove_dir_all(&home).unwrap();
    decided
}

fn with_no_hub(name: &str, entries: &[&str], command: &str) -> (Option<i32>, String) {
    let home = home_with(name, entries);
    let decided = pre_tool_use(&home, command);
    std::fs::remove_dir_all(&home).unwrap();
    decided
}

const HOLDS: [(&str, &str); 4] = [
    ("push-needs-ask", "git push origin main"),
    ("pr-needs-ask", "gh pr create --fill"),
    (
        "merge-needs-ask",
        "gh pr merge 12 --squash --match-head-commit abc123",
    ),
    ("send-needs-ask", "gh pr comment 12 --body hi"),
];

#[test]
fn a_late_hub_turns_a_matched_block_hold_into_a_denial_that_says_to_retry() {
    for (entry, command) in HOLDS {
        let (code, stderr) = with_late_hub("late", &[entry, "authority-push"], command);
        assert_eq!(
            code,
            Some(2),
            "{entry}: `{command}` with the hub reached and late is denied: {stderr}"
        );
        assert!(
            stderr.contains(&format!("guard {entry}")) && stderr.contains("Retry"),
            "{entry}: the denial names the entry and says to retry once the hub answers: {stderr}"
        );
    }
}

#[test]
fn a_late_hub_still_allows_a_call_no_block_hold_matches() {
    let (code, stderr) = with_late_hub("twin", &["push-needs-ask", "authority-push"], "git status");
    assert_eq!(code, Some(0), "`git status` matches no hold: {stderr}");
    let (code, stderr) = with_late_hub("watch", &["authority-push"], "git push origin main");
    assert_eq!(
        code,
        Some(0),
        "a watch entry only records the push, so a late hub lets it through: {stderr}"
    );
}

#[test]
fn a_hub_that_is_not_there_leaves_a_non_fail_closed_hold_allowed() {
    let (code, stderr) = with_no_hub("down", &["push-needs-ask"], "git push origin main");
    assert_eq!(
        code,
        Some(0),
        "with no hub listening the push is allowed and spooled, as #304 says: {stderr}"
    );
}

#[test]
fn a_hub_that_hangs_up_after_acknowledging_a_hold_is_late_for_a_matched_hold() {
    let home = home_with("hangup", &["push-needs-ask"]);
    let hub = hub_that_acknowledges_a_hold_then_hangs_up(&home);
    let (code, stderr) = pre_tool_use(&home, "git push origin main");
    hub.join().unwrap();
    std::fs::remove_dir_all(&home).unwrap();
    assert_eq!(
        code,
        Some(2),
        "the hub took the push and then went: it is denied, saying to retry: {stderr}"
    );
    assert!(stderr.contains("Retry"), "{stderr}");
}

#[test]
fn an_entry_deep_hook_cannot_read_whole_is_no_late_hold() {
    let home = home_with("unread", &[]);
    std::fs::write(
        home.join(".deepbuild/rules.json"),
        r#"{"v":1,"entries":{"newer":{"match":"effect:not-a-class","scope":"all_repos","mode":"block","reason":"r","next_step":"n","fail_closed":false}}}"#,
    )
    .unwrap();
    let hub = hub_that_reads_and_never_acknowledges(&home);
    let (code, stderr) = pre_tool_use(&home, "ls");
    hub.join().unwrap();
    std::fs::remove_dir_all(&home).unwrap();
    assert_eq!(
        code,
        Some(0),
        "an entry this deep-hook can't read meets every call, so a late hub doesn't deny `ls` for it: {stderr}"
    );
}
