use deep_canvas::registry::Services;
use serde_json::Value;

use super::NO_FRONT_END;
use crate::check;
use crate::graph;
use crate::source::FrontEnd;

pub(super) fn pack_operators(manifest: &Value, services: &Services) -> Vec<(String, String)> {
    let Some(operators) = manifest["operators"].as_object() else {
        return vec![(
            String::new(),
            "operators names each operator's graph".into(),
        )];
    };
    let front = services.get::<FrontEnd>();
    let options = check::CheckOptions {
        table: front.and_then(|f| (f.op_table)()),
        ..Default::default()
    };
    let functions = match lowered_functions(manifest, front) {
        Ok(f) => f,
        Err(refused) => return refused,
    };
    let pack = manifest["name"].as_str().unwrap_or_default();
    let text = |issues: Vec<graph::Issue>| {
        issues
            .iter()
            .map(|i| i.to_json().to_string())
            .collect::<Vec<_>>()
            .join("; ")
    };
    let shipped = crate::shipped::library(true);
    operators
        .iter()
        .filter_map(|(name, entry)| {
            let taken = name == "blur@1"
                || shipped.iter().any(|s| s.name == name)
                || shipped
                    .iter()
                    .any(|s| s.stages.iter().any(|g| g["id"] == name.as_str()));
            let other = name
                .split_once('.')
                .map(|(p, _)| p)
                .filter(|p| *p != pack && entry.get("graph").is_none());
            let refused = if taken {
                Some(format!(
                    "{name} is a shipped operator's name, which no pack's operator takes"
                ))
            } else if let Some(p) = other {
                Some(format!(
                    "{name} would take the pack {p}'s name: {pack}'s graphs are named {pack}.<name>@<major>"
                ))
            } else if entry.get("graph").is_none() && !(name.starts_with(&format!("{pack}.")) && name.contains('@')) {
                Some(format!("{name} is not named {pack}.<name>@<major>"))
            } else if entry.get("graph").is_some() {
                crate::chrome_fx::read_entry(name, entry, &functions)
                    .err()
                    .map(|r| r["detail"].as_str().unwrap_or_default().to_string())
            } else {
                let mut op = entry.clone();
                if let Some(o) = op.as_object_mut() {
                    o.remove("grow");
                }
                let lowered = match (crate::source::asset(&op), front) {
                    (None, _) => Ok((op, std::collections::BTreeMap::new())),
                    (Some(_), None) => Err(vec![graph::Issue::at_path("operator_source", "source", NO_FRONT_END.to_string())]),
                    (Some((_, id)), Some(f)) => match crate::source::pack_asset(manifest, id) {
                        None => Err(vec![graph::Issue::at_path("operator_source", "source", format!("{id} is none of the pack's assets"))]),
                        Some(src) => (f.lower)(&op, &src, &Default::default()).map(|l| (l.op, l.lines)),
                    },
                };
                lowered
                    .and_then(|(op, lines)| {
                        graph::inline_functions(&op, &functions, true)
                            .and_then(|op| check::read_and_check_with(&op, options).map(|_| ()))
                            .map_err(|e| crate::source::lined(e, &lines))
                    })
                    .err()
                    .map(text)
            };
            refused.map(|why| (name.clone(), why))
        })
        .collect()
}

pub(super) fn pack_functions(manifest: &Value, services: &Services) -> Vec<(String, String)> {
    let Some(functions) = manifest["functions"].as_object() else {
        return vec![(String::new(), "functions names each step function".into())];
    };
    let pack = manifest["name"].as_str().unwrap_or_default();
    let mut out: Vec<(String, String)> = functions
        .iter()
        .filter_map(|(name, f)| {
            let shaped = if graph::groups::is_group(f) {
                f["inputs"].is_object() && f["outputs"].is_object() && f["steps"].is_object()
            } else {
                f["ports"]["in"].is_object()
                    && f["ports"]["out"].is_object()
                    && (f["steps"].is_object() != f.get("source").is_some())
            };
            if !shaped {
                return Some((name.clone(), format!("{name} is a step function: ports in, ports out and steps or a source; or a group: inputs, outputs and steps")));
            }
            if !(name.starts_with(&format!("{pack}.")) && name.contains('@')) {
                return Some((name.clone(), format!("{name} is not named {pack}.<name>@<major>: a function's name carries its pack")));
            }
            if f["steps"].as_object().is_some_and(|s| s.len() > check::MAX_STEPS) {
                return Some((name.clone(), format!("{name} holds more than {} steps", check::MAX_STEPS)));
            }
            None
        })
        .collect();
    if out.is_empty() {
        match lowered_functions(manifest, services.get::<FrontEnd>()) {
            Err(refused) => out.extend(refused),
            Ok(functions) => out.extend(
                functions
                    .iter()
                    .filter(|(_, f)| graph::groups::is_group(f))
                    .filter_map(|(name, _)| {
                        let refused = super::group::in_a_pack(name, &functions, services)?;
                        Some((name.clone(), refused))
                    }),
            ),
        }
    }
    out
}

fn lowered_functions(
    manifest: &Value,
    front: Option<&FrontEnd>,
) -> Result<graph::Functions, Vec<(String, String)>> {
    let mut functions = crate::chrome_fx::functions(manifest);
    let mut refused = Vec::new();
    for (name, f) in functions.iter_mut() {
        let Some((_, id)) = crate::source::asset(f) else {
            continue;
        };
        let lowered = match (crate::source::pack_asset(manifest, id), front) {
            (_, None) => Err(vec![graph::Issue::at_path(
                "operator_source",
                "source",
                NO_FRONT_END.to_string(),
            )]),
            (None, _) => Err(vec![graph::Issue::at_path(
                "operator_source",
                "source",
                format!("{id} is none of the pack's assets"),
            )]),
            (Some(src), Some(fe)) => (fe.lower_function)(name, f, &src, &Default::default()),
        };
        match lowered {
            Ok(l) => *f = l.op,
            Err(issues) => refused.push((
                name.clone(),
                issues
                    .iter()
                    .map(|i| i.to_json().to_string())
                    .collect::<Vec<_>>()
                    .join("; "),
            )),
        }
    }
    if refused.is_empty() {
        Ok(functions)
    } else {
        Err(refused)
    }
}
