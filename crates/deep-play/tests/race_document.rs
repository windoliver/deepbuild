#![cfg(feature = "logic")]

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::canon::sha256_hex;
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use deep_canvas::schedule::{Options, Scheduler, Session};
use deep_logic::module::{State, STATE};
use serde_json::{json, Value};

const CAR: &[u8] = include_bytes!("../../../packages/jobs/game/fixtures/car.glb");

const POINTS_IN_THE_COURSE_AND_WHERE_THE_CAR_IS: &str = r#"(module
    (memory (export "memory") 2 2)
    (global (export "reads_at") i32 (i32.const 0))
    (global (export "fires_at") i32 (i32.const 1024))
    (global (export "writes_at") i32 (i32.const 2048))
    (global (export "assets_at") i32 (i32.const 65536))
    (func (export "init") (param i64))
    (func (export "step") (param i64)
        (i32.store (i32.const 1024) (i32.const 1))
        (f64.store (i32.const 1028) (f64.const 2000))
        (f64.store (i32.const 2048) (f64.load (i32.const 16)))
        (f64.store (i32.const 2056) (f64.convert_i32_u (i32.load (i32.const 65540))))))"#;

fn one_car_on_its_line(program: &str) -> Value {
    let wheel = |x: f64, z: f64, steers: bool| {
        json!({"at": [x, -0.2, z], "radius": 0.3, "suspension": {"rest": 0.3, "travel": 0.2, "hz": 4.0},
            "grip": 1.0, "steers": steers, "drives": !steers})
    };
    json!({
        "format": 1, "profile": "scene", "size": [640, 360], "seed": 1,
        "transport": {"frame_rate": [60, 1], "span": "2s"},
        "items": {
            "rivals": {"kind": "logic@1", "params": {
                "program": program, "step_rate": 60, "reads": ["track.kart.pos"], "fires": {"track": ["drive"]},
                "writes": {"along": {"type": "f64"}, "points": {"type": "f64"}},
                "race": {"line": "line", "width": 8, "cars": [
                    {"body": "kart", "skill": 0.8, "drive_max": 2000, "brake_max": 4000}]}}},
            "line": {"kind": "curve@1", "params": {"mode": "linear", "closed": false, "points": [
                [0, 0, 10], [0, 0, 60], [0, 0, 110]]}},
        },
        "worlds": {"track": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0],
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 64, "particles": 0},
            "contact_materials": {"m": {"density": 1000}},
            "shapes": {"chassis": {"kind": "box", "half": [0.8, 0.3, 1.5]}, "slab": {"kind": "box", "half": [200, 0.5, 200]}},
            "bodies": {
                "ground": {"kind": "static", "shapes": [{"shape": "slab", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}},
                "kart": {"kind": "vehicle", "shapes": [{"shape": "chassis", "contact_material": "m"}], "pose": {"pos": [0, 0.8, 20]},
                    "mass": 400.0, "vehicle": {"steer_max": 30.0, "wheels": {
                        "fl": wheel(0.7, 1.2, true), "fr": wheel(-0.7, 1.2, true),
                        "rl": wheel(0.7, -1.2, false), "rr": wheel(-0.7, -1.2, false)}}}},
            "inputs": {"drive": {"kind": "drive", "targets": ["kart"], "on": {"logic": "rivals"}}},
            "outputs": {"place": {"from": "kart", "read": "pos"}},
        }},
    })
}

fn played(changed: impl Fn(&mut Value)) -> (Sealed, Value) {
    let bytes = wat::parse_str(POINTS_IN_THE_COURSE_AND_WHERE_THE_CAR_IS).unwrap();
    let sha = sha256_hex(&bytes);
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_sandbox::module::module())
        .with(deep_logic::module::module())
        .with(deep_canvas_physics::module::module(
            &deep_physics_rapier::build(),
        ))
        .seal()
        .expect("the logic, sandbox and physics modules seal together");
    let mut document = one_car_on_its_line(&sha);
    changed(&mut document);
    let read = |s: &str| match s {
        _ if s == sha => Some(bytes.clone()),
        _ if s == sha256_hex(CAR) => Some(CAR.to_vec()),
        _ => None,
    };
    let form = deep_play::form::played(&sealed, &document, &[], &read)
        .unwrap_or_else(|i| panic!("the document is refused: {}", i.to_json()));
    (sealed, form)
}

