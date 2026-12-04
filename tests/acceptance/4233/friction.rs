use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use deep_canvas_physics::backend::Backend;
use deep_canvas_physics::kit::{self, Fixture, Measure, Planted, Tolerance};
use deep_physics_rapier::runner::Run;
use deep_physics_rapier::{Rapier, Twin};
use serde_json::{json, Value};

const AC1: &str = "AC1 #4233.7f2c3166";
const AC2: &str = "AC2 #4233.cca36ded";
const AC3: &str = "AC3 #4233.a02808c0";
const AC4: &str = "AC4 #4233.d642e84b";
const AC5: &str = "AC5 #4233.c3693a0b";
const AC6: &str = "AC6 #4233.d21e18a0";


const G: f64 = 9.81;
const HZ: f64 = 120.0;
const HALF: f64 = 0.25;
const KINETIC: f64 = 0.4;
const STATIC: f64 = 0.6;
const NUDGE: f64 = 0.5;
const LAUNCH_STEP: u64 = 120;
const STEP_AFTER_LAUNCH: u64 = LAUNCH_STEP + 1;
const LAUNCH_STEPS: u64 = 360;
const DIED_OUT_WITHIN: f64 = 0.65;
const SIDE: f64 = 0.01;
const CUBES: [&str; 5] = ["cube1", "cube2", "cube3", "cube4", "cube5"];
const PLANTED_SLIP_FROM_END_STATE: &str = "slip_read_from_end_state";
const WASM32: &str = "wasm32-unknown-unknown";

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn two_coefficient_material() -> Value {
    json!({"friction": KINETIC, "friction_static": STATIC, "restitution": 0, "density": 8})
}

fn down_the_slope(deg: f64, speed: f64) -> [f64; 3] {
    let th = deg.to_radians();
    [speed * th.cos(), -speed * th.sin(), 0.0]
}

fn box_on_slope(deg: f64) -> Value {
    let th = deg.to_radians();
    let n = [th.sin(), th.cos()];
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": HZ, "substeps": 4,
           "gravity": [0, -G, 0], "mode": "dynamic",
           "capacity": {"bodies": 32, "shapes": 32, "joints": 4, "contacts": 128, "particles": 0},
           "checkpoint": {"every": 60},
           "combine": {"friction": "geometric", "restitution": "max"},
           "contact_materials": {"m": two_coefficient_material()},
           "shapes": {"block": {"kind": "box", "half": [HALF, HALF, HALF]}, "ramp": {"kind": "box", "half": [10, 0.1, 2]}},
           "bodies": {"ramp": {"kind": "static", "shapes": [{"shape": "ramp", "contact_material": "m"}],
                               "pose": {"pos": [-0.1 * n[0], -0.1 * n[1], 0], "rot": [0, 0, -deg]}},
                      "block": {"kind": "dynamic", "shapes": [{"shape": "block", "contact_material": "m"}], "sleep": false,
                                "pose": {"pos": [HALF * n[0], HALF * n[1], 0], "rot": [0, 0, -deg]}}},
           "inputs": {"nudge": {"kind": "launch", "targets": ["block"]}}})
}

fn nudge_track() -> Value {
    json!([{"step": LAUNCH_STEP, "kind": "launch", "target": "block", "data": {"linear": down_the_slope(30.0, NUDGE)}}])
}

fn travel_fixture(name: &str, world: Value, steps: u64, answer: f64, tolerance: Tolerance) -> Fixture {
    Fixture {
        name: name.into(),
        world,
        steps,
        track: json!([]),
        moves: Vec::new(),
        ramps: Vec::new(),
        lifts: Vec::new(),
        measure: Measure::Travel { body: "block", step: steps as usize },
        answer,
        tolerance,
        never_past: false,
        past: false,
        caps: Vec::new(),
    }
}

fn box_at_rest_for_5_s() -> Fixture {
    travel_fixture("static_box_at_rest_30", box_on_slope(30.0), 600, 0.0, Tolerance::M(0.001))
}

fn box_nudged_at_1_s() -> Fixture {
    let th = 30f64.to_radians();
    let t = 2.0;
    let answer = NUDGE * t + 0.5 * G * (th.sin() - KINETIC * th.cos()) * t * t;
    let mut f = travel_fixture("static_box_nudged_30", box_on_slope(30.0), LAUNCH_STEPS, answer, Tolerance::Relative(0.01));
    f.track = nudge_track();
    f
}

