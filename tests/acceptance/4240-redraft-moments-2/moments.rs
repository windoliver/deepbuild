use serde_json::{json, Value};

use crate::caps::asked;
use crate::check::check;
use crate::doc::Refusal;
use crate::roles::TABLE;

const AC1: &str = "#4240.e3edb12f";
const AC2: &str = "#4240.88223d79";
const AC4: &str = "#4240.52abc841";

type Checker = fn(&Value) -> Vec<Refusal>;

fn refusals_of(doc: &Value) -> Vec<Refusal> {
    check(doc, asked(doc), &TABLE).err().unwrap_or_default()
}

fn world_3d_with_inertia(inertia: Value) -> Value {
    json!({
        "kind": "physics.world@1",
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
        "shapes": {"cube": {"kind": "box", "half": [1, 1, 1]}},
        "bodies": {"top": {"kind": "dynamic", "shapes": [{"shape": "cube"}], "mass": 1, "inertia": inertia}}
    })
}

fn world_2d_with_inertia(inertia: Value) -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 2,
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
        "shapes": {"disc": {"kind": "circle", "radius": 1}},
        "bodies": {"puck": {"kind": "dynamic", "shapes": [{"shape": "disc"}], "mass": 1,
            "pose": {"pos": [1, 2], "rot": 0}, "inertia": inertia}}
    })
}

fn three_moments(doc: &Value) -> Option<[f64; 3]> {
    let a = doc["bodies"].as_object()?.values().next()?["inertia"].as_array()?;
    match a.iter().map(Value::as_f64).collect::<Option<Vec<_>>>()?[..] {
        [x, y, z] => Some([x, y, z]),
        _ => None,
    }
}

fn each_order(i: [f64; 3]) -> [[f64; 3]; 3] {
    [i, [i[1], i[2], i[0]], [i[2], i[0], i[1]]]
}

fn shown(r: &[Refusal]) -> Vec<(&str, &str, &str)> {
    r.iter()
        .map(|r| (r.code, r.path.as_str(), r.what.as_str()))
        .collect()
}

fn judge_refusal_of_1_1_5_and_clean_triples(checker: Checker) -> Result<(), String> {
    let r = checker(&world_3d_with_inertia(json!([1, 1, 5])));
    let named = r.iter().any(|r| {
        r.code == "out_of_range"
            && r.path == "bodies/top/inertia"
            && r.what.contains("[1, 1, 5]")
            && r.what.contains("[1, 1, 2]")
    });
    if !named {
        return Err(format!("{AC1}: [1, 1, 5] is not refused with out_of_range naming bodies/top/inertia, [1, 1, 5] and the fix [1, 1, 2]; refusals: {:?}", shown(&r)));
    }
    for clean in [json!([1, 2, 3]), json!([2, 3, 4])] {
        let r = checker(&world_3d_with_inertia(clean.clone()));
        if !r.is_empty() {
            return Err(format!("{AC1}: {clean} is refused: {:?}", shown(&r)));
        }
    }
    Ok(())
}

fn judge_bound_at_one_part_in_a_million_in_each_order(checker: Checker) -> Result<(), String> {
    for i in each_order([1.0, 1.0, 2.000001]) {
        let r = checker(&world_3d_with_inertia(json!(i)));
        if !r.is_empty() {
            return Err(format!("{AC2}: {i:?} is refused: {:?}", shown(&r)));
        }
    }
    for i in each_order([1.0, 1.0, 2.00001]) {
        let r = checker(&world_3d_with_inertia(json!(i)));
        let refused = r
            .iter()
            .any(|r| r.code == "out_of_range" && r.path == "bodies/top/inertia");
        if !refused {
            return Err(format!(
                "{AC2}: {i:?} is not refused with out_of_range at bodies/top/inertia: {:?}",
                shown(&r)
            ));
        }
    }
    Ok(())
}

fn judge_2d_inertia_checks_as_a_single_moment_of_1(checker: Checker) -> Result<(), String> {
    let reference = checker(&world_2d_with_inertia(json!(1)));
    let unsupported = shown(&reference)
        .iter()
        .map(|(c, p, _)| (*c, *p))
        .collect::<Vec<_>>();
    if unsupported != [("physics.unsupported", "bodies/puck/inertia")] {
        return Err(format!(
            "{AC4}: a 2D body's inertia 1 is not refused only as physics.unsupported at bodies/puck/inertia: {:?}",
            shown(&reference)
        ));
    }
    for inertia in [
        json!(5),
        json!(0.001),
        json!(1e6),
        json!([5]),
        json!([1, 2, 3]),
        json!([1, 1, 5]),
        json!([1, 1, 2.00001]),
        json!([5, 1, 1]),
    ] {
        let r = checker(&world_2d_with_inertia(inertia.clone()));
        if shown(&r) != shown(&reference) {
            return Err(format!(
                "{AC4}: a 2D body's inertia {inertia} checks as {:?}, not as {:?}",
                shown(&r),
                shown(&reference)
            ));
        }
    }
    Ok(())
}

