use std::collections::BTreeMap;
use std::ops::RangeInclusive;
use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_canvas_physics::backend::Backend;
use deep_canvas_physics::kit;
use deep_physics_rapier::runner::Run;
use deep_physics_rapier::Rapier;
use serde_json::{json, Value};

const AC1: &str = "AC1 #4294.1815ace5";
const AC2: &str = "AC2 #4294.e4713b65";
const AC3: &str = "AC3 #4294.c2f2bf89";
const AC4: &str = "AC4 #4294.eefaa95e";
const AC5: &str = "AC5 #4294.d7ffb081";
const AC6: &str = "AC6 #4294.f293fc11";
const AC7: &str = "AC7 #4294.d613e424";
const AC8: &str = "AC8 #4294.40d2c779";

const G: f64 = 9.81;
const HZ: f64 = 120.0;
const SECOND_SECOND: RangeInclusive<usize> = 121..=240;

fn normal_of(deg: f64) -> [f64; 3] {
    let th = deg.to_radians();
    [th.sin(), th.cos(), 0.0]
}

fn ramp_body(deg: f64) -> Value {
    let n = normal_of(deg);
    json!({"kind": "static", "shapes": [{"shape": "ramp", "contact_material": "m"}],
           "pose": {"pos": [-0.1 * n[0], -0.1 * n[1], 0], "rot": [0, 0, -deg]}})
}

fn on_slope(deg: f64, shape: &str, height: f64, mass: f64) -> Value {
    let n = normal_of(deg);
    json!({"kind": "dynamic", "shapes": [{"shape": shape, "contact_material": "m"}], "mass": mass,
           "pose": {"pos": [height * n[0], height * n[1], 0], "rot": [0, 0, -deg]}})
}

fn slope_world(mu: f64, bodies: Value, outputs: Value) -> Value {
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": HZ, "substeps": 4,
           "gravity": [0, -G, 0], "mode": "dynamic",
           "capacity": {"bodies": 32, "shapes": 32, "joints": 4, "contacts": 128, "particles": 0},
           "solver": {"sleep": {"on": true}},
           "contact_materials": {"m": {"friction": mu, "restitution": 0, "density": 1000}},
           "shapes": {"box": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "cube": {"kind": "box", "half": [0.5, 0.5, 0.5]},
                      "ramp": {"kind": "box", "half": [10, 0.1, 2]}},
           "bodies": bodies, "outputs": outputs})
}

fn contact_friction(from: &str, with: Value) -> Value {
    json!({"from": from, "read": "contact_friction", "with": with})
}

fn contact_force(from: &str, with: Value) -> Value {
    json!({"from": from, "read": "contact_force", "with": with})
}

fn grip(from: &str, with: &str) -> Value {
    json!({"expr": "f / n", "reads": {"f": contact_friction(from, json!(with)), "n": contact_force(from, json!(with))}})
}

fn box_bodies(deg: f64) -> Value {
    json!({"ramp": ramp_body(deg), "box": on_slope(deg, "box", 0.25, 1.0)})
}

fn box_on_slope(deg: f64, mu: f64) -> Value {
    slope_world(
        mu,
        box_bodies(deg),
        json!({"box_ramp_friction": contact_friction("box", json!("ramp")),
               "box_ramp_force": contact_force("box", json!("ramp")),
               "box_ramp_grip": grip("box", "ramp")}),
    )
}

fn box_on_slope_read_by_force_alone(deg: f64, mu: f64) -> Value {
    slope_world(mu, box_bodies(deg), json!({"box_ramp_force": contact_force("box", json!("ramp"))}))
}

fn stack_bodies() -> Value {
    json!({"ramp": ramp_body(20.0), "lower": on_slope(20.0, "cube", 0.5, 2.0), "upper": on_slope(20.0, "cube", 1.5, 3.0)})
}

