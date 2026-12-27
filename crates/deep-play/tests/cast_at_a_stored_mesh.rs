#![cfg(feature = "logic")]

use deep_canvas::canon::sha256_hex;
use deep_canvas::registry::{BuildSet, Module, Registry};
use deep_canvas::schedule::{Options, Scheduler, Session};
use deep_logic::module::{State, STATE};
use serde_json::{json, Value};

const BLOCK: &[u8] = include_bytes!("../../../packages/jobs/game/fixtures/block.glb");
const COUNTS_WHAT_A_RAY_ALONG_X_HITS_AFTER_A_STEP_AND_DURING_IT: &str = r#"(module
    (import "physics.query_sync@1" "query" (func $query (param i32 i32)))
    (memory (export "memory") 4 4)
    (global (export "reads_at") i32 (i32.const 0))
    (global (export "writes_at") i32 (i32.const 4096))
    (global (export "services_at") i32 (i32.const 65536))
    (func (export "init") (param i64))
    (func $ray_along_x (param $at i32)
        (i32.store offset=8 (local.get $at) (i32.const -1))
        (f64.store offset=16 (local.get $at) (f64.const 100))
        (f64.store offset=48 (local.get $at) (f64.const 1)))
    (func (export "step") (param i64)
        (i32.store (i32.const 4096) (i32.load (i32.const 65712)))
        (call $ray_along_x (i32.const 65544))
        (i32.store (i32.const 65536) (i32.const 1))
        (call $ray_along_x (i32.const 131072))
        (call $query (i32.const 131072) (i32.const 196608))
        (i32.store (i32.const 4104) (i32.load (i32.const 196608)))))"#;
const HALF_A_SECOND: i64 = 705_600_000 / 2;

fn physics() -> Module {
    deep_canvas_physics::module::module(&deep_physics_rapier::build())
}

fn hits_baked_ahead_and_stepped_live(wall: Value) -> [f64; 4] {
    let program = wat::parse_str(COUNTS_WHAT_A_RAY_ALONG_X_HITS_AFTER_A_STEP_AND_DURING_IT);
    let program = program.expect("the program assembles");
    let (block, gun) = (sha256_hex(BLOCK), sha256_hex(&program));
    let document = json!({
        "format": 1, "profile": "scene", "size": [640, 360], "seed": 1,
        "transport": {"frame_rate": [60, 1], "span": "1s"},
        "items": {"gun": {"kind": "logic@1", "params": {"program": gun, "step_rate": 60,
            "services": {"physics.cast@1": {"max_per_step": 1}, "physics.query_sync@1": {"max_per_step": 1}},
            "writes": {"after": {"type": "i32"}, "during": {"type": "i32"}}}}},
        "worlds": {"range": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 8, "particles": 0},
            "contact_materials": {"m": {"density": 1000}}, "shapes": {"wall": wall},
            "bodies": {"wall": {"kind": "static", "shapes": [{"shape": "wall", "contact_material": "m"}],
                "pose": {"pos": [10, 0, 0]}}}
        }}
    });
    deep_logic::module::bind_services(deep_play::cast::bound);
    let mut answers_casts = physics();
    answers_casts.register = |r| {
        (physics().register)(r);
        deep_play::cast::register(r);
    };
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_sandbox::module::module())
        .with(deep_logic::module::module())
        .with(answers_casts)
        .seal()
        .expect("the logic, sandbox and physics modules seal together");
    let read = |sha: &str| match sha {
        _ if sha == gun => Some(program.clone()),
        _ if sha == block => Some(BLOCK.to_vec()),
        _ => None,
    };
    let form = deep_play::form::played(&sealed, &document, &[], &read)
        .unwrap_or_else(|i| panic!("the document is refused: {}", i.to_json()));
    let baked = |name: &str| {
        let array = &form["arrays"][format!("gun.{name}")];
        let read = deep_canvas::columns::map(array, array, HALF_A_SECOND, None, false);
        read.expect("the array is baked").values[0]
    };
    let mut scheduler = Scheduler::new(&sealed, Options::default());
    let mut session = Session::new(0, Default::default());
    session.load(&mut scheduler, &form);
    session.frame(&mut scheduler, HALF_A_SECOND, &Default::default());
    let issues = &session.report.issues;
    assert!(issues.is_empty(), "a frame's logic step fails: {issues:?}");
    let state = session.value(&scheduler, STATE, None).unwrap();
    let arrays = &state.as_typed::<State>().unwrap().arrays;
    let stepped = |name: &str| arrays[&format!("gun.{name}")][0].as_f64().unwrap();
    [
        baked("after"),
        baked("during"),
        stepped("after"),
        stepped("during"),
    ]
}

#[test]
fn a_logic_items_rays_hit_a_wall_shaped_by_a_stored_mesh_as_they_hit_a_box() {
    let cube = json!({"kind": "box", "half": [0.5, 0.5, 0.5]});
    let block = json!({"kind": "convex", "from": {"asset": sha256_hex(BLOCK)}});
    assert_eq!(
        [cube, block].map(hits_baked_ahead_and_stepped_live),
        [[1.0; 4]; 2]
    );
}
