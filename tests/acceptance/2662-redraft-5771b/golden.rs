#[path = "piece.rs"]
mod piece;

use deep_logic::{Logic, Planted};
use piece::{piece_with_loads_and_stores, recorded_at_the_base, ITEM, PRINT};
use serde_json::{json, Value};

const ID: &str = "#2662.7a6f9cf9";
const STEPS: i64 = 600;
const STEP_RATE: u32 = 60;
const FILE: &str = "golden.json";

fn steps_that_differ(theirs: &Value, mine: &Value) -> Vec<String> {
    let empty = Vec::new();
    let theirs = theirs.as_array().unwrap_or(&empty);
    let mine = mine.as_array().unwrap_or(&empty);
    (0..theirs.len().max(mine.len()))
        .filter(|&k| theirs.get(k) != mine.get(k))
        .map(|k| format!("step {k}: the base {:?}, now {:?}", theirs.get(k), mine.get(k)))
        .collect()
}

#[test]
fn criterion_7a6f9cf9_a_golden_of_a_program_with_loads_and_stores_recorded_at_the_base_matches_step_for_step_and_verifies_pass() {
    let piece = piece_with_loads_and_stores(STEP_RATE);
    let mut logic = Logic::new(Planted::default());
    let made = logic.handle(&json!({"call": "golden", "piece": piece, "track": [], "steps": STEPS}));
    assert_eq!(made["ok"], json!(true), "{ID}: the golden records: {made}");
    let now = &made["golden"];
    if std::env::var_os(PRINT).is_some() {
        println!("RECORDING {}", json!({"golden": now}));
    }
    let base = recorded_at_the_base(ID, FILE);
    let recorded = &base["golden"];
    let mut problems = Vec::new();
    let mine = now["step_hashes"][ITEM].as_array().map_or(0, Vec::len);
    if mine != STEPS as usize {
        problems.push(format!("the golden holds {mine} step hashes of {STEPS} steps"));
    }
    let differ = steps_that_differ(&recorded["step_hashes"][ITEM], &now["step_hashes"][ITEM]);
    if !differ.is_empty() {
        problems.push(format!("{} step hashes differ, first {}", differ.len(), differ.iter().take(5).cloned().collect::<Vec<_>>().join("; ")));
    }
    for field in ["bake_key", "checkpoint_hashes", "occurrences_hash"] {
        if recorded[field] != now[field] {
            problems.push(format!("{field}: the base {}, now {}", recorded[field], now[field]));
        }
    }
    let verified = logic.handle(&json!({"call": "golden_verify", "piece": piece, "track": [], "steps": STEPS, "golden": recorded}));
    if verified["verdict"] != json!("PASS") {
        problems.push(format!("golden_verify of the base's golden reads {verified}"));
    }
    assert!(problems.is_empty(), "{ID} (recorded at {}):\n  {}", base["commit"], problems.join("\n  "));
}
