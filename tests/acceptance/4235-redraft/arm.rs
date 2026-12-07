use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const STEP_RATE: usize = 120;
const HINGE: [f64; 3] = [0.0, 1.0, 0.0];
const V_SQUARED_OVER_R: f64 = 2.467;

fn arm_world(outputs: Value) -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": STEP_RATE, "substeps": 4, "gravity": [0, 0, 0],
        "seed": 4235, "mode": "dynamic", "capacity": {"bodies": 4, "shapes": 4, "joints": 4, "contacts": 16, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0, "restitution": 0, "density": 1000}},
        "shapes": {"ball": {"kind": "sphere", "radius": 0.1}},
        "bodies": {"ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}],
                            "pose": {"pos": [1, 1, 0]}, "mass": 1, "sleep": false}},
        "joints": {"arm": {"kind": "hinge", "a": "world", "b": "ball",
                           "frame_a": {"anchor": HINGE, "axis": [0, 1, 0]},
                           "frame_b": {"anchor": [-1, 0, 0], "axis": [0, 1, 0]},
                           "motor": {"mode": "velocity", "target": 90, "max_torque": 1000, "hz": 10}}},
        "outputs": outputs
    })
}

fn bake_three_seconds(outputs: Value) -> Value {
    let run = Run::new(None).expect("the unplanted runner");
    let call = json!({"call": "bake", "world": arm_world(outputs), "steps": 3 * STEP_RATE, "frame_rate": "60/1"});
    let reply = run.answer(&call).expect("a reply to bake");
    assert_eq!(reply["ok"], json!(true), "{reply}");
    reply
}

fn third_second_rows(reply: &Value, output: &str) -> Vec<Value> {
    let rows = reply["outputs"]["series"][output].as_array().cloned().unwrap_or_default();
    assert_eq!(rows.len(), 3 * STEP_RATE, "{output} has one row a step: {}", json!(rows));
    rows[2 * STEP_RATE..].to_vec()
}

fn vector(row: &Value) -> [f64; 3] {
    [0, 1, 2].map(|i| row["v"][i].as_f64().unwrap_or(f64::NAN))
}

fn length(v: [f64; 3]) -> f64 {
    v.iter().map(|x| x * x).sum::<f64>().sqrt()
}

fn from_body_to_hinge(row: &Value) -> [f64; 3] {
    let p = vector(row);
    [0, 1, 2].map(|i| HINGE[i] - p[i])
}

fn degrees_between(a: [f64; 3], b: [f64; 3]) -> f64 {
    let dot: f64 = (0..3).map(|i| a[i] * b[i]).sum();
    (dot / (length(a) * length(b))).clamp(-1.0, 1.0).acos().to_degrees()
}

#[test]
fn the_hinge_motor_turns_the_body_at_90_degrees_a_second_on_a_1_m_arm_through_its_third_second() {
    let reply = bake_three_seconds(json!({
        "pace": {"from": "ball", "read": "speed", "sample": 1},
        "at": {"from": "ball", "read": "position", "sample": 1}}));
    let quarter_turn_a_second = std::f64::consts::FRAC_PI_2;
    for (pace, at) in third_second_rows(&reply, "pace").iter().zip(third_second_rows(&reply, "at")) {
        let speed = pace["v"].as_f64().unwrap_or(f64::NAN);
        let arm = length(from_body_to_hinge(&at));
        assert!((speed - quarter_turn_a_second).abs() <= 0.01 * quarter_turn_a_second, "t {}: {speed} m/s, not π/2 within 1%", pace["t"]);
        assert!((arm - 1.0).abs() <= 0.01, "t {}: the arm is {arm} m, not 1 m within 1 cm", at["t"]);
    }
}

#[test]
fn the_body_on_the_turning_arm_reads_v_squared_over_r_toward_the_hinge_at_every_step_of_its_third_second() {
    let reply = bake_three_seconds(json!({
        "accel": {"from": "ball", "read": "acceleration", "sample": 1},
        "size": {"from": "ball", "read": "acceleration_size", "sample": 1},
        "at": {"from": "ball", "read": "position", "sample": 1}}));
    let accel = third_second_rows(&reply, "accel");
    let size = third_second_rows(&reply, "size");
    let at = third_second_rows(&reply, "at");
    for ((a, s), p) in accel.iter().zip(&size).zip(&at) {
        let t = &a["t"];
        let a_vec = vector(a);
        let a_size = s["v"].as_f64().unwrap_or(f64::NAN);
        let to_hinge = from_body_to_hinge(p);
        let off = degrees_between(a_vec, to_hinge);
        assert!((length(a_vec) - V_SQUARED_OVER_R).abs() <= 0.02 * V_SQUARED_OVER_R, "t {t}: acceleration {a_vec:?} is {} m/s², not 2.467 within 2%", length(a_vec));
        assert!((a_size - V_SQUARED_OVER_R).abs() <= 0.02 * V_SQUARED_OVER_R, "t {t}: acceleration_size reads {a_size} m/s², not 2.467 within 2%");
        assert!(off <= 2.0, "t {t}: acceleration {a_vec:?} is {off}° off the way to the hinge, {to_hinge:?}");
    }
}
