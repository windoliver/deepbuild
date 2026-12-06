use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::time::Instant;

use deep_canvas_physics::caps::RAPIER3D;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const AC1: &str = "AC1 #4238.92827523";
const AC2: &str = "AC2 #4238.136b2157";
const AC3: &str = "AC3 #4238.9ba9a93d";
const AC4: &str = "AC4 #4238.325f4809";
const AC5: &str = "AC5 #4238.4ef9223c";

const RATES: [f64; 4] = [60.0, 120.0, 240.0, 480.0];
const G: f64 = 9.81;
const FOUR_MINUTES: f64 = 240.0;
const WASM32: &str = "wasm32-unknown-unknown";
const NATIVE: &str = "aarch64-apple-darwin";

const FREE_FALL: &str = "free_fall";
const BOUNCE_MIN: &str = "bounce_min";
const BOUNCE_MAX: &str = "bounce_max";
const CCD_BOUNCE: &str = "ccd/bounce_min";
const BOUNCES: [&str; 5] = ["bounce_max", "bounce_min", "bounce_average", "bounce_geometric", "bounce_multiply"];

fn reply_of(run: &Run, call: Value) -> Value {
    serde_json::from_str(&run.line(&call.to_string())).expect("the runner replies with one JSON line")
}

fn planted_run(ac: &str, planted: &str) -> Run {
    Run::new(Some(planted)).unwrap_or_else(|| panic!("{ac}: the runner plants no program named {planted}"))
}

fn rates_kit_call() -> Value {
    json!({"call": "behavior_kit", "rates": [60, 120, 240, 480]})
}

fn kit_report(run: &Run) -> Value {
    reply_of(run, rates_kit_call())
}

fn reference_report() -> &'static Value {
    static REPORT: OnceLock<Value> = OnceLock::new();
    REPORT.get_or_init(|| kit_report(&Run::new(None).expect("the runner")))
}

fn held_fixtures() -> &'static Vec<Value> {
    static HELD: OnceLock<Vec<Value>> = OnceLock::new();
    HELD.get_or_init(|| {
        let reply = reply_of(&Run::new(None).expect("the runner"), json!({"call": "behavior_fixtures", "rates": [60, 120, 240, 480]}));
        reply["fixtures"].as_array().cloned().unwrap_or_default()
    })
}

fn held_fixture(ac: &str, name: &str) -> Value {
    held_fixtures()
        .iter()
        .find(|f| f["name"] == name)
        .cloned()
        .unwrap_or_else(|| panic!("{ac}: behavior_fixtures holds no fixture {name}"))
}

fn held_names() -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for f in held_fixtures() {
        let name = f["name"].as_str().unwrap_or_default().to_string();
        if !out.contains(&name) {
            out.push(name);
        }
    }
    out
}

fn rows(report: &Value) -> impl Iterator<Item = &Value> {
    report["results"].as_array().into_iter().flatten()
}

fn rate_of(row: &Value) -> Option<f64> {
    row["rate"].as_f64()
}

fn find_row(report: &Value, name: &str, rate: f64) -> Option<Value> {
    rows(report).find(|r| r["fixture"] == name && rate_of(r) == Some(rate)).cloned()
}

fn row_at(ac: &str, report: &Value, name: &str, rate: f64) -> Value {
    find_row(report, name, rate).unwrap_or_else(|| {
        let any = rows(report).find(|r| r["fixture"] == name).map_or_else(|| "no row names it".to_string(), Value::to_string);
        panic!("{ac}: the kit's report has no row for {name} at {rate} Hz; a row of it reads {any}")
    })
}

fn ran(row: &Value) -> bool {
    row["result"] == "pass" || row["result"] == "fail"
}

fn measured(ac: &str, row: &Value) -> f64 {
    row["measured"].as_f64().unwrap_or_else(|| panic!("{ac}: the row lists no measured value: {row}"))
}

