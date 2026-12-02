use std::fs;
use std::path::{Path, PathBuf};

use super::{first_two, past, plain, GH_VALUED, GIT_VALUED};
use crate::shell::Run;

pub(super) fn carries_line(run: &Run, prefix: &str, line: Option<&str>) -> bool {
    let prefix = prefix.to_lowercase();
    let mut said = messages(run);
    if !said.is_empty() || commits(run).is_some() {
        if run.args.iter().any(|a| a.text.is_none()) {
            said.extend(line.map(heredocs).unwrap_or_default());
        }
    }
    said.iter().any(|text| {
        text.lines()
            .any(|line| line.trim_start().to_lowercase().starts_with(&prefix))
    })
}

fn messages(run: &Run) -> Vec<String> {
    let words = run.words();
    if run.is("git") {
        let rest = past(&words, GIT_VALUED);
        if rest.first() == Some(&"commit") {
            return commit_messages(run, &rest[1..]);
        }
        return Vec::new();
    }
    if run.is("gh") {
        let two = first_two(&words, GH_VALUED);
        if two == ["pr", "create"] || two == ["pr", "edit"] {
            return pr_bodies(run, &words);
        }
    }
    Vec::new()
}

fn commit_messages(run: &Run, rest: &[&str]) -> Vec<String> {
    let mut out = Vec::new();
    let mut k = 0;
    while k < rest.len() {
        let w = rest[k];
        let next = rest.get(k + 1).copied();
        if w == "--" {
            break;
        }
        if let Some(v) = w.strip_prefix("--message=") {
            out.push(v.to_string());
        } else if let Some(v) = w.strip_prefix("--trailer=") {
            out.push(v.to_string());
        } else if let Some(v) = w.strip_prefix("--file=") {
            out.extend(file_text(run, v));
        } else if w == "--message" || w == "--trailer" {
            out.extend(next.map(str::to_string));
            k += 1;
        } else if w == "--file" {
            out.extend(next.and_then(|f| file_text(run, f)));
            k += 1;
        } else if let Some(cluster) = w.strip_prefix('-').filter(|c| !c.starts_with('-')) {
            if let Some(at) = cluster.find(['m', 'F']) {
                let value = &cluster[at + 1..];
                let value = if value.is_empty() {
                    k += 1;
                    next
                } else {
                    Some(value)
                };
                match (cluster.as_bytes()[at], value) {
                    (b'm', Some(v)) => out.push(v.to_string()),
                    (b'F', Some(f)) => out.extend(file_text(run, f)),
                    _ => {}
                }
            }
        }
        k += 1;
    }
    out
}

fn pr_bodies(run: &Run, words: &[&str]) -> Vec<String> {
    let mut out = Vec::new();
    for (k, w) in words.iter().enumerate() {
        let next = words.get(k + 1).copied();
        match *w {
            "--body" | "-b" => out.extend(next.map(str::to_string)),
            "--body-file" | "-F" => out.extend(next.and_then(|f| file_text(run, f))),
            _ => {
                if let Some(v) = w.strip_prefix("--body=") {
                    out.push(v.to_string());
                } else if let Some(f) = w.strip_prefix("--body-file=") {
                    out.extend(file_text(run, f));
                }
            }
        }
    }
    out
}

fn file_text(run: &Run, name: &str) -> Option<String> {
    if name == "-" {
        return run.stdin.clone();
    }
    let path = match &run.cwd {
        _ if Path::new(name).is_absolute() => PathBuf::from(name),
        Some(cwd) => cwd.join(name),
        None => return None,
    };
    let meta = fs::metadata(&path).ok()?;
    (meta.is_file() && meta.len() <= 256 * 1024)
        .then(|| fs::read_to_string(&path).ok())
        .flatten()
}

pub(super) fn commits(run: &Run) -> Option<bool> {
    let words = run.words();
    let (rest, own) = if run.is("git") {
        let rest = past(&words, GIT_VALUED);
        if rest.first() != Some(&"commit") {
            return None;
        }
        (rest[1..].to_vec(), commit_messages(run, &rest[1..]))
    } else if run.is("jj") || run.is("sl") {
        let rest = plain(&words);
        if !matches!(rest.first(), Some(&"commit" | &"ci")) {
            return None;
        }
        (words[1..].to_vec(), commit_messages(run, &words[1..]))
    } else {
        return None;
    };
    let amend = rest.contains(&"--amend");
    let first = own.first().and_then(|m| m.lines().next()).map(str::trim);
    Some(!amend && first.is_some_and(wip))
}

fn wip(subject: &str) -> bool {
    let lower = subject.to_lowercase();
    lower.starts_with("wip")
        && !lower[3..]
            .chars()
            .next()
            .is_some_and(|c| c.is_alphanumeric())
}

fn heredocs(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = line;
    while let Some(at) = rest.find("<<") {
        let after = rest[at + 2..].trim_start_matches('-').trim_start();
        let tag: String = after
            .trim_start_matches(['\'', '"'])
            .chars()
            .take_while(|c| c.is_alphanumeric() || *c == '_')
            .collect();
        let Some(start) = after.find('\n').filter(|_| !tag.is_empty()) else {
            break;
        };
        let body = &after[start + 1..];
        let end = body
            .lines()
            .position(|l| l.trim() == tag)
            .unwrap_or(body.lines().count());
        out.push(body.lines().take(end).collect::<Vec<_>>().join("\n"));
        rest = &after[start + 1..];
    }
    out
}
