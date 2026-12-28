use std::sync::OnceLock;

use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const AC1: &str = "AC1 #1786.d1d38c35";
const AC2: &str = "AC2 #1786.4348deb9";
const AC3: &str = "AC3 #1786.73c67827";
const AC4: &str = "AC4 #1786.0f00d019";
const AC5: &str = "AC5 #1786.1557c64f";

const ROPE: &str = "rope_sag";
const DRAG: &str = "linear_drag";
const SPRING: &str = "spring_to_point";
const BUOYANCY: &str = "buoyancy";
const BALLOON: &str = "balloon_volume";
const VOLUME: &str = "soft_volume";
const TEAR: &str = "tear";

fn reply_of(run: &Run, call: Value) -> Value {
    serde_json::from_str(&run.line(&call.to_string())).expect("the runner replies with one JSON line")
}

fn kit_report_of_planted(ac: &str, planted: &str) -> Value {
    let run = Run::new(Some(planted)).unwrap_or_else(|| panic!("{ac}: the runner plants no program named {planted}"));
    reply_of(&run, json!({"call": "behavior_kit"}))
}

fn reference_kit_report() -> &'static Value {
    static REPORT: OnceLock<Value> = OnceLock::new();
    REPORT.get_or_init(|| reply_of(&Run::new(None).expect("the runner"), json!({"call": "behavior_kit"})))
}

fn held_fixture(ac: &str, name: &str) -> Value {
    let run = Run::new(None).expect("the runner");
    let reply = reply_of(&run, json!({"call": "behavior_fixtures"}));
    reply["fixtures"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|f| f["name"] == name)
        .cloned()
        .unwrap_or_else(|| panic!("{ac}: behavior_fixtures holds no fixture {name}: {reply}"))
}

fn row_of(ac: &str, report: &Value, name: &str) -> Value {
    report["results"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|r| r["fixture"] == name)
        .cloned()
        .unwrap_or_else(|| panic!("{ac}: the kit's report has no row for {name}: {report}"))
}

fn numbers_in(text: &str) -> Vec<f64> {
    let mut out = Vec::new();
    let mut token = String::new();
    for ch in text.chars().chain([' ']) {
        let continues = ch.is_ascii_digit()
            || (ch == '.' && !token.is_empty() && !token.contains('.'))
            || (ch == '-' && token.is_empty());
        if continues {
            token.push(ch);
            continue;
        }
        if let Ok(x) = token.trim_end_matches('.').parse::<f64>() {
            out.push(x);
        }
        token.clear();
    }
    out
}

fn names_number(text: &str, x: f64, room: f64) -> bool {
    numbers_in(text).iter().any(|n| (n - x).abs() <= room)
}

fn names_number_between(text: &str, low: f64, high: f64) -> bool {
    numbers_in(text).iter().any(|n| *n >= low && *n <= high)
}

fn measured(ac: &str, row: &Value) -> f64 {
    row["measured"].as_f64().unwrap_or_else(|| panic!("{ac}: the row lists no measured value: {row}"))
}

fn what(row: &Value) -> String {
    row["what"].as_str().unwrap_or_default().to_string()
}

fn assert_held_answer(ac: &str, name: &str, answer: f64, tolerance: Value) {
    let f = held_fixture(ac, name);
    let held = f["answer"].as_f64().unwrap_or(f64::NAN);
    assert!((held - answer).abs() <= 1e-9, "{ac}: the interface holds {name}'s answer as {}, not {answer}", f["answer"]);
    assert_eq!(f["tolerance"], tolerance, "{ac}: the interface holds {name}'s tolerance as {}", f["tolerance"]);
    assert!(f["world"].is_object(), "{ac}: the interface holds no world for {name}");
}

fn assert_passes_between(ac: &str, name: &str, low: f64, high: f64) -> Value {
    let row = row_of(ac, reference_kit_report(), name);
    assert_eq!(row["backend"], "rapier3d", "{ac}: {name}'s row names backend {}", row["backend"]);
    let m = measured(ac, &row);
    assert!(row["result"] == "pass" && m >= low && m <= high, "{ac}: {name} on rapier3d reads {m}, outside {low} to {high}, or doesn't pass: {row}");
    row
}

