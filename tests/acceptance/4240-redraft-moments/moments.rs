use std::panic::catch_unwind;

use deep_canvas_physics::caps::asked;
use deep_canvas_physics::check::check;
use deep_canvas_physics::doc::Refusal;
use deep_canvas_physics::roles::TABLE;
use serde_json::{json, Value};

const REFUSED_WITH_ITS_FIX: &str = "#4240.e3edb12f";
const AT_THE_BOUND_IN_EACH_ORDER: &str = "#4240.88223d79";
const FLAT_WORLD_AS_AT_THE_MERGE_BASE: &str = "#4240.52abc841";

type Checker = fn(&Value) -> Vec<Refusal>;

fn refusals_of_check(doc: &Value) -> Vec<Refusal> {
    check(doc, asked(doc), &TABLE).err().unwrap_or_default()
}

fn solid_world_with_inertia(inertia: Value) -> Value {
    json!({
        "kind": "physics.world@1",
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
        "shapes": {"s": {"kind": "box", "half": [1, 1, 1]}},
        "bodies": {"top": {"kind": "dynamic", "shapes": [{"shape": "s"}], "mass": 1, "inertia": inertia}}
    })
}

fn flat_world_with_inertia(inertia: Value) -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 2,
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
        "shapes": {"s": {"kind": "circle", "radius": 1}},
        "bodies": {"top": {"kind": "dynamic", "shapes": [{"shape": "s"}], "mass": 1, "inertia": inertia}}
    })
}

fn moments_of(doc: &Value) -> Option<Vec<f64>> {
    doc.pointer("/bodies/top/inertia")?
        .as_array()?
        .iter()
        .map(Value::as_f64)
        .collect()
}

fn without_inertia(doc: &Value) -> Value {
    let mut d = doc.clone();
    if let Some(b) = d["bodies"]["top"].as_object_mut() {
        b.remove("inertia");
    }
    d
}

fn every_order(m: [f64; 3]) -> [[f64; 3]; 3] {
    [m, [m[1], m[2], m[0]], [m[2], m[0], m[1]]]
}

fn refusal_lines(r: &[Refusal]) -> Vec<(&'static str, String)> {
    r.iter().map(|r| (r.code, r.path.clone())).collect()
}

fn holds_refused_with_its_fix(check: Checker) {
    let refused = check(&solid_world_with_inertia(json!([1, 1, 5])));
    assert_eq!(
        refusal_lines(&refused),
        [("out_of_range", "bodies/top/inertia".to_string())],
        "{REFUSED_WITH_ITS_FIX}: [1, 1, 5] must be refused at bodies/top/inertia"
    );
    let r = &refused[0];
    assert_eq!(r.actual, json!([1, 1, 5]), "{REFUSED_WITH_ITS_FIX}");
    assert!(
        r.what.contains("[1, 1, 5]") && r.what.contains("[1, 1, 2]"),
        "{REFUSED_WITH_ITS_FIX}: the refusal names the three values and the fix [1, 1, 2]: {}",
        r.what
    );
    for clean in [json!([1, 2, 3]), json!([2, 3, 4])] {
        assert_eq!(
            refusal_lines(&check(&solid_world_with_inertia(clean.clone()))),
            Vec::<(&str, String)>::new(),
            "{REFUSED_WITH_ITS_FIX}: {clean} checks clean"
        );
    }
}

fn holds_the_bound_in_each_order(check: Checker) {
    for order in every_order([1.0, 1.0, 2.000001]) {
        assert_eq!(
            refusal_lines(&check(&solid_world_with_inertia(json!(order)))),
            Vec::<(&str, String)>::new(),
            "{AT_THE_BOUND_IN_EACH_ORDER}: {order:?} checks clean"
        );
    }
    for order in every_order([1.0, 1.0, 2.00001]) {
        assert_eq!(
            refusal_lines(&check(&solid_world_with_inertia(json!(order)))),
            [("out_of_range", "bodies/top/inertia".to_string())],
            "{AT_THE_BOUND_IN_EACH_ORDER}: {order:?} is refused"
        );
    }
}

