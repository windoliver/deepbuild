use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Map, Value};

use super::super::packs::{rule_number, KindRule, Recipe};
use crate::registry::Sealed;

pub(in crate::document) type Broke = Option<(String, String)>;

pub(in crate::document) struct Instance<'a> {
    pub id: &'a str,
    pub recipe: &'a Recipe,
    pub params: &'a Map<String, Value>,
    pub derived: &'a Map<String, Value>,
    pub broken: &'a [String],
    pub items: &'a Map<String, Value>,
    pub frame: [f64; 2],
    pub sections: &'a Map<String, Value>,
}

pub(in crate::document) fn moved(doc: &Value) -> BTreeMap<String, BTreeSet<String>> {
    let mut out: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for section in ["channels", "drivers"] {
        let entries = super::member(doc, section).and_then(Value::as_object);
        for c in entries.into_iter().flat_map(|m| m.values()) {
            let target = super::member(c, "target").and_then(Value::as_str);
            let Some(rest) = target.and_then(|t| t.strip_prefix("items/")) else {
                continue;
            };
            if let Some((id, tail)) = rest.split_once("/params") {
                let param = tail.trim_start_matches('/').split('/').next().unwrap_or("");
                out.entry(id.to_string())
                    .or_default()
                    .insert(param.to_string());
            }
        }
    }
    out
}

fn inputs_of(at: &Instance<'_>, overrides: &[(&str, f64)]) -> Vec<(String, Value)> {
    let mut env = vec![
        ("instance".to_string(), json!(at.id)),
        ("fw".to_string(), json!(at.frame[0])),
        ("fh".to_string(), json!(at.frame[1])),
    ];
    for (name, input) in &at.recipe.inputs {
        let value = match overrides.iter().find(|(n, _)| n == name) {
            Some((_, v)) => json!(v),
            None => at
                .params
                .get(name)
                .cloned()
                .unwrap_or_else(|| input.default.clone()),
        };
        env.push((name.clone(), value));
    }
    env.extend(super::super::packs::named(at.recipe, at.params, at.items));
    env
}

pub(in crate::document) fn named(at: &Instance<'_>, rule: &KindRule) -> Map<String, Value> {
    if rule.names.is_empty() {
        return Map::new();
    }
    let mut env = inputs_of(at, &[]);
    for (name, t) in at.recipe.lets.iter().chain(&at.recipe.values) {
        if let Ok(v) = t.eval(&env) {
            env.push((name.clone(), v));
        }
    }
    let said = |what: &super::super::packs::Template| what.eval(&env).ok();
    rule.names
        .iter()
        .filter_map(|(name, what)| Some((name.clone(), said(what)?)))
        .collect()
}

fn with_outputs(
    at: &Instance<'_>,
    rule: &KindRule,
    (mut env, kept): (Vec<(String, Value)>, bool),
) -> Result<Vec<(String, Value)>, &'static str> {
    let reads = |n: &String| at.recipe.values.iter().any(|(v, _)| v == n);
    if !rule.expr.vars.iter().any(reads) {
        return Ok(env);
    }
    for (name, t) in &at.recipe.lets {
        match t.eval(&env) {
            Ok(v) => env.push((name.clone(), v)),
            Err(_) if kept => {}
            Err(_) => return Err("not_run"),
        }
    }
    for (name, t) in &at.recipe.values {
        let v = match t.eval(&env) {
            Ok(v) => v,
            Err(_) if kept => expanded_value(at, name).ok_or("not_run")?,
            Err(_) => return Err("not_run"),
        };
        env.push((name.clone(), v));
    }
    Ok(env)
}

fn expanded_value(at: &Instance<'_>, name: &str) -> Option<Value> {
    at.sections
        .get("arrays")?
        .get(format!("{}.{name}", at.id))?
        .pointer("/steps/0/values/0/1/0")
        .cloned()
}

fn derived_of<'a>(at: &Instance<'a>, step: &str) -> Vec<(&'a str, &'a Value)> {
    let one = format!("{}.{step}", at.id);
    let written = at.derived.iter().map(|(k, _)| k.as_str());
    let broken = at.broken.iter().map(String::as_str);
    let item = |k: &'a str| {
        at.derived
            .get_key_value(k)
            .or_else(|| at.items.get_key_value(k))
    };
    if let Some((k, v)) = written
        .clone()
        .chain(broken.clone())
        .find(|k| *k == one)
        .and_then(item)
    {
        return vec![(k.as_str(), v)];
    }
    let prefix = format!("{one}.");
    let mut many: Vec<(&str, &Value)> = written
        .chain(broken)
        .filter(|k| k.strip_prefix(&prefix).is_some_and(|r| !r.contains('.')))
        .filter_map(item)
        .map(|(k, v)| (k.as_str(), v))
        .collect();
    let index = |k: &str| k[prefix.len()..].parse::<u64>().ok();
    many.sort_by(|a, b| (index(a.0), a.0).cmp(&(index(b.0), b.0)));
    many.dedup_by(|a, b| a.0 == b.0);
    many
}