fn stack_on_slope() -> Value {
    slope_world(
        0.6,
        stack_bodies(),
        json!({"lower_ramp": contact_friction("lower", json!("ramp")),
               "lower_upper": contact_friction("lower", json!("upper")),
               "ramp_lower": contact_friction("ramp", json!(["lower"]))}),
    )
}

fn apart() -> Value {
    let mut bodies = box_bodies(20.0);
    bodies["faller"] = json!({"kind": "dynamic", "shapes": [{"shape": "cube", "contact_material": "m"}], "mass": 2,
                              "pose": {"pos": [0, 10, 6]}});
    bodies["post"] = json!({"kind": "static", "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": [0, 0.5, -6]}});
    slope_world(
        0.6,
        bodies,
        json!({"faller_ramp": contact_friction("faller", json!("ramp")),
               "box_post": contact_friction("box", json!(["post"]))}),
    )
}

fn without_outputs(world: &Value) -> Value {
    let mut plain = world.clone();
    plain
        .as_object_mut()
        .expect("a world document")
        .remove("outputs");
    plain
}

fn answered(call: Value) -> Value {
    let run = Run::new(None).expect("the runner with no planted fault");
    let reply = run
        .answer(&call)
        .unwrap_or_else(|| panic!("the runner takes no {} call", call["call"]));
    assert_eq!(reply["ok"], true, "the {} call is refused: {reply}", call["call"]);
    reply
}

fn baked(world: &Value, steps: u64) -> Value {
    answered(json!({"call": "bake", "world": world, "steps": steps, "track": [], "frame_rate": "120/1"}))
}

fn reading(reply: &Value, oid: &str) -> Vec<f64> {
    reply["outputs"]["series"][oid]
        .as_array()
        .unwrap_or_else(|| panic!("the bake's outputs hold no series {oid}: {}", reply["outputs"]))
        .iter()
        .map(|v| v.as_f64().unwrap_or(f64::NAN))
        .collect()
}

fn scaled(read: &[f64], by: f64) -> Vec<f64> {
    read.iter().map(|v| v * by).collect()
}

fn friction_from_motion(world: &Value, body: &str, mass: f64, deg: f64, steps: u64) -> (Vec<f64>, Value) {
    let reply = answered(json!({"call": "bake", "world": without_outputs(world), "steps": steps,
                                "track": [], "read": [body], "frame_rate": "120/1"}));
    let velocities: Vec<[f64; 3]> = reply["bodies"][body]
        .as_array()
        .unwrap_or_else(|| panic!("the bake read no states of {body}"))
        .iter()
        .map(|s| [0, 1, 2].map(|i| s["linear"][i].as_f64().unwrap_or(f64::NAN)))
        .collect();
    let gravity = [0.0, -G, 0.0];
    let n = normal_of(deg);
    let read = std::iter::once(0.0)
        .chain(velocities.windows(2).map(|w| {
            let force = [0, 1, 2].map(|i| mass * ((w[1][i] - w[0][i]) * HZ - gravity[i]));
            let along: f64 = (0..3).map(|i| force[i] * n[i]).sum();
            (0..3).map(|i| (force[i] - along * n[i]).powi(2)).sum::<f64>().sqrt()
        }))
        .collect();
    (read, reply)
}

fn rest_step(reply: &Value, body: &str) -> Option<usize> {
    reply["occurrences"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|r| r["kind"] == "rest" && r["a"] == body)
        .and_then(|r| r["step"].as_u64())
        .map(|s| s as usize)
}

fn within_one_percent(
    fixture: &str,
    oid: &str,
    answer: f64,
    unit: &str,
    steps: RangeInclusive<usize>,
    read: &[f64],
) -> Result<(), String> {
    for k in steps {
        let v = read.get(k).copied().unwrap_or(f64::NAN);
        let within = (v - answer).abs().partial_cmp(&(0.01 * answer));
        if !matches!(within, Some(std::cmp::Ordering::Less | std::cmp::Ordering::Equal)) {
            return Err(format!(
                "{fixture}: {oid} reads {v:.3}{unit} at step {k}, where the answer is {answer:.3}{unit} within 1%"
            ));
        }
    }
    Ok(())
}

