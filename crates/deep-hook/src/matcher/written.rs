use std::path::{Path, PathBuf};

use super::{checkout, git_cwd, git_rest, long, paths};
use crate::shell::Run;

const KEYS_THAT_RUN_A_PROGRAM: &[&str] = &[
    "core.sshcommand",
    "core.fsmonitor",
    "core.hookspath",
    "core.pager",
    "core.editor",
    "core.askpass",
    "sequence.editor",
    "gpg.program",
    "credential.helper",
    "diff.external",
    "diff.command",
    "diff.textconv",
    "merge.driver",
    "include.path",
    "includeif.path",
];
const SECTIONS_THAT_RUN_A_PROGRAM: &[&str] = &["alias", "filter", "pager"];

fn runs_a_program(key: &str) -> bool {
    let key = key.to_ascii_lowercase();
    let section = key.split('.').next().unwrap_or_default();
    let name = key.rsplit('.').next().unwrap_or_default();
    key.contains('.')
        && (SECTIONS_THAT_RUN_A_PROGRAM.contains(&section)
            || KEYS_THAT_RUN_A_PROGRAM.contains(&format!("{section}.{name}").as_str()))
}

fn section_runs_a_program(section: &str) -> bool {
    let section = section
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    SECTIONS_THAT_RUN_A_PROGRAM.contains(&section.as_str())
        || KEYS_THAT_RUN_A_PROGRAM
            .iter()
            .any(|k| k.starts_with(&format!("{section}.")))
}

pub(crate) fn config_written(run: &Run, home: &Path, call_cwd: Option<&Path>) -> Vec<PathBuf> {
    let rest = git_rest(run);
    if !run.is("git") || rest.first().map(|w| w.to_ascii_lowercase()).as_deref() != Some("config") {
        return Vec::new();
    }
    let (mut file, mut scope, mut edit, mut changes, mut reads, mut rename) =
        (None, "local", false, false, false, false);
    let mut named = Vec::new();
    let mut k = 1;
    while k < rest.len() {
        let w = rest[k].as_str();
        match w {
            "-f" | "--file" => {
                file = rest.get(k + 1).cloned();
                k += 1;
            }
            "--blob" | "--type" | "--default" | "--comment" | "--value" => k += 1,
            "--global" | "--system" | "--local" | "--worktree" => scope = &w[2..],
            "-e" | "--edit" => edit = true,
            "--unset" | "--unset-all" | "--add" | "--replace-all" => changes = true,
            "--rename-section" => rename = true,
            "-l" | "--list" => reads = true,
            "--" => named.extend(rest[k + 1..].iter().cloned()),
            _ if w.starts_with('-') => {
                reads |= w.starts_with("--get");
                if let Some(f) = w.strip_prefix("--file=") {
                    file = Some(f.to_string());
                }
            }
            _ => named.push(w.to_string()),
        }
        if w == "--" {
            break;
        }
        k += 1;
    }
    let sub = named.first().map(String::as_str);
    let writes = match sub {
        Some("edit") => true,
        Some("set" | "unset") => named.get(1).is_some_and(|key| runs_a_program(key)),
        Some("rename-section") => named.get(2).is_some_and(|s| section_runs_a_program(s)),
        _ if rename => named.get(1).is_some_and(|s| section_runs_a_program(s)),
        Some(key) => !reads && (changes || named.len() >= 2) && runs_a_program(key),
        None => false,
    };
    if !(writes || edit) {
        return Vec::new();
    }
    let at = git_cwd(run)
        .or_else(|| run.cwd.clone())
        .or_else(|| call_cwd.map(Path::to_path_buf));
    let explicit = run
        .env
        .iter()
        .rev()
        .find(|(n, _)| n == "GIT_DIR")
        .map(|(_, v)| v.clone())
        .or_else(|| {
            let words = run.words();
            let globals = &words[..words.len() - rest.len()];
            globals
                .iter()
                .enumerate()
                .find_map(|(i, g)| match g.strip_prefix("--git-dir") {
                    Some("") => globals.get(i + 1).map(|v| v.to_string()),
                    Some(v) => v.strip_prefix('=').map(str::to_string),
                    None => None,
                })
        });
    let under = |p: &str| match &at {
        Some(c) => c.join(p),
        None => PathBuf::from(p),
    };
    let target = match (file, scope) {
        (Some(f), _) => under(f.as_str()),
        (None, "global") => home.join(".gitconfig"),
        (None, "system") => PathBuf::from("/etc/gitconfig"),
        (None, _) => {
            let leaf = if scope == "worktree" {
                "config.worktree"
            } else {
                "config"
            };
            match (explicit, at.as_deref().and_then(checkout)) {
                (Some(dir), _) => under(dir.as_str()).join(leaf),
                (None, Some(c)) if scope == "worktree" => c.gitdir.join(leaf),
                (None, Some(c)) => c.common.join(leaf),
                (None, None) => under(".git").join(leaf),
            }
        }
    };
    vec![target]
}

