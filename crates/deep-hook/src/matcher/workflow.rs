use std::fs;
use std::path::Path;

use super::Call;
use crate::shell::{glob, real};

const MODEL_KEYS: &[&str] = &[
    "ANTHROPIC_API_KEY",
    "OPENAI_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "MISTRAL_API_KEY",
    "GROQ_API_KEY",
];

pub(super) fn known(rest: &str) -> bool {
    let mut words = rest.split_whitespace();
    matches!(words.next(), Some("costs" | "push-or-pr")) && words.count() <= 1
}

pub(super) fn costs(call: &Call, rest: &str) -> Option<String> {
    let (mode, folder) = rest
        .split_once(' ')
        .map_or((rest, "*/.github/workflows/*"), |(m, f)| (m, f.trim()));
    let path = call.writes.iter().find(|p| is_workflow(p, folder))?;
    let before = fs::read_to_string(path).unwrap_or_default();
    let after = edited(call, &before)?;
    let new = |of: fn(&str) -> Vec<String>| {
        let had = of(&before);
        of(&after)
            .into_iter()
            .filter(|t| !had.contains(t))
            .collect::<Vec<_>>()
    };
    let found: Vec<String> = if mode == "push-or-pr" {
        new(triggers)
            .into_iter()
            .filter(|t| t == "push" || t.starts_with("pull_request"))
            .map(|t| format!("the {t} trigger"))
            .collect()
    } else {
        let triggers = new(triggers).into_iter().filter(|t| t != "workflow_dispatch").map(|t| {
            format!("the {t} trigger, so the workflow runs on every {t} event, costing a runner's minutes per run")
        });
        let runners = new(runners)
            .into_iter()
            .map(|r| format!("the hosted runner {r}, billed by the minute per run"));
        let paid = new(secrets)
            .into_iter()
            .map(|k| format!("a step that reads {k}, spending a paid model key or secret per run"));
        triggers.chain(runners).chain(paid).collect()
    };
    (!found.is_empty()).then(|| format!("This workflow change adds {}.", found.join("; ")))
}

fn is_workflow(path: &Path, folder: &str) -> bool {
    let named = |p: &Path| {
        let text = p.to_string_lossy();
        (text.ends_with(".yml") || text.ends_with(".yaml"))
            && glob(folder.as_bytes(), text.as_bytes())
    };
    named(path) || named(&real(path))
}

fn edited(call: &Call, before: &str) -> Option<String> {
    if let Some(content) = &call.content {
        return Some(content.clone());
    }
    if call.edit.is_empty() {
        return None;
    }
    let mut text = before.to_string();
    for (old, new) in &call.edit {
        text = if !old.is_empty() && text.contains(old.as_str()) {
            text.replacen(old.as_str(), new, 1)
        } else {
            format!("{text}\n{new}")
        };
    }
    Some(text)
}

fn indent(line: &str) -> usize {
    line.len() - line.trim_start().len()
}

fn key(line: &str) -> &str {
    let text = line.trim().trim_start_matches("- ").trim();
    text.split(':')
        .next()
        .unwrap_or_default()
        .trim()
        .trim_matches(['"', '\''])
}

fn triggers(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut lines = text.lines().peekable();
    while let Some(line) = lines.next() {
        if indent(line) > 0 || key(line) != "on" || !line.contains(':') {
            continue;
        }
        let value = line.split_once(':').map_or("", |(_, v)| v);
        let value = value.split('#').next().unwrap_or_default();
        out.extend(
            value
                .split(|c: char| !(c.is_alphanumeric() || c == '_'))
                .filter(|w| !w.is_empty())
                .map(str::to_string),
        );
        let mut child: Option<usize> = None;
        while let Some(next) = lines.peek() {
            if next.trim().is_empty() || next.trim_start().starts_with('#') {
                lines.next();
                continue;
            }
            if indent(next) == 0 {
                break;
            }
            let at = *child.get_or_insert(indent(next));
            if indent(next) == at && !key(next).is_empty() {
                out.push(key(next).to_string());
            }
            lines.next();
        }
    }
    out.sort();
    out.dedup();
    out
}

fn runners(text: &str) -> Vec<String> {
    let mut out: Vec<String> = text
        .lines()
        .filter_map(|l| l.trim().strip_prefix("runs-on:"))
        .map(|v| {
            v.split('#')
                .next()
                .unwrap_or_default()
                .trim()
                .trim_matches(['"', '\''])
                .to_string()
        })
        .filter(|v| !v.is_empty() && !v.contains("self-hosted"))
        .collect();
    out.sort();
    out.dedup();
    out
}

fn secrets(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for line in text.lines() {
        let named = line
            .split("secrets.")
            .skip(1)
            .filter_map(|s| s.split(|c: char| !(c.is_alphanumeric() || c == '_')).next())
            .filter(|s| !s.is_empty() && *s != "GITHUB_TOKEN");
        let model = MODEL_KEYS.iter().copied().filter(|k| line.contains(k));
        out.extend(named.chain(model).map(str::to_string));
    }
    out.sort();
    out.dedup();
    out
}