fn refusal_at(doc: &Value, what: String) -> Refusal {
    let (id, b) = doc["bodies"].as_object().unwrap().iter().next().unwrap();
    Refusal {
        code: "out_of_range",
        path: format!("bodies/{id}/inertia"),
        actual: b["inertia"].clone(),
        what,
    }
}

fn planted_reader_holding_each_moment_only_above_0(doc: &Value) -> Vec<Refusal> {
    let mut held = doc.clone();
    if let Some(i) = three_moments(doc).filter(|i| i.iter().all(|m| *m > 0.0)) {
        let most = i.iter().cloned().fold(0.0, f64::max);
        for b in held["bodies"].as_object_mut().unwrap().values_mut() {
            b["inertia"] = json!([most, most, most]);
        }
    }
    refusals_of(&held)
}

fn planted_reader_bounding_only_the_last_moment(doc: &Value) -> Vec<Refusal> {
    let mut out = planted_reader_holding_each_moment_only_above_0(doc);
    if let Some([x, y, z]) = three_moments(doc) {
        if z - (x + y) > z * 1e-6 {
            out.push(refusal_at(
                doc,
                format!("[{x}, {y}, {z}]: the nearest: [{x}, {y}, {}]", x + y),
            ));
        }
    }
    out
}

fn planted_reader_bounding_with_no_tolerance(doc: &Value) -> Vec<Refusal> {
    let mut out = planted_reader_holding_each_moment_only_above_0(doc);
    if let Some(i) = three_moments(doc) {
        let k = (0..3).max_by(|&a, &b| i[a].total_cmp(&i[b])).unwrap();
        let others = i[(k + 1) % 3] + i[(k + 2) % 3];
        if i[k] > others {
            let mut fix = i;
            fix[k] = others;
            out.push(refusal_at(doc, format!("{i:?}: the nearest: {fix:?}")));
        }
    }
    out
}

fn planted_reader_bounding_a_2d_bodys_three_numbers(doc: &Value) -> Vec<Refusal> {
    let mut out = refusals_of(doc);
    if let Some(i) = three_moments(doc) {
        let k = (0..3).max_by(|&a, &b| i[a].total_cmp(&i[b])).unwrap();
        if i[k] - (i[(k + 1) % 3] + i[(k + 2) % 3]) > i[k] * 1e-6 {
            out.push(refusal_at(doc, format!("{i:?} is no body's moments")));
        }
    }
    out
}

#[test]
fn ac1_inertia_1_1_5_is_refused_with_its_fix_and_1_2_3_and_2_3_4_check_clean() {
    judge_refusal_of_1_1_5_and_clean_triples(refusals_of).unwrap();
}

#[test]
fn ac1_planted_reader_holding_each_moment_only_above_0_fails_the_judge() {
    let verdict =
        judge_refusal_of_1_1_5_and_clean_triples(planted_reader_holding_each_moment_only_above_0);
    assert!(
        verdict.is_err(),
        "{AC1}: the planted reader holding each moment only above 0 passes"
    );
}

#[test]
fn ac2_1_1_2_000001_checks_clean_and_1_1_2_00001_is_refused_in_each_order() {
    judge_bound_at_one_part_in_a_million_in_each_order(refusals_of).unwrap();
}

#[test]
fn ac2_planted_readers_bounding_only_the_last_moment_or_with_no_tolerance_fail_the_judge() {
    for (name, planted) in [
        (
            "bounding only the last moment",
            planted_reader_bounding_only_the_last_moment as Checker,
        ),
        (
            "bounding with no tolerance",
            planted_reader_bounding_with_no_tolerance,
        ),
    ] {
        assert!(
            judge_bound_at_one_part_in_a_million_in_each_order(planted).is_err(),
            "{AC2}: the planted reader {name} passes"
        );
    }
}

#[test]
fn ac4_a_2d_bodys_inertia_above_0_checks_as_at_the_merge_base() {
    judge_2d_inertia_checks_as_a_single_moment_of_1(refusals_of).unwrap();
}

#[test]
fn ac4_planted_reader_bounding_a_2d_bodys_three_numbers_fails_the_judge() {
    assert!(
        judge_2d_inertia_checks_as_a_single_moment_of_1(
            planted_reader_bounding_a_2d_bodys_three_numbers
        )
        .is_err(),
        "{AC4}: the planted reader bounding a 2D body's three numbers passes"
    );
}
