use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JD6278000000000000000001";
const RALLY: &str = include_str!("../gallery/net-rally.json");
const PROGRAM: &[u8] = include_bytes!("../gallery/net-rally.wasm");
const BLOCK: &[u8] = include_bytes!("../../../packages/jobs/game/fixtures/block.glb");
const STEPS: usize = 120;

fn kept(root: &Path, bytes: &[u8]) -> String {
    let sha = format!("{:x}", Sha256::digest(bytes));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the store");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), bytes).expect("a stored file");
    sha
}

fn a_rally_beside_a_falling(block: &str) -> Value {
    let mut doc: Value = serde_json::from_str(RALLY).expect("the rally");
    doc["requires"]["modules"]["physics"] = json!("^1");
    doc["items"]["match"]["params"]["window"] = json!(8);
    doc["worlds"] = json!({"yard": {
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0],
        "backend": {"name": "rapier3d", "version": "=0.36.1"}, "checkpoint": {"every": 60},
        "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 32, "particles": 0},
        "contact_materials": {"m": {"density": 1000}},
        "shapes": {"slab": {"kind": "box", "half": [10, 0.5, 10]}, "block": {"kind": "convex", "from": {"asset": block}}},
        "bodies": {
            "ground": {"kind": "static", "shapes": [{"shape": "slab", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}},
            "block": {"kind": "dynamic", "shapes": [{"shape": "block", "contact_material": "m"}], "pose": {"pos": [0, 4, 0]}}},
    }});
    doc
}

fn states(of: &Value) -> Vec<(i64, String)> {
    let hashes = of["hashes"].as_array().into_iter().flatten();
    hashes
        .filter_map(|h| Some((h["step"].as_i64()?, h["hash"].as_str()?.to_string())))
        .collect()
}

#[test]
fn a_match_its_record_and_its_rollback_check_step_a_world_shaped_by_a_stored_mesh() {
    let root = std::env::temp_dir().join(format!("deep-show-6278-match-{}", std::process::id()));
    kept(&root, PROGRAM);
    let doc = a_rally_beside_a_falling(&kept(&root, BLOCK));
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "claims": {"claim:c1": {"session": "sess-alpha", "deliverables": [DOC],
            "requirements": [{"id": "req:r1", "check": {"kind": "net.rollback", "steps": STEPS}}]}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": doc},
            {"call": "match", "doc": DOC, "steps": STEPS},
            {"call": "logic", "doc": DOC, "steps": STEPS},
            {"call": "verdict", "claim": "claim:c1"},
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
    let [shown, played, recorded, judged] = [0, 1, 2, 3].map(|k| &answer["replies"][k]);
    assert_eq!(shown["outcome"], "presented", "{shown}");
    let [mine, theirs] = [0, 1].map(|k| states(&played["copies"][k]));
    assert_eq!((mine.len(), &mine), (2, &theirs), "{played}");
    assert_eq!(states(recorded), mine, "{}", recorded["hashes"]);
    let row = &judged["requirements"][0];
    assert_eq!(row["result"], "PASS", "{row}");
}