fn arrays_at(seconds: f64, changed: impl Fn(&mut Value)) -> impl Fn(&str) -> f64 {
    let (sealed, form) = played(changed);
    let mut scheduler = Scheduler::new(&sealed, Options::default());
    let mut session = Session::new(0, Default::default());
    session.load(&mut scheduler, &form);
    let t = (seconds * FLICKS_PER_SECOND as f64) as i64;
    session.frame(&mut scheduler, t, &Default::default());
    let issues = &session.report.issues;
    assert!(issues.is_empty(), "a frame's logic step fails: {issues:?}");
    let stepped = session.value(&scheduler, STATE, None).unwrap();
    let arrays = stepped.as_typed::<State>().unwrap().arrays.clone();
    move |name| arrays[&format!("rivals.{name}")][0].as_f64().unwrap()
}

#[test]
fn a_documents_race_runs_on_the_documents_own_line_and_the_places_its_car_reaches() {
    let start = arrays_at(0.0, |_| ());
    assert_eq!(start("points"), 201.0, "100 m of line, a point every 0.5 m");
    assert_eq!(
        start("along"),
        20.0,
        "the car stands where its world puts it"
    );
    let later = arrays_at(1.5, |_| ());
    assert!(
        later("along") > 21.0,
        "the car drives on along z, to {} m after 1.5 s at full drive",
        later("along")
    );
}

#[test]
fn a_raced_car_shaped_by_a_stored_mesh_drives_as_one_shaped_by_a_box() {
    let shape = |chassis: Value, lift: f64| {
        arrays_at(1.5, move |d| {
            let world = &mut d["worlds"]["track"];
            world["shapes"]["chassis"] = chassis.clone();
            let kart = &mut world["bodies"]["kart"];
            kart["shapes"][0]["offset"] = json!({"pos": [0, lift, 0]});
            kart["centre_of_mass"] = json!([0, 0.6, 0]);
        })("along")
    };
    let plain = shape(json!({"kind": "box", "half": [0.2, 0.25, 0.8]}), 0.45);
    let body = json!({"asset": sha256_hex(CAR), "part": ["body"]});
    let stored = shape(json!({"kind": "convex", "from": body}), 0.0);
    assert!(plain > 21.0, "the car drives on along z, to {plain} m");
    assert!(
        (stored - plain).abs() < 1e-3,
        "{stored} m as the stored mesh, {plain} m as a box"
    );
}

#[test]
fn a_body_follows_an_item_its_logic_moves_by_what_it_reads_of_the_same_world() {
    let (_, form) = played(|d| {
        d["items"]["pacer"] =
            json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [9, 3, 0]}});
        d["items"]["flag"] = json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}});
        d["drivers"] = json!({"paces": {"target": "items/pacer/at/pos/2", "expr": "a", "vars": {"a": "rivals.along"}}});
        let world = &mut d["worlds"]["track"];
        world["bodies"]["escort"] = json!({"kind": "kinematic", "shapes": [{"shape": "chassis", "contact_material": "m"}],
            "pose": {"pos": [9, 3, 0]}, "follow": "items/pacer/at/pos"});
        world["outputs"]["escorts"] =
            json!({"from": "escort", "read": "pose", "to": "items/flag/at"});
    });
    let steps = form["arrays"]["rivals.along"]["steps"].as_array().unwrap();
    let along = |k: i64| {
        let mut by = steps.iter().rev().filter(|s| s["step"].as_i64() <= Some(k));
        by.next().unwrap()["values"][0][1][0].as_f64().unwrap()
    };
    let escort = &form["channels"]["physics-track-escorts-pos"]["keys"]["f90"]["value"][2];
    let escort = escort.as_f64().expect("the escort's baked place");
    assert!(along(90) > 21.0, "the car drives: {} m", along(90));
    assert!(
        (escort - along(90)).abs() < 0.5,
        "the escort is at {escort} m where the car is at {} m",
        along(90)
    );
}
