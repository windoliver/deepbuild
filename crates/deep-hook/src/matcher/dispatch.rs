use std::fs;
use std::path::Path;

use super::quote;
use crate::shell::Run;
pub(super) fn dispatch(run: &Run) -> Option<String> {
    let words = run.words();
    if run.is("gh") {
        let at = words.iter().position(|w| !w.starts_with('-'))?;
        if words.get(at) == Some(&"workflow") && words.get(at + 1) == Some(&"run") {
            let rest: Vec<String> = words[at + 2..].iter().map(|w| quote(w)).collect();
            return Some(format!("gh workflow run {}", rest.join(" ")));
        }
        if words.get(at) == Some(&"api") {
            let path = words[at + 1..].iter().find(|w| w.contains("/dispatches"))?;
            return Some(from_endpoint(path, &fields(&words[at + 1..])));
        }
        return None;
    }
    if run.is("curl") || run.is("wget") || run.is("http") || run.is("https") || run.is("xh") {
        let url = words.iter().find(|w| w.contains("/dispatches"))?;
        let body = words.iter().enumerate().find_map(|(k, w)| {
            matches!(
                *w,
                "-d" | "--data"
                    | "--data-raw"
                    | "--data-binary"
                    | "--json"
                    | "--body-data"
                    | "--post-data"
            )
            .then(|| words.get(k + 1))
            .flatten()
        });
        let mut pairs = Vec::new();
        if let Some(body) = body {
            if let Ok(value) = deep_contracts::parse(body) {
                collect(&value, "", &mut pairs);
            }
        }
        return Some(from_endpoint(url, &pairs));
    }
    None
}
pub(super) fn fields(words: &[&str]) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for (k, w) in words.iter().enumerate() {
        let value = match *w {
            "-f" | "-F" | "--field" | "--raw-field" => words.get(k + 1).copied(),
            _ => w
                .strip_prefix("--field=")
                .or(w.strip_prefix("--raw-field="))
                .or_else(|| {
                    w.strip_prefix("-f")
                        .or(w.strip_prefix("-F"))
                        .filter(|v| v.contains('='))
                }),
        };
        if let Some((key, v)) = value.and_then(|v| v.split_once('=')) {
            out.push((key.to_string(), v.to_string()));
        }
    }
    out
}

pub(super) fn collect(value: &deep_contracts::Value, at: &str, out: &mut Vec<(String, String)>) {
    use deep_contracts::Value;
    match value {
        Value::Object(members) => {
            for (k, v) in members {
                let key = if at.is_empty() {
                    k.clone()
                } else {
                    format!("{at}[{k}]")
                };
                collect(v, &key, out);
            }
        }
        Value::String(s) => out.push((at.to_string(), s.clone())),
        other => out.push((at.to_string(), deep_contracts::jcs(other))),
    }
}
fn from_endpoint(url: &str, pairs: &[(String, String)]) -> String {
    let path = url.split("repos/").nth(1).unwrap_or(url);
    let parts: Vec<&str> = path.split(['/', '?']).collect();
    let repo = parts.get(..2).map(|p| p.join("/")).unwrap_or_default();
    let workflow = parts
        .iter()
        .position(|p| *p == "workflows")
        .and_then(|k| parts.get(k + 1))
        .copied();
    let mut line = match workflow {
        Some(w) => format!("gh workflow run {} --repo {}", quote(w), quote(&repo)),
        None => {
            return format!(
                "gh api repos/{repo}/dispatches {}",
                pairs
                    .iter()
                    .map(|(k, v)| format!("-f {}", quote(&format!("{k}={v}"))))
                    .collect::<Vec<_>>()
                    .join(" ")
            )
        }
    };
    for (k, v) in pairs {
        if k == "ref" {
            line.push_str(&format!(" --ref {}", quote(v)));
        }
    }
    for (k, v) in pairs {
        if let Some(name) = k.strip_prefix("inputs[").and_then(|n| n.strip_suffix(']')) {
            line.push_str(&format!(" -f {}", quote(&format!("{name}={v}"))));
        }
    }
    line
}
pub(super) fn free(line: &str, cwd: Option<&Path>) -> bool {
    let mut words = line.split_whitespace().skip(3);
    let Some(workflow) = line
        .strip_prefix("gh workflow run ")
        .and_then(|_| words.next())
    else {
        return false;
    };
    if words.any(|w| w == "--repo" || w == "-R" || w.starts_with("--repo=")) {
        return false;
    }
    let Some(root) = cwd.and_then(super::checkout).map(|c| c.root) else {
        return false;
    };
    let Ok(text) = fs::read_to_string(root.join(".deepbuild/dispatch.yaml")) else {
        return false;
    };
    let mut listed = false;
    text.lines().any(|l| {
        if !l.starts_with([' ', '\t', '-']) {
            listed = l.trim_end() == "free:";
            return false;
        }
        listed
            && l.trim()
                .strip_prefix('-')
                .map(|w| w.trim().trim_matches(['"', '\'']))
                == Some(workflow)
    })
}
