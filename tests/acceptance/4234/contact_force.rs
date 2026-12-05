use std::collections::BTreeMap;
use std::ops::RangeInclusive;
use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_canvas_physics::backend::Backend;
use deep_canvas_physics::doc::Refusal;
use deep_canvas_physics::{caps, check, kit, roles};
use deep_physics_rapier::runner::Run;
use deep_physics_rapier::Rapier;
use serde_json::{json, Map, Value};

const AC1: &str = "AC1 #4234.d8417ddd";
const AC2: &str = "AC2 #4234.0fd22d34";
const AC3: &str = "AC3 #4234.d8ab4b04";
const AC4: &str = "AC4 #4234.9c0d649f";
const AC5: &str = "AC5 #4234.3841656a";
const AC6: &str = "AC6 #4234.50a1b739";
const AC7: &str = "AC7 #4234.d613e424";
const AC8: &str = "AC8 #4234.d21e18a0";

const G: f64 = 9.81;
const HZ: f64 = 120.0;

fn cube_body(pos: [f64; 3], mass: f64) -> Value {
    json!({"kind": "dynamic", "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": pos}, "mass": mass})
}

fn floor_body() -> Value {
    json!({"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}})
}

fn world_of(bodies: Value, outputs: Value) -> Value {
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": HZ, "substeps": 4,
           "gravity": [0, -G, 0], "mode": "dynamic",
           "capacity": {"bodies": 32, "shapes": 32, "joints": 4, "contacts": 128, "particles": 0},
           "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
           "shapes": {"cube": {"kind": "box", "half": [0.5, 0.5, 0.5]}, "floor": {"kind": "box", "half": [10, 0.1, 10]}},
           "bodies": bodies, "outputs": outputs})
}

fn contact_force(from: &str, with: Value) -> Value {
    json!({"from": from, "read": "contact_force", "with": with})
}

fn stack_bodies() -> Value {
    json!({"floor": floor_body(), "lower": cube_body([0.0, 0.5, 0.0], 2.0), "upper": cube_body([0.0, 1.5, 0.0], 3.0)})
}

fn stack() -> Value {
    world_of(
        stack_bodies(),
        json!({"lower_floor": contact_force("lower", json!("floor")),
               "lower_upper": contact_force("lower", json!("upper")),
               "floor_lower": contact_force("floor", json!(["lower"]))}),
    )
}

fn slope() -> Value {
    let th = 30f64.to_radians();
    let n = [th.sin(), th.cos()];
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": HZ, "substeps": 4,
           "gravity": [0, -G, 0], "mode": "dynamic",
           "capacity": {"bodies": 32, "shapes": 32, "joints": 4, "contacts": 128, "particles": 0},
           "contact_materials": {"m": {"friction": 0.6, "restitution": 0, "density": 1000}},
           "shapes": {"box": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "ramp": {"kind": "box", "half": [10, 0.1, 2]}},
           "bodies": {"ramp": {"kind": "static", "shapes": [{"shape": "ramp", "contact_material": "m"}],
                               "pose": {"pos": [-0.1 * n[0], -0.1 * n[1], 0], "rot": [0, 0, -30]}},
                      "box": {"kind": "dynamic", "shapes": [{"shape": "box", "contact_material": "m"}], "mass": 1,
                              "pose": {"pos": [0.25 * n[0], 0.25 * n[1], 0], "rot": [0, 0, -30]}}},
           "outputs": {"box_ramp": contact_force("box", json!("ramp"))}})
}

