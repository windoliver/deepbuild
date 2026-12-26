#![cfg(all(feature = "logic", feature = "scene3d"))]

use deep_canvas::canon::sha256_hex;
use deep_canvas::registry::{BuildSet, Registry};
use serde_json::{json, Value};

const ARM: &[u8] = include_bytes!("../../../packages/jobs/import/fixtures/scene/arm.glb");
const STORES_A_QUARTER_AND_EMITS_HIT_AT_STEP_31: &str = r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (global (export "emits_at") i32 (i32.const 2048))
  (func (export "init") (param i64))
  (func (export "step") (param $k i64)
    (f64.store (i32.const 1024) (f64.const 0.25))
    (if (i64.eq (local.get $k) (i64.const 31)) (then (i32.store (i32.const 2048) (i32.const 1))))))"#;
const LOGIC_HZ: i64 = 60;
const WORLD_HZ: i64 = 50;
const FLICKS_PER_WORLD_STEP: i64 = 705_600_000 / WORLD_HZ;

fn played(start: &str, time_remaps: Value) -> Result<Value, String> {
    let program = wat::parse_str(STORES_A_QUARTER_AND_EMITS_HIT_AT_STEP_31).unwrap();
    let (arm, brain) = (sha256_hex(ARM), sha256_hex(&program));
    let bone = json!({"radius": 0.1, "mass": 1, "swing": [40, 40], "twist": [-20, 20]});
    let doc = json!({
        "format": 1, "profile": "scene", "size": [640, 360], "seed": 1,
        "transport": {"frame_rate": [60, 1], "span": "1s"},
        "items": {
            "hero": {"kind": "mesh.asset@1", "params": {"sha256": arm, "node": {"scene": 0}}, "at": {"pos": [0, 2, 0]}},
            "brain": {"kind": "logic@1", "params": {"program": brain, "step_rate": LOGIC_HZ, "emits": {"hit": {}},
                      "writes": {"rate": {"type": "f64", "count": 1}}}}
        },
        "time_remaps": time_remaps,
        "worlds": {"lab": {
            "kind": "physics.world@1", "step_rate": WORLD_HZ,
            "capacity": {"bodies": 2, "shapes": 2, "joints": 1, "contacts": 16, "particles": 0},
            "contact_materials": {}, "shapes": {}, "bodies": {},
            "ragdolls": {"doll": {"skin": "hero", "map": {"root": bone, "tip": bone}, "start": start}}
        }}
    });
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_physics::module::module(
            &deep_physics_rapier::build(),
        ))
        .with(deep_canvas_sandbox::module::module())
        .with(deep_logic::module::module())
        .seal()
        .map_err(|e| e.what)?;
    let read = |sha: &str| match sha {
        _ if sha == arm => Some(ARM.to_vec()),
        _ if sha == brain => Some(program.clone()),
        _ => None,
    };
    deep_play::form::played(&sealed, &doc, &[], &read).map_err(|i| i.to_json().to_string())
}

fn posed_at_step(form: &Value, k: i64) -> bool {
    let mut frame = form.clone();
    deep_canvas_physics::written::write(&mut frame, k * FLICKS_PER_WORLD_STEP, None);
    frame.pointer("/items/hero/params/pose").is_some()
}

#[test]
fn a_skin_goes_limp_from_the_first_world_step_at_or_after_its_logic_item_emits_the_start_kind() {
    let form = played("brain.hit", json!({})).unwrap();
    assert_eq!([25, 26].map(|k| posed_at_step(&form, k)), [false, true]);
}

#[test]
fn a_ragdoll_in_a_world_at_a_quarter_goes_limp_and_moves_at_the_document_steps_its_world_reaches() {
    let slow = json!({"slow": {"target": "lab", "map": {"logic": {"rate": "brain.rate"}}}});
    let form = played("brain.hit", slow).unwrap();
    assert_eq!([27, 28].map(|k| posed_at_step(&form, k)), [false, true]);
    let steps = &form["arrays"]["lab.doll.pose_positions"]["steps"];
    assert_eq!(
        [0, 1, 2].map(|i| steps[i]["step"].as_i64()),
        [28, 32, 36].map(Some)
    );
}

#[test]
fn a_ragdoll_waiting_for_a_kind_its_logic_item_never_emits_is_refused_by_that_kind() {
    let refused = played("brain.gone", json!({})).unwrap_err();
    assert!(refused.contains("brain.gone"), "{refused}");
}
