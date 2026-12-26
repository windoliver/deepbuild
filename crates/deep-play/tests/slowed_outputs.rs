#![cfg(feature = "physics")]

use deep_canvas::registry::{BuildSet, Registry};
use serde_json::{json, Value};

const SECOND: i64 = 705_600_000;
const G: f64 = 9.81;

fn at_a_quarter() -> Value {
    let held = |v: f64| json!([{"step": 0, "changed": [[0, 1]], "values": [[0, [v]]]}]);
    json!({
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
    })
}

fn bake(form: &mut Value, track: &[Value]) {
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_physics::module::module(
            &deep_physics_rapier::build(),
        ))
        .seal()
        .expect("the physics module seals");
    let host = deep_play::worlds::Host::default();
    if let Err(issue) = deep_play::worlds::inline(&sealed, form, track, &host) {
        panic!("the scene is refused: {}", issue.to_json());
    }
}

fn near(got: &Value, want: f64, what: &str) {
    let v = got.as_f64().unwrap_or(f64::NAN);
    assert!((v - want).abs() < 0.02, "{what}: {got}, not {want}");
}

#[test]
fn every_output_of_a_world_at_a_quarter_reads_its_child_time() {
    let mut form = at_a_quarter();
    bake(&mut form, &[]);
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

#[test]
fn a_full_speed_characters_values_read_the_documents_time() {
    let mut form = at_a_quarter();
    form["controls"] = json!({"go": {"kind": "button"}});
    let lab = &mut form["worlds"]["lab"];
    lab["capacity"] = json!({"bodies": 2, "shapes": 2, "joints": 0, "contacts": 8, "particles": 0});
    lab["shapes"] = json!({"ground": {"kind": "box", "half": [40, 0.5, 40]},
                           "capsule": {"kind": "capsule", "half_height": 0.6, "radius": 0.3}});
    lab["bodies"] = json!({
        "floor": {"kind": "static", "pose": {"pos": [0, -0.5, 0]},
                  "shapes": [{"shape": "ground", "contact_material": "m"}]},
        "ball": {"kind": "character", "pose": {"pos": [0, 0.91, 0]}, "character": {"rate": "document"},
                 "shapes": [{"shape": "capsule", "contact_material": "m"}]},
    });
    lab["inputs"] = json!({"walk": {"kind": "move", "targets": ["ball"], "on": {"control": "go"},
                                    "velocity": [4, 0, 0]}});
    let pressed = json!({"t": SECOND, "seq": 0, "control": "go", "value": true});
    bake(&mut form, &[pressed]);

    let series = &form["sampled"]["lab.plotted"];
    let speeds: Vec<(i64, f64)> = (0..14)
        .map(|k| {
            let read = |part: &str| series[part][k].as_f64().unwrap_or(f64::NAN);
            ((read("t") * 10.0 / SECOND as f64).round() as i64, read("v"))
        })
        .collect();
    let tenths: Vec<i64> = speeds.iter().map(|s| s.0).collect();
    assert_eq!(tenths, (1..15).collect::<Vec<_>>(), "the times plotted");
    for (tenths, speed) in speeds {
        let want = if tenths <= 10 { 0.0 } else { 4.0 };
        near(
            &json!(speed),
            want,
            &format!("the speed plotted at {tenths} tenths of a second"),
        );
    }

    let keys = &form["channels"]["physics-lab-glow-value"]["keys"];
    near(
        &keys["f58"]["value"],
        0.0,
        "the channel's key before the walk",
    );
    near(
        &keys["f62"]["value"],
        4.0,
        "the channel's key just after the walk starts",
    );

    let mut speed_at = |t: i64| {
        deep_canvas_physics::written::write(&mut form, t, None);
        form["items"]["number"]["params"]["value"].clone()
    };
    near(
        &speed_at(SECOND * 58 / 60),
        0.0,
        "the readout before the walk",
    );
    near(
        &speed_at(SECOND * 62 / 60),
        4.0,
        "the readout just after the walk starts",
    );
}

#[test]
fn a_slowed_worlds_bodies_engines_and_wings_are_read_at_its_own_time() {
    let form = at_a_quarter();
    let world = deep_canvas_physics::doc::read(&form["worlds"]["lab"]).expect("the world reads");
    let (h, steps) = (SECOND / 120, 480);
    let slowed = deep_play::slowed::Slowed::of(&form, "lab", &world, h, steps, Default::default())
        .expect("the world is slowed");
    let rows: Vec<u64> = (0..=120).collect();
    let reply = json!({"bodies": {"ball": rows}, "vehicles": {"car": rows}, "wings": {"tail": rows}, "document": {}});
    let read = slowed.by_document(&reply);
    for (part, id) in [("bodies", "ball"), ("vehicles", "car"), ("wings", "tail")] {
        let own = read[part][id].as_array().expect("its rows");
        assert_eq!(
            own.len(),
            481,
            "{part}: a row for each of the document's steps"
        );
        assert_eq!(own[240], json!(60), "{part}: at 2 s the world is at 0.5 s");
    }
}

#[cfg(feature = "logic")]
#[test]
fn a_logic_item_reads_a_wings_lift_drag_and_angle() {
    let mut form = at_a_quarter();
    let lab = &mut form["worlds"]["lab"];
    lab["bodies"]["ball"]["velocity"] = json!({"linear": [0, 0, 20]});
    lab["forces"] = json!({"wing": {"applies_to": ["ball"], "kind": {"wing": {
        "at": [0, 0, 0], "area": 2, "aspect": 8, "deflect": 5}}}});
    lab["outputs"] = json!({"up": {"from": "wing", "read": "lift"}, "back": {"from": "wing", "read": "drag"},
                            "tilt": {"from": "wing", "read": "alpha"}, "at": {"from": "ball", "read": "position"}});
    let mut named = deep_logic::play::world_reads(&form);
    named.sort();
    assert_eq!(named, ["lab.wing.alpha", "lab.wing.drag", "lab.wing.lift"]);

    let call = json!({"call": "bake", "world": form["worlds"]["lab"], "steps": 1, "track": [], "read": ["wing"]});
    let (reply, _) = deep_play::worlds::bakes(None, &[call], Default::default()).remove(0);
    for (read, want) in [("lift", 213.80), ("drag", 14.44), ("alpha", 5.0)] {
        let values = deep_play::worlds::values_read(&reply, "wing", read);
        assert_eq!(values.len(), 2, "{read}: the built state and one step");
        let deep_logic::world::Given::Number(first) = values[0] else {
            panic!("{read} is a number");
        };
        assert!((first - want).abs() < 0.01, "{read}: {first}, not {want}");
    }
}