fn rising_scene() -> Value {
    let mut keys = Map::new();
    for i in 0..=120u32 {
        let t = f64::from(i) / HZ;
        keys.insert(
            format!("k{i}"),
            json!({"t": format!("{i}f"), "value": [0.0, -0.1 + t * t, 0.0], "interp": "linear"}),
        );
    }
    keys.insert(
        "k121".into(),
        json!({"t": "360f", "value": [0.0, -0.1 + 1.0 + 2.0 * 2.0, 0.0], "interp": "hold"}),
    );
    let mut world = world_of(
        json!({"lift": {"kind": "kinematic", "shapes": [{"shape": "floor", "contact_material": "m"}],
                        "pose": {"pos": [0, -0.1, 0]}, "follow": "items/lift/at/pos"},
               "cube": cube_body([0.0, 0.5, 0.0], 2.0)}),
        json!({"cube_lift": contact_force("cube", json!("lift"))}),
    );
    world["seed"] = json!(4234);
    json!({
        "format": 1,
        "id": "01JB4234RF0000000000000001",
        "profile": "scene",
        "title": "Rising floor",
        "size": [640, 360],
        "camera": "cam",
        "transport": {"span": "3s", "frame_rate": [120, 1]},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "perspective", "position": [0, 4, 12], "target": [0, 1, 0], "fov": 40}},
            "lift": {"id": "lift", "kind": "mark.box@1", "name": "Lift", "order": "a1",
                     "params": {"size": [20, 0.2, 20]}, "at": {"pos": [0, -0.1, 0]}}
        },
        "channels": {"lift": {"target": "items/lift/at/pos", "type": "vec3", "keys": keys}},
        "worlds": {"lab": world}
    })
}

fn alone() -> Value {
    world_of(
        json!({"floor": floor_body(), "cube": cube_body([0.0, 0.5, 0.0], 2.0)}),
        json!({"cube_floor": contact_force("cube", json!("floor"))}),
    )
}

fn apart() -> Value {
    world_of(
        json!({"floor": floor_body(), "cube": cube_body([0.0, 0.5, 0.0], 2.0), "faller": cube_body([5.0, 10.5, 0.0], 2.0)}),
        json!({"faller_floor": contact_force("faller", json!("floor")),
               "cube_faller": contact_force("cube", json!("faller"))}),
    )
}

fn set_down() -> Value {
    let mut bodies = stack_bodies();
    bodies["upper"]["active"] = json!(false);
    let mut w = world_of(
        bodies,
        json!({"lower_floor": {"from": "lower", "read": "contact_force", "with": "floor", "crossings": [40]}}),
    );
    w["inputs"] = json!({"drop": {"kind": "activate", "targets": ["upper"]}});
    w
}

