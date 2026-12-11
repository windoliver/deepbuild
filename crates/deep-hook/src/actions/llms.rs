use std::fs;
use std::path::Path;

use deep_contracts::{parse, Value};

use crate::{address, member};

pub(super) fn page(llms: &Value, folder: &Path) -> String {
    let text = |key| match member(llms, key) {
        Some(Value::String(s)) => s.as_str(),
        _ => "",
    };
    let variant = |key, at: usize| match member(llms, key) {
        Some(Value::Array(all)) => match all.get(at) {
            Some(Value::String(s)) => s.as_str(),
            _ => "",
        },
        _ => "",
    };
    let checks = match spec_checks(folder) {
        None => text("noSpec").to_string(),
        Some((named, done)) => {
            let at = if named.is_empty() {
                0
            } else if done.is_empty() {
                1
            } else {
                2
            };
            fill(
                variant("checks", at),
                &[&named.join(", "), &done.join(", ")],
            )
        }
    };
    let refs = installed_packs();
    let packs = fill(
        variant("packs", usize::from(!refs.is_empty())),
        &[&refs.join(", ")],
    );
    let name = folder
        .file_name()
        .map_or(String::new(), |n| n.to_string_lossy().into_owned());
    fill(text("page"), &[&name, &checks, &packs])
}

fn fill(template: &str, with: &[&str]) -> String {
    let mut out = String::with_capacity(template.len() + 256);
    for c in template.chars() {
        match c {
            '\u{1}'..='\u{3}' => out.push_str(with.get(c as usize - 1).copied().unwrap_or("")),
            c => out.push(c),
        }
    }
    out
}

fn spec_checks(folder: &Path) -> Option<(Vec<String>, Vec<String>)> {
    let bytes = fs::read(folder.join(".deepbuild").join("done.yaml")).ok()?;
    let spec = yaml(&String::from_utf8_lossy(&bytes));
    let claimed = member(&spec, "claims")
        .and_then(|c| member(c, "done"))
        .and_then(|d| member(d, "checks"));
    let done: Vec<String> = match claimed {
        Some(Value::Array(items)) => items.iter().map(shown).collect(),
        _ => Vec::new(),
    };
    let mut named: Vec<String> = match member(&spec, "checks") {
        Some(Value::Object(checks)) => checks.iter().map(|(k, _)| k.clone()).collect(),
        _ => Vec::new(),
    };
    for check in &done {
        if !named.contains(check) {
            named.push(check.clone());
        }
    }
    Some((named, done))
}

fn shown(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Null => "null".into(),
        other => deep_contracts::jcs(other),
    }
}

fn installed_packs() -> Vec<String> {
    let folder = address().with_file_name("packs");
    let mut names: Vec<String> = fs::read_dir(&folder)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.ends_with(".json"))
        .collect();
    names.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    names
        .iter()
        .filter_map(|name| {
            let pack = parse(&String::from_utf8_lossy(&fs::read(folder.join(name)).ok()?)).ok()?;
            match member(&pack, "ref") {
                Some(Value::String(r)) => Some(r.clone()),
                _ => None,
            }
        })
        .collect()
}

struct Line<'a> {
    indent: usize,
    text: &'a str,
}

fn yaml(text: &str) -> Value {
    let lines: Vec<Line> = text
        .lines()
        .filter_map(|raw| {
            let body = uncommented(raw).trim_end();
            let text = body.trim_start_matches(' ');
            let marker = body.len() == text.len() && matches!(text, "---" | "...");
            (!text.is_empty() && !marker).then(|| Line {
                indent: body.len() - text.len(),
                text,
            })
        })
        .collect();
    let mut at = 0;
    match lines.first() {
        Some(first) => block(&lines, &mut at, first.indent),
        None => Value::Null,
    }
}

fn uncommented(line: &str) -> &str {
    let mut quote = None;
    let mut before = ' ';
    let mut escaped = false;
    for (at, c) in line.char_indices() {
        match quote {
            Some('"') if escaped => escaped = false,
            Some('"') if c == '\\' => escaped = true,
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if c == '#' && before.is_whitespace() => return &line[..at],
            None if matches!(c, '"' | '\'') && " \t[{,:".contains(before) => quote = Some(c),
            None => {}
        }
        before = c;
    }
    line
}

fn item(text: &str) -> Option<&str> {
    (text == "-")
        .then_some("")
        .or_else(|| text.strip_prefix("- ").map(str::trim_start))
}

fn pair(text: &str) -> Option<(String, &str)> {
    if item(text).is_some() || text.starts_with(['[', '{']) {
        return None;
    }
    let chars: Vec<(usize, char)> = text.char_indices().collect();
    let mut at = 0;
    let key = shown(&flow(&chars, &mut at, true));
    let colon = chars.get(at).filter(|c| c.1 == ':')?;
    Some((key, text[colon.0 + 1..].trim_start()))
}

