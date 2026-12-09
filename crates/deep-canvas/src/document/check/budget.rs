use serde_json::{json, Value};

use crate::budget::{Class, CLASSES};
use crate::document::{kind_text, member, Issue};
use crate::registry::Sealed;

const CORE: &[&str] = &["class", "frame_gpu_ms", "frame_cpu_ms", "gpu_mb", "lights"];

const LISTED: &[&str] = &[
    "items",
    "instances",
    "vertices",
    "insets",
    "puffs",
    "voices",
    "effects_gpu_ms",
    "ambient_fps",
    "build_ms",
    "rebuild_ms",
];

const WHOLE: &[&str] = &[
    "items",
    "instances",
    "vertices",
    "insets",
    "lights",
    "puffs",
    "voices",
];

pub(super) fn check_budget(doc: &Value, sealed: &Sealed, issues: &mut Vec<Issue>) {
    let Some(given) = member(doc, "budget").filter(|b| !b.is_null()) else {
        return;
    };
    let read: Vec<&str> = CORE
        .iter()
        .copied()
        .chain(
            sealed
                .modules
                .iter()
                .flat_map(|m| m.shapes.budget_caps.iter().map(String::as_str)),
        )
        .collect();
    members("budget", "", given, &read, issues);
}

fn members(path: &str, inside: &str, given: &Value, read: &[&str], issues: &mut Vec<Issue>) {
    let Some(given) = given.as_object() else {
        issues.push(Issue::envelope(
            "out_of_range",
            path.into(),
            given.clone(),
            "not an object",
        ));
        return;
    };
    for (key, value) in given {
        let name = format!("{inside}{key}");
        let at = format!("{path}/{key}");
        let nested = format!("{name}/");
        if name == "class" {
            if !value.as_str().is_some_and(|c| Class::parse(c).is_some()) {
                let names: Vec<&str> = CLASSES.iter().map(|c| c.name()).collect();
                issues.push(Issue::envelope(
                    "out_of_range",
                    at,
                    value.clone(),
                    &format!("not a budget class; one of {}", names.join(", ")),
                ));
            }
        } else if read.contains(&name.as_str()) {
            if !value.is_number() {
                issues.push(Issue::envelope(
                    "out_of_range",
                    at,
                    value.clone(),
                    "a cap is a number",
                ));
            } else if WHOLE.contains(&name.as_str())
                && !value.as_u64().is_some_and(|n| n <= u64::from(u32::MAX))
            {
                issues.push(Issue::envelope(
                    "out_of_range",
                    at,
                    value.clone(),
                    "a count is a whole number from 0 to 2^32 - 1",
                ));
            }
        } else if read.iter().any(|r| r.starts_with(&nested)) {
            members(&at, &nested, value, read, issues);
        } else if LISTED.contains(&name.as_str()) {
            issues.push(Issue::envelope(
                "unknown_field",
                at,
                value.clone(),
                "a cap the design lists that this build doesn't count yet",
            ));
        } else {
            issues.push(Issue::envelope(
                "unknown_field",
                at,
                value.clone(),
                "not a member of the budget",
            ));
        }
    }
}

pub(super) fn lights_check(lowered: &Value, issues: &mut Vec<Issue>) {
    let Some(given) = member(lowered, "budget").and_then(|b| member(b, "lights")) else {
        return;
    };
    let Some(cap) = given.as_u64() else {
        return;
    };
    let lights: Vec<String> = member(lowered, "items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, item)| {
            kind_text(item)
                .is_some_and(|k| k.starts_with("light.") && !k.starts_with("light.probe@"))
        })
        .map(|(id, _)| id.clone())
        .collect();
    if lights.len() as u64 > cap {
        let mut issue = Issue::envelope(
            "over_budget",
            "budget/lights".into(),
            json!(lights.len()),
            &format!("{} lights, past the document's cap of {cap}", lights.len()),
        );
        issue.ids = lights;
        issues.push(issue);
    }
}

pub(super) fn fill_check(lowered: &Value, issues: &mut Vec<Issue>) {
    let Some((class, _)) = crate::budget::of(lowered) else {
        return;
    };
    let fill: Vec<String> = member(lowered, "items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, item)| {
            kind_text(item).is_some_and(|k| k.starts_with("light."))
                && item.pointer("/params/fill") == Some(&Value::Bool(true))
        })
        .map(|(id, _)| id.clone())
        .collect();
    let cap = class.fill_shaded();
    if fill.len() > cap {
        let mut issue = Issue::envelope(
            "over_budget",
            "budget/fill_shaded".into(),
            json!({"fill_lights": fill.len(), "fill_shaded": cap, "class": class.name()}),
            &format!(
                "{} fill lights, past the {} class's fill_shaded of {cap}",
                fill.len(),
                class.name()
            ),
        );
        issue.ids = fill;
        issues.push(issue);
    }
}
