#![cfg(target_os = "macos")]

use std::io::Write;
use std::process::{Command, Stdio};

use deep_canvas::canon::sha256_hex;
use serde_json::{json, Value};

const BLOCK: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../packages/jobs/game/fixtures/block.glb"
);
const A_SECOND: u64 = 60;
const WORDS_A_PARTICLE: usize = 7;

fn grit_poured_beside(crate_shape: &Value) -> Value {
    let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": id, "layer": "main", "kind": kind, "params": params});
    let mut document = json!({
        "format": 1, "id": "grit-1616", "profile": "scene", "title": "Grit", "description": "Grit on a floor.",
        "size": [64, 64], "camera": "cam", "seed": 1616, "transport": {"span": "2s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1", "physics": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": item("cam", "camera@1", json!({"projection": "perspective", "position": [0, 2, 6], "target": [0, 0.5, 0], "fov": 40})),
            "grit": item("grit", "particles.stepped@1", json!({
                "step_rate": 60, "count": 256, "emit": {"shape": {"box": {"size": [1, 0.2, 1]}}, "bursts": [{"t": "0s", "count": 256}]},
                "forces": {"gravity": [0, -9.81, 0]}, "collide": {"world": "yard"},
                "draw": "dot", "size": 3, "opacity": 1, "color": [{"at": 0, "role": "ink"}]})),
        },
        "worlds": {"yard": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0],
            "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 64, "particles": 0},
            "contact_materials": {"m": {"density": 1000}},
            "shapes": {"slab": {"kind": "box", "half": [20, 0.5, 20]}, "crate": crate_shape},
            "bodies": {
                "floor": {"kind": "static", "shapes": [{"shape": "slab", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}},
                "crate": {"kind": "dynamic", "shapes": [{"shape": "crate", "contact_material": "m"}], "pose": {"pos": [8, 0.6, 0]}}},
        }},
    });
    document["items"]["grit"]["at"] = json!({"pos": [0, 1, 0]});
    document
}

fn heights_after_a_second(name: &str, document: &Value) -> Vec<f32> {
    let out = std::env::temp_dir().join(format!("deep-1616-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&out).expect("the test's folder");
    let doc = out.join("doc.json");
    std::fs::write(&doc, document.to_string()).expect("the document is written");
    let look = json!({"roles": {"ink": "#ffffff", "ground": "#000000"}});
    let block = sha256_hex(&std::fs::read(BLOCK).expect("the block"));
    let call = json!({"call": "view3d", "doc": doc, "look": look, "size": [64, 64], "fps": A_SECOND,
                      "frames": A_SECOND + 1, "capture": [A_SECOND], "read": ["grit.buffer"], "assets": {block: BLOCK}});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": out, "calls": [call]}).to_string();
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let done = child.wait_with_output().expect("deep-gpu exits");
    let answer: Value = serde_json::from_slice(&done.stdout).expect("one JSON answer");
    let reply = &answer["replies"][0];
    let file = reply["frames"][A_SECOND as usize]["read"]["grit.buffer"]["file"]
        .as_str()
        .unwrap_or_else(|| panic!("the grit beside {name} is read: {reply}"));
    let words = std::fs::read(out.join(format!("{file}.u32"))).expect("the buffer");
    std::fs::remove_dir_all(&out).ok();
    let (words, _) = words.as_chunks::<4>();
    words
        .iter()
        .map(|w| f32::from_le_bytes(*w))
        .skip(1)
        .step_by(WORDS_A_PARTICLE)
        .collect()
}

#[test]
fn grit_lands_on_the_floor_of_a_world_with_a_crate_shaped_by_a_stored_mesh() {
    let sha = sha256_hex(&std::fs::read(BLOCK).expect("the block"));
    let box_shape = json!({"kind": "box", "half": [0.5, 0.5, 0.5]});
    let stored_shape = json!({"kind": "convex", "from": {"asset": sha}});
    let beside_a_box = heights_after_a_second("a-box", &grit_poured_beside(&box_shape));
    assert_eq!(beside_a_box.len(), 256);
    assert!(
        beside_a_box.iter().all(|y| (-0.005..0.9).contains(y)),
        "the grit falls and stays on the floor: {beside_a_box:?}"
    );
    let beside_a_mesh = heights_after_a_second("a-stored-mesh", &grit_poured_beside(&stored_shape));
    assert_eq!(beside_a_mesh, beside_a_box);
}