fn block(lines: &[Line], at: &mut usize, indent: usize) -> Value {
    if lines.get(*at).is_some_and(|l| item(l.text).is_some()) {
        let mut items = Vec::new();
        while let Some(rest) = lines
            .get(*at)
            .filter(|l| l.indent == indent)
            .and_then(|l| item(l.text))
        {
            *at += 1;
            items.push(value(lines, at, indent, rest, false));
        }
        return Value::Array(items);
    }
    let mut members = Vec::new();
    while let Some(line) = lines.get(*at).filter(|l| l.indent == indent) {
        *at += 1;
        if let Some((key, rest)) = pair(line.text) {
            let found = value(lines, at, indent, rest, true);
            members.push((key, found));
        }
    }
    Value::Object(members)
}

fn value(lines: &[Line], at: &mut usize, indent: usize, rest: &str, keyed: bool) -> Value {
    let found = if rest.is_empty() {
        match lines.get(*at) {
            Some(next)
                if next.indent > indent
                    || (keyed && next.indent == indent && item(next.text).is_some()) =>
            {
                block(lines, at, next.indent)
            }
            _ => Value::Null,
        }
    } else if rest.starts_with(['|', '>']) {
        Value::String(String::new())
    } else {
        let mut text = rest.to_string();
        while unclosed(&text) {
            match lines.get(*at).filter(|l| l.indent > indent) {
                Some(next) => {
                    text.push(' ');
                    text.push_str(next.text);
                    *at += 1;
                }
                None => break,
            }
        }
        let chars: Vec<(usize, char)> = text.char_indices().collect();
        flow(&chars, &mut 0, false)
    };
    while lines.get(*at).is_some_and(|l| l.indent > indent) {
        *at += 1;
    }
    found
}

fn unclosed(text: &str) -> bool {
    let (mut depth, mut quote) = (0i32, None);
    for c in text.chars() {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None => match c {
                '"' | '\'' => quote = Some(c),
                '[' | '{' => depth += 1,
                ']' | '}' => depth -= 1,
                _ => {}
            },
        }
    }
    text.starts_with(['[', '{']) && depth > 0
}

fn quoted(chars: &[(usize, char)], at: &mut usize) -> String {
    let quote = chars[*at].1;
    let mut out = String::new();
    *at += 1;
    while let Some(&(_, c)) = chars.get(*at) {
        *at += 1;
        match c {
            '\'' if quote == '\'' && chars.get(*at).is_some_and(|n| n.1 == '\'') => {
                out.push('\'');
                *at += 1;
            }
            '\\' if quote == '"' => {
                let escaped = chars.get(*at).map_or('\\', |n| n.1);
                *at += 1;
                out.push(match escaped {
                    'n' => '\n',
                    't' => '\t',
                    other => other,
                });
            }
            c if c == quote => break,
            c => out.push(c),
        }
    }
    out
}

fn flow(chars: &[(usize, char)], at: &mut usize, key: bool) -> Value {
    let skip = |at: &mut usize| {
        while chars.get(*at).is_some_and(|c| c.1.is_whitespace()) {
            *at += 1;
        }
    };
    skip(at);
    match chars.get(*at).map(|c| c.1) {
        Some(open @ ('[' | '{')) => {
            *at += 1;
            let (mut items, mut members) = (Vec::new(), Vec::new());
            loop {
                skip(at);
                match chars.get(*at).map(|c| c.1) {
                    None => break,
                    Some(']' | '}') => {
                        *at += 1;
                        break;
                    }
                    Some(',') => *at += 1,
                    Some(_) if open == '[' => items.push(flow(chars, at, false)),
                    Some(_) => {
                        let name = shown(&flow(chars, at, true));
                        skip(at);
                        let found = if chars.get(*at).is_some_and(|c| c.1 == ':') {
                            *at += 1;
                            flow(chars, at, false)
                        } else {
                            Value::Null
                        };
                        members.push((name, found));
                    }
                }
            }
            if open == '[' {
                Value::Array(items)
            } else {
                Value::Object(members)
            }
        }
        Some('"' | '\'') => Value::String(quoted(chars, at)),
        Some(_) => {
            let start = *at;
            while let Some(&(_, c)) = chars.get(*at) {
                let ends_key =
                    key && c == ':' && chars.get(*at + 1).is_none_or(|n| n.1.is_whitespace());
                if matches!(c, ',' | ']' | '}') || ends_key {
                    break;
                }
                *at += 1;
            }
            let text: String = chars[start..*at].iter().map(|c| c.1).collect();
            match text.trim() {
                "" | "~" | "null" => Value::Null,
                plain => Value::String(plain.to_string()),
            }
        }
        None => Value::Null,
    }
}
