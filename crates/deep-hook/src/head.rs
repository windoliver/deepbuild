//! The commit the session's folder had checked out when its hook fired (#1726): the hub reads a session's commits
//! from it, never from the folder as it is when the hook reaches it, which may be later (the hub late, the hook
//! spooled and replayed), after a commit someone else made there.

use std::fs;
use std::path::{Path, PathBuf};

use crate::quoted;

/// The hooks the hub reads a session's commits at.
const READ_AT: &[&str] = &[
    "SessionStart",
    "PostToolUse",
    "PostToolUseFailure",
    "Stop",
    "StopFailure",
    "SessionEnd",
];

/// `,"head":{"sha":…,"branch":…}` for such a hook in a git folder, read from git's files; nothing otherwise.
pub(crate) fn head_field(event: &str, cwd: Option<&Path>) -> String {
    if !READ_AT.contains(&event) {
        return String::new();
    }
    match cwd.and_then(head_of) {
        Some((sha, branch)) => format!(
            ",\"head\":{{\"sha\":\"{sha}\",\"branch\":{}}}",
            branch.as_deref().map_or("null".to_string(), quoted)
        ),
        None => String::new(),
    }
}

fn is_sha(text: &str) -> bool {
    text.len() == 40
        && text
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn read(path: &Path) -> Option<String> {
    fs::read_to_string(path).ok().map(|t| t.trim().to_string())
}

/// The worktree's git folder and its repository's common folder, from the nearest `.git` up from `dir`.
fn git_dirs(dir: &Path) -> Option<(PathBuf, PathBuf)> {
    let mut at = dir.to_path_buf();
    loop {
        let dot = at.join(".git");
        if let Ok(meta) = fs::metadata(&dot) {
            if meta.is_dir() {
                return Some((dot.clone(), dot));
            }
            let text = read(&dot)?;
            let git = at.join(text.lines().find_map(|l| l.strip_prefix("gitdir:"))?.trim());
            let common = read(&git.join("commondir")).map_or_else(|| git.clone(), |c| git.join(c));
            return Some((git, common));
        }
        if !at.pop() {
            return None;
        }
    }
}

/// The commit `dir`'s worktree has checked out, and its branch (None when detached).
fn head_of(dir: &Path) -> Option<(String, Option<String>)> {
    let (git, common) = git_dirs(dir)?;
    let head = read(&git.join("HEAD"))?;
    if is_sha(&head) {
        return Some((head, None));
    }
    let name = head.strip_prefix("ref: ")?.trim();
    if !name.starts_with("refs/") || name.split('/').any(|part| part.is_empty() || part == "..") {
        return None;
    }
    let loose = read(&git.join(name))
        .or_else(|| read(&common.join(name)))
        .filter(|s| is_sha(s));
    let sha = loose.or_else(|| {
        let packed = read(&common.join("packed-refs"))?;
        let line = packed.lines().find(|l| l.get(41..) == Some(name))?;
        line.get(..40).filter(|s| is_sha(s)).map(String::from)
    })?;
    Some((
        sha,
        Some(name.strip_prefix("refs/heads/").unwrap_or(name).to_string()),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn git(dir: &Path, args: &[&str]) -> String {
        let out = Command::new("git")
            .args([
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@example.invalid",
                "-c",
                "commit.gpgsign=false",
            ])
            .args(args)
            .current_dir(dir)
            .env("GIT_CONFIG_GLOBAL", "/dev/null")
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env_remove("GIT_DIR")
            .env_remove("GIT_WORK_TREE")
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "git {args:?}: {}",
            String::from_utf8_lossy(&out.stderr)
        );
        String::from_utf8(out.stdout).unwrap().trim().to_string()
    }

    #[test]
    fn reads_the_head_git_reads_on_a_branch_detached_packed_and_in_a_worktree() {
        let root = std::env::temp_dir().join(format!("deep-hook-head-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let repo = root.join("repo");
        fs::create_dir_all(repo.join("src")).unwrap();
        git(&repo, &["init", "-q", "-b", "main"]);
        fs::write(repo.join("a"), "1").unwrap();
        git(&repo, &["add", "-A"]);
        git(&repo, &["commit", "-q", "-m", "one"]);
        let one = git(&repo, &["rev-parse", "HEAD"]);
        assert_eq!(
            head_of(&repo.join("src")),
            Some((one.clone(), Some("main".into())))
        );
        fs::write(repo.join("a"), "2").unwrap();
        git(&repo, &["commit", "-q", "-am", "two"]);
        let two = git(&repo, &["rev-parse", "HEAD"]);
        assert_eq!(head_of(&repo), Some((two.clone(), Some("main".into()))));
        git(&repo, &["pack-refs", "--all"]);
        assert_eq!(head_of(&repo), Some((two.clone(), Some("main".into()))));
        let tree = root.join("tree");
        git(
            &repo,
            &[
                "worktree",
                "add",
                "-q",
                "-b",
                "side",
                tree.to_str().unwrap(),
                &one,
            ],
        );
        assert_eq!(head_of(&tree), Some((one.clone(), Some("side".into()))));
        git(&repo, &["checkout", "-q", "--detach", &one]);
        assert_eq!(head_of(&repo), Some((one.clone(), None)));
        assert_eq!(head_field("PreToolUse", Some(&repo)), "");
        assert_eq!(
            head_field("PostToolUse", Some(&tree)),
            format!(",\"head\":{{\"sha\":\"{one}\",\"branch\":\"side\"}}")
        );
        assert_eq!(
            head_field("Stop", Some(&repo)),
            format!(",\"head\":{{\"sha\":\"{one}\",\"branch\":null}}")
        );
        assert_eq!(head_of(&root), None);
        let _ = fs::remove_dir_all(&root);
    }
}
