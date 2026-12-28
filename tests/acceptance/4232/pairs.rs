use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use deep_canvas_physics::backend::Backend;
use deep_canvas_physics::kit::{self, Fixture, Measure, Planted, Tolerance};
use deep_physics_rapier::runner::Run;
use deep_physics_rapier::{Rapier, Twin};
use serde_json::{json, Value};

const AC1: &str = "AC1 #4232.b4d98d35";
const AC2: &str = "AC2 #4232.c88106f7";
const AC3: &str = "AC3 #4232.70c385d2";
const AC4: &str = "AC4 #4232.28999746";
const AC5: &str = "AC5 #4232.7e427a89";
const AC6: &str = "AC6 #4232.66ce22af";
const AC8: &str = "AC8 #4232.a13f35f3";

const G: f64 = 9.81;
const HZ: f64 = 120.0;
const SPEED: f64 = 5.0;
const SLIDE_STEPS: u64 = 1440;
const SEEK_STEP: u64 = 120;
const BOUNCE_STEPS: u64 = 240;
const RADIUS: f64 = 0.1;
const SIDE: f64 = 0.01;
const BOXES: [(&str, &str, f64); 3] = [("box_a", "a", 0.3), ("box_b", "b", 0.05), ("box_c", "c", 0.5)];
const CUBES: [&str; 5] = ["cube1", "cube2", "cube3", "cube4", "cube5"];
const PLANTED_LINT: &str = "lint_reads_body_sizes_only";
const WASM32: &str = "wasm32-unknown-unknown";

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn stopping_distance(mu: f64) -> f64 {
    SPEED * SPEED / (2.0 * mu * G)
}

fn material(friction: f64, restitution: f64, density: f64) -> Value {
    json!({"friction": friction, "restitution": restitution, "density": density})
}

fn kit_world(parts: Value) -> Value {
    let mut w = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": HZ, "substeps": 4,
                       "gravity": [0, -G, 0], "mode": "dynamic",
                       "capacity": {"bodies": 32, "shapes": 32, "joints": 4, "contacts": 128, "particles": 0},
                       "checkpoint": {"every": 60},
                       "combine": {"friction": "geometric", "restitution": "max"}});
    for (k, v) in parts.as_object().into_iter().flatten() {
        w[k] = v.clone();
    }
    w
}

fn floor_of(material: &str) -> Value {
    json!({"kind": "static", "shapes": [{"shape": "floor", "contact_material": material}], "pose": {"pos": [0, -0.1, 0]}})
}

fn three_boxes_without_rows() -> Value {
    let mut bodies = json!({"floor": floor_of("f")});
    for (i, &(id, m, _)) in BOXES.iter().enumerate() {
        let z = 3.0 * (i as f64 - 1.0);
        bodies[id] = json!({"kind": "dynamic", "shapes": [{"shape": "box", "contact_material": m}], "sleep": false,
                             "pose": {"pos": [-15.0, 0.5, z]},
                             "velocity": {"linear": [SPEED, 0, 0]}});
    }
    kit_world(json!({"contact_materials": {"a": material(0.5, 0.0, 1.0), "b": material(0.5, 0.0, 1.0),
                                           "c": material(0.5, 0.0, 1.0), "f": material(0.5, 0.0, 1.0)},
                     "shapes": {"box": {"kind": "box", "half": [0.5, 0.5, 0.5]}, "floor": {"kind": "box", "half": [30, 0.1, 10]}},
                     "bodies": bodies}))
}

fn three_boxes() -> Value {
    let mut w = three_boxes_without_rows();
    w["contact_pairs"] = json!([{"between": ["a", "f"], "friction": 0.3}, {"between": ["b", "f"], "friction": 0.05}]);
    w
}

fn three_boxes_with_rows_swapped() -> Value {
    let mut w = three_boxes_without_rows();
    w["contact_pairs"] = json!([{"between": ["f", "a"], "friction": 0.3}, {"between": ["f", "b"], "friction": 0.05}]);
    w
}

fn travel_fixture(name: &str, world: Value, body: &'static str, steps: u64, answer: f64, tolerance: Tolerance) -> Fixture {
    Fixture {
        name: name.into(),
        world,
        steps,
        track: json!([]),
        moves: Vec::new(),
        ramps: Vec::new(),
        lifts: Vec::new(),
        measure: Measure::Travel { body, step: steps as usize },
        answer,
        tolerance,
        never_past: false,
        past: false,
        caps: Vec::new(),
    }
}

