use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JD6296000000000000000001";
const FLICKS: i64 = 705_600_000;
const STEPS: usize = 60;
const SAVED_AT: usize = 30;
const DRIVES_SUMS_Z_AND_SAVES: &str = "0061736d0100000001050160017e000303020000050401010101061e047f0041000b7f004180080b7f004180100b7c014400000000000000000b073a06066d656d6f727902000872656164735f617403000866697265735f61740301097772697465735f6174030204696e69740000047374657000010a460202000b41004180084101360200418408440000000000409f40390300230341102b0300a0240341801041102b030039030041881023033903004190102000421d513602000b";

fn a_kart_whose_logic_reads_its_place(program: &str) -> Value {
    let wheel = |x: f64, z: f64, steers: bool| {
        json!({"at": [x, -0.2, z], "radius": 0.3, "suspension": {"rest": 0.3, "travel": 0.2, "hz": 4.0},
            "grip": 1.0, "steers": steers, "drives": !steers})
    };
    json!({
        "format": 1, "profile": "scene", "title": "Kart", "description": "A kart whose logic drives it and reads where it is.",
        "size": [64, 36], "seed": 6296, "transport": {"frame_rate": [60, 1], "span": "1s"},
        "items": {"driver": {"id": "driver", "kind": "logic@1", "name": "Driver", "order": "a1", "params": {
            "program": program, "step_rate": 60, "reads": ["track.kart.pos"], "fires": {"track": ["drive"]},
            "writes": {"at": {"type": "f64"}, "sum": {"type": "f64"}, "ask": {"type": "i32"}},
            "saves": {"slots": 1, "request": "ask"}}}},
        "worlds": {"track": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0],
            "backend": {"name": "rapier3d", "version": "=0.36.1"}, "checkpoint": {"every": SAVED_AT},
            "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 64, "particles": 0},
            "contact_materials": {"m": {"density": 1000}},
            "shapes": {"chassis": {"kind": "box", "half": [0.8, 0.3, 1.5]}, "slab": {"kind": "box", "half": [200, 0.5, 200]}},
            "bodies": {
                "ground": {"kind": "static", "shapes": [{"shape": "slab", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}},
                "kart": {"kind": "vehicle", "shapes": [{"shape": "chassis", "contact_material": "m"}], "pose": {"pos": [0, 0.8, 20]},
                    "mass": 400.0, "vehicle": {"steer_max": 30.0, "wheels": {
                        "fl": wheel(0.7, 1.2, true), "fr": wheel(-0.7, 1.2, true),
                        "rl": wheel(0.7, -1.2, false), "rr": wheel(-0.7, -1.2, false)}}}},
            "inputs": {"drive": {"kind": "drive", "targets": ["kart"], "on": {"logic": "driver"}}},
            "outputs": {"place": {"from": "kart", "read": "pos"}},
        }},
    })
}

fn at(row: &Value, name: &str) -> f64 {
    let v = &row["arrays"][format!("driver.{name}")];
    (v.as_f64().or_else(|| v[0].as_f64())).unwrap_or_else(|| panic!("driver.{name}: {row}"))
}

#[test]
fn a_karts_place_reaches_its_logic_in_a_frame_a_replay_and_a_reopened_save() {
    let bytes: Vec<u8> = (0..DRIVES_SUMS_Z_AND_SAVES.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&DRIVES_SUMS_Z_AND_SAVES[i..i + 2], 16).expect("hex"))
        .collect();
    let sha = format!("{:x}", Sha256::digest(&bytes));
    let root = std::env::temp_dir().join(format!("deep-show-6296-{}", std::process::id()));
    let saves = root.join("saves");
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the store");
    std::fs::create_dir_all(&saves).expect("the saves folder");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), &bytes).expect("the program");
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": a_kart_whose_logic_reads_its_place(&sha)},
            {"call": "logic", "doc": DOC, "steps": STEPS, "saves_dir": saves},
            {"call": "open_save", "doc": DOC, "steps": STEPS, "saves_dir": saves, "slot": 1},
            {"call": "eval", "doc": DOC, "t": 45 * FLICKS / 60, "arrays": ["driver.at"]},
        ],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    std::fs::remove_dir_all(&root).ok();
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    let [shown, played, opened, frame] = [0, 1, 2, 3].map(|i| answer["replies"][i].clone());
    assert_eq!(shown["outcome"], "presented", "{shown}");
    let step = |k: usize| &played["steps"][k];
    assert_eq!(
        at(step(0), "at"),
        20.0,
        "the kart starts where its world puts it"
    );
    assert!(
        at(step(STEPS - 1), "at") > 20.5,
        "a second at full drive takes it on: {}",
        step(STEPS - 1)
    );
    assert_eq!(
        at(&frame, "at"),
        at(step(45), "at"),
        "the frame shows step 45's place"
    );
    let went_on = opened["steps"].as_array().unwrap_or_else(|| {
        panic!(
            "the reopened run's steps: {opened} after {}",
            played["saves"]
        )
    });
    let last = went_on.last().expect("a step");
    assert_eq!(
        last["step"],
        json!(STEPS - 1),
        "played on from step {SAVED_AT}"
    );
    assert_eq!(
        at(last, "sum"),
        at(step(STEPS - 1), "sum"),
        "the reopened run reads every place the straight run read"
    );
}
