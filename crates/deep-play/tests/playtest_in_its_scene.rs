#![cfg(feature = "logic")]

use std::rc::Rc;

use deep_canvas::canon::sha256_hex;
use deep_canvas::registry::{BuildSet, Registry};
use deep_canvas_physics::track;
use deep_logic::driver::Worlds;
use deep_logic::piece::{check_in, History};
use deep_logic::play::{piece_of, worlds_to};
use deep_logic::world::{track_of, Record, World};
use deep_logic::Planted;
use deep_physics_rapier::runner::Run;
use deep_play::beside::Beside;
use deep_play::derive::{kept, track_of as inputs_of};
use serde_json::{json, Value};

const A_RISE_FOR_EACH_ROW: &str = r#"(module
    (memory (export "memory") 2 2)
    (global (export "reads_at") i32 (i32.const 0))
    (global (export "writes_at") i32 (i32.const 65536))
    (func (export "init") (param i64))
    (func (export "step") (param i64)
        (f64.store (i32.const 70000) (f64.add (f64.load (i32.const 70000)) (f64.convert_i32_u (i32.load (i32.const 0)))))
        (f64.store (i32.const 65536) (f64.mul (f64.const 0.03) (f64.load (i32.const 70000))))))"#;

const WHERE_THE_CAR_IS: &str = r#"(module
    (memory (export "memory") 2 2)
    (global (export "reads_at") i32 (i32.const 0))
    (global (export "fires_at") i32 (i32.const 1024))
    (global (export "writes_at") i32 (i32.const 2048))
    (global (export "assets_at") i32 (i32.const 65536))
    (func (export "init") (param i64))
    (func (export "step") (param i64)
        (i32.store (i32.const 1024) (i32.const 1))
        (f64.store (i32.const 1028) (f64.const 2000))
        (f64.store (i32.const 2048) (f64.load (i32.const 16)))))"#;

const STEPS: i64 = 90;

fn physics(step_rate: u32, shapes: Value, bodies: Value) -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": step_rate, "gravity": [0, -9.81, 0],
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "capacity": {"bodies": 8, "shapes": 8, "joints": 0, "contacts": 64, "particles": 0},
        "contact_materials": {"m": {"density": 500, "friction": 0.5, "restitution": 0}},
        "shapes": shapes, "bodies": bodies,
    })
}

fn body(kind: &str, shape: &str, pos: [f64; 3]) -> Value {
    json!({"kind": kind, "shapes": [{"shape": shape, "contact_material": "m"}], "pose": {"pos": pos}})
}

fn document(items: Value, drivers: Value, worlds: Value) -> Value {
    json!({
        "format": 1, "profile": "scene", "size": [640, 360], "seed": 1,
        "transport": {"frame_rate": [60, 1], "span": "1.5s"},
        "items": items, "drivers": drivers, "worlds": worlds,
    })
}