fn assert_fails_naming(ac: &str, planted: &str, name: &str, answer: f64) -> Value {
    let row = row_of(ac, &kit_report_of_planted(ac, planted), name);
    let text = what(&row);
    assert_eq!(row["result"], "fail", "{ac}: {name} under planted {planted} doesn't fail: {row}");
    assert!(text.contains(name), "{ac}: {name}'s fail under {planted} doesn't name the fixture: {text}");
    assert!(names_number(&text, answer, 5e-4), "{ac}: {name}'s fail under {planted} doesn't name the answer {answer}: {text}");
    row
}

#[test]
fn ac1_the_rope_rests_0_531_m_below_its_pins_within_5_percent_and_the_report_lists_the_sag() {
    assert_held_answer(AC1, ROPE, 0.531, json!({"relative": 0.05}));
    assert_passes_between(AC1, ROPE, 0.504, 0.557);
}

#[test]
fn ac1_a_backend_that_never_steps_soft_bodies_holds_the_authored_v_at_0_600_m_and_fails_naming_backend_fixture_answer_tolerance_and_read() {
    let row = assert_fails_naming(AC1, "soft_never_steps", ROPE, 0.531);
    let (m, text) = (measured(AC1, &row), what(&row));
    assert!((m - 0.600).abs() <= 0.005, "{AC1}: the rope under soft_never_steps reads {m}, not the authored 0.600 m: {row}");
    assert!(text.contains(row["backend"].as_str().unwrap_or("no backend")), "{AC1}: the fail doesn't name the backend {}: {text}", row["backend"]);
    assert!(text.contains("5%"), "{AC1}: the fail doesn't name the 5% tolerance: {text}");
    assert!(names_number_between(&text, 0.595, 0.605), "{AC1}: the fail doesn't name the 0.600 m it read: {text}");
}

#[test]
fn ac2_a_body_falling_under_linear_drag_2_reads_4_905_m_per_s_within_1_percent_at_5_s() {
    assert_held_answer(AC2, DRAG, 4.905, json!({"relative": 0.01}));
    assert_passes_between(AC2, DRAG, 4.905 * 0.99, 4.905 * 1.01);
}

#[test]
fn ac2_a_backend_applying_the_steps_drag_in_each_of_4_substeps_settles_at_1_226_m_per_s_and_fails_naming_it() {
    let row = assert_fails_naming(AC2, "drag_per_substep", DRAG, 4.905);
    let m = measured(AC2, &row);
    assert!((m - 1.226).abs() <= 0.025, "{AC2}: the drag fixture under drag_per_substep reads {m}, not g ÷ 8 = 1.226 m/s: {row}");
    assert!(names_number_between(&what(&row), 1.20, 1.25), "{AC2}: the fail doesn't name the 1.226 m/s it read: {}", what(&row));
}

#[test]
fn ac3_the_4_kg_spring_passes_its_point_every_0_5_s_and_the_buoyant_sphere_rests_within_0_01_m_of_the_plane() {
    assert_held_answer(AC3, BUOYANCY, 0.0, json!({"m": 0.01}));
    assert_passes_between(AC3, SPRING, 0.09, 0.11);
    assert_passes_between(AC3, BUOYANCY, -0.01, 0.01);
}

#[test]
fn ac3_a_backend_leaving_the_mass_out_of_the_springs_stiffness_reads_a_1_0_s_period_and_fails_naming_it() {
    let row = row_of(AC3, &kit_report_of_planted(AC3, "spring_without_mass"), SPRING);
    let text = what(&row);
    assert_eq!(row["result"], "fail", "{AC3}: the spring under spring_without_mass doesn't fail: {row}");
    assert!(text.contains(SPRING), "{AC3}: the fail doesn't name the fixture: {text}");
    assert!(names_number(&text, 0.5, 5e-3), "{AC3}: the fail doesn't name the period's answer 0.5 s: {text}");
    assert!(names_number_between(&text, 0.99, 1.01), "{AC3}: the fail doesn't name the 1.0 s period it read: {text}");
}

