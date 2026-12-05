// Issue #4235, criterion 6 (its bytes part): "A world with no such output gives bake bytes equal
// to the merge base's". A free-fall world whose outputs read `velocity` and a sampled `speed`, and
// no `acceleration` or `acceleration_size`, is baked 240 steps at frame rate 60/1 into a store
// through `deep_physics_rapier::runner::Run`; the sha256 of the whole record the store keeps,
// `<store>/<key>.json`, must equal the one recorded for this machine at the merge base
// (merge-base-bytes.json beside this file). The record holds its bake key, and the key names the
// target triple and rustc (Bake and golden), so the value is recorded per machine: a machine with
// no recorded value fails, never passes. See README.md.

use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const FIXTURE: &str = include_str!("merge-base-bytes.json");

/// A 1 kg ball falling from rest under gravity, with nothing under it, read as `velocity` every
/// frame and as a `speed` sampled every 12 steps, and with no acceleration output.
fn free_fall() -> Value {
    json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
        "gravity": [0, -9.81, 0], "seed": 4235, "mode": "dynamic",
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
        "shapes": {"ball": {"kind": "sphere", "radius": 0.1}},
        "bodies": {
            "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}],
                     "pose": {"pos": [0, 30, 0]}, "mass": 1}
        },
        "outputs": {
            "fall": {"from": "ball", "read": "velocity"},
            "pace": {"from": "ball", "read": "speed", "sample": 12}
        }
    })
}

/// The name this machine's value is recorded under: what the bake key binds of the machine, its
/// target triple and its rustc.
fn machine() -> String {
    let b = deep_physics_rapier::build();
    format!("{} | {}", b.target, b.rustc)
}

#[test]
fn a_world_with_no_acceleration_output_bakes_the_merge_bases_bytes() {
    let world = free_fall();
    let outputs = world["outputs"].as_object().expect("outputs");
    assert!(
        outputs.values().all(|o| !matches!(
            o["read"].as_str(),
            Some("acceleration" | "acceleration_size")
        )),
        "the world reads no acceleration"
    );

    let store: PathBuf =
        std::env::temp_dir().join(format!("acceptance-4235-redraft4-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&store);
    let run = Run::new(None).expect("the unplanted runner");
    let call = json!({"call": "bake", "world": world, "steps": 240, "frame_rate": "60/1",
                      "store": store.to_str().expect("a UTF-8 temp path")});
    let reply = run.answer(&call).expect("a reply to the bake");
    assert_eq!(reply["ok"], json!(true), "the bake: {reply}");
    assert_eq!(reply["reused"], json!(false), "a fresh store bakes");
    let key = reply["key"].as_str().expect("the bake's key");
    let path = store.join(format!("{key}.json"));
    let bytes = std::fs::read(&path)
        .unwrap_or_else(|e| panic!("the store keeps the record {}: {e}", path.display()));
    let _ = std::fs::remove_dir_all(&store);

    let got = sha256_hex(&bytes);
    let machine = machine();
    println!("bake key: {key}");
    println!("bake record bytes: {}", bytes.len());
    println!("bake record sha256: {got}");
    println!("fixture machine: {machine}");

    let fixture: Value = serde_json::from_str(FIXTURE).expect("merge-base-bytes.json parses");
    let Some(want) = fixture["machines"][&machine].as_str() else {
        panic!(
            "no merge-base value is recorded for machine {machine:?} in merge-base-bytes.json, so \
             nothing shows these bytes equal the merge base's; record the sha256 this test prints \
             when run at the merge base {} on this machine (README.md). This run's: {got}",
            fixture["merge_base"]
        );
    };
    assert_eq!(
        got, want,
        "a world with no acceleration output baked a record {} whose bytes differ from the merge \
         base's on {machine:?}",
        path.display()
    );
}