fn a_lift_that_rises_with_each_contact(program: &str, step_rate: u32, interpolate: &str) -> Value {
    let mut bodies = json!({
        "floor": body("static", "slab", [0.0, -0.5, 0.0]),
        "crate": body("dynamic", "box", [0.0, 1.0, 0.0]),
        "load": body("dynamic", "box", [3.0, 1.3, 0.0]),
        "lift": body("kinematic", "box", [3.0, 0.2, 0.0]),
    });
    bodies["lift"]["follow"] = json!("items/platform/at/pos");
    let shapes = json!({"slab": {"kind": "box", "half": [20, 0.5, 20]}, "box": {"kind": "box", "half": [0.3, 0.3, 0.3]}});
    document(
        json!({
            "rules": {"kind": "logic@1", "params": {"program": program, "step_rate": 60, "reads": ["stage.occurrences"],
                "writes": {"height": {"type": "f64", "interpolate": interpolate}}}},
            "platform": {"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [3, 0.2, 0]}},
        }),
        json!({"rises": {"target": "items/platform/at/pos/1", "expr": "0.2 + h", "vars": {"h": "rules.height"}}}),
        json!({"stage": physics(step_rate, shapes, bodies)}),
    )
}

fn a_car_held_back_by_a_gate_ahead_of_it(
    program: &str,
    step_rate: u32,
    interpolate: &str,
    follows: bool,
) -> Value {
    let wheel = |x: f64, z: f64, steers: bool| {
        json!({"at": [x, -0.2, z], "radius": 0.3, "suspension": {"rest": 0.3, "travel": 0.2, "hz": 4.0},
            "grip": 1.0, "steers": steers, "drives": !steers})
    };
    let mut kart = body("vehicle", "chassis", [0.0, 0.8, 20.0]);
    kart["mass"] = json!(400.0);
    kart["vehicle"] = json!({"steer_max": 30.0, "wheels": {
        "fl": wheel(0.7, 1.2, true), "fr": wheel(-0.7, 1.2, true),
        "rl": wheel(0.7, -1.2, false), "rr": wheel(-0.7, -1.2, false)}});
    let mut gate = body("kinematic", "bar", [0.0, 0.8, 100.0]);
    if follows {
        gate["follow"] = json!("items/pacer/at/pos");
    }
    let shapes = json!({"chassis": {"kind": "box", "half": [0.8, 0.3, 1.5]}, "bar": {"kind": "box", "half": [2, 0.5, 0.1]},
        "slab": {"kind": "box", "half": [200, 0.5, 200]}});
    let bodies =
        json!({"ground": body("static", "slab", [0.0, -0.5, 0.0]), "kart": kart, "gate": gate});
    let mut world = physics(step_rate, shapes, bodies);
    world["inputs"] =
        json!({"drive": {"kind": "drive", "targets": ["kart"], "on": {"logic": "rivals"}}});
    world["outputs"] = json!({"place": {"from": "kart", "read": "pos"}});
    document(
        json!({
            "rivals": {"kind": "logic@1", "params": {
                "program": program, "step_rate": 60, "reads": ["track.kart.pos"], "fires": {"track": ["drive"]},
                "writes": {"along": {"type": "f64", "interpolate": interpolate}},
                "race": {"line": "line", "width": 8, "cars": [
                    {"body": "kart", "skill": 0.8, "drive_max": 2000, "brake_max": 4000}]}}},
            "line": {"kind": "curve@1", "params": {"mode": "linear", "closed": false, "points": [
                [0, 0, 10], [0, 0, 60], [0, 0, 110]]}},
            "pacer": {"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0, 0.8, 0]}},
        }),
        json!({"paces": {"target": "items/pacer/at/pos/2", "expr": "20 + (a - 20) * 0.5 + 1.8", "vars": {"a": "rivals.along"}}}),
        json!({"track": world}),
    )
}

fn canvas(document: &Value, bytes: &[u8]) -> Value {
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_sandbox::module::module())
        .with(deep_logic::module::module())
        .with(deep_canvas_physics::module::module(
            &deep_physics_rapier::build(),
        ))
        .seal()
        .expect("the logic, sandbox and physics modules seal together");
    let read = |s: &str| (s == sha256_hex(bytes)).then(|| bytes.to_vec());
    deep_play::form::played(&sealed, document, &[], &read)
        .unwrap_or_else(|i| panic!("the canvas refuses the document: {}", i.to_json()))
}

fn playtest(document: &Value, bytes: &[u8], array: &str) -> Vec<(f64, String)> {
    let mut piece = piece_of(document).expect("the document has logic");
    let mut worlds = Beside::of(document, &mut piece)
        .unwrap_or_else(|e| panic!("the playtest refuses the document: {e}"))
        .expect("the logic plays with the document's world");
    let read = |s: &str| (s == sha256_hex(bytes)).then(|| bytes.to_vec());
    let checked = check_in(&piece, &Planted::default(), &mut History::new(), &read, &[]);
    let piece = Rc::new(checked.unwrap_or_else(|e| panic!("the logic is refused: {}", e.0)));
    let step = piece.items[0].step;
    let none = &mut Record::none();
    let mut world = World::new(
        piece.clone(),
        track_of(&[]),
        false,
        Planted::default(),
        none,
        None,
    )
    .expect("the logic starts");
    let mut fired = Vec::new();
    (0..STEPS)
        .map(|k| {
            worlds_to(&mut worlds, &mut world, k * step, &fired)
                .unwrap_or_else(|e| panic!("step {k} is refused: {e}"));
            let mut rec = Record::default();
            world.run_through(k * step, &mut rec);
            fired = deep_logic::piece::fires::of(&rec, &piece.items);
            let value = world.array(0, array).expect("the array")[0].as_f64();
            (value.expect("a number"), worlds.hash())
        })
        .collect()
}

fn baked(form: &Value, array: &str) -> Vec<f64> {
    let steps = form["arrays"][array]["steps"]
        .as_array()
        .expect("a baked array");
    let at = |k: i64| {
        let mut by = steps.iter().rev().filter(|s| s["step"].as_i64() <= Some(k));
        by.next().map_or(0.0, |s| {
            s["values"][0][1][0].as_f64().expect("a baked number")
        })
    };
    (0..STEPS).map(at).collect()
}

fn hashes_on_the_canvas(form: &Value, id: &str, world_steps_each: i64) -> Vec<String> {
    let run = Run::new(None).expect("the pinned backend");
    let mut live = run
        .live(&json!({"scene": form, "world": id}))
        .expect("the canvas's own scene opens");
    let fired = kept(form, id, live.world(), &[], &[], false, Default::default())
        .expect("the scene's own inputs");
    let entries =
        track::read(live.world(), &inputs_of(&fired), false).expect("the scene's own inputs");
    live.inputs(entries);
    (0..STEPS)
        .map(|k| {
            while (live.steps as i64) < k * world_steps_each {
                live.step().expect("a step");
            }
            sha256_hex(format!("{id}={}\n", live.deep_hash()).as_bytes())
        })
        .collect()
}

#[test]
fn a_lift_its_logic_raises_by_the_same_steps_contacts_stands_where_the_canvas_puts_it() {
    let bytes = wat::parse_str(A_RISE_FOR_EACH_ROW).unwrap();
    for (step_rate, interpolate) in [(60, "hold"), (120, "hold"), (120, "linear")] {
        let document =
            a_lift_that_rises_with_each_contact(&sha256_hex(&bytes), step_rate, interpolate);
        let form = canvas(&document, &bytes);
        let heights = baked(&form, "rules.height");
        assert!(
            heights[STEPS as usize - 1] >= 0.06,
            "both boxes land and raise the lift: {heights:?}"
        );
        let on_canvas = hashes_on_the_canvas(&form, "stage", i64::from(step_rate) / 60);
        let played = playtest(&document, &bytes, "height");
        for (k, (height, hash)) in played.iter().enumerate() {
            let what = format!("step {k} at {step_rate} Hz, {interpolate}");
            assert_eq!(*height, heights[k], "the lift's height, {what}");
            assert_eq!(*hash, on_canvas[k], "the world's state, {what}");
        }
    }
}

#[test]
fn a_car_meets_the_gate_its_own_place_moves_where_it_does_on_the_canvas() {
    let bytes = wat::parse_str(WHERE_THE_CAR_IS).unwrap();
    let sha = sha256_hex(&bytes);
    for (step_rate, interpolate) in [(60, "hold"), (120, "hold"), (120, "linear")] {
        let what = format!("at {step_rate} Hz, {interpolate}");
        let document =
            |follows| a_car_held_back_by_a_gate_ahead_of_it(&sha, step_rate, interpolate, follows);
        let form = canvas(&document(true), &bytes);
        let on_canvas = baked(&form, "rivals.along");
        let states = hashes_on_the_canvas(&form, "track", i64::from(step_rate) / 60);
        let played = playtest(&document(true), &bytes, "along");
        for (k, (along, hash)) in played.iter().enumerate() {
            assert_eq!(*along, on_canvas[k], "the car's place, step {k} {what}");
            assert_eq!(*hash, states[k], "the world's state, step {k} {what}");
        }
        let free = baked(&canvas(&document(false), &bytes), "rivals.along");
        let last = STEPS as usize - 1;
        assert!(
            free[last] - on_canvas[last] > 0.2,
            "the gate holds the car back {what}: {} m with it, {} m without",
            on_canvas[last],
            free[last]
        );
    }
}
