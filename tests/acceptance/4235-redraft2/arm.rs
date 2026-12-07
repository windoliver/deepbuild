use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const CRITERION: &str = "AC3 #4235.4d9496d5";
const FLICKS_PER_SECOND: i64 = 705_600_000;
const STEP_RATE: i64 = 120;
const STEP_FLICKS: i64 = FLICKS_PER_SECOND / STEP_RATE;
const HINGE: [f64; 3] = [0.0, 2.0, 0.0];
const V_SQUARED_OVER_R: f64 = 2.467;

fn arm_world() -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": STEP_RATE, "substeps": 4,
        "gravity": [0, 0, 0], "mode": "dynamic",
        "capacity": {"bodies": 4, "shapes": 4, "joints": 1, "contacts": 16, "particles": 0},
        "contact_materials": {"m": {"friction": 0, "restitution": 0, "density": 1000}},
        "shapes": {"bob": {"kind": "sphere", "radius": 0.05}},
        "bodies": {"bob": {"kind": "dynamic", "shapes": [{"shape": "bob", "contact_material": "m"}],
                           "pose": {"pos": [1, 2, 0]}, "mass": 1, "sleep": false}},
        "joints": {"arm": {"kind": "hinge", "a": "world", "b": "bob",
                           "frame_a": {"anchor": HINGE, "axis": [0, 1, 0]},
                           "frame_b": {"anchor": [-1, 0, 0], "axis": [0, 1, 0]},
                           "motor": {"mode": "velocity", "target": 90, "max_torque": 1000, "hz": 10}}},
        "outputs": {
            "acceleration": {"from": "bob", "read": "acceleration", "sample": 1},
            "acceleration_size": {"from": "bob", "read": "acceleration_size", "sample": 1},
            "position": {"from": "bob", "read": "position", "sample": 1}
        }
    })
}

fn bake_the_arm_for_three_seconds() -> Value {
    let run = Run::new(None).expect("the reference runner");
    let call = json!({"call": "bake", "world": arm_world(), "steps": 3 * STEP_RATE, "frame_rate": "60/1"});
    let reply = run.answer(&call).expect("a reply to the bake call");
    assert_eq!(
        reply["ok"],
        json!(true),
        "{CRITERION}: the bake of the 1 kg body on a 1 m arm turned at 90°/s is refused: {reply}"
    );
    reply
}

fn third_second_rows(reply: &Value, output: &str) -> Vec<(i64, Value)> {
    let rows = reply["outputs"]["series"][output].as_array().cloned().unwrap_or_default();
    let kept: Vec<(i64, Value)> = rows
        .iter()
        .filter_map(|r| Some((r["t"].as_i64()?, r["v"].clone())))
        .filter(|(t, _)| *t > 2 * FLICKS_PER_SECOND && *t <= 3 * FLICKS_PER_SECOND)
        .collect();
    assert_eq!(
        kept.len(),
        STEP_RATE as usize,
        "{CRITERION}: output {output} has {} rows in the third second (2 s < t ≤ 3 s), not one at each of its {STEP_RATE} steps",
        kept.len()
    );
    kept
}

fn vector_of(v: &Value) -> [f64; 3] {
    let part = |i: usize| v.get(i).and_then(Value::as_f64).unwrap_or(f64::NAN);
    [part(0), part(1), part(2)]
}

fn length_of(v: [f64; 3]) -> f64 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}

fn degrees_between(a: [f64; 3], b: [f64; 3]) -> f64 {
    let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    (dot / (length_of(a) * length_of(b))).clamp(-1.0, 1.0).acos().to_degrees()
}

fn within_two_percent_of_v_squared_over_r(size: f64) -> bool {
    ((size - V_SQUARED_OVER_R) / V_SQUARED_OVER_R).abs() <= 0.02
}

#[test]
fn ac3_the_arm_body_reads_an_acceleration_of_v_squared_over_r_pointing_at_the_hinge_at_every_step_of_its_third_second() {
    let reply = bake_the_arm_for_three_seconds();
    let accelerations = third_second_rows(&reply, "acceleration");
    let positions = third_second_rows(&reply, "position");
    let mut wrong = Vec::new();
    for ((t, a), (_, p)) in accelerations.iter().zip(&positions) {
        let a = vector_of(a);
        let p = vector_of(p);
        let to_hinge = [HINGE[0] - p[0], HINGE[1] - p[1], HINGE[2] - p[2]];
        let size = length_of(a);
        let off = degrees_between(a, to_hinge);
        if !(within_two_percent_of_v_squared_over_r(size) && off <= 2.0) {
            wrong.push(format!(
                "step {}: acceleration {a:?} of {size:.4} m/s², {off:.3}° from the direction to the hinge {to_hinge:?}",
                t / STEP_FLICKS
            ));
        }
    }
    assert!(
        wrong.is_empty(),
        "{CRITERION}: at {} of the {STEP_RATE} steps of its third second the 1 kg body on a 1 m arm turned at 90°/s reads an acceleration more than 2% off v² ÷ r = {V_SQUARED_OVER_R} m/s² or more than 2° off the direction to the hinge: {}",
        wrong.len(),
        wrong.join("; ")
    );
}

#[test]
fn ac3_the_arm_body_reads_an_acceleration_size_of_v_squared_over_r_at_every_step_of_its_third_second() {
    let reply = bake_the_arm_for_three_seconds();
    let wrong: Vec<String> = third_second_rows(&reply, "acceleration_size")
        .iter()
        .map(|(t, v)| (t / STEP_FLICKS, v.as_f64().unwrap_or(f64::NAN)))
        .filter(|(_, size)| !within_two_percent_of_v_squared_over_r(*size))
        .map(|(step, size)| format!("step {step}: {size:.4} m/s²"))
        .collect();
    assert!(
        wrong.is_empty(),
        "{CRITERION}: at {} of the {STEP_RATE} steps of its third second the 1 kg body on a 1 m arm turned at 90°/s reads an acceleration_size more than 2% off v² ÷ r = {V_SQUARED_OVER_R} m/s²: {}",
        wrong.len(),
        wrong.join("; ")
    );
}
