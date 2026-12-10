use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const G: f64 = 9.81;
const STEP_FLICKS: i64 = 5_880_000;
const SLOPE_ACCELERATION: f64 = 3.206;
const ARM_ACCELERATION: f64 = 2.467;
const LAUNCH_STAMP: u64 = 60;
const LAUNCH_STEP: i64 = 61;
const FREE_FALL_STEPS: i64 = 240;

type Rows = Vec<(i64, Vec<f64>)>;

fn runner() -> Run {
    Run::new(None).expect("the runner builds")
}

fn planted_runner(name: &str) -> Run {
    Run::new(Some(name)).unwrap_or_else(|| panic!("the runner plants the wrong program {name}"))
}

fn answer(run: &Run, call: Value) -> Value {
    run.answer(&call).expect("the runner answers the call")
}

fn world(parts: Value) -> Value {
    let mut w = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
                       "gravity": [0, -G, 0], "seed": 4235, "mode": "dynamic",
                       "capacity": {"bodies": 8, "shapes": 8, "joints": 64, "contacts": 1024, "particles": 1024}});
    for (k, v) in parts.as_object().into_iter().flatten() {
        w[k] = v.clone();
    }
    w
}

fn material(friction: f64) -> Value {
    json!({"friction": friction, "restitution": 0, "density": 1000})
}

fn per_step(from: &str, read: &str) -> Value {
    json!({"from": from, "read": read, "sample": 1})
}

fn free_fall_world() -> Value {
    world(json!({
        "contact_materials": {"m": material(0.5)},
        "shapes": {"ball": {"kind": "sphere", "radius": 0.1}},
        "bodies": {"ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}],
                            "pose": {"pos": [0, 50, 0]}, "mass": 1, "sleep": false}},
        "outputs": {
            "fall_acceleration": per_step("ball", "acceleration"),
            "fall_acceleration_size": per_step("ball", "acceleration_size"),
            "fall_force": {"expr": "m * a", "unit": "N", "sample": 1,
                           "reads": {"m": {"from": "ball", "read": "mass"}, "a": {"from": "ball", "read": "acceleration_size"}}}
        }
    }))
}

fn slope_world() -> Value {
    let th = 30f64.to_radians();
    let (s, c) = (th.sin(), th.cos());
    world(json!({
        "contact_materials": {"m": material(0.2)},
        "shapes": {"block": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "ramp": {"kind": "box", "half": [10, 0.1, 2]}},
        "bodies": {
            "ramp": {"kind": "static", "shapes": [{"shape": "ramp", "contact_material": "m"}],
                     "pose": {"pos": [-0.1 * s, -0.1 * c, 0], "rot": [0, 0, -30]}},
            "block": {"kind": "dynamic", "shapes": [{"shape": "block", "contact_material": "m"}],
                      "pose": {"pos": [0.25 * s, 0.25 * c, 0], "rot": [0, 0, -30]}, "mass": 1, "sleep": false}
        },
        "outputs": {"slide_acceleration": per_step("block", "acceleration")}
    }))
}

fn arm_world(outputs: Value) -> Value {
    world(json!({
        "contact_materials": {"m": material(0.0)},
        "shapes": {"bob": {"kind": "sphere", "radius": 0.05}},
        "bodies": {"bob": {"kind": "dynamic", "shapes": [{"shape": "bob", "contact_material": "m"}],
                           "pose": {"pos": [1, 2, 0]}, "mass": 1, "sleep": false}},
        "joints": {"pivot": {"kind": "hinge", "a": "world", "b": "bob",
                             "frame_a": {"anchor": [0, 2, 0], "axis": [0, 1, 0]},
                             "frame_b": {"anchor": [-1, 0, 0], "axis": [0, 1, 0]},
                             "motor": {"mode": "velocity", "target": 90, "max_torque": 1000, "hz": 10}}},
        "checkpoint": {"every": 60},
        "outputs": outputs
    }))
}

