#![cfg(not(target_os = "macos"))]

use std::io::{BufRead, BufReader, Write};
use std::process::{ChildStdin, ChildStdout, Command, Stdio};

use serde_json::{json, Value};

fn answer(stdin: &mut ChildStdin, stdout: &mut BufReader<ChildStdout>, call: Value) -> Value {
    writeln!(stdin, "{call}").expect("deep-drive takes the call");
    let mut line = String::new();
    stdout.read_line(&mut line).expect("a reply line");
    serde_json::from_str(&line).unwrap_or(Value::String(line))
}

#[test]
fn off_macos_deep_drive_answers_play_and_refuses_the_calls_that_render_pixels() {
    let out = std::env::temp_dir().join(format!("deep-drive-off-mac-{}", std::process::id()));
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-drive"))
        .arg("--out")
        .arg(&out)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .expect("deep-drive starts");
    let mut stdin = child.stdin.take().unwrap();
    let mut stdout = BufReader::new(child.stdout.take().unwrap());
    let mut ready = String::new();
    stdout.read_line(&mut ready).expect("a first line");
    assert_eq!(
        serde_json::from_str::<Value>(&ready).ok(),
        Some(json!({"ready": true})),
        "deep-drive's first line off macOS: {ready:?}"
    );
    let play = answer(&mut stdin, &mut stdout, json!({"call": "play"}));
    assert_eq!(
        play["error"]["code"], "bad_input",
        "a play reaches the play mode, which asks for its piece: {play}"
    );
    let launch = answer(
        &mut stdin,
        &mut stdout,
        json!({"call": "launch", "launch": {}}),
    );
    assert_eq!(launch["error"]["code"], "refused", "a launch: {launch}");
    assert!(
        launch["error"]["message"]
            .as_str()
            .is_some_and(|m| m.contains("macOS only")),
        "a launch is refused naming macOS: {launch}"
    );
    drop(stdin);
    assert!(
        child.wait().expect("deep-drive exits").success(),
        "deep-drive exits cleanly when stdin ends"
    );
    let _ = std::fs::remove_dir_all(&out);
}
