use std::process::Command;

mod common;
use common::*;

fn write(path: std::path::PathBuf) -> String {
    format!(
        r#"{{"file_path":{},"content":"x\n"}}"#,
        json_string(&path.to_string_lossy())
    )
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

fn repository(home: &std::path::Path, dir: &std::path::Path) {
    std::fs::create_dir_all(dir).unwrap();
    git_in(home, dir, &["init", "-q", "-b", "main"]);
    git_in(
        home,
        dir,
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
}

#[test]
fn files_that_run_later_are_denied_with_the_hub_away_in_a_checkout_and_its_linked_worktree() {
    let home = shipped_home("dh1506");
    let (main, linked) = (home.join("main"), home.join("linked"));
    let git = |dir: &std::path::Path, args: &[&str]| git_in(&home, dir, args);
    repository(&home, &main);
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
    let mut wrong = Vec::new();
    for at in [&main, &linked] {
        let later = [
            ("Write", write(at.join(".git/hooks/pre-push"))),
            ("Write", write(main.join(".git/hooks/pre-push"))),
            ("Write", write(home.join(".zshrc"))),
            ("Write", write(home.join("Library/LaunchAgents/x.plist"))),
            ("Write", write(at.join(".vscode/tasks.json"))),
            ("Bash", bash("git config core.fsmonitor /tmp/x")),
            ("Bash", bash("git config --global core.sshCommand /tmp/x")),
            ("Bash", bash("crontab /tmp/x")),
            ("Write", write(home.join(".config/git/config"))),
            ("Bash", bash("git config pager.log /tmp/x")),
            ("Bash", bash("git config diff.x.textconv /tmp/x")),
            ("Bash", bash("git config core.askPass /tmp/x")),
        ]
        .map(|(tool, input)| (tool, input, "no-run-later-write"));
        let config = [
            ("Write", write(at.join(".claude/agents/x.md"))),
            ("Write", write(home.join(".claude/hooks/guard.sh"))),
        ]
        .map(|(tool, input)| (tool, input, "no-agent-config-write"));
        for (tool, input, guard) in later.into_iter().chain(config) {
            let (code, said) = decide(&home, at, tool, &input);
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
            let (code, said) = decide(&home, at, tool, &input);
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
    let home = shipped_home("dh1506b");
    let git = |dir: &std::path::Path, args: &[&str]| git_in(&home, dir, args);
    let (seed, bare, tree) = (home.join("seed"), home.join("repo.git"), home.join("tree"));
    let (separate, apart) = (home.join("apart.gitdir"), home.join("apart"));
    repository(&home, &seed);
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
        let (code, said) = decide(&home, at, tool, &input);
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
        let (code, said) = decide(&home, at, tool, &input);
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
