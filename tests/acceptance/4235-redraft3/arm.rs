use std::ops::RangeInclusive;

use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const STEP_RATE: f64 = 120.0;
const STEPS: u64 = 360;
const THIRD_SECOND: RangeInclusive<u64> = 241..=360;
const RADIUS: f64 = 1.0;
const HINGE: [f64; 3] = [0.0, 0.0, 0.0];

fn quarter_turn_speed() -> f64 {
    std::f64::consts::FRAC_PI_2 * RADIUS
}

fn centripetal() -> f64 {
    quarter_turn_speed().powi(2) / RADIUS
}

fn bob_output(read: &str) -> Value {
    json!({"from": "bob", "read": read, "sample": 1})
}

fn arm_world(outputs: Value) -> Value {
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": STEP_RATE, "substeps": 4,
           "gravity": [0, 0, 0], "mode": "dynamic",
           "capacity": {"bodies": 32, "shapes": 32, "joints": 4, "contacts": 128, "particles": 0},
           "contact_materials": {"m": {"friction": 0, "restitution": 0, "density": 1000}},
           "shapes": {"arm": {"kind": "box", "half": [0.5, 0.05, 0.05]}, "bob": {"kind": "sphere", "radius": 0.05}},
           "bodies": {"arm": {"kind": "dynamic", "shapes": [{"shape": "arm", "contact_material": "m"}],
                              "pose": {"pos": [0.5, 0, 0]}, "sleep": false},
                      "bob": {"kind": "dynamic", "shapes": [{"shape": "bob", "contact_material": "m"}], "mass": 1,
                              "pose": {"pos": [RADIUS, 0, 0]}, "sleep": false}},
           "joints": {"pin": {"kind": "hinge", "a": "world", "b": "arm",
                              "frame_a": {"anchor": HINGE, "axis": [0, 1, 0]},
                              "frame_b": {"anchor": [-0.5, 0, 0], "axis": [0, 1, 0]},
                              "motor": {"mode": "velocity", "target": 90, "max_torque": 1000, "hz": 10}},
                      "end": {"kind": "fixed", "a": "arm", "b": "bob",
                              "frame_a": {"anchor": [0.5, 0, 0]}, "frame_b": {"anchor": [0, 0, 0]}}},
           "outputs": outputs})
}

fn baked(run: &Run, outputs: Value) -> Value {
    let call = json!({"call": "bake", "world": arm_world(outputs), "steps": STEPS, "frame_rate": "60/1"});
    run.answer(&call).expect("the runner answers a bake call")
}

fn rows_by_step(reply: &Value, oid: &str) -> Vec<(u64, Value)> {
    let rows = reply["outputs"]["series"][oid].as_array().cloned().unwrap_or_default();
    let first = rows.first().and_then(|r| r["t"].as_u64()).unwrap_or(1).max(1);
    rows.into_iter()
        .map(|r| (r["t"].as_u64().unwrap_or(0) / first, r["v"].clone()))
        .collect()
}

fn third_second(reply: &Value, oid: &str) -> Vec<(u64, Value)> {
    rows_by_step(reply, oid)
        .into_iter()
        .filter(|(k, _)| THIRD_SECOND.contains(k))
        .collect()
}

fn vector(v: &Value) -> [f64; 3] {
    [0, 1, 2].map(|i| v[i].as_f64().unwrap_or(f64::NAN))
}

fn degrees_between(a: [f64; 3], b: [f64; 3]) -> f64 {
    let dot: f64 = (0..3).map(|i| a[i] * b[i]).sum();
    let len = |v: [f64; 3]| v.iter().map(|x| x * x).sum::<f64>().sqrt();
    (dot / (len(a) * len(b))).clamp(-1.0, 1.0).acos().to_degrees()
}

fn outside(read: f64, expected: f64, share: f64) -> bool {
    read.is_nan() || (read - expected).abs() > share * expected
}

fn speed_failures(run: &Run) -> Vec<String> {
    let reply = baked(run, json!({"speed": bob_output("speed")}));
    if reply["ok"] != true {
        return vec![format!("the bake is refused: {reply}")];
    }
    let rows = third_second(&reply, "speed");
    let mut failures = Vec::new();
    if rows.len() != THIRD_SECOND.count() {
        failures.push(format!("output speed holds {} rows in steps 241..=360", rows.len()));
    }
    let expected = quarter_turn_speed();
    for (k, v) in rows {
        let read = v.as_f64().unwrap_or(f64::NAN);
        if outside(read, expected, 0.005) {
            failures.push(format!("output speed at step {k} reads {read:.5} where {expected:.5} is expected"));
        }
    }
    failures
}

fn acceleration_failures(run: &Run) -> Vec<String> {
    let outputs = json!({"acceleration": bob_output("acceleration"),
                         "acceleration_size": bob_output("acceleration_size"),
                         "position": bob_output("position")});
    let reply = baked(run, outputs);
    if reply["ok"] != true {
        return vec![format!("the bake is refused: {reply}")];
    }
    let sizes = third_second(&reply, "acceleration_size");
    let vectors = third_second(&reply, "acceleration");
    let positions = third_second(&reply, "position");
    let mut failures = Vec::new();
    for (oid, n) in [("acceleration_size", sizes.len()), ("acceleration", vectors.len()), ("position", positions.len())] {
        if n != THIRD_SECOND.count() {
            failures.push(format!("output {oid} holds {n} rows in steps 241..=360"));
        }
    }
    let expected = centripetal();
    for (k, v) in &sizes {
        let read = v.as_f64().unwrap_or(f64::NAN);
        if outside(read, expected, 0.02) {
            failures.push(format!("output acceleration_size at step {k} reads {read:.4} where {expected:.4} is expected"));
        }
    }
    for ((k, a), (_, p)) in vectors.iter().zip(&positions) {
        let a = vector(a);
        let p = vector(p);
        let to_hinge = [0, 1, 2].map(|i| HINGE[i] - p[i]);
        let off = degrees_between(a, to_hinge);
        if off.is_nan() || off > 2.0 {
            failures.push(format!("output acceleration at step {k} reads {a:?}, {off:.3}° from the hinge where at most 2° is expected"));
        }
    }
    failures
}

#[test]
fn the_body_on_the_arm_moves_at_a_quarter_turn_a_second_at_every_step_of_its_third_second() {
    let run = Run::new(None).expect("the runner with no planted fault");
    let failures = speed_failures(&run);
    assert!(failures.is_empty(), "{failures:#?}");
}

#[test]
fn the_body_on_the_arm_reads_v_squared_over_r_toward_the_hinge_at_every_step_of_its_third_second() {
    let run = Run::new(None).expect("the runner with no planted fault");
    let failures = acceleration_failures(&run);
    assert!(failures.is_empty(), "{failures:#?}");
}

#[test]
fn a_reading_over_the_frame_in_place_of_the_step_fails_naming_the_output_and_both_values() {
    let run = Run::new(Some("acceleration_over_frame"))
        .expect("the runner with the acceleration_over_frame fault planted");
    let failures = acceleration_failures(&run);
    let named = failures.iter().any(|f| {
        f.starts_with("output acceleration_size at step ")
            && f.contains(" reads 1.2")
            && f.contains("where 2.4674 is expected")
    });
    assert!(named, "{failures:#?}");
}
