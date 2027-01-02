use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const AC1: &str = "AC1 #6644.68f46761";
const AC2: &str = "AC2 #6644.89f47784";
const DOC: &str = "01JD6644000000000000000001";
const WORLD: &str = "lab";
const TOWER: &str = "tower";

fn block(name: &str, low: f64, high: f64) -> Value {
    let corners: Vec<Value> = [low, high]
        .iter()
        .flat_map(|y| {
            [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]
                .map(|[x, z]| json!([x, y, z]))
        })
        .collect();
    json!({"name": name, "cell": 0, "hull": corners})
}

fn two_block_fracture_asset() -> Vec<u8> {
    let asset = json!({
        "pieces": [block("low", 0.0, 1.0), block("high", 1.0, 2.0)],
        "bonds": [{"a": "low", "b": "high"}],
    });
    serde_json::to_vec(&asset).expect("the asset's bytes")
}

fn sha256_of(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn scene_whose_breakable_names_its_pieces_by(sha: &str) -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "Tower by hash",
        "description": "A two-block tower whose breakable names its fracture asset by hash alone.",
        "size": [320, 180], "seed": 6644, "camera": "cam",
        "transport": {"frame_rate": [60, 1], "span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {"cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1", "params": {
            "projection": "perspective", "position": [0, 2, 8], "target": [0, 1, 0], "fov": 50, "near": 0.1, "far": 100}}},
        "worlds": {WORLD: {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0], "seed": 6644,
            "mode": "dynamic", "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 16, "shapes": 16, "joints": 0, "contacts": 256, "particles": 0},
            "contact_materials": {
                "ground": {"friction": 0.8, "restitution": 0, "density": 1000},
                "stone": {"friction": 0.7, "restitution": 0, "density": 2000},
            },
            "shapes": {"plane": {"kind": "plane", "normal": [0, 1, 0]}},
            "bodies": {"ground": {"kind": "static", "shapes": [{"shape": "plane", "contact_material": "ground"}]}},
            "breakables": {TOWER: {
                "pieces": sha, "at": {"pos": [0, 0.5, 0]}, "contact_material": "stone",
                "strength": {"per_level": [0.001]},
            }},
        }},
    })
}

fn store_holding(label: &str, assets: &[&[u8]]) -> PathBuf {
    let root = std::env::temp_dir().join(format!("deep-show-6644-{label}-{}", std::process::id()));
    std::fs::remove_dir_all(&root).ok();
    std::fs::create_dir_all(&root).expect("the store");
    for bytes in assets {
        let sha = sha256_of(bytes);
        std::fs::create_dir_all(root.join(&sha[..2])).expect("the asset's folder");
        std::fs::write(root.join(&sha[..2]).join(&sha[2..]), bytes).expect("the asset");
    }
    root
}

fn replies_of_deep_show_run(store: &Path, calls: Value) -> Vec<Value> {
    let scenario = json!({
        "evidence": store,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": calls,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-show answers");
    std::fs::remove_dir_all(store).ok();
    let answer: Value = serde_json::from_slice(&out.stdout)
        .unwrap_or_else(|e| panic!("deep-show answers one JSON object ({e}): {}", String::from_utf8_lossy(&out.stdout)));
    answer["replies"].as_array().cloned().unwrap_or_else(|| panic!("the answer's replies: {answer}"))
}

fn strings_in(v: &Value, out: &mut Vec<String>) {
    match v {
        Value::String(s) => out.push(s.clone()),
        Value::Array(a) => a.iter().for_each(|x| strings_in(x, out)),
        Value::Object(m) => m.values().for_each(|x| strings_in(x, out)),
        _ => {}
    }
}

fn names_path_ending(reply: &Value, tail: &str) -> bool {
    let mut all = Vec::new();
    strings_in(reply, &mut all);
    all.iter().any(|s| s.ends_with(tail))
}

fn breaks_between(reply: &Value, a: &str, b: &str) -> usize {
    reply["occurrences"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|r| r["kind"] == "break")
        .filter(|r| (r["a"] == a && r["b"] == b) || (r["a"] == b && r["b"] == a))
        .count()
}

#[test]
fn criterion_68f46761_a_breakable_naming_a_stored_fracture_asset_by_hash_alone_is_presented_and_its_world_breaks_that_assets_bond() {
    let asset = two_block_fracture_asset();
    let sha = sha256_of(&asset);
    let store = store_holding("held", &[&asset]);
    let replies = replies_of_deep_show_run(
        &store,
        json!([
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene_whose_breakable_names_its_pieces_by(&sha)},
            {"call": "world", "doc": DOC, "world": WORLD},
        ]),
    );
    let (shown, world) = (&replies[0], &replies[1]);
    assert_eq!(shown["outcome"], "presented", "{AC1}: deep_show presents the scene whose breakable names {sha} held in the store: {shown}");
    assert_eq!(world["ok"], true, "{AC1}: the shown scene's world is baked: {world}");
    let low = format!("{TOWER}#low");
    let high = format!("{TOWER}#high");
    assert_eq!(
        breaks_between(world, &low, &high),
        1,
        "{AC1}: the world's tower is the stored asset's two blocks, whose one bond breaks once as the tower lands: {world}"
    );
}

#[test]
fn criterion_89f47784_a_breakable_naming_a_fracture_asset_the_store_lacks_is_refused_naming_its_pieces() {
    let sha = sha256_of(&two_block_fracture_asset());
    let store = store_holding("lacking", &[]);
    let replies = replies_of_deep_show_run(
        &store,
        json!([{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene_whose_breakable_names_its_pieces_by(&sha)}]),
    );
    let shown = &replies[0];
    assert_eq!(shown["outcome"], "refused", "{AC2}: deep_show refuses the scene whose fracture asset {sha} isn't in the store: {shown}");
    let pieces = format!("breakables/{TOWER}/pieces");
    assert!(
        names_path_ending(shown, &pieces),
        "{AC2}: the refusal names {pieces}: {shown}"
    );
}