fn launch_world() -> Value {
    world(json!({
        "contact_materials": {"m": material(0.5)},
        "shapes": {"block": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "floor": {"kind": "box", "half": [30, 0.1, 30]}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}},
            "block": {"kind": "dynamic", "shapes": [{"shape": "block", "contact_material": "m"}],
                      "pose": {"pos": [-10, 0.25, 0]}, "mass": 1, "sleep": false}
        },
        "inputs": {"kick": {"kind": "launch", "targets": ["block"]}},
        "outputs": {"kick_acceleration": per_step("block", "acceleration")}
    }))
}

fn refusal_world(from: &str) -> Value {
    world(json!({
        "contact_materials": {"m": material(0.5), "cloth": {"friction": 0.5, "restitution": 0, "density": 100}},
        "shapes": {"block": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "floor": {"kind": "box", "half": [10, 0.1, 10]},
                   "bob": {"kind": "sphere", "radius": 0.05}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}},
            "block": {"kind": "dynamic", "shapes": [{"shape": "block", "contact_material": "m"}], "pose": {"pos": [3, 0.25, 0]}, "mass": 1},
            "bob": {"kind": "dynamic", "shapes": [{"shape": "bob", "contact_material": "m"}], "pose": {"pos": [1, 4, 0]}, "mass": 1}
        },
        "joints": {"pivot": {"kind": "hinge", "a": "world", "b": "bob",
                             "frame_a": {"anchor": [0, 4, 0], "axis": [0, 1, 0]},
                             "frame_b": {"anchor": [-1, 0, 0], "axis": [0, 1, 0]}}},
        "soft": {"rope": {"kind": "soft@1", "shape": "rope", "from": [-1, 3, 2], "to": [1, 3, 2], "particles": 20, "edges": "chain",
                          "masses": {"default": 0.05}, "stretch": {"hz": 30, "damping_ratio": 0.5},
                          "bend": {"hz": 1, "damping_ratio": 0.5}, "damping": 0.5, "contact_material": "cloth"}},
        "outputs": {"probe": {"from": from, "read": "acceleration"}}
    }))
}

fn bake(run: &Run, w: &Value, steps: u64, frame_rate: &str, extra: Value) -> Value {
    let mut call = json!({"call": "bake", "world": w, "steps": steps, "frame_rate": frame_rate});
    for (k, v) in extra.as_object().into_iter().flatten() {
        call[k] = v.clone();
    }
    answer(run, call)
}

fn numbers(v: &Value) -> Option<Vec<f64>> {
    match v {
        Value::Number(n) => n.as_f64().map(|x| vec![x]),
        Value::Array(a) => a.iter().map(Value::as_f64).collect(),
        _ => None,
    }
}

fn rows_of(reply: &Value, id: &str) -> Result<Rows, String> {
    if reply["ok"] != json!(true) {
        return Err(format!("the bake is refused, not baked: {reply}"));
    }
    let series = reply["outputs"]["series"][id]
        .as_array()
        .ok_or_else(|| format!("outputs.series.{id} is {}, not a list of rows", reply["outputs"]["series"][id]))?;
    series
        .iter()
        .map(|r| {
            let t = r["t"].as_i64().filter(|t| t % STEP_FLICKS == 0);
            match (t, numbers(&r["v"])) {
                (Some(t), Some(v)) => Ok((t / STEP_FLICKS, v)),
                _ => Err(format!("outputs.series.{id} holds {r}, not a row {{t, v}} at a whole step")),
            }
        })
        .collect()
}

fn rows_in(rows: &Rows, first: i64, last: i64, id: &str, failures: &mut Vec<String>) -> Rows {
    let kept: Rows = rows.iter().filter(|(k, _)| (first..=last).contains(k)).cloned().collect();
    for k in first..=last {
        if !kept.iter().any(|(s, _)| *s == k) {
            failures.push(format!("output {id} has no row at step {k}"));
        }
    }
    kept
}

