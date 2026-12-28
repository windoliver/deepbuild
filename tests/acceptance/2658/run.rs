const ONE_SECOND: i64 = 705_600_000;

fn replies_of_run(id: &str, home: &Home, scenario: &serde_json::Value) -> Vec<serde_json::Value> {
    use std::io::Write as _;
    let mut child = std::process::Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .env("HOME", &home.path)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-show ends");
    let text = String::from_utf8_lossy(&out.stdout);
    let line = text.lines().find(|l| !l.trim().is_empty()).unwrap_or_else(|| {
        panic!("{id}: deep-show run answered nothing ({}): {}", out.status, String::from_utf8_lossy(&out.stderr))
    });
    let answer: serde_json::Value =
        serde_json::from_str(line).unwrap_or_else(|e| panic!("{id}: deep-show's answer isn't JSON ({e}): {line}"));
    match answer["replies"].as_array() {
        Some(replies) => replies.clone(),
        None => panic!("{id}: deep-show run answered no replies: {}", cut(&answer)),
    }
}

fn presented(id: &str, reply: &serde_json::Value, what: &str) {
    assert_eq!(reply["outcome"], "presented", "{id}: {what} is presented: {}", cut(reply));
}

fn drawn_back(id: &str, reply: &serde_json::Value, what: &str) {
    let snapshots = reply["snapshots"].as_array().map_or(0, Vec::len);
    assert!(
        reply["outcome"] != "not_presented" && reply["code"].is_null() && snapshots > 0,
        "{id}: {what} is drawn back with a snapshot: {}",
        cut(reply)
    );
}