fn box_set_at_rest_on(deg: f64) -> Fixture {
    let th = deg.to_radians();
    let t = 3.0;
    let slides = th.tan() > STATIC;
    let answer = if slides { 0.5 * G * (th.sin() - KINETIC * th.cos()) * t * t } else { 0.0 };
    let tolerance = if slides { Tolerance::Relative(0.02) } else { Tolerance::M(0.001) };
    travel_fixture(&format!("static_box_set_at_rest_{deg}"), box_on_slope(deg), 360, answer, tolerance)
}

fn kit_rows(twin: Twin, fixtures: &[Fixture]) -> Vec<Value> {
    let new = || -> Box<dyn Backend> {
        let mut r = Rapier::default();
        r.twin = twin;
        Box::new(r)
    };
    kit::run(&new, fixtures, Planted::None).results
}

fn row_failures(rows: &[Value]) -> Vec<String> {
    rows.iter()
        .filter(|r| r["result"] != "pass")
        .map(|r| format!("{} read {} ({}): {}", r["fixture"], r["measured"], r["result"], r["what"]))
        .collect()
}

fn failed_naming_fixture_and_reading(row: &Value, name: &str) -> bool {
    let what = row["what"].as_str().unwrap_or_default();
    let shown = row["measured"].as_f64().map(|m| format!("{m}")).unwrap_or_default();
    row["result"] == "fail" && what.contains(name) && !shown.is_empty() && what.contains(&shown)
}

fn runner(planted: Option<&str>) -> Run {
    Run::new(planted).unwrap_or_else(|| panic!("the runner plants {planted:?}"))
}

fn asked(run: &Run, call: Value) -> Value {
    run.answer(&call).unwrap_or_else(|| panic!("the runner takes the call {}", call["call"]))
}

fn issues_of(reply: &Value) -> Vec<Value> {
    reply["issues"].as_array().cloned().unwrap_or_default()
}

fn issue_text(issue: &Value) -> String {
    [&issue["what"], &issue["fix"], &issue["path"], &issue["code"]]
        .iter()
        .filter_map(|v| v.as_str())
        .collect::<Vec<_>>()
        .join(" ")
}

fn refusals(reply: &Value) -> Vec<Value> {
    issues_of(reply).into_iter().filter(|i| i["severity"] != "warning").collect()
}

