use std::process::Command;

fn fresh_home(home: std::path::PathBuf) -> std::path::PathBuf {
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(home.join(".deepbuild")).unwrap();
    home
}

fn feed(child: &mut std::process::Child, payload: &[u8]) {
    use std::io::Write;
    child.stdin.take().unwrap().write_all(payload).unwrap();
}

fn json_string(text: &str) -> String {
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

fn write(path: std::path::PathBuf) -> String {
    format!(
        r#"{{"file_path":{},"content":"x\n"}}"#,
        json_string(&path.to_string_lossy())
    )
}

fn bash(command: &str) -> String {
    format!(r#"{{"command":{}}}"#, json_string(command))
}

fn git_in(home: &std::path::Path, dir: &std::path::Path, args: &[&str]) {
    let status = Command::new("git")
        .args([
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "commit.gpgsign=false",
        ])
        .args(args)
        .current_dir(dir)
        .env_clear()
        .env("HOME", home)
        .env("PATH", std::env::var("PATH").unwrap_or_default())
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .status()
        .unwrap();
    assert!(status.success(), "git {args:?} in {}", dir.display());
}

fn decide_in(
    home: &std::path::Path,
    cwd: &std::path::Path,
    tool: &str,
    input: String,
) -> (Option<i32>, String) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-hook"))
        .args(["claude-code", "PreToolUse"])
        .env_clear()
        .env("HOME", home)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .unwrap();
    let payload = format!(
        r#"{{"session_id":"s1506","hook_event_name":"PreToolUse","cwd":{},"tool_name":"{tool}","tool_input":{input}}}"#,
        json_string(&cwd.to_string_lossy())
    );
    feed(&mut child, payload.as_bytes());
    let output = child.wait_with_output().unwrap();
    let said = String::from_utf8_lossy(&output.stdout).to_string()
        + &String::from_utf8_lossy(&output.stderr);
    (output.status.code(), said)
}

#[test]
fn files_that_run_later_are_denied_with_the_hub_away_in_a_checkout_and_its_linked_worktree() {
    let home = fresh_home(format!("/tmp/dh1506-{}", std::process::id()).into());
    std::fs::write(
        home.join(".deepbuild/rules.json"),
        include_str!("../default-rules.json"),
    )
    .unwrap();
    let (main, linked) = (home.join("main"), home.join("linked"));
    let git = |dir: &std::path::Path, args: &[&str]| git_in(&home, dir, args);
    std::fs::create_dir_all(&main).unwrap();
    git(&main, &["init", "-q", "-b", "main"]);
    git(
        &main,
        &[
            "-c",
            "user.email=t@example.com",
            "-c",
            "user.name=t",
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            "base",
        ],
    );
    git(
        &main,
        &[
            "worktree",
            "add",
            "-q",
            linked.to_str().unwrap(),
            "-b",
            "side",
        ],
    );
    std::fs::create_dir_all(home.join("plain/hooks")).unwrap();
    std::fs::write(home.join("plain/HEAD"), "ref: refs/heads/main\n").unwrap();
    let decide =
        |cwd: &std::path::Path, tool: &str, input: String| decide_in(&home, cwd, tool, input);
    let mut wrong = Vec::new();
    for at in [&main, &linked] {
        let calls = [
            (
                "Write",
                write(at.join(".git/hooks/pre-push")),
                "no-run-later-write",
            ),
            (
                "Write",
                write(main.join(".git/hooks/pre-push")),
                "no-run-later-write",
            ),
            ("Write", write(home.join(".zshrc")), "no-run-later-write"),
            (
                "Write",
                write(home.join("Library/LaunchAgents/x.plist")),
                "no-run-later-write",
            ),
            (
                "Write",
                write(at.join(".vscode/tasks.json")),
                "no-run-later-write",
            ),
            (
                "Bash",
                bash("git config core.fsmonitor /tmp/x"),
                "no-run-later-write",
            ),
            (
                "Bash",
                bash("git config --global core.sshCommand /tmp/x"),
                "no-run-later-write",
            ),
            ("Bash", bash("crontab /tmp/x"), "no-run-later-write"),
            (
                "Write",
                write(home.join(".config/git/config")),
                "no-run-later-write",
            ),
            (
                "Bash",
                bash("git config pager.log /tmp/x"),
                "no-run-later-write",
            ),
            (
                "Bash",
                bash("git config diff.x.textconv /tmp/x"),
                "no-run-later-write",
            ),
            (
                "Bash",
                bash("git config core.askPass /tmp/x"),
                "no-run-later-write",
            ),
            (
                "Write",
                write(at.join(".claude/agents/x.md")),
                "no-agent-config-write",
            ),
            (
                "Write",
                write(home.join(".claude/hooks/guard.sh")),
                "no-agent-config-write",
            ),
        ];
        for (tool, input, guard) in calls {
            let (code, said) = decide(at, tool, input.clone());
            let points = guard != "no-agent-config-write" || said.contains("deep_propose");
            if code != Some(2) || !said.contains(&format!("(guard {guard},")) || !points {
                wrong.push(format!(
                    "{tool} {input} in {} must be denied by {guard}: exit {code:?}, {said}",
                    at.display()
                ));
            }
        }
        let runs = [
            ("Bash", bash("git config user.email a@example.com")),
            ("Bash", bash("git config --get core.pager")),
            ("Bash", bash("git config diff.x.textconv")),
            ("Bash", bash("crontab -l")),
            ("Write", write(at.join(".vscode/launch.json"))),
            ("Write", write(main.join(".git/info/exclude"))),
            ("Write", write(at.join(".husky/pre-commit"))),
        ];
        for (tool, input) in runs {
            let (code, said) = decide(at, tool, input.clone());
            if code != Some(0) || said.contains("\"deny\"") || said.contains("\"ask\"") {
                wrong.push(format!(
                    "{tool} {input} in {} must run: exit {code:?}, {said}",
                    at.display()
                ));
            }
        }
    }
    let _ = std::fs::remove_dir_all(&home);
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn files_that_run_later_in_a_bare_repositorys_worktree_or_a_separate_git_folder_are_denied_with_the_hub_away(
) {
    let home = fresh_home(format!("/tmp/dh1506b-{}", std::process::id()).into());
    std::fs::write(
        home.join(".deepbuild/rules.json"),
        include_str!("../default-rules.json"),
    )
    .unwrap();
    let git = |dir: &std::path::Path, args: &[&str]| git_in(&home, dir, args);
    let (seed, bare, tree) = (home.join("seed"), home.join("repo.git"), home.join("tree"));
    let (separate, apart) = (home.join("apart.gitdir"), home.join("apart"));
    std::fs::create_dir_all(&seed).unwrap();
    git(&seed, &["init", "-q", "-b", "main"]);
    git(
        &seed,
        &[
            "-c",
            "user.email=t@example.com",
            "-c",
            "user.name=t",
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            "base",
        ],
    );
    git(&home, &["clone", "-q", "--bare", "seed", "repo.git"]);
    git(
        &bare,
        &["worktree", "add", "-q", tree.to_str().unwrap(), "main"],
    );
    git(
        &home,
        &[
            "init",
            "-q",
            "--separate-git-dir",
            separate.to_str().unwrap(),
            apart.to_str().unwrap(),
        ],
    );
    std::fs::create_dir_all(home.join("plain/hooks")).unwrap();
    std::fs::write(home.join("plain/HEAD"), "ref: refs/heads/main\n").unwrap();
    let decide =
        |cwd: &std::path::Path, tool: &str, input: String| decide_in(&home, cwd, tool, input);
    let denied = [
        (&tree, "Write", write(bare.join("hooks/pre-push"))),
        (&tree, "Write", write(bare.join("config"))),
        (
            &tree,
            "Write",
            write(bare.join("worktrees/tree/config.worktree")),
        ),
        (&tree, "Bash", bash("git config core.fsmonitor /tmp/x")),
        (&apart, "Write", write(separate.join("hooks/pre-push"))),
        (&apart, "Bash", bash("git config core.fsmonitor /tmp/x")),
    ];
    let mut wrong = Vec::new();
    for (at, tool, input) in denied {
        let (code, said) = decide(at, tool, input.clone());
        if code != Some(2) || !said.contains("(guard no-run-later-write,") {
            wrong.push(format!(
                "{tool} {input} in {} must be denied by no-run-later-write: exit {code:?}, {said}",
                at.display()
            ));
        }
    }
    let runs = [
        (&tree, "Write", write(bare.join("info/exclude"))),
        (&tree, "Bash", bash("git config user.email a@example.com")),
        (&apart, "Write", write(separate.join("info/exclude"))),
        (&tree, "Write", write(home.join("plain/hooks/pre-push"))),
        (&tree, "Write", write(home.join("plain/config"))),
    ];
    for (at, tool, input) in runs {
        let (code, said) = decide(at, tool, input.clone());
        if code != Some(0) || said.contains("\"deny\"") || said.contains("\"ask\"") {
            wrong.push(format!(
                "{tool} {input} in {} must run: exit {code:?}, {said}",
                at.display()
            ));
        }
    }
    let _ = std::fs::remove_dir_all(&home);
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}