fn exactly_zero(fixture: &str, oid: &str, steps: RangeInclusive<usize>, read: &[f64]) -> Result<(), String> {
    for k in steps {
        let v = read.get(k).copied().unwrap_or(f64::NAN);
        if v != 0.0 {
            return Err(format!("{fixture}: {oid} reads {v} N at step {k}, where the answer is 0 exactly"));
        }
    }
    Ok(())
}

fn held_by(deg: f64) -> f64 {
    G * deg.to_radians().sin()
}

fn bytes_reading(reply: &Value) -> String {
    let kept = json!({"step_hashes": reply["step_hashes"], "outputs": reply["outputs"],
                      "occurrences": reply["occurrences"], "occurrences_hash": reply["occurrences_hash"],
                      "ring": reply["ring"]});
    sha256_hex(kept.to_string().as_bytes())
}

fn unchanged_worlds() -> Vec<(&'static str, Value, u64)> {
    let mut stacked = without_outputs(&stack_on_slope());
    stacked["outputs"] = json!({"upper_at": {"from": "upper", "read": "position"},
                                "lower_speed": {"from": "lower", "read": "speed"}});
    vec![
        ("slope_30", without_outputs(&box_on_slope(30.0, 0.6)), 480),
        ("slope_30_contact_force", box_on_slope_read_by_force_alone(30.0, 0.6), 480),
        ("slope_30_sliding", without_outputs(&box_on_slope(30.0, 0.2)), 480),
        ("stack_on_slope", stacked, 480),
    ]
}

fn base_readings_file() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/4294/base-readings.json")
}

fn recorded() -> BTreeMap<String, String> {
    let text = std::fs::read_to_string(base_readings_file()).expect("base-readings.json reads");
    serde_json::from_str(&text).expect("base-readings.json is an object of strings")
}

fn as_at_base(recorded: &BTreeMap<String, String>, now: &BTreeMap<String, String>) -> Result<(), String> {
    let differ: Vec<String> = recorded
        .iter()
        .filter(|(k, v)| now.get(*k) != Some(*v))
        .map(|(k, v)| format!("{k}: base {v}, now {:?}", now.get(k)))
        .collect();
    if recorded.is_empty() || !differ.is_empty() {
        return Err(format!("bakes differ from the merge base's: {differ:?}"));
    }
    Ok(())
}

fn seek_matches_play(
    play: &[Value],
    play_hashes: &[Value],
    frame: usize,
    step: usize,
    seek: &Value,
    oid: &str,
) -> Result<(), String> {
    let sample = &seek["outputs"][oid];
    if play.get(frame) != Some(sample) {
        return Err(format!("the seek to frame {frame} answers {oid} = {sample}, where playing reads {:?}", play.get(frame)));
    }
    let from = seek["from"].as_u64().ok_or("the seek names no step it restored")? as usize;
    let hashes = seek["step_hashes"].as_array().cloned().unwrap_or_default();
    if hashes.len() != step + 1 - from || play_hashes.get(from..=step) != Some(&hashes[..]) {
        return Err(format!("the seek's step hashes from step {from} to {step} differ from playing's"));
    }
    Ok(())
}

fn contact_friction_fixtures() -> Vec<kit::Fixture> {
    kit::all()
        .into_iter()
        .filter(|f| {
            f.world["outputs"]
                .as_object()
                .is_some_and(|o| o.values().any(|x| x["read"] == "contact_friction"))
        })
        .collect()
}

fn on_rapier(fixtures: &[kit::Fixture]) -> kit::Report {
    let new = || -> Box<dyn Backend> { Box::new(Rapier::default()) };
    kit::run(&new, fixtures, kit::Planted::None)
}

