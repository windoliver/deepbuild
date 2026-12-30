use std::fs;
use std::path::Path;

use deep_contracts::{parse, Value};

use crate::{address, config, home, member, worktree_hub};

mod spec;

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
    let file = folder.join(".deepbuild").join("done.yaml");
    let read = |bytes: Vec<u8>| spec::checks(&String::from_utf8_lossy(&bytes));
    let checks = match fs::read(&file).ok().and_then(read) {
        None if file.exists() => text("unreadSpec").to_string(),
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
    let packs = if hub_named() {
        let refs = installed_packs();
        fill(
            variant("packs", usize::from(!refs.is_empty())),
            &[&refs.join(", ")],
        )
    } else {
        text("unreadHub").to_string()
    };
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

fn hub_named() -> bool {
    if !home().join("config.json").exists() {
        return true;
    }
    let Some(config @ Value::Object(_)) = config() else {
        return false;
    };
    let hub = |key| member(member(&config, "hub")?, key);
    match hub("address") {
        None => true,
        Some(Value::String(at))
            if at
                .strip_prefix("unix:")
                .is_some_and(|p| Path::new(p).is_absolute()) =>
        {
            true
        }
        Some(_) => worktree_hub(hub("use")).is_some(),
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
