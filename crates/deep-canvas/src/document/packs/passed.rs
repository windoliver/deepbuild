use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use super::{Input, Recipe, Resolved, Step, Template, INPUT_TYPES};
use crate::document::Issue;

pub(super) const RECIPE: &str = "recipe";

pub(super) fn signature(
    spec: &Map<String, Value>,
    at: &str,
    issues: &mut Vec<Issue>,
) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    let is_recipe = spec.get("type").and_then(Value::as_str) == Some(RECIPE);
    match (spec.get("signature"), is_recipe) {
        (None, false) => {}
        (Some(Value::Object(map)), true) => {
            for (name, ty) in map {
                match ty.as_str().filter(|t| INPUT_TYPES.contains(t)) {
                    Some(t) => {
                        out.insert(name.clone(), t.to_string());
                    }
                    None => issues.push(Issue::envelope(
                        "out_of_range",
                        format!("{at}/signature/{name}"),
                        ty.clone(),
                        "a signature names each input by an input type",
                    )),
                }
            }
        }
        (given, _) => issues.push(Issue::envelope(
            "out_of_range",
            format!("{at}/signature"),
            given.cloned().unwrap_or(Value::Null),
            "a `recipe` input declares `signature: {name → type}`, and no other input does",
        )),
    }
    out
}

pub(super) fn value_fault(value: &Value) -> Option<String> {
    let shaped = value.as_object().is_some_and(|o| {
        o.keys().all(|k| k == "recipe" || k == "params")
            && o.get("recipe")
                .and_then(Value::as_str)
                .and_then(crate::kinds::parse_kind)
                .is_some()
            && o.get("params").is_none_or(Value::is_object)
    });
    (!shaped).then(|| "not `{recipe: pack.name@major, params: {k → literal}}`".to_string())
}

pub(super) fn passed_input<'a>(
    inputs: &'a BTreeMap<String, Input>,
    kind: &str,
) -> Option<&'a Input> {
    inputs.get(kind).filter(|i| i.ty == RECIPE)
}

pub(super) fn step_faults(
    step_id: &str,
    kind: &str,
    input: &Input,
    params: &[(String, Template)],
    at: &str,
) -> Vec<Issue> {
    let set = |n: &String| params.iter().any(|(k, _)| k == n);
    let extra = params
        .iter()
        .filter(|(k, _)| !input.signature.contains_key(k))
        .map(|(k, t)| {
            Issue::envelope(
                "out_of_range",
                format!("{at}/params/{k}"),
                t.source().clone(),
                &format!("step `{step_id}` sets `{k}`, which the signature of `{kind}` doesn't name: the value's params set the passed recipe's other inputs"),
            )
        });
    let unset = input.signature.keys().filter(|n| !set(n)).map(|n| {
        Issue::envelope(
            "out_of_range",
            format!("{at}/params"),
            json!(n),
            &format!("step `{step_id}` makes the recipe `{kind}` holds and sets each name of its signature, and not `{n}`"),
        )
    });
    extra.chain(unset).collect()
}

pub(super) fn value_faults(
    id: &str,
    name: &str,
    input: &Input,
    value: &Value,
    resolved: &Resolved<'_>,
    chain: &[String],
) -> Vec<Issue> {
    let path = format!("items/{id}/params/{name}");
    let refuse = |code, what: String| Issue::error(code, id, path.clone(), value.clone(), &what);
    let kind = value
        .get("recipe")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let Some((_, passed)) = resolved.recipe(kind) else {
        return vec![refuse(
            "ref_unresolved",
            format!("`{name}` passes `{kind}`, a recipe no pack the document names holds"),
        )];
    };
    if chain.contains(&passed.id) {
        let links: Vec<&String> = chain.iter().chain([&passed.id]).collect();
        let mut issue = refuse(
            "cycle",
            format!(
                "`{name}` passes `{kind}`, already in the chain {}",
                links
                    .iter()
                    .map(|l| format!("`{l}`"))
                    .collect::<Vec<_>>()
                    .join(" → ")
            ),
        );
        issue.actual = json!(links);
        return vec![issue];
    }
    let given = value
        .get("params")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let mut out = Vec::new();
    for (sig, ty) in &input.signature {
        match passed.inputs.get(sig) {
            None => out.push(refuse(
                "out_of_range",
                format!("`{name}` passes `{kind}`, which has no input `{sig}`, a {ty} of the signature"),
            )),
            Some(held) if held.ty != *ty => out.push(refuse(
                "out_of_range",
                format!("`{name}` passes `{kind}`, whose input `{sig}` is a {}, where the signature names a {ty}", held.ty),
            )),
            Some(_) => {}
        }
        if given.contains_key(sig) {
            out.push(refuse(
                "out_of_range",
                format!("`{name}`'s value sets `{sig}`, which the step sets through the signature, in the params it passes to `{kind}`"),
            ));
        }
    }
    for (k, held) in &passed.inputs {
        if held.default.is_null() && !given.contains_key(k) && !input.signature.contains_key(k) {
            out.push(refuse(
                "out_of_range",
                format!("`{name}` passes `{kind}`, whose input `{k}` has no default, and neither the step nor the value sets it"),
            ));
        }
    }
    out
}

pub(super) fn bound(
    recipe: &Recipe,
    step: &Step,
    inputs: &Map<String, Value>,
) -> Option<(String, Map<String, Value>)> {
    passed_input(&recipe.inputs, &step.kind).filter(|_| step.op == RECIPE)?;
    let value = inputs.get(&step.kind)?;
    let kind = value.get("recipe")?.as_str()?.to_string();
    let params = value
        .get("params")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    Some((kind, params))
}

pub(super) fn versions(
    recipe: &Recipe,
    inputs: &Map<String, Value>,
    resolved: &Resolved<'_>,
) -> Vec<String> {
    recipe
        .inputs
        .iter()
        .filter(|(_, i)| i.ty == RECIPE)
        .filter_map(|(n, _)| {
            let kind = inputs.get(n)?.get("recipe")?.as_str()?;
            let (pack, passed) = resolved.recipe(kind)?;
            Some(format!(
                "{n}={}:{}@{}.{}",
                pack.id.text(),
                passed.id,
                passed.major,
                passed.minor
            ))
        })
        .collect()
}
