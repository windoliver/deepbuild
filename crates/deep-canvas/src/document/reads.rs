//! The params a driver and a constraint read resolve at check, as a channel's target does
//! (canvas primitives: Driver, Path and handle; #1960): a driver's path var and a
//! `follow_path`'s `fraction: {path}` that name a param reaching nothing are `ref_unresolved`,
//! each naming its place and the path. So a path a migration's rename didn't carry is refused,
//! never read as 0.

use std::collections::BTreeSet;

use serde_json::{json, Value};

use super::check::resolve;
use super::{member, Issue};
use crate::document::entries_in;
use crate::grammar::Path;
use crate::kinds::Registry;

pub(super) fn check(doc: &Value, kinds: &Registry, issues: &mut Vec<Issue>) {
    let entries = |section: &str| entries_in(member(doc, section));
    issues.extend(targets(doc, kinds));
    // A param's path, `items/<id>/params/…`, that reaches nothing: a driver's other reads are
    // the motion module's to resolve.
    let mut read = |id: &str, at: &str, read: &Value| {
        let Some(text) = read.as_str().filter(|text| {
            let mut steps = text.split('/');
            steps.next() == Some("items") && steps.nth(1) == Some("params")
        }) else {
            return;
        };
        let reached = Path::parse(text).map(|path| resolve(doc, &path, kinds));
        if let Ok(Err(what)) = reached {
            issues.push(Issue::error(
                "ref_unresolved",
                id,
                at.into(),
                json!(text),
                &what,
            ));
        }
    };
    for (id, driver) in entries("drivers") {
        for (name, var) in entries_in(member(driver, "vars")) {
            read(id, &format!("drivers/{id}/vars/{name}"), var);
        }
    }
    for (id, constraint) in entries("constraints") {
        if let Some(path) = constraint.pointer("/fraction/path") {
            read(id, &format!("constraints/{id}/fraction/path"), path);
        }
    }
}

fn bone_rotation(target: &str) -> Option<&str> {
    let (whole, number) = target.rsplit_once('/')?;
    let one = whole.contains('#') && whole.ends_with("/at/rot");
    (one && ["0", "1", "2", "3"].contains(&number)).then_some(whole)
}

fn targets(doc: &Value, kinds: &Registry) -> Vec<Issue> {
    let entries = |section: &str| entries_in(member(doc, section));
    let mut issues = Vec::new();
    for (id, driver) in entries("drivers") {
        if let Some(text) = member(driver, "target").and_then(Value::as_str) {
            let whole = bone_rotation(text).unwrap_or(text);
            if let Ok(Err(what)) = Path::parse(whole).map(|path| resolve(doc, &path, kinds)) {
                issues.push(Issue::error(
                    "ref_unresolved",
                    id,
                    format!("drivers/{id}/target"),
                    json!(text),
                    &what,
                ));
            }
        }
    }
    let mut bound = BTreeSet::new();
    for (_, placement) in entries("placements") {
        let Some(clip) = member(placement, "clip").and_then(Value::as_str) else {
            continue;
        };
        let slots = member(placement, "slots").and_then(Value::as_object);
        for (channel, entry) in entries_in(
            member(doc, "clips")
                .and_then(|clips| member(clips, clip))
                .and_then(|c| member(c, "channels")),
        ) {
            let Some(text) = member(entry, "target").and_then(Value::as_str) else {
                continue;
            };
            let Some((slot, rest)) = text.strip_prefix("slot:").and_then(|t| t.split_once('/'))
            else {
                continue;
            };
            let items = match slots.and_then(|s| s.get(slot)) {
                Some(Value::Array(list)) => list.iter().filter_map(Value::as_str).collect(),
                Some(Value::String(item)) => vec![item.as_str()],
                _ => Vec::new(),
            };
            for item in items {
                if !bound.insert((clip, channel.as_str(), item)) {
                    continue;
                }
                let reached = Path::parse(&format!("items/{item}/{rest}"))
                    .map(|path| resolve(doc, &path, kinds));
                if let Ok(Err(what)) = reached {
                    let mut issue = Issue::error(
                        "ref_unresolved",
                        clip,
                        format!("clips/{clip}/channels/{channel}/target"),
                        json!(text),
                        &format!("with {slot} bound to {item}: {what}"),
                    );
                    issue.ids.push(item.to_string());
                    issues.push(issue);
                }
            }
        }
    }
    issues
}
