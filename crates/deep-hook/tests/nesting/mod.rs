use super::{feed, hook, pre_tool_use, short_home, stderr_of};

#[test]
fn a_line_nested_deeper_than_the_stack_holds_is_denied_as_unread() {
    let home = short_home("nest");
    let mut wrong = Vec::new();
    for open in ["$(", "${a:-", "<(", "(", "{ ", "if ", "function "] {
        let command = format!("echo ok\\n{}", open.repeat(200_000));
        let (code, _, _) = pre_tool_use(&home, &command);
        if code != Some(2) {
            wrong.push(format!("{open:?} nested: exit code {code:?}"));
        }
    }
    std::fs::remove_dir_all(&home).unwrap();
    assert_eq!(
        wrong,
        Vec::<String>::new(),
        "each is denied, none ends by a signal"
    );
}

#[test]
fn a_line_denied_for_its_nested_syntax_names_that_bound() {
    let home = short_home("names");
    let payload = format!(
        r#"{{"session_id":"s","cwd":"/tmp","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{{"command":"echo ok\n{}"}}}}"#,
        "$(".repeat(200)
    );
    let mut child = hook(&home, "PreToolUse");
    feed(&mut child, payload.as_bytes());
    let stderr = stderr_of(&mut child);
    let status = child.wait().unwrap();
    std::fs::remove_dir_all(&home).unwrap();
    assert_eq!(status.code(), Some(2), "the line is denied: {stderr}");
    let said = stderr.split("it nests past what the reader reads").nth(1);
    assert!(
        said.is_some_and(|said| said.contains("64")),
        "the denial names the 64 levels of syntax the line nests past: {stderr}"
    );
}
