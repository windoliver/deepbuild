use std::collections::BTreeSet;

use serde_json::{json, Map, Value};

use super::{member, Form, Issue, Planted, Recipe, Template};

pub const LOGIC: &str = "logic";
const LOGIC_KIND: &str = "logic@1";
pub const STEP_FIELDS: [&str; 4] = ["program", "reads", "step_rate", "clock"];
const CARRIED: [&str; 4] = ["writes", "emits", "budget", "links"];
pub const SKIPS_LOGIC_STEPS: &str = "pack_check_skips_logic_steps";
pub const BINDS_NO_READS: &str = "logic_step_binds_no_reads";
pub const PLANTED: [&str; 2] = [SKIPS_LOGIC_STEPS, BINDS_NO_READS];

#[derive(Clone, Debug, PartialEq)]
pub struct Bound {
    pub named: String,
    pub reads: Map<String, Value>,
    pub step_rate: Option<Value>,
    pub clock: Option<Value>,
    pub order: Vec<String>,
}

impl Bound {
    pub fn reads_of(&self, instance: &str) -> Value {
        let bound = |name: &String| {
            let target = self
                .reads
                .get(name)
                .and_then(Value::as_str)
                .unwrap_or_default();
            json!(format!("{instance}.{target}"))
        };
        Value::Array(self.order.iter().map(bound).collect())
    }
}

pub fn takes(op: &str, key: &str) -> bool {
    op == LOGIC && STEP_FIELDS.contains(&key)
}

pub fn step<'a>(
    op: &str,
    s: &'a Map<String, Value>,
    at: &str,
    issues: &mut Vec<Issue>,
) -> (&'a str, Option<Bound>) {
    match op {
        LOGIC => (LOGIC_KIND, read(s, at, issues)),
        _ => (
            s.get("kind").and_then(Value::as_str).unwrap_or_default(),
            None,
        ),
    }
}

pub fn templates(
    params: &Map<String, Value>,
    steps: &Map<String, Value>,
) -> Vec<(String, Template)> {
    let steps: BTreeSet<String> = steps.keys().cloned().collect();
    params
        .iter()
        .map(|(k, v)| (k.clone(), Template::of(&as_written(k, v, &steps))))
        .collect()
}

fn read(step: &Map<String, Value>, at: &str, issues: &mut Vec<Issue>) -> Option<Bound> {
    let bad = |field: &str, actual: Value, what: &str| {
        Issue::envelope("out_of_range", format!("{at}/{field}"), actual, what)
    };
    let Some(named) = step.get("program").and_then(Value::as_str) else {
        let actual = step.get("program").cloned().unwrap_or(Value::Null);
        issues.push(bad(
            "program",
            actual,
            "a logic step names a program its pack carries: `<pack>.<name>@<version>`",
        ));
        return None;
    };
    let reads = match step.get("reads") {
        None => Map::new(),
        Some(Value::Object(m)) if m.values().all(Value::is_string) => m.clone(),
        Some(other) => {
            issues.push(bad(
                "reads",
                other.clone(),
                "a logic step's reads are `{name → a derived control or item of the instance}`",
            ));
            return None;
        }
    };
    let step_rate = step.get("step_rate").cloned();
    if step_rate.as_ref().is_some_and(|r| !r.is_number()) {
        issues.push(bad(
            "step_rate",
            step_rate.clone().unwrap_or_default(),
            "a step rate in Hz",
        ));
        return None;
    }
    let clock = step.get("clock").cloned();
    if clock
        .as_ref()
        .is_some_and(|c| !matches!(c.as_str(), Some("fixed" | "on_input")))
    {
        issues.push(bad(
            "clock",
            clock.clone().unwrap_or_default(),
            "`fixed` or `on_input`",
        ));
        return None;
    }
    Some(Bound {
        named: named.to_string(),
        reads,
        step_rate,
        clock,
        order: Vec::new(),
    })
}

fn literal(value: Value) -> Template {
    Template {
        source: value,
        form: Form::Literal,
    }
}

fn is_hash(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|b| b.is_ascii_hexdigit())
}