#[test]
fn ac3_a_backend_counting_the_whole_sphere_under_water_rests_it_over_0_4_m_above_the_plane_and_fails_naming_it() {
    let row = assert_fails_naming(AC3, "buoyancy_whole_sphere", BUOYANCY, 0.0);
    let m = measured(AC3, &row);
    assert!(m > 0.4, "{AC3}: the sphere under buoyancy_whole_sphere rests {m} m above the plane, not more than 0.4 m: {row}");
    assert!(names_number_between(&what(&row), 0.4, f64::MAX), "{AC3}: the fail doesn't name the height it read: {}", what(&row));
}

#[test]
fn ac4_the_balloon_and_the_soft_volume_hold_1_2_times_their_rest_volume_within_2_percent_and_the_strip_tears_within_one_step() {
    assert_held_answer(AC4, BALLOON, 1.2, json!({"relative": 0.02}));
    assert_held_answer(AC4, VOLUME, 1.2, json!({"relative": 0.02}));
    assert_eq!(held_fixture(AC4, TEAR)["tolerance"], json!({"steps": 1.0}), "{AC4}: the interface holds the tear's tolerance otherwise");
    assert_passes_between(AC4, BALLOON, 1.176, 1.224);
    assert_passes_between(AC4, VOLUME, 1.176, 1.224);
    let row = row_of(AC4, reference_kit_report(), TEAR);
    let (m, answer) = (measured(AC4, &row), row["answer"].as_f64().unwrap_or(f64::NAN));
    assert!(row["result"] == "pass" && (m - answer).abs() <= 1.0, "{AC4}: the strip's tear comes at step {m}, the kit's edge past 1.25× at step {answer}: {row}");
}

#[test]
fn ac4_a_backend_dropping_the_inflate_ratio_holds_the_balloon_at_1_0_times_and_fails_naming_the_body() {
    let row = assert_fails_naming(AC4, "balloon_drops_inflate", BALLOON, 1.2);
    let m = measured(AC4, &row);
    assert!((m - 1.0).abs() <= 0.02, "{AC4}: the balloon under balloon_drops_inflate holds {m} × its rest volume, not 1.0 ×: {row}");
    let world = held_fixture(AC4, BALLOON)["world"].clone();
    let bodies: Vec<String> = world["soft"].as_object().into_iter().flatten().map(|(id, _)| id.clone()).collect();
    assert!(!bodies.is_empty() && bodies.iter().all(|id| what(&row).contains(id.as_str())), "{AC4}: the fail doesn't name the balloon's body {bodies:?}: {}", what(&row));
}

#[test]
fn ac4_a_backend_tearing_at_twice_the_declared_strain_writes_its_tear_late_and_fails_naming_both_steps() {
    let row = row_of(AC4, &kit_report_of_planted(AC4, "tear_at_twice_strain"), TEAR);
    let text = what(&row);
    assert_eq!(row["result"], "fail", "{AC4}: the tear under tear_at_twice_strain doesn't fail: {row}");
    assert!(text.contains(TEAR), "{AC4}: the fail doesn't name the fixture: {text}");
    let (m, answer) = (measured(AC4, &row), row["answer"].as_f64().unwrap_or(f64::NAN));
    assert!(m - answer > 1.0, "{AC4}: the late tear at step {m} isn't more than one step after the kit's edge past 1.25× at step {answer}: {row}");
    assert!(names_number(&text, m, 0.5) && names_number(&text, answer, 0.5), "{AC4}: the fail doesn't name both steps {m} and {answer}: {text}");
}

#[test]
fn ac5_the_undamped_springs_swing_stays_between_0_09_m_and_0_11_m_at_every_pass_for_5_s() {
    assert_held_answer(AC5, SPRING, 0.1, json!({"m": 0.01}));
    assert_passes_between(AC5, SPRING, 0.09, 0.11);
}

#[test]
fn ac5_a_backend_holding_one_steps_spring_force_across_4_substeps_swings_past_0_3_m_and_fails_naming_it() {
    let row = assert_fails_naming(AC5, "spring_held_over_substeps", SPRING, 0.1);
    let m = measured(AC5, &row);
    assert!(m > 0.3, "{AC5}: the spring under spring_held_over_substeps swings {m} m, not past 0.3 m: {row}");
    assert!(names_number_between(&what(&row), 0.3, f64::MAX), "{AC5}: the fail doesn't name the swing it read: {}", what(&row));
}
