use std::collections::BTreeSet;

use serde_json::Value;

use super::member;

pub fn touched_in(patch: &Value, base: &Value, targets_only: bool) -> BTreeSet<String> {
    let mut out = touched(patch, targets_only);
    if targets_only {
        return out;
    }
    let items = member(base, "items");
    let parent_of = |id: &str| {
        items
            .and_then(|i| member(i, id))
            .and_then(|i| member(i, "parent"))
            .and_then(Value::as_str)
            .map(str::to_string)
    };
    let ops = member(patch, "ops").and_then(Value::as_array);
    for op in ops.into_iter().flatten() {
        let world = member(op, "keep").and_then(Value::as_str) != Some("local");
        if member(op, "op").and_then(Value::as_str) != Some("move") || !world {
            continue;
        }
        let id = member(op, "id").and_then(Value::as_str).unwrap_or_default();
        let new = member(op, "parent")
            .and_then(Value::as_str)
            .map(str::to_string);
        for start in [parent_of(id), new] {
            let mut at = start;
            let mut seen = BTreeSet::new();
            while let Some(here) = at.filter(|h| seen.insert(h.clone())) {
                at = parent_of(&here);
                out.insert(here);
            }
        }
    }
    out
}
pub fn touched(patch: &Value, targets_only: bool) -> BTreeSet<String> {
    let mut out = BTreeSet::new();
    let ops = member(patch, "ops").and_then(Value::as_array);
    for op in ops.into_iter().flatten() {
        let item = member(op, "item");
        let mut take = |v: Option<&Value>| {
            if let Some(id) = v.and_then(Value::as_str) {
                out.insert(id.to_string());
            }
        };
        take(member(op, "id"));
        take(item.and_then(|i| member(i, "id")));
        take(member(op, "instance"));
        take(item.filter(|i| i.is_string()));
        if !targets_only {
            take(item.and_then(|i| member(i, "parent")));
            if member(op, "op").and_then(Value::as_str) == Some("move") {
                take(member(op, "parent"));
            }
            take(member(op, "after"));
            take(member(op, "before"));
        }
    }
    out.retain(|id| !id.starts_with('~'));
    out
}
