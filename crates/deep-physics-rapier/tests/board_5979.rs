use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const LEFT: f64 = 1.5;

fn leaves_at(x: f64, z: f64) -> Value {
    let anchor = |x: f64| json!([x, 0.4, 0]);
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
        "bodies": {
            "ground": {"kind": "static", "shapes": [{"shape": "ground", "contact_material": "m"}],
                       "pose": {"pos": [-15, -0.5, 60]}},
            "cart": {"kind": "dynamic", "shapes": [{"shape": "hull", "contact_material": "m"}],
                     "pose": {"pos": [x, 0.5, z]},
                     "anchors": {"seat": [0, 1, 0], "left": anchor(LEFT), "right": anchor(-LEFT)}},
            "hero": {"kind": "character", "shapes": [{"shape": "capsule", "contact_material": "m"}],
                     "pose": {"pos": [x + LEFT + 0.5, 0.91, z]},
                     "character": {"board": {"seat": "seat", "exits": ["left", "right"]}}}
        },
        "inputs": {
            "board": {"kind": "board", "targets": ["hero"]},
            "leave": {"kind": "leave", "targets": ["hero"]}
        }
    });
    let track = json!([
        {"step": 0, "kind": "board", "target": "hero", "data": {"body": "cart"}},
        {"step": 20, "kind": "leave", "target": "hero", "data": {}}
    ]);
    let call = json!({"call": "bake", "world": world, "steps": 24, "track": track, "read": ["hero"]});
    let reply = Run::new(None).unwrap().answer(&call).unwrap();
    let last = reply["bodies"]["hero"].as_array().unwrap_or_else(|| panic!("{reply}")).last().unwrap();
    let side = (last["pos"][0].as_f64().unwrap() - x).signum();
    json!({"seated": last["character"]["seated"], "side": side})
}

#[test]
fn a_leave_on_a_wide_ground_steps_out_at_the_first_open_exit() {
    let places = [(0.0, 20.0), (1.288, 20.0), (0.0, 25.2), (0.5, 22.0), (5.0, 50.0)];
    let out: Vec<Value> = places.iter().map(|&(x, z)| leaves_at(x, z)).collect();
    let left = json!({"seated": null, "side": LEFT.signum()});
    assert_eq!(out, vec![left; places.len()]);
}