fn what(row: &Value) -> String {
    row["what"].as_str().unwrap_or_default().to_string()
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

fn names_fixture(text: &str, name: &str) -> bool {
    let part = |c: Option<char>| c.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '/');
    text.match_indices(name).any(|(at, _)| !part(text[..at].chars().next_back()) && !part(text[at + name.len()..].chars().next()))
}

fn discrete_fall(rate: f64) -> f64 {
    let n = 4.0 * rate;
    let h = 1.0 / n;
    0.5 * G * h * h * n * (n + 1.0)
}

fn world_at(ac: &str, name: &str, rate: f64) -> Value {
    let mut world = held_fixture(ac, name)["world"].clone();
    world["step_rate"] = json!(rate);
    world
}

fn warnings_naming(run: &Run, world: &Value, name: &str) -> Vec<String> {
    let reply = reply_of(run, json!({"call": "check", "world": world}));
    reply["issues"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|i| i["severity"] == "warning" && i["check"] == "document.validate")
        .map(what)
        .filter(|w| names_fixture(w, name))
        .collect()
}

fn warning_failures(ac: &str, run: &Run, report: &Value) -> Vec<String> {
    let failing: Vec<String> = held_names()
        .into_iter()
        .filter(|name| RATES.iter().any(|rate| find_row(report, name, *rate).is_some_and(|r| r["result"] == "fail")))
        .collect();
    let mut failures = Vec::new();
    for name in &failing {
        for rate in RATES {
            let Some(row) = find_row(report, name, rate) else { continue };
            let warned = warnings_naming(run, &world_at(ac, name, rate), name);
            if row["result"] == "fail" && !warned.iter().any(|w| names_number(w, rate, 0.5)) {
                failures.push(format!("the report lists {name} out of tolerance at {rate} Hz, and a world at {rate} Hz using it raises no document.validate warning naming {name} and {rate}: {warned:?}"));
            }
            if row["result"] == "pass" && !warned.is_empty() {
                failures.push(format!("{name} passes at {rate} Hz, and a world at {rate} Hz using it still warns: {warned:?}"));
            }
        }
    }
    failures
}

fn declared_naming(rate: f64, miss_percent: f64) -> Option<&'static str> {
    RAPIER3D
        .declared
        .iter()
        .copied()
        .find(|s| s.contains("Hz") && names_number(s, rate, 1e-9) && names_number(s, miss_percent, 0.15))
}

fn repo() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn tail_of(bytes: &[u8]) -> String {
    let text: Vec<char> = String::from_utf8_lossy(bytes).chars().collect();
    text[text.len().saturating_sub(2000)..].iter().collect()
}

fn release_runner(ac: &str) -> PathBuf {
    let out = Command::new("cargo")
        .args(["build", "--locked", "--release", "-p", "deep-physics-rapier", "--bin", "deep-physics"])
        .current_dir(repo())
        .output()
        .unwrap_or_else(|e| panic!("{ac}: cargo doesn't start: {e}"));
    assert!(out.status.success(), "{ac}: the release deep-physics doesn't build: {}", tail_of(&out.stderr));
    let target = std::env::var_os("CARGO_TARGET_DIR").map_or_else(|| repo().join("target"), |t| repo().join(t));
    target.join("release").join("deep-physics")
}

fn lines_of(ac: &str, what: &str, mut command: Command, calls: &[Value]) -> (Vec<Value>, f64) {
    let started = Instant::now();
    let mut child = command
        .current_dir(repo())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap_or_else(|e| panic!("{ac}: {what} doesn't start: {e}"));
    let input: String = calls.iter().map(|c| format!("{c}\n")).collect();
    child.stdin.take().expect("the script's stdin").write_all(input.as_bytes()).expect("the calls are written");
    let out = child.wait_with_output().expect("the script ends");
    let seconds = started.elapsed().as_secs_f64();
    assert!(out.status.success(), "{ac}: {what} failed: {}", tail_of(&out.stderr));
    let replies = String::from_utf8_lossy(&out.stdout).lines().filter_map(|l| serde_json::from_str(l).ok()).collect();
    (replies, seconds)
}