pub(in crate::document) fn below(
    driven: &BTreeMap<String, BTreeSet<String>>,
    id: &str,
    channels: &Map<String, Value>,
) -> bool {
    let prefix = format!("{id}.");
    let targets = channels
        .values()
        .filter_map(|c| super::member(c, "target").and_then(Value::as_str));
    driven.keys().any(|k| k.starts_with(&prefix))
        || targets.into_iter().any(|t| {
            t.strip_prefix("items/")
                .is_some_and(|r| r.starts_with(&prefix))
        })
}

pub(in crate::document) fn reads_derived(rule: &KindRule) -> bool {
    rule.expr.vars.iter().any(|v| v.contains('.'))
}

pub(in crate::document) fn first_break(
    at: &Instance<'_>,
    rule: &KindRule,
    overrides: &[(&str, f64)],
) -> Result<Option<Broke>, &'static str> {
    let env = with_outputs(at, rule, (inputs_of(at, overrides), overrides.is_empty()))?;
    let mut steps: Vec<(&str, Vec<(&str, &Value)>)> = Vec::new();
    for v in &rule.expr.vars {
        let Some((step, _)) = v.split_once('.') else {
            continue;
        };
        if steps.iter().all(|(s, _)| *s != step) {
            let items = derived_of(at, step);
            if items.is_empty() {
                return Err("not_run");
            }
            steps.push((step, items));
        }
    }
    let many = steps.iter().position(|(_, l)| l.len() > 1);
    let rounds = many.map_or(1, |k| steps[k].1.len());
    for round in 0..rounds {
        let pick = |k: usize| steps[k].1[if Some(k) == many { round } else { 0 }];
        let mut vars = Vec::with_capacity(rule.expr.vars.len());
        for v in &rule.expr.vars {
            let value = match v.split_once('.') {
                Some((step, field)) => {
                    let k = steps.iter().position(|(s, _)| *s == step).unwrap_or(0);
                    pick(k).1.get("params").and_then(|p| p.get(field))
                }
                None => env.iter().rev().find(|(n, _)| n == v).map(|(_, x)| x),
            };
            let Some(value) = value else {
                return Err("not_run");
            };
            vars.push(rule_number(Some(value)));
        }
        let x = rule.expr.eval_num(&vars);
        if !(x.is_finite() && x != 0.0) {
            let breaking = |step: &str| many.is_none_or(|k| steps[k].0 == step);
            let first = rule
                .expr
                .vars
                .iter()
                .filter_map(|v| v.split_once('.'))
                .find(|(s, _)| breaking(s));
            let named = first.map(|(step, field)| {
                let k = steps.iter().position(|(s, _)| *s == step).unwrap_or(0);
                (pick(k).0.to_string(), field.to_string())
            });
            return Ok(Some(named));
        }
    }
    Ok(None)
}

pub(in crate::document) fn first_time(
    doc: &Value,
    (at, rule): (&Instance<'_>, &KindRule),
    (params, times): (&BTreeSet<String>, &[i64]),
    sealed: &Sealed,
) -> Result<Option<i64>, &'static str> {
    let read = sealed
        .modules
        .iter()
        .flat_map(|m| m.shapes.rule_reads.param_at.iter())
        .next();
    let read = read.ok_or("not_run")?;
    if params.iter().any(|p| !at.recipe.inputs.contains_key(p)) {
        return Err("not_run");
    }
    let mut lowered = doc.clone();
    lowered["items"] = Value::Object(at.items.clone());
    let mut columns = Vec::new();
    for p in params {
        let values = read(&lowered, at.id, p, times).map_err(|_| "not_run")?;
        if values.len() != times.len() {
            return Err("not_run");
        }
        columns.push((p.as_str(), values));
    }
    for (k, t) in times.iter().enumerate() {
        let overrides: Vec<(&str, f64)> = columns.iter().map(|(p, v)| (*p, v[k])).collect();
        if first_break(at, rule, &overrides)?.is_some() {
            return Ok(Some(*t));
        }
    }
    Ok(None)
}