fn scratch_store(name: &str) -> String {
    let dir = std::env::temp_dir().join(format!("acceptance-4233-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("a scratch store");
    dir.to_string_lossy().into_owned()
}

fn hashes(reply: &Value) -> Vec<String> {
    reply["step_hashes"]
        .as_array()
        .map(|a| a.iter().map(|h| h.as_str().unwrap_or_default().to_string()).collect())
        .unwrap_or_default()
}

fn seek_failures(run: &Run, store: &str) -> Vec<String> {
    let (world, track, steps) = (box_on_slope(30.0), nudge_track(), 240u64);
    let straight = asked(run, json!({"call": "bake", "world": world, "track": track, "steps": steps, "store": store}));
    assert_eq!(straight["ok"], true, "the launched box is baked: {straight}");
    let played = hashes(&straight);
    let play = steps - STEP_AFTER_LAUNCH;
    let sought = asked(run, json!({"call": "seek", "world": world, "track": track, "steps": steps, "store": store,
                                     "to": STEP_AFTER_LAUNCH, "play": play}));
    if sought["ok"] != true {
        return vec![format!("the seek to step {STEP_AFTER_LAUNCH} didn't run: {sought}")];
    }
    let from = sought["from"].as_u64().unwrap_or(u64::MAX);
    let got = hashes(&sought);
    let mut out = Vec::new();
    if from > STEP_AFTER_LAUNCH {
        out.push(format!("the seek restored step {from}, past step {STEP_AFTER_LAUNCH}"));
    }
    if got.len() as u64 != steps - from + 1 {
        out.push(format!("the seek holds {} step hashes from step {from}, not one for each step to {steps}", got.len()));
    }
    let first = got.iter().enumerate().find(|(i, h)| played.get(from as usize + i) != Some(*h));
    if let Some((i, h)) = first {
        let k = from as usize + i;
        out.push(format!("step {k}: the step hash is {h} after the seek and {} played", played.get(k).cloned().unwrap_or_default()));
    }
    out
}

fn determinism(run: &Run) -> Value {
    let at = (STEP_AFTER_LAUNCH as f64 + 0.5) / HZ;
    asked(run, json!({"call": "determinism", "world": box_on_slope(30.0), "track": nudge_track(),
                      "steps": 240, "at_times": [at]}))
}

fn small_stack_world() -> Value {
    let stack = kit::all().into_iter().find(|f| f.name == "small_stack").expect("the kit holds #2308's small_stack");
    stack.world
}

fn small_stack_beside_a_two_coefficient_pad() -> Fixture {
    let mut stack = kit::all().into_iter().find(|f| f.name == "small_stack").expect("the kit holds #2308's small_stack");
    stack.name = "small_stack_beside_friction_static".into();
    let w = &mut stack.world;
    w["contact_materials"]["grip"] = json!({"friction": KINETIC, "friction_static": STATIC, "restitution": 0, "density": 1000});
    w["shapes"]["pad"] = json!({"kind": "box", "half": [0.05, 0.05, 0.05]});
    w["bodies"]["pad"] = json!({"kind": "static", "shapes": [{"shape": "pad", "contact_material": "grip"}], "pose": {"pos": [1, 0.05, 1]}});
    stack
}

fn small_stack_whose_cubes_set_friction_static() -> Value {
    let mut w = small_stack_world();
    let cubes = w["bodies"]["cube1"]["shapes"][0]["contact_material"].as_str().unwrap_or("m").to_string();
    w["contact_materials"]["cubes"] = w["contact_materials"][&cubes].clone();
    w["contact_materials"]["cubes"]["friction_static"] = json!(STATIC);
    for id in CUBES {
        w["bodies"][id]["shapes"][0]["contact_material"] = json!("cubes");
    }
    w
}

fn small_body_issues_naming_friction_static(reply: &Value) -> Vec<Value> {
    issues_of(reply)
        .into_iter()
        .filter(|i| i["code"] == "physics.small_body" && issue_text(i).contains("friction_static"))
        .collect()
}

fn sets_friction_static(world: &Value) -> bool {
    world["contact_materials"]
        .as_object()
        .is_some_and(|m| m.values().any(|v| v.get("friction_static").is_some()))
}

fn kit_fixtures_setting_friction_static() -> Vec<Fixture> {
    kit::all().into_iter().filter(|f| sets_friction_static(&f.world)).collect()
}

#[test]
fn ac1_a_box_on_a_30_degree_slope_holds_at_rest_for_5_s_and_slides_4_013_m_in_2_s_after_a_nudge() {
    let rows = kit_rows(Twin::None, &[box_at_rest_for_5_s(), box_nudged_at_1_s()]);
    for r in &rows {
        println!("{AC1}: {} read {} m against {}", r["fixture"], r["measured"], r["answer"]);
    }
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC1}: the box at rest moves under 1 mm in 5 s and the nudged box goes 4.013 m within 1% in 2 s");
}

#[test]
fn ac1_the_planted_wrapper_holding_a_sliding_pair_by_the_static_value_lets_the_nudge_die_out_and_fails() {
    let nudged = box_nudged_at_1_s();
    let rows = kit_rows(Twin::SlidingHeldByStatic, std::slice::from_ref(&nudged));
    let row = &rows[0];
    println!("{AC1}: under the planted wrapper {} read {} m: {}", row["fixture"], row["measured"], row["what"]);
    assert!(failed_naming_fixture_and_reading(row, &nudged.name), "{AC1}: the planted wrapper fails, naming the fixture and its reading: {row}");
    let measured = row["measured"].as_f64().unwrap_or(f64::INFINITY);
    assert!(measured <= DIED_OUT_WITHIN, "{AC1}: under the planted wrapper the nudge dies out within {DIED_OUT_WITHIN} m, not {measured} m");
}

#[test]
fn ac1_the_planted_wrapper_holding_a_resting_pair_by_the_kinetic_value_slides_from_rest_and_fails() {
    let rest = box_at_rest_for_5_s();
    let rows = kit_rows(Twin::RestingHeldByKinetic, std::slice::from_ref(&rest));
    let row = &rows[0];
    println!("{AC1}: under the planted wrapper {} read {} m: {}", row["fixture"], row["measured"], row["what"]);
    assert!(failed_naming_fixture_and_reading(row, &rest.name), "{AC1}: the planted wrapper fails, naming the fixture and its reading: {row}");
}

#[test]
fn ac2_the_box_set_at_rest_holds_on_30_degrees_and_slides_9_234_m_in_3_s_on_33_degrees() {
    let rows = kit_rows(Twin::None, &[box_set_at_rest_on(30.0), box_set_at_rest_on(33.0)]);
    for r in &rows {
        println!("{AC2}: {} read {} m against {}", r["fixture"], r["measured"], r["answer"]);
    }
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC2}: under 1 mm in 3 s on 30°, 9.234 m within 2% in 3 s on 33°");
}