#[test]
fn ac1_every_fixture_has_a_row_at_60_120_240_and_480_hz_and_each_one_at_120_hz_runs_at_all_four() {
    let report = reference_report();
    let names = held_names();
    assert!(names.contains(&FREE_FALL.to_string()), "{AC1}: behavior_fixtures holds no {FREE_FALL}");
    let mut missing = Vec::new();
    let mut unrun = Vec::new();
    let mut bare = Vec::new();
    for name in &names {
        let at_120 = held_fixture(AC1, name)["world"]["step_rate"].as_f64() == Some(120.0);
        for rate in RATES {
            let Some(row) = find_row(report, name, rate) else {
                missing.push(format!("{name} at {rate} Hz"));
                continue;
            };
            if row["backend"] != "rapier3d" {
                bare.push(format!("{name} at {rate} Hz names backend {}", row["backend"]));
            }
            if ran(&row) {
                let numbers = row["measured"].is_number() && row["answer"].is_number() && row["tolerance"].is_object();
                if !numbers {
                    bare.push(format!("{name} at {rate} Hz lacks measured, answer or tolerance: {row}"));
                }
            } else if !names_fixture(&what(&row), name) {
                bare.push(format!("{name} at {rate} Hz is left out with no row saying why: {row}"));
            }
            if at_120 && !ran(&row) {
                unrun.push(format!("{name} at {rate} Hz reads {}: {}", row["result"], what(&row)));
            }
        }
    }
    assert!(missing.is_empty(), "{AC1}: the kit's report has no row for {} of the fixture-and-rate pairs, the first {:?}", missing.len(), &missing[..missing.len().min(8)]);
    assert!(bare.is_empty(), "{AC1}: rows that don't read as {{rate, fixture, measured, answer, tolerance, pass | fail}}: {:?}", &bare[..bare.len().min(8)]);
    assert!(unrun.is_empty(), "{AC1}: fixtures at the kit's 120 Hz that don't run at every rate: {:?}", &unrun[..unrun.len().min(8)]);
}

#[test]
fn ac1_every_fail_in_the_kits_report_names_its_fixture_and_its_rate() {
    let report = reference_report();
    assert!(find_row(report, FREE_FALL, 60.0).is_some(), "{AC1}: the kit's report has no row for {FREE_FALL} at 60 Hz");
    let unnamed: Vec<String> = rows(report)
        .filter(|r| r["result"] == "fail")
        .filter(|r| {
            let (name, text) = (r["fixture"].as_str().unwrap_or_default(), what(r));
            !(names_fixture(&text, name) && rate_of(r).is_some_and(|rate| names_number(&text, rate, 0.5)))
        })
        .map(Value::to_string)
        .collect();
    assert!(unnamed.is_empty(), "{AC1}: fails that don't name their fixture and rate: {unnamed:?}");
}