#[test]
fn ac1_a_box_held_on_a_30_degree_slope_reads_m_g_sin_theta_4_905_n_beside_a_contact_force_of_8_496_n() {
    let reply = baked(&box_on_slope(30.0, 0.6), 240);
    let friction = within_one_percent("slope_30", "box_ramp_friction", held_by(30.0), " N", SECOND_SECOND, &reading(&reply, "box_ramp_friction"));
    let force = within_one_percent("slope_30", "box_ramp_force", G * 30f64.to_radians().cos(), " N", SECOND_SECOND, &reading(&reply, "box_ramp_force"));
    assert!(friction.is_ok() && force.is_ok(), "{AC1}: {friction:?} {force:?}");
}

#[test]
fn ac1_a_planted_backend_answering_mu_times_the_load_reads_5_098_n_and_fails_naming_the_fixture_the_answer_and_its_reading() {
    let load = reading(&baked(&box_on_slope_read_by_force_alone(30.0, 0.6), 240), "box_ramp_force");
    let planted = scaled(&load, 0.6);
    let read = planted.get(121).copied().unwrap_or(f64::NAN);
    let judged = within_one_percent("slope_30", "box_ramp_friction", held_by(30.0), " N", SECOND_SECOND, &planted);
    let what = judged.expect_err(&format!("{AC1}: the mu-times-load reading passes the slope's 4.905 N"));
    assert!(
        (read - 5.098).abs() <= 0.01 * 5.098
            && what.contains("slope_30")
            && what.contains("4.905")
            && what.contains(&format!("{read:.3}")),
        "{AC1}: the plant reads {read:.3} N, where 5.098 N is its reading, and the failure names the fixture, the answer and what it read: {what}"
    );
}

#[test]
fn ac2_the_box_held_at_5_10_and_20_degrees_reads_m_g_sin_theta_and_its_grip_ratio_reads_tan_theta() {
    let mut failed = Vec::new();
    for (deg, newtons, ratio) in [(5.0, 0.855, 0.0875), (10.0, 1.703, 0.1763), (20.0, 3.355, 0.3640)] {
        let fixture = format!("slope_{deg}");
        let reply = baked(&box_on_slope(deg, 0.6), 240);
        if let Err(e) = within_one_percent(&fixture, "box_ramp_friction", newtons, " N", SECOND_SECOND, &reading(&reply, "box_ramp_friction")) {
            failed.push(e);
        }
        if let Err(e) = within_one_percent(&fixture, "box_ramp_grip", ratio, "", SECOND_SECOND, &reading(&reply, "box_ramp_grip")) {
            failed.push(e);
        }
    }
    assert!(failed.is_empty(), "{AC2}: {failed:?}");
}

#[test]
fn ac2_a_planted_backend_answering_mu_times_the_load_fails_each_angle_and_its_ratio() {
    for (deg, newtons, ratio) in [(5.0, 0.855, 0.0875), (10.0, 1.703, 0.1763), (20.0, 3.355, 0.3640)] {
        let fixture = format!("slope_{deg}");
        let load = reading(&baked(&box_on_slope_read_by_force_alone(deg, 0.6), 240), "box_ramp_force");
        let planted = scaled(&load, 0.6);
        let planted_ratio: Vec<f64> = planted.iter().zip(&load).map(|(f, n)| f / n).collect();
        let friction = within_one_percent(&fixture, "box_ramp_friction", newtons, " N", SECOND_SECOND, &planted);
        let grip = within_one_percent(&fixture, "box_ramp_grip", ratio, "", SECOND_SECOND, &planted_ratio);
        assert!(friction.is_err() && grip.is_err(), "{AC2}: at {deg} degrees the mu-times-load plant passes: {friction:?} {grip:?}");
    }
}

