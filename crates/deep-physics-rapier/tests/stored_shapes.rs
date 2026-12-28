use std::collections::BTreeSet;
use std::time::Instant;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use deep_canvas::canon::sha256_hex;
use deep_physics_rapier::bound::expand;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const BLOCK: &[u8] = include_bytes!("../../../packages/jobs/game/fixtures/block.glb");
const CAR: &[u8] = include_bytes!("../../../packages/jobs/game/fixtures/car.glb");
const SECOND: u64 = 705_600_000;

fn held(glb: &[u8]) -> Value {
    json!({sha256_hex(glb): STANDARD.encode(glb)})
}

fn dropping(shape: &Value) -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4, "span": 2 * SECOND,
        "gravity": [0, -9.81, 0], "mode": "dynamic",
        "capacity": {"bodies": 4, "shapes": 40, "joints": 0, "contacts": 64, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "density": 1000}},
        "shapes": {"thing": shape, "floor": {"kind": "box", "half": [20, 0.1, 20]}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}},
            "thing": {"kind": "dynamic", "shapes": [{"shape": "thing", "contact_material": "m"}], "pose": {"pos": [0, 3, 0]}}
        },
        "outputs": {"thing": {"from": "thing", "read": "position"}}
    })
}

#[test]
fn a_shape_cut_from_a_mesh_is_cut_once_however_often_its_world_is_read() {
    let scene = json!({
        "format": 1, "profile": "scene", "size": [64, 36], "transport": {"frame_rate": [60, 1], "span": "2s"},
        "items": {"spring": {"id": "spring", "kind": "coil@1", "name": "Spring", "order": "a0",
            "params": {"radius": 0.2, "pitch": 0.05, "wire": 0.01, "turns": 3}}},
    });
    let world = dropping(&json!({"kind": "decompose", "from": {"item": "spring"}, "max_hulls": 4}));
    let read = || {
        let started = Instant::now();
        let read = expand(Some(&scene), &world).expect("the world reads");
        (read, started.elapsed())
    };
    let (first, cutting) = read();
    let again: Vec<_> = (0..3).map(|_| read()).collect();
    assert!(again.iter().all(|(read, _)| *read == first));
    let quickest = again.iter().map(|(_, took)| *took).min();
    let quickest = quickest.expect("three more reads");
    assert!(
        quickest * 4 < cutting,
        "read in {cutting:?}, then again in {quickest:?}"
    );
}

#[test]
fn shapes_of_one_mesh_that_differ_in_one_field_are_never_taken_for_each_other() {
    let sha = sha256_hex(CAR);
    let shape = |fields: Value, part: Option<&str>| {
        let mut shape = fields;
        shape["from"] = json!({"asset": sha});
        if let Some(part) = part {
            shape["from"]["part"] = json!(part);
        }
        shape
    };
    let asked = [
        shape(json!({"kind": "decompose", "max_hulls": 2}), None),
        shape(json!({"kind": "decompose", "max_hulls": 4}), None),
        shape(json!({"kind": "convex"}), None),
        shape(json!({"kind": "convex"}), Some("body")),
        shape(json!({"kind": "convex", "inset": 0.01}), None),
        shape(json!({"kind": "capsule", "axis": "x"}), None),
        shape(json!({"kind": "capsule", "axis": "y"}), None),
        shape(json!({"kind": "sphere"}), None),
    ];
    let scene = json!({"physics.assets": held(CAR)});
    let built = |shape: &Value| {
        let world = expand(Some(&scene), &dropping(shape)).expect("the world reads");
        world["shapes"].to_string()
    };
    let first: BTreeSet<String> = asked.iter().map(built).collect();
    let again: BTreeSet<String> = asked.iter().map(built).collect();
    assert_eq!((first.len(), &again), (asked.len(), &first));
}

#[test]
fn a_fit_reads_a_world_whose_body_is_a_stored_mesh() {
    let world = dropping(&json!({"kind": "convex", "from": {"asset": sha256_hex(BLOCK)}}));
    let probe =
        json!({"output": {"path": "outputs/thing/1", "at": {"list": "occurrences", "nth": "last",
        "filter": {"kinds": ["hit"], "ids": ["thing", "floor"]}}}});
    let answered = |world: &Value, assets: Value| {
        let call = json!({"call": "readings", "world": world, "assets": assets, "probes": [probe]});
        let runner = Run::new(None).expect("the runner");
        runner.answer(&call).expect("an answer")
    };
    let read = answered(&world, held(BLOCK));
    assert!(read["readings"][0].is_number(), "{read}");
    let written_out = expand(Some(&json!({"physics.assets": held(BLOCK)})), &world);
    let written_out = written_out.expect("the world reads");
    assert_eq!(read, answered(&written_out, json!({})));
    let missing = answered(&world, json!({}));
    assert_eq!(
        (&missing["ok"], &missing["issues"][0]["code"]),
        (&json!(false), &json!("asset_missing")),
        "{missing}"
    );
}