#[test]
fn ac2_the_min_rule_bounce_at_60_and_240_hz_and_the_ccd_ball_at_60_hz_pass_within_3_percent_or_are_declared_with_rate_and_miss() {
    let ccd = held_fixture(AC2, CCD_BOUNCE);
    let has_ccd = ccd["world"]["bodies"].as_object().into_iter().flatten().any(|(_, b)| b["ccd"] == true);
    assert!(has_ccd, "{AC2}: {CCD_BOUNCE}'s world holds no body with ccd on");
    assert!(ccd["caps"].as_array().is_some_and(|c| c.contains(&json!("ccd"))), "{AC2}: {CCD_BOUNCE} doesn't name ccd in its caps");
    for name in [BOUNCE_MIN, CCD_BOUNCE] {
        let f = held_fixture(AC2, name);
        assert!((f["answer"].as_f64().unwrap_or(f64::NAN) - 0.25).abs() <= 1e-9, "{AC2}: {name}'s answer is {}, not e²h = 0.25 m", f["answer"]);
    }
    let report = reference_report();
    for (name, rate) in [(BOUNCE_MIN, 60.0), (BOUNCE_MIN, 240.0), (CCD_BOUNCE, 60.0)] {
        let row = row_at(AC2, report, name, rate);
        assert!(ran(&row), "{AC2}: {name} at {rate} Hz doesn't run: {row}");
        let answer = row["answer"].as_f64().unwrap_or(f64::NAN);
        assert!((answer - 0.25).abs() <= 1e-9, "{AC2}: {name}'s answer at {rate} Hz is {answer}, not 0.25 m");
        let m = measured(AC2, &row);
        if (m - 0.25).abs() <= 0.03 * 0.25 {
            continue;
        }
        let miss = (0.25 - m).abs() / 0.25 * 100.0;
        let near: Vec<&str> = RAPIER3D.declared.iter().copied().filter(|s| names_number(s, rate, 1e-9)).collect();
        assert!(
            declared_naming(rate, miss).is_some(),
            "{AC2}: {name} at {rate} Hz reads {m}, {miss:.2}% from 0.25 m, outside 3%, and no sentence of caps()'s declared list names {rate} Hz and that miss; those naming {rate}: {near:?}"
        );
    }
}

#[test]
fn ac2_a_kit_running_every_rates_world_at_120_hz_reads_four_equal_values_per_fixture_and_fails_naming_the_fixture() {
    let report = kit_report(&planted_run(AC2, "kit_runs_every_rate_at_120"));
    let mut unequal = Vec::new();
    for name in held_names() {
        let four: Vec<Value> = RATES.iter().filter_map(|rate| find_row(&report, &name, *rate)).filter(ran).collect();
        if four.len() < 4 {
            continue;
        }
        let read: Vec<Value> = four.iter().map(|r| r["measured"].clone()).collect();
        if read.iter().any(|v| v != &read[0]) {
            unequal.push(format!("{name}: {read:?}"));
        }
    }
    assert!(unequal.is_empty(), "{AC2}: under kit_runs_every_rate_at_120 these fixtures read differently by rate: {:?}", &unequal[..unequal.len().min(8)]);
    let planted = measured(AC2, &row_at(AC2, &report, BOUNCE_MIN, 60.0));
    let reference = measured(AC2, &row_at(AC2, reference_report(), BOUNCE_MIN, 60.0));
    assert!((planted - reference).abs() > 1e-6, "{AC2}: {BOUNCE_MIN} at 60 Hz reads {reference} on the reference too, so the reference doesn't run it at 60 Hz either");
    assert_eq!(report["verdict"], "fail", "{AC2}: the kit under kit_runs_every_rate_at_120 doesn't fail");
    for rate in [60.0, 240.0, 480.0] {
        let row = row_at(AC2, &report, FREE_FALL, rate);
        let text = what(&row);
        assert_eq!(row["result"], "fail", "{AC2}: {FREE_FALL} at {rate} Hz under kit_runs_every_rate_at_120 doesn't fail: {row}");
        assert!(names_fixture(&text, FREE_FALL) && names_number(&text, rate, 0.5), "{AC2}: the fail doesn't name {FREE_FALL} and {rate} Hz: {text}");
    }
}