#[test]
fn ac3_a_box_sliding_on_a_30_degree_slope_of_friction_0_2_reads_mu_m_g_cos_theta_1_699_n_and_a_grip_ratio_of_0_200() {
    let reply = baked(&box_on_slope(30.0, 0.2), 240);
    let answer = 0.2 * G * 30f64.to_radians().cos();
    let friction = within_one_percent("slope_30_sliding", "box_ramp_friction", answer, " N", SECOND_SECOND, &reading(&reply, "box_ramp_friction"));
    let ratio = within_one_percent("slope_30_sliding", "box_ramp_grip", 0.2, "", SECOND_SECOND, &reading(&reply, "box_ramp_grip"));
    assert!(friction.is_ok() && ratio.is_ok(), "{AC3}: {friction:?} {ratio:?}");
}

#[test]
fn ac3_a_planted_backend_reading_what_would_hold_the_sliding_box_4_905_n_fails() {
    let load = reading(&baked(&box_on_slope_read_by_force_alone(30.0, 0.2), 240), "box_ramp_force");
    let planted = scaled(&load, 30f64.to_radians().tan());
    let answer = 0.2 * G * 30f64.to_radians().cos();
    let judged = within_one_percent("slope_30_sliding", "box_ramp_friction", answer, " N", SECOND_SECOND, &planted);
    let what = judged.expect_err(&format!("{AC3}: the reading of what would hold the box passes 1.699 N"));
    assert!(what.contains("slope_30_sliding") && what.contains("1.699"), "{AC3}: the failure names the fixture and the answer: {what}");
}

#[test]
fn ac4_a_3_kg_cube_on_a_2_kg_cube_on_a_20_degree_slope_reads_16_776_n_with_the_slope_and_10_066_n_with_the_upper_cube_at_3_s() {
    let reply = baked(&stack_on_slope(), 360);
    let at_3_s = 360..=360;
    let judged = [
        within_one_percent("stack_on_slope", "lower_ramp", 5.0 * held_by(20.0), " N", at_3_s.clone(), &reading(&reply, "lower_ramp")),
        within_one_percent("stack_on_slope", "lower_upper", 3.0 * held_by(20.0), " N", at_3_s.clone(), &reading(&reply, "lower_upper")),
        within_one_percent("stack_on_slope", "ramp_lower", 5.0 * held_by(20.0), " N", at_3_s, &reading(&reply, "ramp_lower")),
    ];
    let failed: Vec<&String> = judged.iter().filter_map(|r| r.as_ref().err()).collect();
    assert!(failed.is_empty(), "{AC4}: {failed:?}");
}

#[test]
fn ac4_a_planted_backend_answering_any_with_by_the_bodys_net_friction_reads_6_710_n_and_fails_for_both() {
    let (planted, _) = friction_from_motion(&stack_on_slope(), "lower", 2.0, 20.0, 360);
    let at_3_s = 360..=360;
    let slope = within_one_percent("stack_on_slope", "lower_ramp", 5.0 * held_by(20.0), " N", at_3_s.clone(), &planted);
    let upper = within_one_percent("stack_on_slope", "lower_upper", 3.0 * held_by(20.0), " N", at_3_s, &planted);
    let (Err(slope), Err(upper)) = (slope, upper) else {
        panic!("{AC4}: the net-friction reading passes a with it answers by the body's net friction");
    };
    assert!(slope.contains("6.7") && upper.contains("6.7"), "{AC4}: the failures name the 6.710 N it read: {slope} {upper}");
}

#[test]
fn ac5_a_planted_backend_adding_a_manifolds_figure_once_for_each_of_its_four_points_reads_several_times_4_905_n_and_fails() {
    let (friction, _) = friction_from_motion(&box_on_slope(30.0, 0.6), "box", 1.0, 30.0, 240);
    let planted = scaled(&friction, 4.0);
    let judged = within_one_percent("slope_30", "box_ramp_friction", held_by(30.0), " N", SECOND_SECOND, &planted);
    let what = judged.expect_err(&format!("{AC5}: a reading of four times the manifold's figure passes 4.905 N"));
    assert!(what.contains("slope_30") && what.contains("4.905") && what.contains("19.6"), "{AC5}: the failure names the fixture, the answer and the 19.62 N it read: {what}");
}

