mod common;

use common::{fx_graphs, fx_names, id_of, none};
use deep_canvas_effects::values::{ledger, verdict, Verdict};
use serde_json::Value;

const LAST_END: &str = "2027-05-31";

fn a_date(s: &str) -> bool {
    let b = s.as_bytes();
    let digits = |r: std::ops::Range<usize>| b[r].iter().all(u8::is_ascii_digit);
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' || !digits(0..4) || !digits(5..7) || !digits(8..10) {
        return false;
    }
    let month: u32 = s[5..7].parse().unwrap_or(0);
    let day: u32 = s[8..10].parse().unwrap_or(0);
    (1..=12).contains(&month) && (1..=31).contains(&day)
}

fn words(v: &Value) -> bool {
    v.as_str().is_some_and(|s| !s.trim().is_empty())
}

#[test]
fn ac4_8fefbfa1_each_fx_ledger_row_names_its_operator_a_reason_an_owner_and_an_end_no_later_than_2027_05_31() {
    let mut failures = Vec::new();
    let names = fx_names();
    let rows: Vec<Value> = ledger().as_array().cloned().unwrap_or_default();
    let fx_rows: Vec<&Value> = rows
        .iter()
        .filter(|r| r["operator"].as_str().is_some_and(|o| o.starts_with("fx.")))
        .collect();

    for op in fx_graphs() {
        let id = id_of(&op);
        match verdict(&op) {
            Ok(Verdict::Proven) => {}
            Ok(Verdict::Unproven(_)) => {
                if !fx_rows.iter().any(|r| r["operator"] == id.as_str()) {
                    failures.push(format!("{id} is unproven and no ledger row names it"));
                }
            }
            Err(issues) => failures.push(format!(
                "{id} doesn't reach the values stage: {:?}",
                issues.iter().map(|i| i.code).collect::<Vec<_>>()
            )),
        }
    }
    for r in &fx_rows {
        let operator = r["operator"].as_str().unwrap_or_default();
        if !names.iter().any(|n| n == operator) {
            failures.push(format!("the ledger row for {operator} names no fx@1 operator: {r}"));
        }
        if !words(&r["reason"]) {
            failures.push(format!("the ledger row for {operator} gives no reason: {r}"));
        }
        if !words(&r["owner"]) {
            failures.push(format!("the ledger row for {operator} names no owner: {r}"));
        }
        match r["ends"].as_str() {
            Some(ends) if a_date(ends) && ends <= LAST_END => {}
            _ => failures.push(format!(
                "the ledger row for {operator} needs an end date (YYYY-MM-DD) no later than {LAST_END}: {r}"
            )),
        }
    }
    println!("PROOF #3799.8fefbfa1: {} fx@1 ledger rows", fx_rows.len());
    none(&failures, "#3799.8fefbfa1");
}