#[test]
fn ac2_each_planted_wrapper_fails_one_of_the_two_slopes() {
    let (thirty, thirty_three) = (box_set_at_rest_on(30.0), box_set_at_rest_on(33.0));
    let kinetic = kit_rows(Twin::RestingHeldByKinetic, std::slice::from_ref(&thirty));
    assert!(failed_naming_fixture_and_reading(&kinetic[0], &thirty.name), "{AC2}: holding a resting pair by the kinetic value slides on 30° and fails: {}", kinetic[0]);
    let stat = kit_rows(Twin::SlidingHeldByStatic, std::slice::from_ref(&thirty_three));
    assert!(failed_naming_fixture_and_reading(&stat[0], &thirty_three.name), "{AC2}: holding a sliding pair by the static value falls short on 33° and fails: {}", stat[0]);
}

#[test]
fn ac3_a_friction_static_below_friction_is_refused_at_check_naming_the_field_and_both_values() {
    let run = runner(None);
    let mut below = box_on_slope(30.0);
    below["contact_materials"]["m"] = json!({"friction": 0.5, "friction_static": 0.4, "restitution": 0, "density": 8});
    let reply = asked(&run, json!({"call": "check", "world": below}));
    let refused = refusals(&reply);
    println!("{AC3}: friction 0.5 with friction_static 0.4 checks to {}", Value::Array(refused.clone()));
    let named = refused.iter().any(|i| {
        let text = issue_text(i);
        text.contains("friction_static") && text.contains("0.4") && text.contains("0.5")
    });
    assert!(named, "{AC3}: a refusal names friction_static, 0.4 and 0.5: {reply}");
    for (friction, fs) in [(0.4, 0.6), (0.5, 0.5)] {
        let mut fine = box_on_slope(30.0);
        fine["contact_materials"]["m"] = json!({"friction": friction, "friction_static": fs, "restitution": 0, "density": 8});
        let reply = asked(&run, json!({"call": "check", "world": fine}));
        assert_eq!(refusals(&reply), Vec::<Value>::new(), "{AC3}: friction {friction} with friction_static {fs} checks without a refusal");
    }
}

#[test]
fn ac4_a_seek_to_the_step_after_the_launch_equals_playing_and_physics_determinism_passes_with_a_probe_there() {
    let run = runner(None);
    let failures = seek_failures(&run, &scratch_store("seek"));
    assert_eq!(failures, Vec::<String>::new(), "{AC4}: the seek to step {STEP_AFTER_LAUNCH} equals playing to it by step hash");
    let d = determinism(&run);
    println!("{AC4}: physics.determinism at step {STEP_AFTER_LAUNCH}: {d}");
    assert_eq!(d["verdict"], "PASS", "{AC4}: physics.determinism with a continuation probe at step {STEP_AFTER_LAUNCH}: {d}");
}

#[test]
fn ac4_the_planted_wrapper_reading_the_slip_from_the_steps_end_state_diverges_after_the_seek_naming_the_step() {
    let run = runner(Some(PLANTED_SLIP_FROM_END_STATE));
    let failures = seek_failures(&run, &scratch_store("planted-seek"));
    println!("{AC4}: under {PLANTED_SLIP_FROM_END_STATE}: {failures:?}");
    assert!(failures.iter().any(|f| f.starts_with("step ")), "{AC4}: the planted wrapper diverges after the seek, naming the step: {failures:?}");
    let d = determinism(&run);
    let named = d["failures"].as_array().is_some_and(|f| f.iter().any(|x| x["step"].as_u64().is_some()));
    assert!(d["verdict"] == "FAIL" && named, "{AC4}: physics.determinism fails the planted wrapper, naming the step: {d}");
}