#[test]
fn ac3_the_free_falls_answer_at_each_rate_is_half_g_h2_n_n_plus_1_and_the_kits_reading_is_within_2e_5_m_of_it() {
    let report = reference_report();
    let mut answers = Vec::new();
    for rate in RATES {
        let expected = discrete_fall(rate);
        let row = row_at(AC3, report, FREE_FALL, rate);
        let answer = row["answer"].as_f64().unwrap_or(f64::NAN);
        let m = measured(AC3, &row);
        assert!((answer - expected).abs() <= 1e-9, "{AC3}: {FREE_FALL}'s answer at {rate} Hz is {answer}, not ½ g h² N (N + 1) = {expected}");
        assert!((m - expected).abs() <= 2e-5, "{AC3}: {FREE_FALL} at {rate} Hz reads {m}, {} m from {expected}, more than 2e-5 m", (m - expected).abs());
        assert_eq!(row["result"], "pass", "{AC3}: {FREE_FALL} at {rate} Hz doesn't pass: {row}");
        answers.push(answer);
    }
    assert!((answers[0] - 4.92544).abs() <= 1e-5 && (answers[3] - 4.90755).abs() <= 1e-5, "{AC3}: the answers at 60 and 480 Hz are {} and {}", answers[0], answers[3]);
}

#[test]
fn ac3_a_kit_keeping_120_hzs_free_fall_answer_at_60_hz_misses_by_10_mm_and_fails_naming_it() {
    let report = kit_report(&planted_run(AC3, "kit_keeps_120_free_fall_answer"));
    let row = row_at(AC3, &report, FREE_FALL, 60.0);
    let (answer, m, text) = (row["answer"].as_f64().unwrap_or(f64::NAN), measured(AC3, &row), what(&row));
    assert!((answer - discrete_fall(120.0)).abs() <= 1e-9, "{AC3}: the planted kit's answer at 60 Hz is {answer}, not 120 Hz's {}", discrete_fall(120.0));
    assert!((m - discrete_fall(60.0)).abs() <= 2e-5, "{AC3}: the planted kit's reading at 60 Hz is {m}, not the fall at 60 Hz, {}", discrete_fall(60.0));
    let miss = (m - answer).abs();
    assert!((0.0097..=0.0107).contains(&miss), "{AC3}: the planted kit misses by {miss} m, not about 10 mm");
    assert_eq!(row["result"], "fail", "{AC3}: {FREE_FALL} at 60 Hz under kit_keeps_120_free_fall_answer doesn't fail: {row}");
    assert!(names_fixture(&text, FREE_FALL), "{AC3}: the fail doesn't name {FREE_FALL}: {text}");
    assert!(names_number(&text, answer, 5e-4) && names_number(&text, 60.0, 0.5), "{AC3}: the fail doesn't name the answer {answer} and 60 Hz: {text}");
}

#[test]
fn ac4_each_fixture_and_rate_the_reference_report_lists_out_of_tolerance_warns_on_a_world_at_that_rate_and_no_other() {
    let report = reference_report();
    assert!(find_row(report, FREE_FALL, 60.0).is_some(), "{AC4}: the kit's report has no row for {FREE_FALL} at 60 Hz");
    let run = Run::new(None).expect("the runner");
    let failures = warning_failures(AC4, &run, report);
    assert!(failures.is_empty(), "{AC4}: {failures:?}");
}

#[test]
fn ac4_a_backend_halving_every_bounce_at_60_hz_has_its_row_out_of_tolerance_and_the_warning_naming_fixture_and_rate() {
    let run = planted_run(AC4, "bounce_halved_at_60");
    let report = kit_report(&run);
    for name in BOUNCES {
        let row = row_at(AC4, &report, name, 60.0);
        let (m, answer, text) = (measured(AC4, &row), row["answer"].as_f64().unwrap_or(f64::NAN), what(&row));
        assert_eq!(row["result"], "fail", "{AC4}: {name} at 60 Hz under bounce_halved_at_60 doesn't fail: {row}");
        assert!(m <= 0.55 * answer, "{AC4}: {name} at 60 Hz under bounce_halved_at_60 reads {m}, not half or less of {answer}");
        assert!(names_fixture(&text, name) && names_number(&text, 60.0, 0.5), "{AC4}: the fail doesn't name {name} and 60 Hz: {text}");
    }
    assert_eq!(row_at(AC4, &report, BOUNCE_MAX, 120.0)["result"], "pass", "{AC4}: {BOUNCE_MAX} at 120 Hz under bounce_halved_at_60 doesn't pass");
    let warned = warnings_naming(&run, &world_at(AC4, BOUNCE_MAX, 60.0), BOUNCE_MAX);
    assert!(warned.iter().any(|w| names_number(w, 60.0, 0.5)), "{AC4}: a world at 60 Hz using {BOUNCE_MAX} raises no warning naming it and 60 Hz: {warned:?}");
    let quiet = warnings_naming(&run, &world_at(AC4, BOUNCE_MAX, 120.0), BOUNCE_MAX);
    assert!(quiet.is_empty(), "{AC4}: a world at 120 Hz, where {BOUNCE_MAX} passes, warns: {quiet:?}");
    let failures = warning_failures(AC4, &run, &report);
    assert!(failures.is_empty(), "{AC4}: {failures:?}");
}