fn slide_fixtures() -> Vec<Fixture> {
    BOXES
        .iter()
        .map(|&(body, m, mu)| {
            travel_fixture(&format!("contact_pair_slide_{m}_f"), three_boxes(), body, SLIDE_STEPS, stopping_distance(mu), Tolerance::Relative(0.01))
        })
        .collect()
}

fn ball_on_floor(row: Value) -> Value {
    kit_world(json!({"contact_materials": {"a": material(0.5, 0.0, 1000.0), "f": material(0.5, 0.0, 1000.0)},
                     "contact_pairs": [row],
                     "shapes": {"ball": {"kind": "sphere", "radius": RADIUS}, "floor": {"kind": "box", "half": [10, 0.1, 10]}},
                     "bodies": {"floor": floor_of("f"),
                                "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "a"}], "sleep": false,
                                         "pose": {"pos": [0.0, 1.0 + RADIUS, 0.0]}}}}))
}

fn bounce_fixture(name: &str, row: Value, answer: f64, tolerance: Tolerance) -> Fixture {
    let mut f = travel_fixture(name, ball_on_floor(row), "ball", BOUNCE_STEPS, answer, tolerance);
    f.measure = Measure::Apex { body: "ball", base: RADIUS };
    f
}

fn bounce_with_restitution_row() -> Fixture {
    bounce_fixture("contact_pair_bounce_a_f", json!({"between": ["a", "f"], "restitution": 0.5}), 0.25, Tolerance::Relative(0.03))
}

