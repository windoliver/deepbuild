use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const MERGE_BASE: &str = "0590d3c01b19b5c1234f5aa3fb9c933498ec9903";
const RECORDED: &str = include_str!("merge-base-bytes.json");

fn free_fall() -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4, "gravity": [0, -9.81, 0],
        "seed": 4235, "mode": "dynamic",
        "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 8, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
        "shapes": {"ball": {"kind": "sphere", "radius": 0.1}},
        "bodies": {
            "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}],
                     "pose": {"pos": [0, 10, 0]}, "mass": 1, "sleep": false}},
        "outputs": {
            "fall": {"from": "ball", "read": "velocity"},
            "pace": {"from": "ball", "read": "speed", "sample": 12, "average": 12}}
    })
}

fn machine() -> String {
    let build = deep_physics_rapier::build();
    format!("{} {}", build.target, build.rustc)
}

#[test]
fn ac6_a_world_with_no_acceleration_output_bakes_the_merge_base_bytes() {
    let world = free_fall();
    let outputs = world["outputs"].as_object().expect("outputs");
    assert!(
        outputs
            .values()
            .all(|o| !matches!(o["read"].as_str(), Some("acceleration" | "acceleration_size"))),
        "the world reads no acceleration"
    );

    let store: PathBuf = std::env::temp_dir().join(format!(
        "deep-4235-redraft5-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos())
    ));
    let run = Run::new(None).expect("the unplanted runner");
    let call = json!({"call": "bake", "world": world, "steps": 240, "frame_rate": "60/1",
                      "store": store.to_str().expect("a UTF-8 temp path")});
    let reply = run.answer(&call).expect("a reply to the bake");
    assert_eq!(reply["ok"], json!(true), "the bake: {reply}");
    assert_eq!(reply["reused"], json!(false), "a fresh store bakes: {reply}");
    let key = reply["key"].as_str().expect("the bake's key").to_string();
    let path = store.join(format!("{key}.json"));
    let bytes = std::fs::read(&path);
    let _ = std::fs::remove_dir_all(&store);
    let bytes = bytes.unwrap_or_else(|e| panic!("the stored record {}: {e}", path.display()));
    let got = sha256_hex(&bytes);

    let name = machine();
    println!("fixture entry: {name}");
    println!("bake key: {key}");
    println!("bake record bytes: {}", bytes.len());
    println!("bake record sha256: {got}");

    let recorded: Value = serde_json::from_str(RECORDED).expect("merge-base-bytes.json parses");
    assert_eq!(recorded["merge_base"], json!(MERGE_BASE), "the fixture names the merge base");
    let Some(want) = recorded["sha256"][&name].as_str() else {
        panic!(
            "BLOCKED: no merge-base value recorded for machine `{name}` in merge-base-bytes.json; \
             run this test at the merge base {MERGE_BASE} on this machine and record the printed \
             `bake record sha256` under that name (README.md)"
        );
    };
    assert_eq!(
        got, want,
        "the bake record's bytes differ from the merge base's on machine `{name}` (key {key})"
    );
}
