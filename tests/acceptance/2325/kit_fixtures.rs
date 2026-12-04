use deep_canvas_sandbox::check::{self, Limits, Refusal, SUBSET};
use deep_canvas_sandbox::kit::{KIT, PROGRAMS};
use deep_canvas_sandbox::rewrite::{self, Faults};
use deep_sandbox_wasmtime::service::Budget;
use serde_json::{json, Value};
use wasmparser::{Operator, Parser, Payload};

const KIT_PROGRAMS_PASSING_AT_THE_MERGE_BASE: usize = 18;

type Check = dyn Fn(&[u8], &Limits) -> Result<(), Vec<Value>>;

fn shipped_check(bytes: &[u8], limits: &Limits) -> Result<(), Vec<Value>> {
    check::check(bytes, limits).map_err(|r| r.iter().map(Refusal::to_json).collect())
}

fn uses_call_indirect(bytes: &[u8]) -> bool {
    for payload in Parser::new(0).parse_all(bytes) {
        let Ok(Payload::CodeSectionEntry(body)) = payload else { continue };
        let Ok(mut ops) = body.get_operators_reader() else { continue };
        while !ops.eof() {
            match ops.read() {
                Ok(Operator::CallIndirect { .. }) => return true,
                Ok(_) => {}
                Err(_) => break,
            }
        }
    }
    false
}

fn check_counting_a_tables_entries_as_branch_targets(bytes: &[u8], limits: &Limits) -> Result<(), Vec<Value>> {
    shipped_check(bytes, limits)?;
    if uses_call_indirect(bytes) {
        return Err(vec![json!({"rule": "limit", "what": "a call through a table counted as a branch table"})]);
    }
    Ok(())
}

fn kit_fixtures_that_pass() -> Vec<(String, Vec<u8>, Limits)> {
    let kit: Value = serde_json::from_str(KIT).expect("the kit is JSON");
    kit["fixtures"]
        .as_array()
        .expect("the kit lists fixtures")
        .iter()
        .filter(|f| f.pointer("/expect/refusals").is_none())
        .map(|f| {
            let program = f["program"].as_str().expect("a fixture names its program");
            let text = PROGRAMS.iter().find(|(n, _)| *n == program).expect("the kit holds the program").1;
            let role = f["role"].as_str().unwrap_or("provider");
            let budget = Budget::of(role, f.get("budget"), 0);
            let bytes = wat::parse_str(text).expect("the kit's program assembles");
            (f["fixture"].as_str().unwrap_or_default().to_string(), bytes, Limits { features: SUBSET, memory: budget.memory })
        })
        .collect()
}

fn refusals_past_the_rewrites_own_names(refusals: Vec<Value>) -> Vec<Value> {
    refusals
        .into_iter()
        .filter(|r| {
            r.get("rule") != Some(&json!("export"))
                || !r.get("export").and_then(Value::as_str).is_some_and(|e| e.starts_with("sandbox."))
        })
        .collect()
}

fn every_passing_kit_program_still_passes_and_so_does_its_rewrite(check: &Check) -> Result<(), String> {
    let fixtures = kit_fixtures_that_pass();
    let before = fixtures.len();
    let mut after = 0;
    let mut problems = Vec::new();
    for (name, bytes, limits) in &fixtures {
        if let Err(r) = check(bytes, limits) {
            problems.push(format!("{name} is refused: {r:?}"));
            continue;
        }
        after += 1;
        let rewritten = match rewrite::rewrite(bytes, Faults::default()) {
            Ok(rw) => rw.bytes,
            Err(e) => {
                problems.push(format!("{name} is not rewritten: {e}"));
                continue;
            }
        };
        let past = refusals_past_the_rewrites_own_names(check(&rewritten, limits).err().unwrap_or_default());
        if !past.is_empty() {
            problems.push(format!("{name}'s rewritten bytes are refused: {past:?}"));
        }
    }
    if before != KIT_PROGRAMS_PASSING_AT_THE_MERGE_BASE || after != before || !problems.is_empty() {
        return Err(format!(
            "{before} kit programs pass at the merge base ({KIT_PROGRAMS_PASSING_AT_THE_MERGE_BASE} expected), {after} after: {problems:?}"
        ));
    }
    Ok(())
}

#[test]
fn ac4_every_kit_program_that_passed_the_check_passes_it_counted_before_and_after_and_its_rewrite_passes_too() {
    assert_eq!(every_passing_kit_program_still_passes_and_so_does_its_rewrite(&shipped_check), Ok(()));
}

#[test]
fn ac4_planted_check_counting_a_tables_entries_as_branch_targets_refuses_a_kit_program_and_fails_this_test() {
    assert!(every_passing_kit_program_still_passes_and_so_does_its_rewrite(&check_counting_a_tables_entries_as_branch_targets).is_err());
}