fn holds_a_flat_world_as_at_the_merge_base(check: Checker) {
    for inertia in [
        json!(2.5),
        json!(1e-9),
        json!(1e9),
        json!([1, 1, 5]),
        json!([1, 2, 3]),
    ] {
        assert_eq!(
            refusal_lines(&check(&flat_world_with_inertia(inertia.clone()))),
            [("physics.unsupported", "bodies/top/inertia".to_string())],
            "{FLAT_WORLD_AS_AT_THE_MERGE_BASE}: a dimensions: 2 world's inertia {inertia} is refused only as not run in 2D yet"
        );
    }
}

fn planted_reader_holding_each_moment_only_above_zero(doc: &Value) -> Vec<Refusal> {
    match moments_of(doc) {
        Some(m) if m.len() == 3 && m.iter().all(|x| *x > 0.0) => {
            refusals_of_check(&without_inertia(doc))
        }
        _ => refusals_of_check(doc),
    }
}

fn planted_reader_bounding_only_the_last_moment(doc: &Value) -> Vec<Refusal> {
    match moments_of(doc) {
        Some(m) if m.len() == 3 && m[2] - (m[0] + m[1]) <= m[2] * 1e-6 => {
            refusals_of_check(&without_inertia(doc))
        }
        _ => refusals_of_check(doc),
    }
}

fn planted_reader_holding_a_flat_inertia_as_a_solid_ones(doc: &Value) -> Vec<Refusal> {
    let mut out = refusals_of_check(doc);
    let moments = moments_of(doc).unwrap_or_default();
    let lawful = moments.len() == 3 && {
        let mut s = moments.clone();
        s.sort_by(f64::total_cmp);
        s[2] - (s[0] + s[1]) <= s[2] * 1e-6
    };
    if doc["dimensions"] == 2 && !lawful {
        out.push(Refusal {
            code: "out_of_range",
            path: "bodies/top/inertia".into(),
            actual: doc["bodies"]["top"]["inertia"].clone(),
            what: "must be three moments, each at most the other two together".into(),
        });
    }
    out
}

fn fails_on(planted: Checker, criterion: fn(Checker)) -> bool {
    catch_unwind(|| criterion(planted)).is_err()
}

#[test]
fn ac1_inertia_1_1_5_is_refused_naming_its_values_and_the_fix_1_1_2_while_lawful_triples_check_clean() {
    holds_refused_with_its_fix(refusals_of_check);
}

#[test]
fn ac1_twin_the_planted_reader_holding_each_moment_only_above_0_fails_the_refusal_test() {
    assert!(
        planted_reader_holding_each_moment_only_above_zero(&solid_world_with_inertia(json!([1, 1, 1]))).is_empty(),
        "{REFUSED_WITH_ITS_FIX}: the planted reader passes the three-moments-above-0 check"
    );
    assert!(
        fails_on(
            planted_reader_holding_each_moment_only_above_zero,
            holds_refused_with_its_fix
        ),
        "{REFUSED_WITH_ITS_FIX}: the planted reader must fail the refusal test"
    );
}

#[test]
fn ac2_one_part_in_a_million_over_checks_clean_and_ten_are_refused_in_each_order() {
    holds_the_bound_in_each_order(refusals_of_check);
}

#[test]
fn ac2_twin_a_reader_bounding_only_the_last_moment_fails_the_bound_test() {
    assert!(
        fails_on(
            planted_reader_bounding_only_the_last_moment,
            holds_the_bound_in_each_order
        ),
        "{AT_THE_BOUND_IN_EACH_ORDER}: a reader that bounds only the last moment must fail"
    );
}

#[test]
fn ac4_a_flat_worlds_body_with_any_inertia_above_0_checks_as_at_the_merge_base() {
    holds_a_flat_world_as_at_the_merge_base(refusals_of_check);
}

#[test]
fn ac4_twin_a_reader_holding_a_flat_inertia_to_the_solid_law_fails_the_flat_test() {
    assert!(
        fails_on(
            planted_reader_holding_a_flat_inertia_as_a_solid_ones,
            holds_a_flat_world_as_at_the_merge_base
        ),
        "{FLAT_WORLD_AS_AT_THE_MERGE_BASE}: a reader bounding a 2D world's moment must fail"
    );
}
