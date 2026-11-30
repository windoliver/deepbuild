use std::process::Command;

const RULES: &str = r#"{"v":1,"entries":{"no-kill-by-name":{"match":"shell:pkill *","scope":"all_repos","mode":"block","reason":"r","next_step":"n","fail_closed":true}}}"#;
const PKILL: &[u8] = br#"{"session_id":"s","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"pkill -f node"}}"#;
const HELLO: &[u8] = b"{\"v\":1,\"hello\":\"hub\",\"features\":[]}\n";

fn fresh_home(home: std::path::PathBuf) -> std::path::PathBuf {
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(home.join(".deepbuild")).unwrap();
    home
}

fn feed(child: &mut std::process::Child, payload: &[u8]) {
    use std::io::Write;
    child.stdin.take().unwrap().write_all(payload).unwrap();
}

fn short_home(name: &str) -> std::path::PathBuf {
    let home = fresh_home(format!("/tmp/dh315-{name}-{}", std::process::id()).into());
    std::fs::write(home.join(".deepbuild/rules.json"), RULES).unwrap();
    home
}

#[test]
fn help_marks_the_skeleton() {
    let output = Command::new(env!("CARGO_BIN_EXE_deep-hook"))
        .arg("--help")
        .output()
        .unwrap();
    assert!(output.status.success());
    assert!(String::from_utf8(output.stdout)
        .unwrap()
        .contains("Usage: deep-hook [--help | --version]"));
}

#[test]
fn a_call_with_no_agent_and_event_never_claims_success() {
    let output = Command::new(env!("CARGO_BIN_EXE_deep-hook"))
        .output()
        .unwrap();
    assert_eq!(output.status.code(), Some(2));
    assert!(String::from_utf8(output.stderr)
        .unwrap()
        .contains("Usage: deep-hook <agent> <event>"));
}

fn match_pkill(home: &std::path::Path) -> String {
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-hook"))
        .arg("match")
        .env_clear()
        .env("HOME", home)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .unwrap();
    let mut line = PKILL.to_vec();
    line.push(b'\n');
    feed(&mut child, &line);
    let out = child.wait_with_output().unwrap();
    String::from_utf8(out.stdout).unwrap()
}

#[test]
fn match_says_its_denial_is_for_rules_it_could_not_read() {
    let unread = r#""rules_unread":true"#;
    let home = short_home("m-cut");
    std::fs::write(home.join(".deepbuild/rules.json"), &RULES[..40]).unwrap();
    let out = match_pkill(&home);
    assert!(
        out.contains(unread) && out.contains("rules.json isn't JSON"),
        "cut to 40 bytes: {out}"
    );

    std::fs::remove_file(home.join(".deepbuild/rules.json")).unwrap();
    std::fs::write(home.join(".deepbuild/setup-finished.json"), "{}\n").unwrap();
    let out = match_pkill(&home);
    assert!(
        out.contains(unread) && out.contains("rules.json was removed after setup"),
        "removed after setup, no hub: {out}"
    );

    use std::io::Write;
    let listener =
        std::os::unix::net::UnixListener::bind(home.join(".deepbuild/hub.sock")).unwrap();
    let rules = home.join(".deepbuild/rules.json");
    let socket = home.join(".deepbuild/hub.sock");
    let hub = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        std::fs::write(rules, RULES).unwrap();
        let _ = stream.write_all(HELLO);
    });
    let out = match_pkill(&home);
    let _ = std::os::unix::net::UnixStream::connect(&socket);
    hub.join().unwrap();
    std::fs::remove_dir_all(&home).unwrap();
    assert!(
        out.contains(r#""matched":["no-kill-by-name"]"#) && !out.contains(unread),
        "rules.json put back by the hub: {out}"
    );

    let home = short_home("m-ok");
    let out = match_pkill(&home);
    std::fs::remove_dir_all(&home).unwrap();
    assert!(
        out.contains("guard no-kill-by-name") && !out.contains(unread),
        "readable rules: {out}"
    );
}