fn bounce_with_friction_only_row() -> Fixture {
    bounce_fixture("contact_pair_no_bounce_a_f", json!({"between": ["a", "f"], "friction": 0.3}), 0.0, Tolerance::M(0.001))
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

fn failed_naming_fixture_and_both_values(row: &Value, f: &Fixture) -> bool {
    let what = row["what"].as_str().unwrap_or_default();
    let shown = row["measured"].as_f64().map(|m| format!("{m}")).unwrap_or_default();
    row["result"] == "fail" && what.contains(&f.name) && !shown.is_empty() && what.contains(&shown) && what.contains(&format!("{}", f.answer))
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

fn names_row(issue: &Value, row: usize) -> bool {
    let text = issue_text(issue);
    text.contains(&format!("contact_pairs/{row}")) || text.contains(&format!("contact_pairs[{row}]"))
}

fn hashes(reply: &Value) -> Vec<String> {
    reply["step_hashes"]
        .as_array()
        .map(|a| a.iter().map(|h| h.as_str().unwrap_or_default().to_string()).collect())
        .unwrap_or_default()
}

fn baked_hashes(run: &Run, world: &Value, steps: u64) -> Vec<String> {
    let reply = asked(run, json!({"call": "bake", "world": world, "steps": steps, "read": []}));
    assert_eq!(reply["ok"], true, "the world is baked: {reply}");
    let h = hashes(&reply);
    assert_eq!(h.len() as u64, steps + 1, "the bake holds a step hash for the built state and each step");
    h
}

fn first_differing_step(a: &[String], b: &[String]) -> Option<usize> {
    (0..a.len().max(b.len())).find(|&k| a.get(k) != b.get(k))
}

fn scratch_store(name: &str) -> String {
    let dir = std::env::temp_dir().join(format!("acceptance-4232-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("a scratch store");
    dir.to_string_lossy().into_owned()
}

fn small_stack() -> Fixture {
    kit::all().into_iter().find(|f| f.name == "small_stack").expect("the kit holds #2308's small_stack")
}

fn cubes_material(w: &Value) -> String {
    w["bodies"]["cube1"]["shapes"][0]["contact_material"].as_str().unwrap_or("m").to_string()
}

fn small_stack_beside_rows_naming_others() -> Fixture {
    let mut stack = small_stack();
    stack.name = "small_stack_beside_contact_pairs".into();
    let w = &mut stack.world;
    w["contact_materials"]["rubber"] = material(0.9, 0.0, 1000.0);
    w["contact_materials"]["ice"] = material(0.05, 0.0, 1000.0);
    w["shapes"]["pad"] = json!({"kind": "box", "half": [0.05, 0.005, 0.05]});
    w["bodies"]["pad"] = json!({"kind": "static", "shapes": [{"shape": "pad", "contact_material": "rubber"}], "pose": {"pos": [1, 0.005, 0]}});
    w["contact_pairs"] = json!([{"between": ["rubber", "ice"], "friction": 0.02}, {"between": ["rubber", "rubber"], "restitution": 0.8}]);
    stack
}

fn without_rows(world: &Value) -> Value {
    let mut w = world.clone();
    if let Some(o) = w.as_object_mut() {
        o.remove("contact_pairs");
    }
    w
}

fn three_boxes_with_rows_naming_no_touching_pair() -> Value {
    let mut w = three_boxes_without_rows();
    w["contact_pairs"] = json!([{"between": ["a", "b"], "friction": 0.9, "restitution": 0.7}, {"between": ["c", "c"], "friction": 0.01}]);
    w
}

fn small_stack_whose_cubes_are_in_a_row() -> Value {
    let mut w = small_stack().world;
    let m = cubes_material(&w);
    w["contact_materials"]["cubes"] = w["contact_materials"][&m].clone();
    for id in CUBES {
        w["bodies"][id]["shapes"][0]["contact_material"] = json!("cubes");
    }
    w["contact_pairs"] = json!([{"between": ["cubes", m], "friction": 0.5}]);
    w
}

fn small_body_issues_naming_contact_pairs(reply: &Value) -> Vec<Value> {
    issues_of(reply)
        .into_iter()
        .filter(|i| i["code"] == "physics.small_body" && issue_text(i).contains("contact_pairs"))
        .collect()
}

fn cubes_left_unnamed(reply: &Value) -> Vec<&'static str> {
    let issues = small_body_issues_naming_contact_pairs(reply);
    CUBES
        .into_iter()
        .filter(|id| {
            !issues.iter().any(|i| {
                i["severity"] == "warning" && (i["ids"].as_array().is_some_and(|ids| ids.iter().any(|x| x == *id)) || i["body"] == *id)
            })
        })
        .collect()
}

fn names_rows(world: &Value) -> bool {
    world["contact_pairs"].as_array().is_some_and(|rows| !rows.is_empty())
}

fn holds_row(world: &Value, x: &str, y: &str, friction: f64) -> bool {
    world["contact_pairs"].as_array().is_some_and(|rows| {
        rows.iter().any(|r| {
            let ids: Vec<&str> = r["between"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
            (ids == [x, y] || ids == [y, x]) && r["friction"].as_f64() == Some(friction)
        })
    })
}

fn kit_fixtures_with_rows() -> Vec<Fixture> {
    kit::all().into_iter().filter(|f| names_rows(&f.world)).collect()
}

fn kit_holds_the_three_boxes(held: &[Fixture]) -> bool {
    held.iter().any(|f| holds_row(&f.world, "a", "f", 0.3) && holds_row(&f.world, "b", "f", 0.05))
}

#[test]
fn ac1_three_boxes_stop_at_4_247_m_25_48_m_and_2_548_m_within_1_percent_under_their_rows() {
    let rows = kit_rows(Twin::None, &slide_fixtures());
    for r in &rows {
        println!("{AC1}: {} read {} m against {}", r["fixture"], r["measured"], r["answer"]);
    }
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC1}: the boxes on a, b and c stop at 4.247 m, 25.48 m and 2.548 m, each within 1%");
}

#[test]
fn ac1_swapping_the_two_ids_of_each_row_gives_the_same_step_hashes() {
    let run = runner(None);
    let written = baked_hashes(&run, &three_boxes(), SLIDE_STEPS);
    let swapped = baked_hashes(&run, &three_boxes_with_rows_swapped(), SLIDE_STEPS);
    assert_eq!(first_differing_step(&written, &swapped), None, "{AC1}: the rows written [f, a] and [f, b] step to the same hashes as [a, f] and [b, f]");
}

#[test]
fn ac1_the_planted_wrapper_reading_no_rows_stops_all_three_at_2_548_m_and_fails_naming_the_fixture_the_pair_and_both_values() {
    let fixtures = slide_fixtures();
    let rows = kit_rows(Twin::PairRowsIgnored, &fixtures);
    for (f, r) in fixtures.iter().zip(&rows) {
        println!("{AC1}: under the planted wrapper {} read {} m: {}", r["fixture"], r["measured"], r["what"]);
        let measured = r["measured"].as_f64().unwrap_or(f64::NAN);
        assert!((measured - stopping_distance(0.5)).abs() <= 0.01 * stopping_distance(0.5), "{AC1}: the planted wrapper stops {} at 2.548 m, not {measured} m", f.name);
    }
    for (f, r) in fixtures.iter().zip(&rows).take(2) {
        assert!(failed_naming_fixture_and_both_values(r, f), "{AC1}: the planted wrapper fails {}, naming the fixture, its pair and the reading against the answer: {r}", f.name);
    }
}

#[test]
fn ac2_a_restitution_row_bounces_the_ball_to_0_25_m_and_a_friction_only_row_leaves_it_under_1_mm() {
    let rows = kit_rows(Twin::None, &[bounce_with_restitution_row(), bounce_with_friction_only_row()]);
    for r in &rows {
        println!("{AC2}: {} read {} m against {}", r["fixture"], r["measured"], r["answer"]);
    }
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC2}: the ball tops its first bounce at 0.25 m within 3% under the restitution row and under 1 mm under the friction-only row");
}

#[test]
fn ac2_the_planted_wrapper_reading_no_rows_leaves_the_ball_unbounced_and_fails() {
    let bounce = bounce_with_restitution_row();
    let rows = kit_rows(Twin::PairRowsIgnored, std::slice::from_ref(&bounce));
    println!("{AC2}: under the planted wrapper {} read {} m", rows[0]["fixture"], rows[0]["measured"]);
    assert!(failed_naming_fixture_and_both_values(&rows[0], &bounce), "{AC2}: the planted wrapper fails the bounce: {}", rows[0]);
}

#[test]
fn ac3_the_check_refuses_a_second_row_for_a_pair_an_undeclared_material_a_negative_friction_and_a_soft_bodys_material_each_naming_the_row() {
    let run = runner(None);
    let fine = asked(&run, json!({"call": "check", "world": three_boxes()}));
    assert_eq!(refusals(&fine), Vec::<Value>::new(), "{AC3}: the three boxes' rows check without a refusal");
    let rope = json!({"shape": "rope", "positions": [[-0.5, 2, 0], [0, 2, 0], [0.5, 2, 0]], "pins": ["0"],
                      "stretch": {"hz": 120, "damping_ratio": 1}, "contact_material": "jelly"});
    let cases: [(&str, Value, Option<Value>); 4] = [
        ("two rows for [a, f], one written [f, a]",
         json!([{"between": ["a", "f"], "friction": 0.3}, {"between": ["f", "a"], "friction": 0.2}]), None),
        ("a row naming a material the world doesn't declare",
         json!([{"between": ["a", "f"], "friction": 0.3}, {"between": ["glass", "f"], "friction": 0.2}]), None),
        ("a friction of -0.1",
         json!([{"between": ["a", "f"], "friction": 0.3}, {"between": ["b", "f"], "friction": -0.1}]), None),
        ("a row naming the material of a soft@1 body",
         json!([{"between": ["a", "f"], "friction": 0.3}, {"between": ["jelly", "f"], "friction": 0.2}]), Some(rope)),
    ];
    for (what, pairs, soft) in cases {
        let mut w = three_boxes();
        w["contact_pairs"] = pairs;
        if let Some(rope) = soft {
            w["contact_materials"]["jelly"] = material(0.5, 0.0, 1000.0);
            w["soft"] = json!({"rope": rope});
            w["capacity"]["particles"] = json!(3);
        }
        let reply = asked(&run, json!({"call": "check", "world": w}));
        let refused = refusals(&reply);
        println!("{AC3}: {what}: {}", Value::Array(refused.clone()));
        assert!(refused.iter().any(|i| names_row(i, 1)), "{AC3}: {what} is refused, naming the row contact_pairs/1: {reply}");
    }
}

#[test]
fn ac4_a_world_whose_rows_name_none_of_its_touching_pairs_steps_to_the_same_hashes_as_with_no_rows() {
    let run = runner(None);
    let boxes = three_boxes_with_rows_naming_no_touching_pair();
    let stack = small_stack_beside_rows_naming_others();
    for (what, world, steps) in [("the three boxes", boxes, 600), ("the five 1 cm cubes beside a pad", stack.world, stack.steps)] {
        let with = baked_hashes(&run, &world, steps);
        let without = baked_hashes(&run, &without_rows(&world), steps);
        assert_eq!(first_differing_step(&with, &without), None, "{AC4}: {what} with rows naming none of their touching pairs step to the hashes of the same world with no rows");
    }
}

#[test]
fn ac4_five_1_cm_cubes_of_a_material_no_row_names_stand_in_a_world_whose_rows_name_others() {
    let stack = small_stack_beside_rows_naming_others();
    assert!(names_rows(&stack.world), "{AC4}: the world holds rows");
    let rows = kit_rows(Twin::None, std::slice::from_ref(&stack));
    println!("{AC4}: {} sank {} m against 2% of a side", rows[0]["fixture"], rows[0]["measured"]);
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC4}: the top cube's centre ends within 2% of a side of 4.5 sides up");
}

#[test]
fn ac4_the_planted_wrapper_putting_every_pair_of_a_world_with_rows_under_its_hook_topples_the_stack_and_fails_naming_the_top_body() {
    let stack = small_stack_beside_rows_naming_others();
    let rows = kit_rows(Twin::EveryPairHooked, std::slice::from_ref(&stack));
    let row = &rows[0];
    println!("{AC4}: under the planted wrapper {} sank {} m: {}", row["fixture"], row["measured"], row["what"]);
    let sank = row["measured"].as_f64().unwrap_or(0.0);
    assert!(row["result"] == "fail" && row["what"].as_str().unwrap_or_default().contains("cube5"), "{AC4}: the planted wrapper fails, naming cube5: {row}");
    assert!(sank > 0.5 * SIDE, "{AC4}: under the planted wrapper the top cube ends more than half a side low, not {sank} m");
}

#[test]
fn ac5_the_cubes_with_their_own_material_in_a_row_raise_physics_small_body_as_a_warning_naming_each_cube_and_the_row() {
    let run = runner(None);
    let with = asked(&run, json!({"call": "check", "world": small_stack_whose_cubes_are_in_a_row()}));
    println!("{AC5}: {}", Value::Array(small_body_issues_naming_contact_pairs(&with)));
    assert_eq!(cubes_left_unnamed(&with), Vec::<&str>::new(), "{AC5}: a physics.small_body warning names each cube and contact_pairs: {with}");
    let others = asked(&run, json!({"call": "check", "world": small_stack_beside_rows_naming_others().world}));
    assert_eq!(small_body_issues_naming_contact_pairs(&others), Vec::<Value>::new(), "{AC5}: cubes whose material no row names raise no such warning");
}

#[test]
fn ac5_the_planted_lint_reading_only_body_sizes_passes_the_cubes_in_a_row_with_no_warning_and_fails() {
    let run = runner(Some(PLANTED_LINT));
    let reply = asked(&run, json!({"call": "check", "world": small_stack_whose_cubes_are_in_a_row()}));
    let unnamed = cubes_left_unnamed(&reply);
    println!("{AC5}: under {PLANTED_LINT} the cubes left unnamed: {unnamed:?}");
    assert_eq!(unnamed, CUBES.to_vec(), "{AC5}: the planted lint raises no warning naming a cube and its row, so the judge fails it: {reply}");
}

#[test]
fn ac6_a_seek_to_1_s_equals_playing_and_a_checkpoint_restored_into_a_world_from_the_same_document_stops_the_boxes_where_a_straight_run_does() {
    let run = runner(None);
    let (world, store) = (three_boxes(), scratch_store("seek"));
    let read: Vec<&str> = BOXES.iter().map(|(id, _, _)| *id).collect();
    let straight = asked(&run, json!({"call": "bake", "world": world, "steps": SLIDE_STEPS, "store": store, "read": read, "checkpoints": true}));
    assert_eq!(straight["ok"], true, "{AC6}: the three boxes are baked: {straight}");
    let played = hashes(&straight);
    let sought = asked(&run, json!({"call": "seek", "world": world, "steps": SLIDE_STEPS, "store": store,
                                     "to": SEEK_STEP, "play": SLIDE_STEPS - SEEK_STEP}));
    assert_eq!(sought["ok"], true, "{AC6}: the seek to step {SEEK_STEP} runs: {sought}");
    let from = sought["from"].as_u64().unwrap_or(u64::MAX);
    assert!(from <= SEEK_STEP, "{AC6}: the seek restores step {from}, at or before step {SEEK_STEP}");
    let got = hashes(&sought);
    let expected: Vec<String> = played.iter().skip(from as usize).cloned().collect();
    assert_eq!(first_differing_step(&got, &expected), None, "{AC6}: every step hash from step {from} after the seek equals playing to it");
    let cps = straight["checkpoints"].as_array().cloned().unwrap_or_default();
    let cp = cps
        .iter()
        .filter(|c| c["step"].as_u64().is_some_and(|s| s > 0 && s < SLIDE_STEPS))
        .min_by_key(|c| c["step"].as_u64().unwrap_or(u64::MAX).abs_diff(SEEK_STEP))
        .cloned()
        .unwrap_or_else(|| panic!("{AC6}: the bake keeps a checkpoint inside its run: {}", Value::Array(cps.clone())));
    let at = cp["step"].as_u64().unwrap_or_default();
    let restored = asked(&run, json!({"call": "restore", "world": three_boxes(), "checkpoint": cp, "steps": SLIDE_STEPS - at, "read": read}));
    assert_eq!(restored["ok"], true, "{AC6}: the checkpoint at step {at} restores into a world built from the same document: {restored}");
    let on: Vec<String> = played.iter().skip(at as usize).cloned().collect();
    assert_eq!(first_differing_step(&hashes(&restored), &on), None, "{AC6}: every step hash after the restore at step {at} equals the straight run's");
    for id in &read {
        let (a, b) = (straight["bodies"][id].as_array().and_then(|s| s.last()), restored["bodies"][id].as_array().and_then(|s| s.last()));
        assert!(a.is_some() && a == b, "{AC6}: {id} stops where the straight run stops it, to the bit: {a:?} against {b:?}");
    }
}

#[test]
fn ac8_the_kit_holds_the_contact_pair_fixture_once_and_rapier_passes_it_natively_on_macos_arm64() {
    let names: Vec<String> = kit::all().into_iter().map(|f| f.name).collect();
    let mut unique = names.clone();
    unique.sort();
    unique.dedup();
    assert_eq!(unique.len(), names.len(), "{AC8}: every fixture of the kit's data is held once");
    let held = kit_fixtures_with_rows();
    println!("{AC8}: the kit's fixtures with contact_pairs: {:?}", held.iter().map(|f| &f.name).collect::<Vec<_>>());
    assert!(kit_holds_the_three_boxes(&held), "{AC8}: the kit holds the three boxes with rows [a, f]: 0.3 and [b, f]: 0.05");
    if (std::env::consts::OS, std::env::consts::ARCH) != ("macos", "aarch64") {
        panic!("INCONCLUSIVE: {AC8}'s native leg runs on macOS arm64, and this machine is another");
    }
    let rows = kit_rows(Twin::None, &held);
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC8}: Rapier 0.36.1 passes every contact_pairs fixture on macOS arm64");
}

#[test]
fn ac8_rapier_built_for_wasm32_passes_the_kits_contact_pair_fixtures() {
    let fixtures = kit_fixtures_with_rows();
    assert!(kit_holds_the_three_boxes(&fixtures), "{AC8}: the kit holds the three boxes' fixture");
    let held: Vec<String> = fixtures.into_iter().map(|f| f.name).collect();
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
    assert!(out.status.success(), "{AC8}: the wasm32 build answers");
    let reply: Value = serde_json::from_slice(out.stdout.split(|b| *b == b'\n').next().unwrap_or_default()).expect("one reply line");
    assert_eq!(reply["target"], WASM32, "{AC8}: the kit's report names the wasm32 target");
    let rows: Vec<Value> = reply["results"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|r| held.iter().any(|n| r["fixture"] == n.as_str()))
        .collect();
    assert_eq!(rows.len(), held.len(), "{AC8}: the wasm32 report holds a row for each contact_pairs fixture");
    assert_eq!(row_failures(&rows), Vec::<String>::new(), "{AC8}: Rapier 0.36.1 built for wasm32 passes every contact_pairs fixture");
}