#[test]
fn ac4_a_validate_that_warns_at_no_rate_fails_on_the_halving_backends_row() {
    let run = planted_run(AC4, "validate_warns_at_no_rate");
    let report = kit_report(&run);
    assert_eq!(row_at(AC4, &report, BOUNCE_MAX, 60.0)["result"], "fail", "{AC4}: validate_warns_at_no_rate doesn't run on the halving backend: {BOUNCE_MAX} at 60 Hz doesn't fail");
    let failures = warning_failures(AC4, &run, &report);
    let caught = failures.iter().any(|f| names_fixture(f, BOUNCE_MAX) && names_number(f, 60.0, 0.5));
    assert!(caught, "{AC4}: the warning check passes a validate that warns at no rate: {failures:?}");
}

fn wasm32(ac: &str, calls: &[Value]) -> (Vec<Value>, f64) {
    let mut node = Command::new("node");
    node.arg("scripts/physics-wasm32.mjs");
    lines_of(ac, "node scripts/physics-wasm32.mjs", node, calls)
}

fn assert_four_rate_run_under_4_minutes(ac: &str, leg: &str, target: &str, replies: &[Value], seconds: f64) {
    let report = replies.first().cloned().unwrap_or(Value::Null);
    assert_eq!(report["target"], target, "{ac}: the kit's report on {leg} names target {}, not {target}", report["target"]);
    for rate in RATES {
        assert!(ran(&row_at(ac, &report, FREE_FALL, rate)), "{ac}: {FREE_FALL} doesn't run at {rate} Hz on {leg}");
    }
    println!("{ac}: the kit's run at four rates on {leg} took {seconds:.1} s");
    assert!(seconds < FOUR_MINUTES, "{ac}: the kit's run at four rates on {leg} took {seconds:.1} s, not under 240 s");
}

#[test]
#[cfg_attr(not(all(target_os = "macos", target_arch = "aarch64")), ignore = "timed on the reference Mac, macOS arm64")]
fn ac5_the_kits_run_at_four_rates_in_the_release_runner_on_macos_arm64_takes_under_4_minutes() {
    let runner = release_runner(AC5);
    let (replies, seconds) = lines_of(AC5, "the release deep-physics", Command::new(runner), &[rates_kit_call()]);
    assert_four_rate_run_under_4_minutes(AC5, "macOS arm64 (release)", NATIVE, &replies, seconds);
}

#[test]
#[cfg_attr(not(all(target_os = "macos", target_arch = "aarch64")), ignore = "timed on the reference Mac, in its wasm32 build")]
fn ac5_the_kits_run_at_four_rates_in_the_wasm32_build_takes_under_4_minutes() {
    let (built, _) = wasm32(AC5, &[json!({"call": "backend"})]);
    assert!(built.first().is_some_and(|r| r["ok"] == true), "{AC5}: the wasm32 build doesn't answer: {built:?}");
    let (replies, seconds) = wasm32(AC5, &[rates_kit_call()]);
    assert_four_rate_run_under_4_minutes(AC5, "wasm32", WASM32, &replies, seconds);
}