fn set_down_track() -> Value {
    json!([{"step": 120, "kind": "activate", "target": "upper"}])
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

fn baked(world: &Value, steps: u64, track: Value) -> Value {
    answered(json!({"call": "bake", "world": world, "steps": steps, "track": track, "frame_rate": "120/1"}))
}

fn reading(reply: &Value, oid: &str) -> Vec<f64> {
    reply["outputs"]["series"][oid]
        .as_array()
        .unwrap_or_else(|| panic!("the bake's outputs hold no series {oid}: {}", reply["outputs"]))
        .iter()
        .map(|v| v.as_f64().unwrap_or(f64::NAN))
        .collect()
}

fn net_newtons(world: &Value, body: &str, steps: u64, track: Value) -> (Vec<f64>, Value) {
    let reply = answered(json!({"call": "bake", "world": without_outputs(world), "steps": steps,
                                "track": track, "read": [body], "frame_rate": "120/1"}));
    let read = reply["bodies"][body]
        .as_array()
        .unwrap_or_else(|| panic!("the bake read no states of {body}"))
        .iter()
        .map(|s| s["contact_impulse"].as_f64().unwrap_or(f64::NAN) * HZ)
        .collect();
    (read, reply)
}

fn normal_plus_friction_newtons(world: &Value, body: &str, mass: f64, steps: u64) -> Vec<f64> {
    let reply = answered(json!({"call": "bake", "world": without_outputs(world), "steps": steps,
                                "read": [body], "frame_rate": "120/1"}));
    let velocities: Vec<[f64; 3]> = reply["bodies"][body]
        .as_array()
        .unwrap_or_else(|| panic!("the bake read no states of {body}"))
        .iter()
        .map(|s| [0, 1, 2].map(|i| s["linear"][i].as_f64().unwrap_or(f64::NAN)))
        .collect();
    let gravity = [0.0, -G, 0.0];
    std::iter::once(0.0)
        .chain(velocities.windows(2).map(|w| {
            let force = [0, 1, 2].map(|i| mass * ((w[1][i] - w[0][i]) * HZ - gravity[i]));
            force.iter().map(|x| x * x).sum::<f64>().sqrt()
        }))
        .collect()
}

fn rows(reply: &Value) -> Vec<Value> {
    reply["occurrences"].as_array().cloned().unwrap_or_default()
}

fn rest_step(reply: &Value, body: &str) -> Option<usize> {
    rows(reply)
        .iter()
        .find(|r| r["kind"] == "rest" && r["a"] == body)
        .and_then(|r| r["step"].as_u64())
        .map(|s| s as usize)
}

fn first_touch(reply: &Value, a: &str, b: &str) -> Option<u64> {
    rows(reply)
        .iter()
        .find(|r| {
            r["kind"] == "contact_begin"
                && ((r["a"] == a && r["b"] == b) || (r["a"] == b && r["b"] == a))
        })
        .and_then(|r| r["step"].as_u64())
}

fn crossing_rows(reply: &Value, oid: &str) -> Vec<(u64, i64)> {
    rows(reply)
        .iter()
        .filter(|r| r["kind"] == "crossing" && r["output"] == oid)
        .map(|r| {
            (
                r["step"].as_u64().unwrap_or(u64::MAX),
                r["direction"].as_i64().unwrap_or(0),
            )
        })
        .collect()
}

fn crossings_of(read: &[f64], level: f64) -> Vec<(u64, i64)> {
    read.windows(2)
        .enumerate()
        .filter_map(|(i, w)| {
            if w[0] < level && w[1] >= level {
                Some((i as u64 + 1, 1))
            } else if w[0] > level && w[1] <= level {
                Some((i as u64 + 1, -1))
            } else {
                None
            }
        })
        .collect()
}

fn within_one_percent(
    fixture: &str,
    oid: &str,
    answer: f64,
    steps: RangeInclusive<usize>,
    read: &[f64],
) -> Result<(), String> {
    for k in steps {
        let v = read.get(k).copied().unwrap_or(f64::NAN);
        let within = (v - answer).abs().partial_cmp(&(0.01 * answer));
        if !matches!(within, Some(std::cmp::Ordering::Less | std::cmp::Ordering::Equal)) {
            return Err(format!(
                "{fixture}: {oid} reads {v:.3} N at step {k}, where the answer is {answer:.3} N within 1%"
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

fn one_rising_crossing_near(begin: Option<u64>, crossings: &[(u64, i64)]) -> Result<(), String> {
    let begin = begin.ok_or("the upper cube writes no contact_begin with the lower cube")?;
    match crossings {
        [(step, 1)] if step.abs_diff(begin) <= 3 => Ok(()),
        _ => Err(format!(
            "the 40 N level writes the crossings {crossings:?} (step, direction), where one at direction +1 within 3 steps of the contact_begin at step {begin} is the answer"
        )),
    }
}

fn refusals(doc: &Value) -> Vec<Refusal> {
    check::check(doc, caps::asked(doc), &roles::TABLE).err().unwrap_or_default()
}

fn names(r: &Refusal, oid: &str) -> bool {
    r.path.starts_with(&format!("outputs/{oid}")) || r.what.contains(oid)
}

fn refuses_only(refused: &[Refusal], bad: &str, good: &str) -> Result<(), String> {
    let listed = || {
        refused
            .iter()
            .map(|r| format!("{} at {}: {}", r.code, r.path, r.what))
            .collect::<Vec<_>>()
    };
    if !refused.iter().any(|r| names(r, bad)) {
        return Err(format!("no refusal names output {bad}: {:?}", listed()));
    }
    if refused.iter().any(|r| names(r, good)) {
        return Err(format!("a refusal names output {good}, which is sound: {:?}", listed()));
    }
    Ok(())
}

fn stack_with_bad(bad: Value) -> Value {
    let mut w = stack();
    w["outputs"] = json!({"scale_good": contact_force("lower", json!("floor")), "scale_bad": bad});
    w
}

fn with_soft_rope() -> Value {
    let mut w = stack_with_bad(contact_force("rope", json!("floor")));
    w["capacity"]["particles"] = json!(4);
    w["soft"] = json!({"rope": {"kind": "soft@1", "shape": "rope", "from": [0, 2, 5], "to": [3, 2, 5], "particles": 4,
                                "edges": "chain", "masses": {"default": 0.05}, "pins": ["0", "3"]}});
    w
}

fn with_kit_body(kind: &str) -> (Value, String) {
    let mut w = stack();
    for f in kit::all() {
        let Some(bodies) = f.world["bodies"].as_object() else {
            continue;
        };
        let found = bodies.iter().find(|(_, b)| {
            b["kind"] == kind
                && (kind != "vehicle"
                    || b["vehicle"]["wheels"].as_object().is_some_and(|x| !x.is_empty()))
        });
        let Some((id, body)) = found else {
            continue;
        };
        let mut body = body.clone();
        body["pose"]["pos"] = json!([20.0, 2.0, 20.0]);
        for u in body["shapes"].as_array().into_iter().flatten() {
            if let Some(s) = u["shape"].as_str() {
                w["shapes"][s] = f.world["shapes"][s].clone();
            }
            if let Some(m) = u["contact_material"].as_str() {
                w["contact_materials"][m] = f.world["contact_materials"][m].clone();
            }
        }
        let id = if w["bodies"].get(id.as_str()).is_some() {
            format!("borrowed_{id}")
        } else {
            id.clone()
        };
        let from = match kind {
            "vehicle" => {
                let wheel = body["vehicle"]["wheels"]
                    .as_object()
                    .and_then(|x| x.keys().next().cloned())
                    .expect("a wheel");
                format!("{id}#{wheel}")
            }
            _ => id.clone(),
        };
        w["bodies"][id.as_str()] = body;
        w["outputs"] = json!({"scale_good": contact_force("lower", json!("floor")),
                              "scale_bad": contact_force(&from, json!("floor"))});
        return (w, from);
    }
    panic!("the behavior kit holds no world with a {kind} body to borrow");
}

fn refused_worlds() -> Vec<(&'static str, Value)> {
    vec![
        ("a with naming no body", stack_with_bad(contact_force("lower", json!("ghost")))),
        ("a from in its own with", stack_with_bad(contact_force("lower", json!(["floor", "lower"])))),
        ("a from that is a soft@1 body", with_soft_rope()),
        ("a from that is a character body", with_kit_body("character").0),
        ("a from that is a vehicle body's wheel", with_kit_body("vehicle").0),
    ]
}

fn bytes_reading(reply: &Value) -> String {
    let kept = json!({"step_hashes": reply["step_hashes"], "outputs": reply["outputs"],
                      "occurrences": reply["occurrences"], "occurrences_hash": reply["occurrences_hash"],
                      "ring": reply["ring"]});
    sha256_hex(kept.to_string().as_bytes())
}

fn unchanged_worlds() -> Vec<(&'static str, Value, u64, Value)> {
    let mut stacked = without_outputs(&stack());
    stacked["outputs"] = json!({"upper_at": {"from": "upper", "read": "position"},
                                "lower_speed": {"from": "lower", "read": "speed"}});
    vec![
        ("stack", stacked, 480, json!([])),
        ("slope", without_outputs(&slope()), 480, json!([])),
        ("set_down", without_outputs(&set_down()), 360, set_down_track()),
    ]
}

fn base_readings_file() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/4234/base-readings.json")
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

fn contact_force_fixtures() -> Vec<kit::Fixture> {
    kit::all()
        .into_iter()
        .filter(|f| {
            f.world["outputs"]
                .as_object()
                .is_some_and(|o| o.values().any(|x| x["read"] == "contact_force"))
        })
        .collect()
}

fn on_rapier(fixtures: &[kit::Fixture]) -> kit::Report {
    let new = || -> Box<dyn Backend> { Box::new(Rapier::default()) };
    kit::run(&new, fixtures, kit::Planted::None)
}

#[test]
fn ac1_the_stack_reads_49_05_n_from_the_lower_cube_with_the_floor_29_43_n_with_the_upper_cube_and_49_05_n_from_the_floor() {
    let reply = baked(&stack(), 480, json!([]));
    let fourth = 361..=480;
    let judged = [
        within_one_percent("stack", "lower_floor", 5.0 * G, fourth.clone(), &reading(&reply, "lower_floor")),
        within_one_percent("stack", "lower_upper", 3.0 * G, fourth.clone(), &reading(&reply, "lower_upper")),
        within_one_percent("stack", "floor_lower", 5.0 * G, fourth, &reading(&reply, "floor_lower")),
    ];
    let failed: Vec<&String> = judged.iter().filter_map(|r| r.as_ref().err()).collect();
    assert!(failed.is_empty(), "{AC1}: {failed:?}");
}

#[test]
fn ac1_a_planted_backend_answering_any_with_by_the_net_impulse_reads_19_62_n_and_fails_naming_the_fixture() {
    let (planted, _) = net_newtons(&stack(), "lower", 480, json!([]));
    let judged = within_one_percent("stack", "lower_floor", 5.0 * G, 361..=480, &planted);
    let what = judged.expect_err(&format!("{AC1}: the net-impulse reading passes the stack's 49.05 N"));
    assert!(
        what.contains("stack") && what.contains("49.050") && what.contains("19.6"),
        "{AC1}: the failure names the fixture, the answer and what it read: {what}"
    );
}

#[test]
fn ac2_a_box_at_rest_on_a_30_degree_slope_reads_m_g_cos_theta_8_496_n() {
    let reply = baked(&slope(), 480, json!([]));
    let answer = G * 30f64.to_radians().cos();
    let judged = within_one_percent("slope", "box_ramp", answer, 120..=480, &reading(&reply, "box_ramp"));
    assert!(judged.is_ok(), "{AC2}: {judged:?}");
}

#[test]
fn ac2_a_planted_backend_adding_the_friction_impulse_reads_9_81_n_and_fails() {
    let planted = normal_plus_friction_newtons(&slope(), "box", 1.0, 480);
    let answer = G * 30f64.to_radians().cos();
    let judged = within_one_percent("slope", "box_ramp", answer, 120..=480, &planted);
    let what = judged.expect_err(&format!("{AC2}: the normal-plus-friction reading passes 8.496 N"));
    assert!(what.contains("9.8"), "{AC2}: the failure names what it read, 9.81 N: {what}");
}

#[test]
fn ac3_a_cube_on_a_floor_rising_at_2_m_s2_reads_23_62_n_from_0_25_s_to_1_s_and_19_62_n_from_1_25_s() {
    let reply = answered(json!({"call": "bake", "scene": rising_scene(), "world": "lab", "steps": 240, "frame_rate": "120/1"}));
    let read = reading(&reply, "cube_lift");
    let tenths: Vec<String> = (1..=20u32).map(|i| format!("{:.1} s: {:.3} N", f64::from(i) / 10.0, read.get(i as usize * 12).copied().unwrap_or(f64::NAN))).collect();
    let rise = within_one_percent("rising_floor", "cube_lift", 2.0 * (G + 2.0), 30..=120, &read);
    let after = within_one_percent("rising_floor", "cube_lift", 2.0 * G, 150..=240, &read);
    assert!(rise.is_ok() && after.is_ok(), "{AC3}: {rise:?} {after:?}; at each tenth: {tenths:?}");
}

#[test]
fn ac3_a_planted_reading_of_the_cubes_weight_alone_fails_during_the_rise() {
    let planted = vec![2.0 * G; 241];
    let judged = within_one_percent("rising_floor", "cube_lift", 2.0 * (G + 2.0), 30..=120, &planted);
    let what = judged.expect_err(&format!("{AC3}: the weight alone passes the rise's 23.62 N"));
    assert!(what.contains("step 30"), "{AC3}: the failure names the rise's first judged step: {what}");
}

#[test]
fn ac4_the_cube_alone_reads_19_62_n_at_every_step_from_1_s_to_10_s_through_the_step_it_writes_rest() {
    let reply = baked(&alone(), 1200, json!([]));
    let rest = rest_step(&reply, "cube");
    let read = reading(&reply, "cube_floor");
    let judged = match rest {
        Some(r) => within_one_percent("sleep", "cube_floor", 2.0 * G, r.min(120)..=1200, &read),
        None => Err("the cube writes no rest row within 10 s".to_string()),
    };
    assert!(judged.is_ok(), "{AC4}: {judged:?}");
}

#[test]
fn ac4_a_planted_backend_reading_0_for_a_sleeping_body_fails_naming_the_rest_step() {
    let (net, reply) = net_newtons(&alone(), "cube", 1200, json!([]));
    let rest = rest_step(&reply, "cube").expect("the cube writes rest within 10 s");
    let planted: Vec<f64> = net
        .iter()
        .enumerate()
        .map(|(k, v)| if k >= rest { 0.0 } else { *v })
        .collect();
    let judged = within_one_percent("sleep", "cube_floor", 2.0 * G, rest.min(120)..=1200, &planted);
    let what = judged.expect_err(&format!("{AC4}: a reading of 0 while asleep passes"));
    assert!(what.contains(&format!("step {rest}")), "{AC4}: the failure names the rest step {rest}: {what}");
}

#[test]
fn ac4_a_cube_in_free_fall_and_a_with_the_body_never_touches_read_0_exactly() {
    let reply = baked(&apart(), 1200, json!([]));
    let fall = exactly_zero("apart", "faller_floor", 1..=120, &reading(&reply, "faller_floor"));
    let never = exactly_zero("apart", "cube_faller", 0..=1200, &reading(&reply, "cube_faller"));
    assert!(fall.is_ok() && never.is_ok(), "{AC4}: {fall:?} {never:?}");
}

#[test]
fn ac4_a_planted_reading_of_the_net_impulse_for_a_with_never_touched_fails_reading_0_exactly() {
    let (planted, _) = net_newtons(&apart(), "cube", 1200, json!([]));
    let judged = exactly_zero("apart", "cube_faller", 0..=1200, &planted);
    assert!(judged.is_err(), "{AC4}: the net impulse of a cube on the floor reads 0 for a body it never touches");
}

#[test]
fn ac5_a_40_n_level_on_the_lower_cubes_reading_writes_one_rising_crossing_within_3_steps_of_the_upper_cubes_contact_begin() {
    let reply = baked(&set_down(), 360, set_down_track());
    let judged = one_rising_crossing_near(first_touch(&reply, "lower", "upper"), &crossing_rows(&reply, "lower_floor"));
    assert!(judged.is_ok(), "{AC5}: {judged:?}");
}

#[test]
fn ac5_a_planted_level_on_the_net_impulse_fails_the_same_judge() {
    let (planted, reply) = net_newtons(&set_down(), "lower", 360, set_down_track());
    let judged = one_rising_crossing_near(first_touch(&reply, "lower", "upper"), &crossings_of(&planted, 40.0));
    assert!(judged.is_err(), "{AC5}: a level on the net impulse writes one rising crossing at the set-down");
}

#[test]
fn ac6_the_check_refuses_each_unsound_with_or_from_naming_the_output_and_passes_the_sound_one() {
    let clean = check::check(&stack(), caps::asked(&stack()), &roles::TABLE).map(|_| ());
    let mut failed: Vec<String> = clean
        .err()
        .map(|r| format!("the stack with three sound outputs is refused: {:?}", r.iter().map(|x| format!("{} at {}: {}", x.code, x.path, x.what)).collect::<Vec<_>>()))
        .into_iter()
        .collect();
    for (case, doc) in refused_worlds() {
        if let Err(e) = refuses_only(&refusals(&doc), "scale_bad", "scale_good") {
            failed.push(format!("{case}: {e}"));
        }
    }
    assert!(failed.is_empty(), "{AC6}: {failed:?}");
}

#[test]
fn ac6_a_planted_check_that_reads_no_output_fails_the_same_judge() {
    for (case, doc) in refused_worlds() {
        let planted = refusals(&without_outputs(&doc));
        assert!(
            refuses_only(&planted, "scale_bad", "scale_good").is_err(),
            "{AC6}: {case}: a check that never reads outputs passes"
        );
    }
}

#[test]
fn ac7_the_reading_is_in_the_bakes_outputs_at_the_frame_rate_and_a_seek_to_3_s_equals_playing() {
    let store = std::env::temp_dir().join(format!("acceptance-4234-{}", std::process::id()));
    std::fs::create_dir_all(&store).expect("a store folder");
    let dir = store.to_string_lossy().to_string();
    let at60 = answered(json!({"call": "bake", "world": stack(), "steps": 480, "frame_rate": "60/1", "store": dir}));
    let at120 = baked(&stack(), 480, json!([]));
    let play = at60["outputs"]["series"]["lower_floor"].as_array().cloned().unwrap_or_default();
    let fine = at120["outputs"]["series"]["lower_floor"].as_array().cloned().unwrap_or_default();
    let mut failed = Vec::new();
    if at60["outputs"]["frame_rate"] != "60/1" || at60["outputs"]["frames"] != 241 || play.len() != 241 {
        failed.push(format!("the 60/1 bake's outputs hold {} samples of lower_floor at {} over {} frames", play.len(), at60["outputs"]["frame_rate"], at60["outputs"]["frames"]));
    }
    if (0..play.len()).any(|j| fine.get(2 * j) != play.get(j)) {
        failed.push("a 60/1 frame's sample differs from the 120/1 bake's at its step".to_string());
    }
    let seek = answered(json!({"call": "seek", "world": stack(), "steps": 480, "frame_rate": "60/1", "store": dir, "frame": 180}));
    let hashes = at60["step_hashes"].as_array().cloned().unwrap_or_default();
    if let Err(e) = seek_matches_play(&play, &hashes, 180, 360, &seek, "lower_floor") {
        failed.push(e);
    }
    let _ = std::fs::remove_dir_all(&store);
    assert!(failed.is_empty(), "{AC7}: {failed:?}");
}

#[test]
fn ac7_worlds_with_no_contact_force_output_bake_the_merge_bases_step_hashes_and_bytes() {
    let now: BTreeMap<String, String> = unchanged_worlds()
        .into_iter()
        .map(|(name, w, steps, track)| (name.to_string(), bytes_reading(&baked(&w, steps, track))))
        .collect();
    if let Err(e) = as_at_base(&recorded(), &now) {
        panic!("{AC7}: {e}\nREADINGS {}", serde_json::to_string(&now).expect("readings serialize"));
    }
}

#[test]
fn ac7_a_planted_bake_at_5_substeps_fails_the_same_judge() {
    let now: BTreeMap<String, String> = unchanged_worlds()
        .into_iter()
        .map(|(name, mut w, steps, track)| {
            w["substeps"] = json!(5);
            (name.to_string(), bytes_reading(&baked(&w, steps, track)))
        })
        .collect();
    let recorded = recorded();
    assert!(as_at_base(&recorded, &now).is_err(), "{AC7}: a bake at 5 substeps reads as the merge base's");
}

#[test]
fn ac8_the_contact_force_fixtures_join_the_kit_once_and_rapier_passes_them() {
    let found = contact_force_fixtures();
    let all = kit::all();
    let mut failed = Vec::new();
    if found.is_empty() {
        failed.push("the kit holds no fixture whose world has a contact_force output".to_string());
    }
    for f in &found {
        let times = all.iter().filter(|x| x.name == f.name).count();
        if times != 1 {
            failed.push(format!("fixture {} is in the kit {times} times", f.name));
        }
    }
    for answer in [5.0 * G, 3.0 * G, G * 30f64.to_radians().cos(), 2.0 * (G + 2.0), 2.0 * G] {
        if !found.iter().any(|f| (f.answer - answer).abs() <= 0.005 * answer) {
            failed.push(format!("no contact_force fixture answers {answer:.3} N"));
        }
    }
    let report = on_rapier(&found);
    for r in report.results.iter().filter(|r| r["result"] != "pass") {
        failed.push(format!("{} on {}-{}: {}", r["fixture"], std::env::consts::OS, std::env::consts::ARCH, r["what"]));
    }
    assert!(failed.is_empty() && report.verdict() == "pass", "{AC8}: {failed:?}");
}

#[test]
fn ac8_a_planted_fixture_answering_the_net_impulse_19_62_n_for_the_stack_fails_through_the_kit() {
    let planted: Vec<kit::Fixture> = contact_force_fixtures()
        .into_iter()
        .filter(|f| (f.answer - 5.0 * G).abs() <= 0.005 * 5.0 * G)
        .map(|mut f| {
            f.answer = 2.0 * G;
            f
        })
        .collect();
    assert!(!planted.is_empty(), "{AC8}: the kit holds no contact_force fixture answering 49.05 N to plant");
    let report = on_rapier(&planted);
    assert!(
        report.results.iter().all(|r| r["result"] == "fail"),
        "{AC8}: a stack fixture answering 19.62 N passes: {:?}",
        report.results
    );
}