#[test]
fn ac5_a_planted_backend_reading_each_points_own_friction_field_reads_0_and_fails() {
    let planted = vec![0.0; 241];
    let judged = within_one_percent("slope_30", "box_ramp_friction", held_by(30.0), " N", SECOND_SECOND, &planted);
    let what = judged.expect_err(&format!("{AC5}: a reading of 0 passes 4.905 N"));
    assert!(what.contains("reads 0.000 N"), "{AC5}: the failure names the 0 it read: {what}");
}

#[test]
fn ac6_the_20_degree_box_with_sleep_on_reads_3_355_n_at_every_step_from_1_s_to_10_s_through_the_step_it_writes_rest() {
    let reply = baked(&box_on_slope(20.0, 0.6), 1200);
    let read = reading(&reply, "box_ramp_friction");
    let judged = match rest_step(&reply, "box") {
        Some(r) => within_one_percent("sleep_20", "box_ramp_friction", held_by(20.0), " N", r.min(120)..=1200, &read),
        None => Err("the box writes no rest row within 10 s".to_string()),
    };
    assert!(judged.is_ok(), "{AC6}: {judged:?}");
}

#[test]
fn ac6_a_planted_backend_reading_0_for_a_sleeping_body_fails_naming_the_rest_step() {
    let (friction, reply) = friction_from_motion(&box_on_slope(20.0, 0.6), "box", 1.0, 20.0, 1200);
    let rest = rest_step(&reply, "box").expect("the box writes rest within 10 s");
    let planted: Vec<f64> = friction
        .iter()
        .enumerate()
        .map(|(k, v)| if k >= rest { 0.0 } else { *v })
        .collect();
    let judged = within_one_percent("sleep_20", "box_ramp_friction", held_by(20.0), " N", rest.min(120)..=1200, &planted);
    let what = judged.expect_err(&format!("{AC6}: a reading of 0 while asleep passes"));
    assert!(what.contains(&format!("step {rest}")), "{AC6}: the failure names the rest step {rest}: {what}");
}

#[test]
fn ac6_a_cube_in_free_fall_and_a_with_the_body_never_touches_read_0_exactly() {
    let reply = baked(&apart(), 480);
    let fall = exactly_zero("apart", "faller_ramp", 1..=120, &reading(&reply, "faller_ramp"));
    let never = exactly_zero("apart", "box_post", 0..=480, &reading(&reply, "box_post"));
    assert!(fall.is_ok() && never.is_ok(), "{AC6}: {fall:?} {never:?}");
}

#[test]
fn ac6_a_planted_reading_of_the_net_friction_for_a_with_never_touched_fails_reading_0_exactly() {
    let (planted, _) = friction_from_motion(&apart(), "box", 1.0, 20.0, 480);
    let judged = exactly_zero("apart", "box_post", 0..=480, &planted);
    assert!(judged.is_err(), "{AC6}: the net friction of the box on the slope reads 0 for a body it never touches");
}

#[test]
fn ac7_the_reading_is_in_the_bakes_outputs_at_the_frame_rate_and_a_seek_to_3_s_equals_playing() {
    let world = box_on_slope(30.0, 0.6);
    let store = std::env::temp_dir().join(format!("acceptance-4294-{}", std::process::id()));
    std::fs::create_dir_all(&store).expect("a store folder");
    let dir = store.to_string_lossy().to_string();
    let at60 = answered(json!({"call": "bake", "world": world, "steps": 480, "frame_rate": "60/1", "store": dir}));
    let at120 = baked(&world, 480);
    let play = at60["outputs"]["series"]["box_ramp_friction"].as_array().cloned().unwrap_or_default();
    let fine = at120["outputs"]["series"]["box_ramp_friction"].as_array().cloned().unwrap_or_default();
    let mut failed = Vec::new();
    if at60["outputs"]["frame_rate"] != "60/1" || at60["outputs"]["frames"] != 241 || play.len() != 241 {
        failed.push(format!("the 60/1 bake's outputs hold {} samples of box_ramp_friction at {} over {} frames", play.len(), at60["outputs"]["frame_rate"], at60["outputs"]["frames"]));
    }
    if (0..play.len()).any(|j| fine.get(2 * j) != play.get(j)) {
        failed.push("a 60/1 frame's sample differs from the 120/1 bake's at its step".to_string());
    }
    let seek = answered(json!({"call": "seek", "world": world, "steps": 480, "frame_rate": "60/1", "store": dir, "frame": 180}));
    let hashes = at60["step_hashes"].as_array().cloned().unwrap_or_default();
    if let Err(e) = seek_matches_play(&play, &hashes, 180, 360, &seek, "box_ramp_friction") {
        failed.push(e);
    }
    let _ = std::fs::remove_dir_all(&store);
    assert!(failed.is_empty(), "{AC7}: {failed:?}");
}

