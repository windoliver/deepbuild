use deep_canvas::canon::sha256_hex;
use serde_json::{json, Map, Value};

use crate::caps::asked;
use crate::check::check;
use crate::doc::{Refusal, World};
use crate::kit;
use crate::roles::TABLE;

const AC1: &str = "AC1 #4240.e3edb12f";
const AC2: &str = "AC2 #4240.88223d79";
const AC3: &str = "AC3 #4240.30291390";
const AC4: &str = "AC4 #4240.52abc841";

const BODY: &str = "spinner";
const INERTIA_PATH: &str = "bodies/spinner/inertia";
const BASE_READINGS: &str = include_str!("base-readings.json");
const GOLDENS: [(&str, &str); 2] = [
    (
        "docs/evidence/2010/golden-macos.json",
        include_str!("../../../docs/evidence/2010/golden-macos.json"),
    ),
    (
        "docs/evidence/2012/golden-macos.json",
        include_str!("../../../docs/evidence/2012/golden-macos.json"),
    ),
];

type Checker = fn(&Value) -> Result<World, Vec<Refusal>>;

fn checked(doc: &Value) -> Result<World, Vec<Refusal>> {
    check(doc, asked(doc), &TABLE)
}

fn solid_world_with_a_dynamic_body_of_inertia(inertia: Value) -> Value {
    json!({
        "kind": "physics.world@1",
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
        "shapes": {"s": {"kind": "box", "half": [0.5, 0.5, 0.5]}},
        "bodies": {BODY: {"kind": "dynamic", "shapes": [{"shape": "s"}], "mass": 1, "inertia": inertia}}
    })
}

fn flat_world_with_a_dynamic_body_of_inertia(inertia: Value) -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 2,
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
        "shapes": {"s": {"kind": "circle", "radius": 0.5}},
        "bodies": {BODY: {"kind": "dynamic", "shapes": [{"shape": "s"}], "mass": 1, "pose": {"pos": [0, 1]}, "inertia": inertia}}
    })
}

fn each_order(a: f64, b: f64, c: f64) -> Vec<[f64; 3]> {
    vec![[a, b, c], [a, c, b], [c, a, b], [b, c, a], [c, b, a], [b, a, c]]
}

fn numbers_in(text: &str) -> Vec<f64> {
    let mut out = Vec::new();
    let mut token = String::new();
    for ch in text.chars().chain([' ']) {
        let continues = ch.is_ascii_digit()
            || (ch == '.' && !token.is_empty() && !token.contains('.'))
            || ((ch == 'e' || ch == 'E') && !token.is_empty() && !token.contains('e'))
            || (ch == '-' && token.ends_with('e'));
        if continues {
            token.push(if ch == 'E' { 'e' } else { ch });
            continue;
        }
        let trimmed = token.trim_end_matches(['.', 'e', '-']);
        if let Ok(x) = trimmed.parse::<f64>() {
            out.push(x);
        }
        token.clear();
    }
    out
}

fn holds_in_a_row(numbers: &[f64], run: [f64; 3]) -> bool {
    numbers.windows(3).any(|w| w.iter().zip(run).all(|(x, y)| (x - y).abs() <= 1e-12 * y.abs().max(1.0)))
}

fn as_triple(v: &Value) -> Option<[f64; 3]> {
    let a = v.as_array().filter(|a| a.len() == 3)?;
    Some([a[0].as_f64()?, a[1].as_f64()?, a[2].as_f64()?])
}

fn inertia_refusal(result: &Result<World, Vec<Refusal>>) -> Option<&Refusal> {
    result.as_ref().err()?.iter().find(|r| r.code == "out_of_range" && r.path == INERTIA_PATH)
}

fn checks_clean_with_its_inertia(check: Checker, doc: &Value, triple: [f64; 3]) -> Result<(), String> {
    match check(doc) {
        Ok(w) if w.bodies[BODY].inertia == Some(triple) => Ok(()),
        Ok(w) => Err(format!("{triple:?} checks clean but reads as {:?}", w.bodies[BODY].inertia)),
        Err(rs) => Err(format!("{triple:?} is refused: {rs:?}")),
    }
}

fn judge_the_impossible_triple_and_the_possible_ones(check: Checker) -> Result<(), String> {
    let result = check(&solid_world_with_a_dynamic_body_of_inertia(json!([1, 1, 5])));
    let Some(r) = inertia_refusal(&result) else {
        return Err(format!("[1, 1, 5] isn't refused with out_of_range at {INERTIA_PATH}: {result:?}"));
    };
    if as_triple(&r.actual) != Some([1.0, 1.0, 5.0]) {
        return Err(format!("the refusal of [1, 1, 5] names {} as the value", r.actual));
    }
    let said = numbers_in(&r.what);
    if !holds_in_a_row(&said, [1.0, 1.0, 5.0]) || !holds_in_a_row(&said, [1.0, 1.0, 2.0]) {
        return Err(format!(
            "the refusal of [1, 1, 5] doesn't say the three values and the fix [1, 1, 2]: {:?}",
            r.what
        ));
    }
    for triple in [[1.0, 2.0, 3.0], [2.0, 3.0, 4.0]] {
        checks_clean_with_its_inertia(check, &solid_world_with_a_dynamic_body_of_inertia(json!(triple)), triple)?;
    }
    Ok(())
}

