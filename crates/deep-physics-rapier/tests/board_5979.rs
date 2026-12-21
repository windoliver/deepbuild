use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const LEFT: f64 = 1.5;
const PLACES: [(f64, f64); 5] = [
    (0.0, 20.0),
    (1.288, 20.0),
    (0.0, 25.2),
    (0.5, 22.0),
    (5.0, 50.0),
];

fn last_on_a_wide_ground(bodies: Value, inputs: Value, steps: u32, track: Value) -> Value {
    let mut bodies = bodies;
    bodies["ground"] = json!({"kind": "static", "shapes": [{"shape": "ground", "contact_material": "m"}],
                              "pose": {"pos": [-15, -0.5, 60]}});
    let world = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
        "gravity": [0, -9.81, 0], "mode": "dynamic",
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 64, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
        "shapes": {
            "capsule": {"kind": "capsule", "radius": 0.3, "half_height": 0.6},
            "hull": {"kind": "box", "half": [0.9, 0.5, 2]},
            "ground": {"kind": "box", "half": [60, 0.5, 110]}
        },
        "bodies": bodies, "inputs": inputs
    });
    let call =
        json!({"call": "bake", "world": world, "steps": steps, "track": track, "read": ["hero"]});
    let reply = Run::new(None).unwrap().answer(&call).unwrap();
    let states = reply["bodies"]["hero"].as_array();
    states
        .unwrap_or_else(|| panic!("{reply}"))
        .last()
        .unwrap()
        .clone()
}

fn hero(x: f64, z: f64, character: Value) -> Value {
    json!({"kind": "character", "shapes": [{"shape": "capsule", "contact_material": "m"}],
           "pose": {"pos": [x, 0.91, z]}, "character": character})
}

#[test]
fn a_leave_on_a_wide_ground_steps_out_at_the_first_open_exit() {
    let leaves_at = |&(x, z): &(f64, f64)| {
        let anchor = |x: f64| json!([x, 0.4, 0]);
        let board = json!({"board": {"seat": "seat", "exits": ["left", "right"]}});
        let bodies = json!({
            "cart": {"kind": "dynamic", "shapes": [{"shape": "hull", "contact_material": "m"}],
                     "pose": {"pos": [x, 0.5, z]},
                     "anchors": {"seat": [0, 1, 0], "left": anchor(LEFT), "right": anchor(-LEFT)}},
            "hero": hero(x + LEFT + 0.5, z, board)
        });
        let inputs = json!({"board": {"kind": "board", "targets": ["hero"]},
                            "leave": {"kind": "leave", "targets": ["hero"]}});
        let track = json!([
            {"step": 0, "kind": "board", "target": "hero", "data": {"body": "cart"}},
            {"step": 20, "kind": "leave", "target": "hero", "data": {}}
        ]);
        let last = last_on_a_wide_ground(bodies, inputs, 24, track);
        let side = (last["pos"][0].as_f64().unwrap() - x).signum();
        json!({"seated": last["character"]["seated"], "side": side})
    };
    let out: Vec<Value> = PLACES.iter().map(leaves_at).collect();
    let left = json!({"seated": null, "side": LEFT.signum()});
    assert_eq!(out, vec![left; PLACES.len()]);
}

#[test]
fn a_crouch_let_go_on_a_wide_ground_stands_up() {
    let crouched_at = |&(x, z): &(f64, f64)| {
        let crouch = |step: u32, on: bool| json!({"step": step, "kind": "crouch", "target": "hero", "data": {"on": on}});
        let last = last_on_a_wide_ground(
            json!({"hero": hero(x, z, json!({"crouch": {"height": 1.0}}))}),
            json!({"crouch": {"kind": "crouch", "targets": ["hero"]}}),
            24,
            json!([crouch(0, true), crouch(10, false)]),
        );
        last["character"]["crouched"].clone()
    };
    let out: Vec<Value> = PLACES.iter().map(crouched_at).collect();
    assert_eq!(out, vec![json!(false); PLACES.len()]);
}