pub(crate) fn written(run: &Run) -> Vec<String> {
    let words = run.words();
    let plain = |skip_values: &[&str]| -> Vec<String> {
        let mut out = Vec::new();
        let mut k = 0;
        while k < words.len() {
            let w = words[k];
            if skip_values.contains(&w) {
                k += 2;
                continue;
            }
            if !w.starts_with('-') || w == "-" {
                out.push(w.to_string());
            }
            k += 1;
        }
        out
    };
    let p = match run.program.as_str() {
        "gln" => "ln",
        "gcp" => "cp",
        "gmv" => "mv",
        other => other,
    };
    match p {
        "link" => plain(&[]),
        "tee" | "rm" | "unlink" | "truncate" | "touch" | "sponge" | "mkdir" | "rmdir" | "chmod"
        | "chown" | "shred" => plain(&["-s", "--size", "-m", "--mode", "-r", "--reference"]),
        "sed" | "gsed" | "perl"
            if words.iter().any(|w| {
                w.starts_with("-i")
                    || w.starts_with("--in-place")
                    || (p != "sed" && w.starts_with("-pi"))
                    || w.starts_with("-I")
            }) =>
        {
            plain(&["-e", "-f", "--expression", "--file", "-l"])
        }
        "cp" | "mv" | "install" | "ln" | "rsync" | "ditto" => {
            let all = plain(&[
                "-t",
                "--target-directory",
                "-m",
                "--mode",
                "-o",
                "-g",
                "-S",
                "--suffix",
            ]);
            let target = words
                .iter()
                .position(|w| *w == "-t" || *w == "--target-directory")
                .and_then(|k| words.get(k + 1))
                .map(|t| t.to_string());
            let mut out: Vec<String> = Vec::new();
            let mut sources = all.len().saturating_sub(1);
            if let Some(t) = target {
                out.push(t);
                sources = all.len();
            } else if let Some(last) = all.last() {
                out.push(last.clone());
            }
            let has = |c: char, name: &str| {
                let mut value = false;
                words.iter().take_while(|w| **w != "--").any(|w| {
                    let after_value = std::mem::replace(
                        &mut value,
                        matches!(*w, "-S" | "-t" | "--suffix" | "--target-directory"),
                    );
                    let cluster = w.strip_prefix('-').filter(|w| !w.starts_with('-'));
                    !after_value
                        && (long(w, name)
                            || cluster.is_some_and(|w| {
                                w.chars().take_while(|l| !"St".contains(*l)).any(|l| l == c)
                            }))
                })
            };
            let links = match p {
                "ln" => !has('s', "--symbolic"),
                "cp" => has('l', "--link"),
                _ => false,
            };
            if p == "mv" || links {
                out.extend(all.iter().take(sources).cloned());
            }
            out
        }
        "git" | "find" => paths::reached(run),
        "sqlite3" | "sqlite" | "litecli" | "sqlite-utils" | "duckdb" => {
            plain(&["-cmd", "-init", "-separator", "-newline", "-nullvalue"])
                .into_iter()
                .take(1)
                .collect()
        }
        "crontab" if !words.contains(&"-l") => {
            let spool = if cfg!(target_os = "macos") {
                "/usr/lib/cron/tabs"
            } else {
                "/var/spool/cron/crontabs"
            };
            let user = std::env::var("USER").unwrap_or_else(|_| "crontab".to_string());
            vec![format!("{spool}/{user}")]
        }
        "dd" => words
            .iter()
            .filter_map(|w| w.strip_prefix("of=").map(str::to_string))
            .collect(),
        "curl" | "wget" => {
            let mut out = Vec::new();
            for (k, w) in words.iter().enumerate() {
                if matches!(*w, "-o" | "--output" | "-O" | "--output-document") {
                    if let Some(f) = words.get(k + 1) {
                        if !(p == "curl" && *w == "-O") {
                            out.push(f.to_string());
                        }
                    }
                }
            }
            out
        }
        _ => Vec::new(),
    }
}