fn judge_the_two_triples_at_the_bound_in_each_order(check: Checker) -> Result<(), String> {
    for triple in each_order(1.0, 1.0, 2.000001) {
        checks_clean_with_its_inertia(check, &solid_world_with_a_dynamic_body_of_inertia(json!(triple)), triple)?;
    }
    for triple in each_order(1.0, 1.0, 2.00001) {
        let result = check(&solid_world_with_a_dynamic_body_of_inertia(json!(triple)));
        if inertia_refusal(&result).is_none() {
            return Err(format!("{triple:?} isn't refused with out_of_range at {INERTIA_PATH}: {result:?}"));
        }
    }
    Ok(())
}

fn judge_a_flat_worlds_inertia_checks_as_at_the_base(check: Checker) -> Result<(), String> {
    for inertia in [json!(5), json!([1, 1, 5]), json!([1, 2, 3])] {
        let want = vec![Refusal {
            code: "physics.unsupported",
            path: INERTIA_PATH.into(),
            actual: inertia.clone(),
            what: "a body's inertia isn't run in a 2D world yet; #2098's follow-up brings it".into(),
        }];
        let got = check(&flat_world_with_a_dynamic_body_of_inertia(inertia.clone()));
        if got.as_ref().err() != Some(&want) {
            return Err(format!("a 2D world's body with inertia {inertia} reads {got:?}, not the base's {want:?}"));
        }
    }
    Ok(())
}

fn worlds_of_the_kit_and_the_goldens() -> Vec<(String, Value)> {
    let mut out: Vec<(String, Value)> = kit::all().into_iter().map(|f| (format!("kit/{}", f.name), f.world)).collect();
    for (name, text) in GOLDENS {
        let record: Value = serde_json::from_str(text).expect("a recorded golden is JSON");
        out.push((name.into(), record["world"].clone()));
    }
    out
}

fn reading_of(result: &Result<World, Vec<Refusal>>) -> String {
    match result {
        Ok(w) => format!("clean {}", sha256_hex(format!("{w:?}").as_bytes())),
        Err(rs) => format!("refused {}", sha256_hex(format!("{rs:?}").as_bytes())),
    }
}

fn judge_the_kit_and_the_goldens_check_as_at_the_base(check: Checker) -> Result<(), String> {
    let base: Map<String, Value> = serde_json::from_str(BASE_READINGS).expect("base-readings.json is a JSON object");
    let worlds = worlds_of_the_kit_and_the_goldens();
    let mut readings = Map::new();
    let mut differ = Vec::new();
    for (name, doc) in &worlds {
        let result = check(doc);
        let reading = reading_of(&result);
        match base.get(name).and_then(Value::as_str) {
            Some(was) if was != reading => differ.push(format!("{name} reads {reading}, at the base {was}")),
            None if result.is_err() => differ.push(format!("{name}, new since the base, is refused: {result:?}")),
            _ => {}
        }
        readings.insert(name.clone(), json!(reading));
    }
    for name in base.keys().filter(|n| !worlds.iter().any(|(w, _)| w == *n)) {
        differ.push(format!("{name}, a world at the base, is gone"));
    }
    if differ.is_empty() {
        return Ok(());
    }
    Err(format!("{}\nREADINGS {}", differ.join("\n"), Value::Object(readings)))
}

fn checked_without_its_inertia_bound(doc: &Value) -> Result<World, Vec<Refusal>> {
    let written = as_triple(&doc["bodies"][BODY]["inertia"]);
    let mut stripped = doc.clone();
    if let Some(b) = stripped["bodies"][BODY].as_object_mut() {
        b.remove("inertia");
    }
    checked(&stripped).map(|mut w| {
        if let Some(b) = w.bodies.get_mut(BODY) {
            b.inertia = written;
        }
        w
    })
}

fn excess_of(doc: &Value) -> Option<(f64, f64)> {
    let mut t = as_triple(&doc["bodies"][BODY]["inertia"])?;
    t.sort_by(f64::total_cmp);
    Some((t[2] - (t[0] + t[1]), t[2]))
}

fn holds_each_moment_only_above_zero(doc: &Value) -> Result<World, Vec<Refusal>> {
    match as_triple(&doc["bodies"][BODY]["inertia"]) {
        Some(t) if t.iter().all(|x| *x > 0.0) => checked_without_its_inertia_bound(doc),
        _ => checked(doc),
    }
}

