mod common;

use common::{brief, civil_today, first_party_operators, fx_graphs, id_of, issues_naming, none};
use deep_canvas_effects::values::{ledger, release_run, verdict, Verdict};
use serde_json::{json, Value};

const UNLISTED: &str = "fx.planted_unledgered@1";
const ROW_ENDS: &str = "2027-05-31";

fn unlisted_fx_operator() -> Value {
    json!({
        "id": UNLISTED, "kind": "pass", "origin": "pack",
        "about": "An acceptance fixture: an fx@1-shaped operator that divides its sample by a param whose range holds 0.",
        "inputs": {
            "src": {"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}},
            "amount": {"type": "f32", "unit": "ratio", "from": {"param": "amount"}, "range": [-1.0, 1.0], "default": 0.5}
        },
        "steps": {
            "s1_screen_uv": {"op": "screen_uv@1"},
            "s2_sample": {"op": "sample@1", "args": {"tex": "src", "uv": "s1_screen_uv", "lod": 0.0}},
            "s3_div": {"op": "div@1", "args": {"a": 1.0, "b": "amount"}},
            "s4_mul": {"op": "mul@1", "args": {"a": "s2_sample", "b": "s3_div"}}
        },
        "outputs": {"color": "s4_mul", "blend": "replace"},
        "cost": {"ns_per_px": 0.05}, "resolution": "full"
    })
}

fn row(operator: &str) -> Value {
    json!({"operator": operator, "reason": "an acceptance fixture of the ledger", "owner": "tests", "ends": ROW_ENDS})
}

fn with_row(r: Value) -> Value {
    let mut l = ledger();
    l.as_array_mut().expect("the ledger is a list of rows").push(r);
    l
}

#[test]
fn ac1_901a3699_the_release_run_over_fx_operators_raises_no_issue_and_an_unlisted_one_or_a_proven_ones_row_fails() {
    let mut failures = Vec::new();
    let today = civil_today();
    let all = first_party_operators();

    let run = release_run(&all, &ledger(), &today);
    match run["issues"].as_array() {
        Some(a) if a.is_empty() => {}
        _ => failures.push(format!(
            "the release run on {today} over the shipped and fx@1 operators and the ledger as it stands raises issues: {}",
            brief(&run["issues"])
        )),
    }

    let plant = unlisted_fx_operator();
    match verdict(&plant) {
        Ok(Verdict::Unproven(_)) => {}
        other => failures.push(format!(
            "the planted {UNLISTED} must reach the values stage unproven, and is {other:?}"
        )),
    }
    let mut with_plant = all.clone();
    with_plant.push(plant);
    let run = release_run(&with_plant, &ledger(), &today);
    if issues_naming(&run, UNLISTED).is_empty() {
        failures.push(format!(
            "the fx@1 operator {UNLISTED}, unproven and on no ledger row, raises no issue naming it: {}",
            brief(&run["issues"])
        ));
    }

    let proven = fx_graphs()
        .into_iter()
        .find(|g| matches!(verdict(g), Ok(Verdict::Proven)))
        .map(|g| id_of(&g));
    match proven {
        None => failures.push("no fx@1 operator is proven, so no row for a proven one can be planted".into()),
        Some(id) => {
            let run = release_run(&all, &with_row(row(&id)), &today);
            if issues_naming(&run, &id).is_empty() {
                failures.push(format!(
                    "a ledger row (ending {ROW_ENDS}) for the proven fx@1 operator {id} raises no issue naming it: {}",
                    brief(&run["issues"])
                ));
            }
        }
    }

    none(&failures, "#3799.901a3699");
}
