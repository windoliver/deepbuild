mod common;

use common::*;
use deep_canvas_sandbox::check::{self, Limits, Refusal, SUBSET};
use deep_sandbox_wasmtime::service::{Budget, Sandbox};
use serde_json::{json, Value};
use wasmparser::Validator;

fn shipped_check(bytes: &[u8]) -> Result<(), Vec<Value>> {
    check::check(bytes, &Limits::default()).map_err(|r| r.iter().map(Refusal::to_json).collect())
}

fn check_keeping_the_parsers_own_limit(bytes: &[u8]) -> Result<(), Vec<Value>> {
    Validator::new_with_features(SUBSET)
        .validate_all(bytes)
        .map(|_| ())
        .map_err(|e| vec![json!({"rule": "valid", "what": e.to_string()})])
}

fn passes_65520_and_refuses_65521_by_name(check: impl Fn(&[u8]) -> Result<(), Vec<Value>>) -> Result<(), String> {
    let at_limit = logic_program_with_one_branch_table(65_520);
    if let Err(refusals) = check(&at_limit.bytes) {
        return Err(format!("the 65,520-target program was refused: {refusals:?}"));
    }
    let past_limit = logic_program_with_one_branch_table(65_521);
    let refusals = match check(&past_limit.bytes) {
        Ok(()) => return Err("the 65,521-target program passed the check".into()),
        Err(r) => r,
    };
    let named: Vec<Value> = refusals.iter().map(named_fields).collect();
    let want = vec![the_branch_table_refusal(&past_limit, 65_521)];
    if named != want {
        return Err(format!("the 65,521-target program's refusals named {named:?}, not {want:?}"));
    }
    Ok(())
}

#[test]
fn ac1_a_branch_table_of_65520_targets_passes_and_65521_is_refused_naming_function_offset_65520_and_65521() {
    assert_eq!(passes_65520_and_refuses_65521_by_name(shipped_check), Ok(()));
}

#[test]
fn ac1_planted_check_keeping_the_parsers_own_limit_passes_65521_and_fails_this_test() {
    let past_limit = logic_program_with_one_branch_table(65_521);
    assert_eq!(check_keeping_the_parsers_own_limit(&past_limit.bytes), Ok(()));
    assert!(passes_65520_and_refuses_65521_by_name(check_keeping_the_parsers_own_limit).is_err());
}

#[test]
fn ac1_the_65520_target_program_is_still_inside_the_limit_after_the_logic_rewrite() {
    let at_limit = logic_program_with_one_branch_table(65_520);
    let budget = Budget::of("logic", None, 0);
    let (rewritten, _) = Sandbox::default()
        .rewrite(&at_limit.bytes, "logic", &budget)
        .unwrap_or_else(|e| panic!("the 65,520-target program was not rewritten: {e:?}"));
    let refusals = match shipped_check(&rewritten.bytes) {
        Ok(()) => Vec::new(),
        Err(r) => r,
    };
    let past_the_rewrites_own_names: Vec<&Value> = refusals
        .iter()
        .filter(|r| {
            r.get("rule") != Some(&json!("export"))
                || !r.get("export").and_then(Value::as_str).is_some_and(|e| e.starts_with("sandbox."))
        })
        .collect();
    assert_eq!(past_the_rewrites_own_names, Vec::<&Value>::new());
}