fn refuses_any_excess_at_all(doc: &Value) -> Result<World, Vec<Refusal>> {
    match excess_of(doc) {
        Some((excess, _)) if excess > 0.0 => Err(vec![Refusal {
            code: "out_of_range",
            path: INERTIA_PATH.into(),
            actual: doc["bodies"][BODY]["inertia"].clone(),
            what: "its largest moment is more than the other two together".into(),
        }]),
        _ => checked(doc),
    }
}

fn allows_one_part_in_ten_to_the_five(doc: &Value) -> Result<World, Vec<Refusal>> {
    match excess_of(doc) {
        Some((excess, largest)) if excess <= 1e-5 * largest => checked_without_its_inertia_bound(doc),
        _ => checked(doc),
    }
}

fn bounds_a_flat_worlds_moments_too(doc: &Value) -> Result<World, Vec<Refusal>> {
    let base = checked(doc);
    match excess_of(doc) {
        Some((excess, _)) if excess > 0.0 => {
            let mut rs = base.err().unwrap_or_default();
            rs.push(Refusal {
                code: "out_of_range",
                path: INERTIA_PATH.into(),
                actual: doc["bodies"][BODY]["inertia"].clone(),
                what: "its largest moment is more than the other two together".into(),
            });
            Err(rs)
        }
        _ => base,
    }
}

fn sorts_each_bodys_moments(doc: &Value) -> Result<World, Vec<Refusal>> {
    let mut sorted = doc.clone();
    for b in sorted.get_mut("bodies").and_then(Value::as_object_mut).into_iter().flat_map(|m| m.values_mut()) {
        if let Some(mut t) = as_triple(&b["inertia"]) {
            t.sort_by(f64::total_cmp);
            b["inertia"] = json!(t);
        }
    }
    checked(&sorted)
}

#[test]
fn ac1_inertia_1_1_5_is_refused_with_its_values_and_the_fix_1_1_2_while_1_2_3_and_2_3_4_check_clean() {
    if let Err(e) = judge_the_impossible_triple_and_the_possible_ones(checked) {
        panic!("{AC1}: {e}");
    }
}

#[test]
fn ac1_the_planted_reader_holding_each_moment_only_above_0_fails_the_same_judge() {
    assert!(
        judge_the_impossible_triple_and_the_possible_ones(holds_each_moment_only_above_zero).is_err(),
        "{AC1}: the judge passes a reader that holds each moment only above 0"
    );
}

#[test]
fn ac2_1_1_2_000001_checks_clean_and_1_1_2_00001_is_refused_in_each_order() {
    if let Err(e) = judge_the_two_triples_at_the_bound_in_each_order(checked) {
        panic!("{AC2}: {e}");
    }
}

#[test]
fn ac2_planted_readers_with_no_tolerance_or_one_part_in_10_to_the_5_fail_the_same_judge() {
    assert!(
        judge_the_two_triples_at_the_bound_in_each_order(refuses_any_excess_at_all).is_err(),
        "{AC2}: the judge passes a reader that refuses any excess at all"
    );
    assert!(
        judge_the_two_triples_at_the_bound_in_each_order(allows_one_part_in_ten_to_the_five).is_err(),
        "{AC2}: the judge passes a reader that allows 1 part in 10^5"
    );
}

#[test]
fn ac3_every_kit_world_and_recorded_goldens_document_checks_as_at_the_base() {
    if let Err(e) = judge_the_kit_and_the_goldens_check_as_at_the_base(checked) {
        panic!("{AC3}: {e}");
    }
}

#[test]
fn ac3_a_ball_declaring_a_hoops_moments_checks_clean_in_each_order() {
    for triple in each_order(0.00147, 0.000735, 0.000735) {
        if let Err(e) = checks_clean_with_its_inertia(checked, &solid_world_with_a_dynamic_body_of_inertia(json!(triple)), triple) {
            panic!("{AC3}: a hoop's moments m·r² and m·r²/2 twice, m 0.3 kg and r 0.07 m: {e}");
        }
    }
}

#[test]
fn ac3_a_planted_reader_that_sorts_each_bodys_moments_fails_the_same_judge() {
    assert!(
        judge_the_kit_and_the_goldens_check_as_at_the_base(sorts_each_bodys_moments).is_err(),
        "{AC3}: the judge passes a reader that sorts each body's moments"
    );
}

#[test]
fn ac4_a_2d_worlds_body_with_an_inertia_above_0_checks_as_at_the_base() {
    if let Err(e) = judge_a_flat_worlds_inertia_checks_as_at_the_base(checked) {
        panic!("{AC4}: {e}");
    }
}

#[test]
fn ac4_a_planted_reader_that_bounds_a_2d_worlds_moments_too_fails_the_same_judge() {
    assert!(
        judge_a_flat_worlds_inertia_checks_as_at_the_base(bounds_a_flat_worlds_moments_too).is_err(),
        "{AC4}: the judge passes a reader that bounds a 2D world's moments"
    );
}
