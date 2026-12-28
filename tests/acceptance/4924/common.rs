#![allow(dead_code)]

use deep_canvas_effects::check::Checked;
use deep_canvas_effects::graph::Issue;
use serde_json::{json, Value};

pub const CODE: &str = "operator.value";
pub const STEP: &str = "n";
pub const INPUT: &str = "prev";
pub const AC1: &str = "#4924.ce3c110b";

pub fn stepped_i32_counter(range: Option<[i64; 2]>) -> Value {
    let mut prev = json!({
        "type": "i32", "count": 64,
        "from": {"storage": {"op": "count", "output": "state", "step": "previous"}}
    });
    if let Some(r) = range {
        prev["range"] = json!(r);
    }
    json!({
        "id": "count", "kind": "compute", "origin": "composed", "about": "A count each step.",
        "inputs": {INPUT: prev},
        "steps": {
            "e": {"op": "element@1"},
            "x": {"op": "read@1", "args": {"buf": INPUT, "i": "e"}},
            STEP: {"op": "add@1", "args": {"a": "x", "b": 3}},
            "w": {"op": "write@1", "args": {"buf": "state", "i": "e", "v": STEP}}
        },
        "outputs": {"state": {"storage": {"type": "i32", "count": 64}, "carry": {"every": 60, "budget": 65536}}},
        "elements": 64, "workgroup": 64, "stepped": {"rate": 120}, "cost": {"ns_per_element": 1}
    })
}

pub fn shown(issues: &[Issue]) -> String {
    let all: Vec<Value> = issues.iter().map(Issue::to_json).collect();
    Value::Array(all).to_string().chars().take(3000).collect()
}

pub fn names(v: &Value, name: &str) -> bool {
    match v {
        Value::String(s) => s == name || s.ends_with(&format!("/{name}")),
        Value::Array(a) => a.iter().any(|x| names(x, name)),
        Value::Object(o) => o.iter().any(|(k, x)| k != "message" && names(x, name)),
        _ => false,
    }
}

pub fn overflow_refusal_failures(result: &Result<Checked, Vec<Issue>>) -> Vec<String> {
    let what = format!(
        "{AC1} the i32 stepped counter adding 3 to its carried input {INPUT} with no declared range"
    );
    let issues = match result {
        Ok(_) => {
            return vec![format!(
                "{what}: the check accepts it; it must refuse it with {CODE} naming step {STEP} and input {INPUT}"
            )]
        }
        Err(issues) => issues,
    };
    let named = issues
        .iter()
        .map(Issue::to_json)
        .any(|j| j["code"] == CODE && j["step"] == STEP && names(&j, INPUT));
    if named {
        Vec::new()
    } else {
        vec![format!(
            "{what}: refused, but no {CODE} issue names step {STEP} and input {INPUT}: {}",
            shown(issues)
        )]
    }
}