fn length(v: &[f64]) -> f64 {
    v.iter().map(|x| x * x).sum::<f64>().sqrt()
}

fn angle_deg(a: &[f64], b: &[f64]) -> f64 {
    let dot: f64 = a.iter().zip(b).map(|(x, y)| x * y).sum();
    (dot / (length(a) * length(b))).clamp(-1.0, 1.0).acos().to_degrees()
}

fn show_every_tenth(id: &str, rows: &Rows) {
    for (k, v) in rows.iter().filter(|(k, _)| k % 12 == 0) {
        println!("{id} at {:.1} s (step {k}): {v:?}", *k as f64 / 120.0);
    }
}

fn free_fall_failures(run: &Run) -> Vec<String> {
    let reply = bake(run, &free_fall_world(), FREE_FALL_STEPS as u64, "60/1", json!({}));
    let mut failures = Vec::new();
    for id in ["fall_acceleration", "fall_acceleration_size"] {
        let rows = match rows_of(&reply, id) {
            Ok(rows) => rows,
            Err(e) => return vec![e],
        };
        show_every_tenth(id, &rows);
        for (k, v) in rows_in(&rows, 1, FREE_FALL_STEPS, id, &mut failures) {
            let right = match v.as_slice() {
                [x, y, z] if id == "fall_acceleration" => {
                    x.abs() <= 0.001 * G && z.abs() <= 0.001 * G && (y + G).abs() <= 0.001 * G
                }
                [size] if id == "fall_acceleration_size" => (size - G).abs() <= 0.001 * G,
                _ => false,
            };
            if !right {
                let want = if id == "fall_acceleration" { "(0, -9.81, 0) m/s²" } else { "9.81 m/s²" };
                let got: Vec<String> = v.iter().map(|x| format!("{x:.4}")).collect();
                failures.push(format!("output {id} reads ({}) m/s² at step {k}, where {want} is expected within 0.1%", got.join(", ")));
            }
        }
    }
    failures
}

fn slope_failures(run: &Run) -> Vec<String> {
    let id = "slide_acceleration";
    let reply = bake(run, &slope_world(), 240, "120/1", json!({}));
    let rows = match rows_of(&reply, id) {
        Ok(rows) => rows,
        Err(e) => return vec![e],
    };
    show_every_tenth(id, &rows);
    let th = 30f64.to_radians();
    let want = [SLOPE_ACCELERATION * th.cos(), -SLOPE_ACCELERATION * th.sin(), 0.0];
    let mut failures = Vec::new();
    for (k, v) in rows_in(&rows, 121, 240, id, &mut failures) {
        let off: Vec<f64> = v.iter().zip(want).map(|(a, b)| a - b).collect();
        if v.len() != 3 || length(&off) > 0.03 * SLOPE_ACCELERATION {
            failures.push(format!("output {id} reads {v:?} m/s² at step {k}, where {want:?} (3.206 m/s² down the slope) is expected within 3%"));
        }
    }
    failures
}

fn arm_failures(run: &Run) -> Vec<String> {
    let w = arm_world(json!({"arm_acceleration": per_step("bob", "acceleration"), "arm_position": per_step("bob", "position")}));
    let reply = bake(run, &w, 360, "120/1", json!({}));
    let (accelerations, positions) = match (rows_of(&reply, "arm_acceleration"), rows_of(&reply, "arm_position")) {
        (Ok(a), Ok(p)) => (a, p),
        (Err(e), _) | (_, Err(e)) => return vec![e],
    };
    show_every_tenth("arm_acceleration", &accelerations);
    let mut failures = Vec::new();
    for (k, a) in rows_in(&accelerations, 241, 360, "arm_acceleration", &mut failures) {
        let Some((_, p)) = positions.iter().find(|(s, _)| *s == k) else {
            failures.push(format!("output arm_position has no row at step {k}"));
            continue;
        };
        let toward_hinge = [-p[0], 2.0 - p[1], -p[2]];
        let size = length(&a);
        let off = angle_deg(&a, &toward_hinge);
        if a.len() != 3 || (size - ARM_ACCELERATION).abs() > 0.02 * ARM_ACCELERATION || off.is_nan() || off > 2.0 {
            failures.push(format!("output arm_acceleration reads {a:?} m/s² at step {k}: {size:.4} m/s², {off:.2}° from the hinge, where 2.467 m/s² pointing at the hinge within 2% and 2° is expected"));
        }
    }
    failures
}