pub fn resolve(
    pack: &str,
    fields: &Map<String, Value>,
    recipe: &mut Recipe,
    path: &str,
    issues: &mut Vec<Issue>,
    planted: &Planted,
) {
    if planted.module == Some(SKIPS_LOGIC_STEPS) {
        return;
    }
    let programs = fields.get("programs").and_then(Value::as_object);
    let carried: BTreeSet<&str> = fields
        .get("assets")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|a| member(a, "sha256").and_then(Value::as_str))
        .collect();
    let steps: BTreeSet<String> = recipe.steps.iter().map(|s| s.id.clone()).collect();
    for step in &mut recipe.steps {
        let Some(bound) = step.logic.as_mut() else {
            continue;
        };
        let at = format!("{path}/steps/{}", step.id);
        let found = programs.into_iter().flatten().find(|(name, p)| {
            if is_hash(&bound.named) {
                member(p, "asset").and_then(Value::as_str) == Some(bound.named.as_str())
            } else {
                format!("{pack}.{name}") == bound.named
            }
        });
        let hash = found
            .and_then(|(_, p)| member(p, "asset").and_then(Value::as_str))
            .unwrap_or(&bound.named)
            .to_string();
        let Some((name, program)) = found.filter(|_| carried.contains(hash.as_str())) else {
            issues.push(Issue::envelope(
                "ref_unresolved",
                format!("{at}/program"),
                json!({"step": step.id, "program": bound.named, "hash": hash}),
                &format!(
                    "logic step `{}` runs program {} ({hash}), which pack `{pack}` doesn't carry",
                    step.id, bound.named
                ),
            ));
            continue;
        };
        let declared: Vec<String> = member(program, "reads")
            .and_then(Value::as_object)
            .map(|r| r.keys().cloned().collect())
            .unwrap_or_default();
        let mut faults = Vec::new();
        for n in declared.iter().filter(|n| !bound.reads.contains_key(*n)) {
            faults.push((
                n.clone(),
                format!(
                    "program {pack}.{name} reads `{n}`, which logic step `{}` doesn't bind",
                    step.id
                ),
            ));
        }
        for (n, target) in &bound.reads {
            let head = target
                .as_str()
                .unwrap_or_default()
                .split('.')
                .next()
                .unwrap_or_default();
            if !declared.contains(n) {
                faults.push((
                    n.clone(),
                    format!(
                        "logic step `{}` binds `{n}`, which program {pack}.{name} doesn't read",
                        step.id
                    ),
                ));
            } else if head == step.id || !steps.contains(head) {
                faults.push((n.clone(), format!("logic step `{}` binds `{n}` to `{target}`, no derived control or item of the instance", step.id)));
            }
        }
        for (n, what) in faults {
            issues.push(Issue::envelope(
                "out_of_range",
                format!("{at}/reads/{n}"),
                json!(bound.reads.get(&n)),
                &what,
            ));
        }
        bound.order = declared;
        step.kind = LOGIC_KIND.to_string();
        step.params = vec![("program".to_string(), literal(json!(hash)))];
        for key in CARRIED {
            if let Some(v) = member(program, key) {
                step.params.push((key.to_string(), literal(v.clone())));
            }
        }
        for (key, v) in [("step_rate", &bound.step_rate), ("clock", &bound.clock)] {
            if let Some(v) = v {
                step.params.push((key.to_string(), literal(v.clone())));
            }
        }
    }
}

const NAMES_A_STEP: [&str; 2] = ["area", "array"];

fn names_step(key: &str, text: &str, steps: &BTreeSet<String>) -> bool {
    NAMES_A_STEP.contains(&key) && steps.contains(text.split('.').next().unwrap_or_default())
}

fn as_written(key: &str, value: &Value, steps: &BTreeSet<String>) -> Value {
    match value {
        Value::String(text) if names_step(key, text, steps) => json!(format!("\\{text}")),
        Value::Array(list) => {
            Value::Array(list.iter().map(|v| as_written(key, v, steps)).collect())
        }
        Value::Object(map) => Value::Object(
            map.iter()
                .map(|(k, v)| (k.clone(), as_written(k, v, steps)))
                .collect(),
        ),
        other => other.clone(),
    }
}

pub fn own_steps(key: &str, value: &mut Value, instance: &str, steps: &BTreeSet<String>) {
    match value {
        Value::String(text) if names_step(key, text, steps) => *text = format!("{instance}.{text}"),
        Value::Array(list) => list
            .iter_mut()
            .for_each(|v| own_steps(key, v, instance, steps)),
        Value::Object(map) => map
            .iter_mut()
            .for_each(|(k, v)| own_steps(k, v, instance, steps)),
        _ => {}
    }
}
