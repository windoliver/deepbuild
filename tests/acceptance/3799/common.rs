#![allow(dead_code)]

use deep_canvas_effects::{fx, shipped};
use serde_json::Value;

pub fn fx_graphs() -> Vec<Value> {
    fx::library().into_iter().map(|n| n.graph).collect()
}

pub fn fx_names() -> Vec<String> {
    fx::library().into_iter().map(|n| n.name).collect()
}

pub fn first_party_operators() -> Vec<Value> {
    let mut all = shipped::all();
    all.extend(fx_graphs());
    all
}

pub fn id_of(op: &Value) -> String {
    op["id"].as_str().unwrap_or("(no id)").to_string()
}

pub fn names(v: &Value, name: &str) -> bool {
    match v {
        Value::String(s) => s == name || s.ends_with(&format!("/{name}")),
        Value::Array(a) => a.iter().any(|x| names(x, name)),
        Value::Object(o) => o.iter().any(|(k, x)| k != "message" && names(x, name)),
        _ => false,
    }
}

pub fn issues_naming(run: &Value, operator: &str) -> Vec<Value> {
    run["issues"]
        .as_array()
        .map(|a| a.iter().filter(|i| names(i, operator)).cloned().collect())
        .unwrap_or_default()
}

pub fn brief(v: &Value) -> String {
    v.to_string().chars().take(2500).collect()
}

pub fn civil_today() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("the clock reads after 1970")
        .as_secs() as i64;
    let z = secs.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

pub fn none(failures: &[String], what: &str) {
    assert!(
        failures.is_empty(),
        "{what}: {} failures\n  {}",
        failures.len(),
        failures.iter().take(80).cloned().collect::<Vec<_>>().join("\n  ")
    );
}
