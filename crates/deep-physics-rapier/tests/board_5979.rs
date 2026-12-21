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

const SLOWED: u32 = 4;

fn slowed_by_the_cart(steps: u32, seat: Value, friend: Option<Value>, track: Value) -> Value {
    let mut bodies = json!({
        "ground": {"kind": "static", "shapes": [{"shape": "ground", "contact_material": "m"}],
                   "pose": {"pos": [0, -0.5, 0]}},
        "cart": {"kind": "dynamic", "shapes": [{"shape": "hull", "contact_material": "m"}],
                 "pose": {"pos": [0, 0.5, 0]},
                 "anchors": {"seat": seat, "left": [LEFT, 0.4, 0]}},
        "hero": hero(LEFT + 0.5, 0.0, json!({"rate": "document", "board": {"exits": ["left"]}}))
    });
    let mut walkers = vec!["hero"];
    if let Some(friend) = friend {
        bodies["friend"] = friend;
        walkers.push("friend");
    }
    let input = |kind: &str| json!({"kind": kind, "targets": walkers});
    let world = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
        "gravity": [0, -9.81, 0], "mode": "dynamic",
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 64, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
        "shapes": {
            "capsule": {"kind": "capsule", "radius": 0.3, "half_height": 0.6},
            "hull": {"kind": "box", "half": [0.9, 0.5, 2]},
            "ground": {"kind": "box", "half": [20, 0.5, 20]}
        },
        "bodies": bodies,
        "inputs": {"board": input("board"), "leave": input("leave"), "move": input("move")}
    });
    let runs: Vec<u32> = (1..=steps / SLOWED).map(|k| k * SLOWED).collect();
    let call = json!({"call": "bake", "world": world, "steps": runs.len(), "track": [],
        "read": ["hero", "cart"],
        "clock": {"runs": runs, "steps": steps, "scale": [], "track": track, "walkers": walkers,
                  "frame_rate": [60, 1]}});
    let reply = Run::new(None).unwrap().answer(&call).unwrap();
    assert!(reply["document"]["bodies"]["hero"].is_array(), "{reply}");
    reply
}

fn along(rows: &Value, axis: usize) -> Vec<f64> {
    let rows = rows.as_array().unwrap().iter();
    rows.map(|r| r["pos"][axis].as_f64().unwrap()).collect()
}

fn entry(step: u32, kind: &str, target: &str, data: Value) -> Value {
    json!({"step": step, "kind": kind, "target": target, "data": data})
}

#[test]
fn a_hero_on_document_time_boards_and_leaves_between_the_steps_of_a_slowed_world() {
    let (board, leave) = (2 * SLOWED + 1, 6 * SLOWED + 1);
    let track = json!([
        entry(board, "board", "hero", json!({"body": "cart"})),
        entry(leave, "leave", "hero", json!({})),
    ]);
    let reply = slowed_by_the_cart(12 * SLOWED, json!([0, 0.4, 0]), None, track);
    let hero = along(&reply["document"]["bodies"]["hero"], 0);
    let cart = along(&reply["bodies"]["cart"], 0);
    let seated = &hero[board as usize + 1..=leave as usize];
    assert!(
        cart.iter().all(|x| x.abs() < 1.0e-3),
        "a leave moves the cart: {cart:?}"
    );
    assert!(
        seated.iter().all(|x| x.abs() < 1.0e-3),
        "not in the seat from the step it boards: {seated:?}"
    );
    assert!((hero[leave as usize + 1] - LEFT).abs() < 1.0e-3);
}

#[test]
fn a_seated_hero_stops_no_one_between_the_steps_of_a_slowed_world() {
    let board = 2 * SLOWED as usize + 1;
    let (apart, speed) = (1.0, 8.0);
    let friend_walks = |boards: bool| {
        let mut track = vec![entry(0, "move", "friend", json!({"velocity": [0, 0, speed]}))];
        if boards {
            let onto = json!({"body": "cart"});
            track.push(entry(board as u32, "board", "hero", onto));
        }
        let friend = hero(LEFT + 0.5, -apart, json!({"rate": "document"}));
        let open_seat = json!([LEFT + 0.5, 0.4, 2]);
        let reply = slowed_by_the_cart(60, open_seat, Some(friend), json!(track));
        along(&reply["document"]["bodies"]["friend"], 2)
    };
    let stopped = friend_walks(false);
    assert!(stopped[60] < 0.0, "a hero on foot stops no one: {stopped:?}");
    let passes = friend_walks(true);
    let stalled: Vec<usize> = (board..60)
        .filter(|k| passes[k + 1] - passes[*k] < 0.9 * speed / 120.0)
        .collect();
    assert_eq!(stalled, Vec::<usize>::new(), "{passes:?}");
}
