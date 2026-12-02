use std::collections::BTreeSet;

use serde_json::{json, Map, Value};

use super::passed::RECIPE;
use super::{member, Issue, Resolved, Template};

pub fn driven_counts(
    doc: &Value,
    items: &Map<String, Value>,
    resolved: &Resolved<'_>,
) -> Vec<Issue> {
    let mut out = Vec::new();
    if resolved.is_empty() {
        return out;
    }
    for (id, item) in items {
        let Some((_, recipe)) = super::super::kind_text(item).and_then(|k| resolved.recipe(k))
        else {
            continue;
        };
        let mut read: BTreeSet<String> = recipe
            .steps
            .iter()
            .flat_map(|s| {
                let count = s.repeat.as_ref().map(|(count, _)| count);
                let spacing = s.along.as_ref().and_then(|(_, spacing)| spacing.as_ref());
                count.into_iter().chain(spacing)
            })
            .flat_map(Template::names)
            .collect();
        for (name, expr) in recipe.lets.iter().rev() {
            if read.contains(name) {
                read.extend(expr.names());
            }
        }
        let counted: BTreeSet<String> = read
            .into_iter()
            .filter(|n| recipe.inputs.contains_key(n))
            .collect();
        let passed: BTreeSet<&String> = recipe
            .inputs
            .iter()
            .filter(|(_, i)| i.ty == RECIPE)
            .map(|(n, _)| n)
            .collect();
        let under = |n: &str, target: &str| {
            let at = format!("items/{id}/params/{n}");
            target == at || target.starts_with(&format!("{at}/"))
        };
        for (section, cid, path, target) in targets(doc) {
            let mut counts = counted.iter().filter(|_| section != "controls");
            let what = if let Some(n) = counts.find(|n| under(n, target)) {
                format!("`{target}` drives `{n}`, which a repeat of `{}` counts by: a count is fixed at check, so no channel or driver may move it", recipe.id)
            } else if let Some(n) = passed.iter().find(|n| under(n, target)) {
                format!("`{target}` drives `{n}`, a recipe passed to `{}`: a passed recipe is a literal of the instance, so no channel, driver or control may move it or anything inside it", recipe.id)
            } else {
                continue;
            };
            out.push(Issue::error(
                "out_of_range",
                id,
                format!("{section}/{cid}/{path}"),
                json!(target),
                &what,
            ));
        }
    }
    out
}

fn targets(doc: &Value) -> Vec<(&'static str, &str, String, &str)> {
    let mut out = Vec::new();
    for section in ["channels", "drivers", "controls"] {
        for (cid, c) in member(doc, section)
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            if let Some(target) = member(c, "target").and_then(Value::as_str) {
                out.push((section, cid.as_str(), "target".to_string(), target));
            }
            let binds = member(c, "binds").and_then(Value::as_array);
            for (k, bind) in binds.into_iter().flatten().enumerate() {
                if let Some(target) = bind.as_str() {
                    out.push((section, cid.as_str(), format!("binds/{k}"), target));
                }
            }
        }
    }
    out
}
