#![cfg(feature = "physics")]

use deep_canvas::registry::{BuildSet, Registry};
use serde_json::{json, Value};

const SECOND: i64 = 705_600_000;
const G: f64 = 9.81;

fn falling_at_a_quarter() -> Value {
    let held = |v: f64| json!([{"step": 0, "changed": [[0, 1]], "values": [[0, [v]]]}]);
    let mut form = json!({
        "transport": {"span": 4 * SECOND, "frame_rate": [60, 1]},
        "items": {
            "number": {"kind": "text@1", "params": {"template": "{value}"}},
            "plot": {"kind": "series@1", "params": {"source": "plotted"}},
            "dots": {"kind": "marks@1", "params": {"columns": {"pos": {"array": "lab.ball.position"}}}},
            "lamp": {"kind": "box@1"},
        },
        "worlds": {"lab": {
            "kind": "physics.world@1",
            "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
            "shapes": {"ball": {"kind": "sphere", "radius": 0.5}},
            "contact_materials": {"m": {"density": 100}},
            "bodies": {"ball": {"kind": "dynamic", "pose": {"pos": [0, 100, 0]},
                                "shapes": [{"shape": "ball", "contact_material": "m"}]}},
            "outputs": {
                "shown": {"from": "ball", "read": "speed", "to": "number"},
                "plotted": {"from": "ball", "read": "speed", "sample": 12},
                "glow": {"from": "ball", "read": "speed", "to": "items/lamp/opacity"},
            },
        }},
        "time_remaps": {"slow": {"target": "lab", "map": {"logic": {"rate": "rules.rate"}}}},
        "arrays": {"rules.rate": {"type": "f64", "count": 1, "every": SECOND / 60, "linear": false, "steps": held(0.25)}},
    });
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_physics::module::module(
            &deep_physics_rapier::build(),
        ))
        .seal()
        .expect("the physics module seals");
    let host = deep_play::worlds::Host::default();
    if let Err(issue) = deep_play::worlds::inline(&sealed, &mut form, &[], &host) {
        panic!("the scene is refused: {}", issue.to_json());
    }
    form
}

fn near(got: &Value, want: f64, what: &str) {
    let v = got.as_f64().unwrap_or(f64::NAN);
    assert!((v - want).abs() < 0.02, "{what}: {got}, not {want}");
}

#[test]
fn every_output_of_a_world_at_a_quarter_reads_its_child_time() {
    let mut form = falling_at_a_quarter();
    let speed = G * 0.5;

    let keys = &form["channels"]["physics-lab-glow-value"]["keys"];
    near(&keys["f120"]["value"], speed, "the channel's key at 2 s");

    let series = &form["sampled"]["lab.plotted"];
    let sample = json!(SECOND * 4 / 10);
    assert_eq!(
        series["t"][0], sample,
        "the sample after 0.1 s of the world"
    );
    near(&series["v"][0], G * 0.1, "the first plotted speed");

    let steps = form["arrays"]["lab.ball.position"]["steps"].as_array();
    let reached = |s: &&Value| s["step"].as_i64().is_some_and(|k| k <= 240);
    let at = steps.and_then(|s| s.iter().rev().find(reached));
    let fallen = G * 0.5 * 0.5 / 2.0;
    let height = at.map(|s| s["values"][0][1][0][1].clone());
    near(
        &height.unwrap_or_default(),
        100.0 - fallen,
        "the column's height at 2 s",
    );

    deep_canvas_physics::written::write(&mut form, 2 * SECOND, None);
    let number = &form["items"]["number"]["params"]["value"];
    near(number, speed, "the readout at 2 s");
}