fn launch_failures(run: &Run) -> Vec<String> {
    let id = "kick_acceleration";
    let track = json!([{"step": LAUNCH_STAMP, "kind": "launch", "target": "block", "data": {"linear": [5, 0, 0]}}]);
    let reply = bake(run, &launch_world(), 120, "120/1", json!({"track": track}));
    let rows = match rows_of(&reply, id) {
        Ok(rows) => rows,
        Err(e) => return vec![e],
    };
    let mut failures = Vec::new();
    let kept = rows_in(&rows, LAUNCH_STEP, LAUNCH_STEP + 1, id, &mut failures);
    for (k, v) in kept {
        println!("{id} at step {k}: {v:?}");
        if k == LAUNCH_STEP && (v.len() != 3 || v.iter().any(|x| x.abs() > 1e-6)) {
            failures.push(format!("output {id} reads {v:?} m/s² at step {k}, the launch's step, where 0 is expected"));
        }
        let friction = -0.5 * G;
        let forces_alone = v.len() == 3
            && (v[0] - friction).abs() <= 0.03 * friction.abs()
            && v[1].abs() <= 0.15
            && v[2].abs() <= 0.15;
        if k == LAUNCH_STEP + 1 && !forces_alone {
            failures.push(format!("output {id} reads {v:?} m/s² at step {k}, the step after the launch, where the friction's alone, ({friction:.3}, 0, 0) m/s², is expected"));
        }
    }
    failures
}