#[test]
fn ac5_five_1_cm_cubes_without_friction_static_stand_in_a_world_where_another_material_sets_it() {
    let stack = small_stack_beside_a_two_coefficient_pad();
    assert!(sets_friction_static(&stack.world), "{AC5}: the world's pad material sets friction_static");
    let rows = kit_rows(Twin::None, std::slice::from_ref(&stack));
    println!("{AC5}: {} sank {} m against 2% of a side", rows[0]["fixture"], rows[0]["measured"]);
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC5}: the top cube's centre ends within 2% of a side of 4.5 sides up");
}

#[test]
fn ac5_the_cubes_setting_friction_static_raise_physics_small_body_as_a_warning_naming_each_cube_and_the_field() {
    let run = runner(None);
    let with = asked(&run, json!({"call": "check", "world": small_stack_whose_cubes_set_friction_static()}));
    let issues = small_body_issues_naming_friction_static(&with);
    println!("{AC5}: {}", Value::Array(issues.clone()));
    for id in CUBES {
        let named = issues.iter().any(|i| {
            i["severity"] == "warning" && (i["ids"].as_array().is_some_and(|ids| ids.iter().any(|x| x == id)) || i["body"] == id)
        });
        assert!(named, "{AC5}: a physics.small_body warning names {id} and friction_static: {with}");
    }
    let without = asked(&run, json!({"call": "check", "world": small_stack_beside_a_two_coefficient_pad().world}));
    assert_eq!(small_body_issues_naming_friction_static(&without), Vec::<Value>::new(), "{AC5}: cubes whose material sets no friction_static raise no such warning");
}

#[test]
fn ac6_the_kit_holds_the_friction_static_fixtures_once_and_rapier_passes_them_natively_on_macos_arm64() {
    let names: Vec<String> = kit::all().into_iter().map(|f| f.name).collect();
    let mut unique = names.clone();
    unique.sort();
    unique.dedup();
    assert_eq!(unique.len(), names.len(), "{AC6}: every fixture of the kit's data is held once");
    let held = kit_fixtures_setting_friction_static();
    println!("{AC6}: the kit's fixtures setting friction_static: {:?}", held.iter().map(|f| &f.name).collect::<Vec<_>>());
    assert!(held.len() >= 4, "{AC6}: the kit holds the box at rest, the nudged box and the two slopes, each setting friction_static");
    assert!(
        cfg!(all(target_os = "macos", target_arch = "aarch64")),
        "INCONCLUSIVE: {AC6}'s native leg runs on macOS arm64, and this machine is another"
    );
    let rows = kit_rows(Twin::None, &held);
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC6}: Rapier 0.36.1 passes every friction_static fixture on macOS arm64");
}

#[test]
fn ac6_rapier_built_for_wasm32_passes_the_kits_friction_static_fixtures() {
    let held: Vec<String> = kit_fixtures_setting_friction_static().into_iter().map(|f| f.name).collect();
    assert!(held.len() >= 4, "{AC6}: the kit holds the friction_static fixtures");
    let mut child = Command::new("node")
        .arg("scripts/physics-wasm32.mjs")
        .current_dir(repo_root())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
        .expect("node runs scripts/physics-wasm32.mjs");
    child.stdin.take().expect("its stdin").write_all(b"{\"call\":\"behavior_kit\"}\n").expect("the call is written");
    let out = child.wait_with_output().expect("the wasm32 runner answers");
    assert!(out.status.success(), "{AC6}: the wasm32 build answers");
    let reply: Value = serde_json::from_slice(out.stdout.split(|b| *b == b'\n').next().unwrap_or_default()).expect("one reply line");
    assert_eq!(reply["target"], WASM32, "{AC6}: the kit's report names the wasm32 target");
    let rows: Vec<Value> = reply["results"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|r| held.iter().any(|n| r["fixture"] == n.as_str()))
        .collect();
    assert_eq!(rows.len(), held.len(), "{AC6}: the wasm32 report holds a row for each friction_static fixture");
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC6}: Rapier 0.36.1 built for wasm32 passes every friction_static fixture");
}