#[test]
fn ac7_worlds_with_no_contact_friction_output_bake_the_merge_bases_step_hashes_and_bytes() {
    let now: BTreeMap<String, String> = unchanged_worlds()
        .into_iter()
        .map(|(name, w, steps)| (name.to_string(), bytes_reading(&baked(&w, steps))))
        .collect();
    if let Err(e) = as_at_base(&recorded(), &now) {
        panic!("{AC7}: {e}\nREADINGS {}", serde_json::to_string(&now).expect("readings serialize"));
    }
}

#[test]
fn ac7_a_planted_bake_at_5_substeps_fails_the_same_judge() {
    let now: BTreeMap<String, String> = unchanged_worlds()
        .into_iter()
        .map(|(name, mut w, steps)| {
            w["substeps"] = json!(5);
            (name.to_string(), bytes_reading(&baked(&w, steps)))
        })
        .collect();
    assert!(as_at_base(&recorded(), &now).is_err(), "{AC7}: a bake at 5 substeps reads as the merge base's");
}

#[test]
fn ac8_the_contact_friction_fixtures_join_the_kit_once_and_rapier_passes_them() {
    let found = contact_friction_fixtures();
    let all = kit::all();
    let mut failed = Vec::new();
    if found.is_empty() {
        failed.push("the kit holds no fixture whose world has a contact_friction output".to_string());
    }
    for f in &found {
        let times = all.iter().filter(|x| x.name == f.name).count();
        if times != 1 {
            failed.push(format!("fixture {} is in the kit {times} times", f.name));
        }
    }
    for answer in [4.905, 0.855, 1.703, 3.355, 1.699, 16.776, 10.066] {
        if !found.iter().any(|f| (f.answer - answer).abs() <= 0.005 * answer) {
            failed.push(format!("no contact_friction fixture answers {answer:.3} N"));
        }
    }
    let report = on_rapier(&found);
    for r in report.results.iter().filter(|r| r["result"] != "pass") {
        failed.push(format!("{} on {}-{}: {}", r["fixture"], std::env::consts::OS, std::env::consts::ARCH, r["what"]));
    }
    assert!(failed.is_empty() && report.verdict() == "pass", "{AC8}: {failed:?}");
}

#[test]
fn ac8_a_planted_fixture_answering_mu_times_the_load_5_098_n_for_the_30_degree_box_fails_through_the_kit() {
    let planted: Vec<kit::Fixture> = contact_friction_fixtures()
        .into_iter()
        .filter(|f| (f.answer - 4.905).abs() <= 0.005 * 4.905)
        .map(|mut f| {
            f.answer = 5.098;
            f
        })
        .collect();
    assert!(!planted.is_empty(), "{AC8}: the kit holds no contact_friction fixture answering 4.905 N to plant");
    let report = on_rapier(&planted);
    assert!(
        report.results.iter().all(|r| r["result"] == "fail"),
        "{AC8}: a slope fixture answering 5.098 N passes: {:?}",
        report.results
    );
}
