#![cfg(all(feature = "physics", feature = "scene3d"))]

use deep_canvas::registry::{BuildSet, Registry};
use serde_json::{json, Value};

const SECOND: i64 = 705_600_000;
const HIT_BY: i64 = SECOND / 2;
const REPAIRED: i64 = SECOND;
const PER: f64 = 0.01;
const FROM: f64 = 3.0;
const SPEED: f64 = 10.0;

fn crash(time_remaps: Value) -> Value {
    let part = |shape: &str| json!([{"shape": shape, "contact_material": "m"}]);
    json!({
        "size": [400, 300], "camera": "cam",
        "transport": {"span": 4 * SECOND, "frame_rate": [60, 1]},
        "controls": {"mend": {"kind": "button"}},
        "time_remaps": time_remaps,
        "arrays": {"rules.rate": {"type": "f64", "count": 1, "every": SECOND / 60, "linear": false,
            "steps": [{"step": 0, "changed": [[0, 1]], "values": [[0, [0.5]]]}]}},
        "items": {
            "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                "position": [0, 3, 8], "target": [0, 0, 0], "fov": 40}},
            "sled": {"kind": "group"},
            "nose": {"kind": "plate@1", "parent": "sled", "at": {"pos": [0, 0, 0.5], "rot": [90, 0, 0]},
                     "params": {"grid": [20, 20], "size": [1, 1], "paint": {"fill": {"role": "accent"}}}}
        },
        "worlds": {"lab": {
            "kind": "physics.world@1", "gravity": [0, 0, 0],
            "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 16, "particles": 0},
            "contact_materials": {"m": {"density": 100, "restitution": 0}},
            "shapes": {"block": {"kind": "box", "half": [0.5, 0.5, 0.5]}, "post": {"kind": "sphere", "radius": 0.2}},
            "bodies": {
                "sled": {"kind": "dynamic", "shapes": part("block"), "velocity": {"linear": [0, 0, SPEED]},
                         "dents": {"items": ["nose"], "from": FROM, "per": PER}},
                "wall": {"kind": "static", "shapes": part("post"), "pose": {"pos": [0, 0, 1.7]}}
            },
            "inputs": {"mend": {"kind": "repair", "targets": ["sled"], "on": {"control": "mend"}}},
            "outputs": {"sled": {"from": "sled", "read": "pose", "to": "items/sled/at"}}
        }}
    })
}

fn deepest_drawn(form: &Value, t: i64) -> f64 {
    let mut frame = form.clone();
    deep_canvas_physics::written::write(&mut frame, t, None);
    let offsets = frame.pointer("/items/nose/dent/offsets");
    let rows = offsets.and_then(Value::as_array).into_iter().flatten();
    let sunk = |o: &Value| -o[1].as_f64().unwrap_or(f64::NAN);
    rows.map(sunk).fold(0.0, f64::max)
}

fn baked(time_remaps: Value) -> Value {
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_physics::module::module(
            &deep_physics_rapier::build(),
        ))
        .seal()
        .expect("the physics module seals");
    let mut form = crash(time_remaps);
    let mend = json!({"t": REPAIRED, "seq": 0, "control": "mend", "value": true});
    let host = deep_play::worlds::Host::default();
    if let Err(issue) = deep_play::worlds::inline(&sealed, &mut form, &[mend], &host) {
        panic!("the scene is refused: {}", issue.to_json());
    }
    form
}

#[test]
fn a_panel_draws_its_dent_from_the_hit_until_the_repair() {
    let form = baked(json!({}));
    let drawn = [0, HIT_BY, REPAIRED, 2 * SECOND].map(|t| deepest_drawn(&form, t));
    let rule = PER * (SPEED - FROM);
    assert_eq!([drawn[0], drawn[2], drawn[3]], [0.0; 3], "{drawn:?}");
    assert!((drawn[1] - rule).abs() < 1e-6, "{drawn:?}, not {rule}");
}

#[test]
fn a_world_at_half_speed_draws_its_dent_at_the_document_time_of_the_hit() {
    let half = json!({"slow": {"target": "lab", "map": {"logic": {"rate": "rules.rate"}}}});
    let (full, slow) = (baked(json!({})), baked(half));
    let first = |form: &Value| {
        let frames = (0..120).map(|k| k * SECOND / 120);
        frames.into_iter().find(|t| deepest_drawn(form, *t) > 0.0)
    };
    let (full, slow) = (first(&full), first(&slow));
    let late = slow.zip(full).map(|(s, f)| (s - 2 * f).abs());
    assert!(
        late.is_some_and(|d| d <= SECOND / 60),
        "{full:?} then {slow:?}"
    );
}