fn scratch_store(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-4235-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

#[test]
fn free_fall_reads_g_and_its_size_at_every_step() {
    let failures = free_fall_failures(&runner());
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn planted_acceleration_over_frame_fails_the_free_fall_naming_the_output_and_both_values() {
    let failures = free_fall_failures(&planted_runner("acceleration_over_frame"));
    println!("{}", failures.join("\n"));
    assert!(
        failures.iter().any(|f| f.contains("fall_acceleration") && f.contains("4.90") && f.contains("9.81")),
        "the planted program reading half of g is caught, naming the output, 4.905 and 9.81: {failures:?}"
    );
}

#[test]
fn box_on_a_30_degree_slope_reads_3_206_down_the_slope_in_its_second_second() {
    let failures = slope_failures(&runner());
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn body_on_a_motor_turned_arm_reads_v_squared_over_r_toward_the_hinge_in_its_third_second() {
    let failures = arm_failures(&runner());
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn launch_step_reads_zero_and_the_step_after_reads_the_forces_alone() {
    let failures = launch_failures(&runner());
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn planted_acceleration_across_launch_fails_naming_the_launch_step() {
    let failures = launch_failures(&planted_runner("acceleration_across_launch"));
    println!("{}", failures.join("\n"));
    assert!(
        failures.iter().any(|f| f.contains(&format!("step {LAUNCH_STEP}"))),
        "the planted program reading 600 m/s² across the launch is caught, naming step {LAUNCH_STEP}: {failures:?}"
    );
}

#[test]
fn expr_of_mass_times_acceleration_size_reads_9_81_newtons() {
    let id = "fall_force";
    let reply = bake(&runner(), &free_fall_world(), FREE_FALL_STEPS as u64, "60/1", json!({}));
    let rows = rows_of(&reply, id).unwrap_or_else(|e| panic!("{e}"));
    show_every_tenth(id, &rows);
    let mut failures = Vec::new();
    for (k, v) in rows_in(&rows, 1, FREE_FALL_STEPS, id, &mut failures) {
        if v.len() != 1 || (v[0] - G).abs() > 0.001 * G {
            failures.push(format!("output {id} reads {v:?} N at step {k}, where 9.81 N is expected within 0.1%"));
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn check_refuses_acceleration_from_a_static_body_a_soft_body_and_a_joint_naming_the_output() {
    let run = runner();
    let errors_naming_probe = |from: &str| -> Vec<Value> {
        let reply = answer(&run, json!({"call": "check", "world": refusal_world(from)}));
        assert_eq!(reply["ok"], json!(true), "the check of acceleration from {from} answers: {reply}");
        let issues = reply["issues"].as_array().cloned().unwrap_or_else(|| panic!("the check lists its issues: {reply}"));
        println!("acceleration from {from}: {issues:?}");
        issues
            .into_iter()
            .filter(|i| i["severity"] == json!("error"))
            .filter(|i| {
                i["path"].as_str().is_some_and(|p| p == "outputs/probe" || p.starts_with("outputs/probe/"))
                    || i["ids"].as_array().is_some_and(|ids| ids.contains(&json!("probe")))
            })
            .collect()
    };
    let dynamic = errors_naming_probe("block");
    assert!(dynamic.is_empty(), "acceleration from the dynamic body is taken: {dynamic:?}");
    for from in ["floor", "rope", "pivot"] {
        assert!(!errors_naming_probe(from).is_empty(), "acceleration from {from} is refused, naming the output probe");
    }
}

#[test]
fn world_without_acceleration_bakes_the_merge_base_bytes() {
    let w = world(json!({
        "contact_materials": {"m": material(0.5)},
        "shapes": {"ball": {"kind": "sphere", "radius": 0.1}},
        "bodies": {"ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}],
                            "pose": {"pos": [0, 50, 0]}, "mass": 1, "sleep": false}},
        "outputs": {"fall_velocity": {"from": "ball", "read": "velocity"},
                    "fall_speed": {"from": "ball", "read": "speed", "sample": 12}}
    }));
    let store = scratch_store("bytes");
    let reply = bake(&runner(), &w, 240, "60/1", json!({"store": store.to_str().expect("the store path is text")}));
    assert_eq!(reply["ok"], json!(true), "the world is baked: {reply}");
    let key = reply["key"].as_str().expect("the bake names its key");
    let bytes = std::fs::read(store.join(format!("{key}.json"))).expect("the store keeps the bake's record");
    let _ = std::fs::remove_dir_all(&store);
    let got = sha256_hex(&bytes);
    println!("bake record sha256: {got}");
    assert_eq!(got, include_str!("base-bake.sha256").trim(), "the bake's record bytes equal the merge base's");
}

#[test]
fn seek_to_2_s_equals_playing_the_acceleration_reading() {
    let w = arm_world(json!({"arm_acceleration": {"from": "bob", "read": "acceleration"}}));
    let store = scratch_store("seek");
    let dir = store.to_str().expect("the store path is text");
    let run = runner();
    let played = bake(&run, &w, 360, "60/1", json!({"store": dir}));
    let sought = answer(&run, json!({"call": "seek", "world": w, "steps": 360, "store": dir, "frame": 120, "frame_rate": "60/1"}));
    let _ = std::fs::remove_dir_all(&store);
    assert_eq!(played["ok"], json!(true), "the arm is baked: {played}");
    assert_eq!(sought["ok"], json!(true), "the seek answers: {sought}");
    let at_2_s = &played["outputs"]["series"]["arm_acceleration"][120];
    println!("played at 2 s: {at_2_s}; sought: {}", sought["outputs"]["arm_acceleration"]);
    assert!(numbers(at_2_s).is_some_and(|v| v.len() == 3), "the bake reads a vector at 2 s: {at_2_s}");
    assert_eq!(&sought["outputs"]["arm_acceleration"], at_2_s, "the seek to 2 s reads what playing reads there");
}
