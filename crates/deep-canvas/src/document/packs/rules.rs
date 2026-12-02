use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::{well_named, At, Expr, Input, KindRule, Recipe, RuleScope, Template};
use crate::document::Issue;
use crate::registry::Sealed;

pub(in crate::document) fn read_rule_list(
    pack: &str,
    list: &Value,
    (inputs, recipe): (&BTreeMap<String, Input>, Option<&Recipe>),
    sealed: &Sealed,
    path: &str,
    timed: bool,
    issues: &mut Vec<Issue>,
) -> Vec<KindRule> {
    let bad = |at: &str, actual: Value, what: &str| {
        Issue::envelope("out_of_range", format!("{path}/{at}"), actual, what)
    };
    let mut rules = Vec::new();
    let Some(list) = list.as_array() else {
        issues.push(Issue::envelope(
            "out_of_range",
            path.to_string(),
            list.clone(),
            "not a list of rules",
        ));
        return rules;
    };
    for (i, r) in list.iter().enumerate() {
        let at = format!("{i}");
        let code = r.get("code").and_then(Value::as_str).unwrap_or_default();
        if !code
            .strip_prefix(&format!("{pack}."))
            .is_some_and(well_named)
        {
            issues.push(bad(
                &format!("{at}/code"),
                json!(code),
                &format!("a kind rule's code is `{pack}.<rule>`"),
            ));
            continue;
        }
        let when = match r.get("at") {
            Some(Value::String(s)) if s == "rest" => At::Rest,
            Some(Value::String(s)) if timed && s == "sweep" => At::Sweep,
            Some(Value::Array(times)) if timed && !times.is_empty() => {
                match times.iter().map(rule_time).collect::<Option<Vec<i64>>>() {
                    Some(t) => At::Times(t),
                    None => {
                        issues.push(bad(
                            &format!("{at}/at"),
                            json!(times),
                            "a time is a count of flicks or seconds such as `1.5s`",
                        ));
                        continue;
                    }
                }
            }
            other => {
                issues.push(bad(
                    &format!("{at}/at"),
                    other.cloned().unwrap_or(Value::Null),
                    if timed {
                        "a kind rule reads its instance at rest, at a list of times or over a sweep"
                    } else {
                        "a kind rule reads its instance at rest"
                    },
                ));
                continue;
            }
        };
        let Some(text) = r.get("expr").and_then(Value::as_str) else {
            issues.push(bad(
                &format!("{at}/expr"),
                r.get("expr").cloned().unwrap_or(Value::Null),
                "a kind rule's expr is text",
            ));
            continue;
        };
        if let Some(over) = r.get("over") {
            let list = over
                .as_str()
                .filter(|n| inputs.get(*n).is_some_and(|i| i.ty == "records"));
            let Some(list) = list else {
                issues.push(bad(
                    &format!("{at}/over"),
                    over.clone(),
                    &format!("rule `{code}` runs over a records input of the recipe, its cue list"),
                ));
                continue;
            };
            if !matches!(when, At::Rest) || Expr::parse(text).is_err() {
                issues.push(bad(
                    &format!("{at}/expr"),
                    json!(text),
                    &format!("rule `{code}` over a cue list reads it at rest, by an expression"),
                ));
                continue;
            }
            let Ok(mut expr) = crate::expr::Expr::compile("1", &RuleScope(sealed), 256) else {
                continue;
            };
            expr.text = text.to_string();
            rules.push(KindRule {
                code: code.to_string(),
                expr,
                at: when,
                fix: r
                    .get("fix")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
                over: Some((list.to_string(), Template::of(&json!(text)))),
                refuses: false,
                names: Vec::new(),
            });
            continue;
        }
        let expr = match crate::expr::Expr::compile(text, &RuleScope(sealed), 256) {
            Ok(e) => e,
            Err(e) => {
                let actual = json!({"rule": code, "call": e.call, "module": e.missing});
                issues.push(match &e.missing {
                    Some(module) => Issue::envelope(
                        "module_missing",
                        format!("{path}/{at}/expr"),
                        actual,
                        &format!("rule `{code}` reads `{}`, and ease@1 is the `{module}` module's, which this build lacks", e.call),
                    ),
                    None => bad(&format!("{at}/expr"), actual, &e.why),
                });
                continue;
            }
        };
        if let Some(why) = unread(&expr.vars, inputs, recipe) {
            issues.push(bad(
                &format!("{at}/expr"),
                json!(text),
                &format!("rule `{code}` reads {why}"),
            ));
            continue;
        }
        rules.push(KindRule {
            code: code.to_string(),
            expr,
            at: when,
            fix: r
                .get("fix")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
            over: None,
            refuses: r.get("refuses").and_then(Value::as_bool) == Some(true),
            names: r
                .get("names")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
                .map(|(name, what)| (name.clone(), Template::of(what)))
                .collect(),
        });
    }
    rules
}

fn rule_time(value: &Value) -> Option<i64> {
    match value {
        Value::Number(n) => n.as_i64(),
        Value::String(s) => crate::grammar::Time::parse(s)
            .ok()?
            .resolve(&crate::grammar::TimeContext::default())
            .ok(),
        _ => None,
    }
}

fn unread(
    vars: &[String],
    inputs: &BTreeMap<String, Input>,
    recipe: Option<&Recipe>,
) -> Option<String> {
    let mut repeated = Vec::new();
    for n in vars.iter().filter(|n| !inputs.contains_key(*n)) {
        let Some(recipe) = recipe else {
            return Some(format!("`{n}`, which is no input of the recipe"));
        };
        if recipe.values.iter().any(|(v, _)| v == n) {
            continue;
        }
        let step = |id: &str| recipe.steps.iter().find(|s| s.id == id);
        match n.split_once('.') {
            Some((id, field)) if !field.contains('.') && step(id).is_some() => {
                let many = step(id).is_some_and(|s| s.repeat.is_some() || s.over.is_some() || s.along.is_some());
                if many && !repeated.contains(&id) {
                    repeated.push(id);
                }
            }
            Some(_) => return Some(format!("`{n}`, which is no `<step>.<field>` of the recipe")),
            None if step(n).is_some() => {
                return Some(format!(
                    "a field of step `{n}` named as a swizzle (x, y, z, w or r, g, b, a), which reads as one, not as the field"
                ))
            }
            None => {
                return Some(format!(
                    "`{n}`, which is no input, output value or `<step>.<field>` of the recipe"
                ))
            }
        }
    }
    (repeated.len() > 1).then(|| {
        format!(
            "fields of two repeated steps, `{}` and `{}`",
            repeated[0], repeated[1]
        )
    })
}
