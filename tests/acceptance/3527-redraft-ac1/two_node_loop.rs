use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use deep_canvas_scene3d::gltf;
use serde_json::{json, Value};

const CRITERION: &str = "#3527.03722d52";

const DEADLINE: Duration = Duration::from_secs(5);

fn glb(doc: &Value) -> Vec<u8> {
    let mut chunk = serde_json::to_vec(doc).unwrap();
    while !chunk.len().is_multiple_of(4) {
        chunk.push(b' ');
    }
    let mut out = Vec::new();
    out.extend(b"glTF");
    out.extend(2u32.to_le_bytes());
    out.extend((12 + 8 + chunk.len() as u32).to_le_bytes());
    out.extend((chunk.len() as u32).to_le_bytes());
    out.extend(0x4E4F_534Au32.to_le_bytes());
    out.extend(chunk);
    out
}

fn two_nodes(second_lists_first: bool) -> Vec<u8> {
    let back: Vec<u64> = if second_lists_first { vec![0] } else { vec![] };
    glb(&json!({
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [
            {"name": "first", "children": [1]},
            {"name": "second", "children": back},
        ],
    }))
}

fn rig_within_deadline(bytes: Vec<u8>, what: &str) -> Result<Vec<String>, String> {
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(gltf::rig(&bytes, 0).map(|rig| rig.keys().cloned().collect::<Vec<_>>()));
    });
    rx.recv_timeout(DEADLINE).unwrap_or_else(|_| {
        panic!(
            "{CRITERION}: gltf::rig(<{what}>, 0) did not return within {} s",
            DEADLINE.as_secs()
        )
    })
}

#[test]
fn rig_refuses_two_nodes_that_list_each_other_as_children_at_params_sha256_inside_its_deadline() {
    let tree = rig_within_deadline(two_nodes(false), "the two-node tree");
    assert_eq!(
        tree,
        Ok(vec!["first".to_string(), "second".to_string()]),
        "{CRITERION}: gltf::rig on the same two nodes with no loop should read both"
    );
    match rig_within_deadline(two_nodes(true), "the two-node loop") {
        Err(fault) if fault.starts_with("params/sha256:") => {}
        Err(fault) => panic!("{CRITERION}: gltf::rig refused the two-node loop, but not at params/sha256: {fault}"),
        Ok(names) => panic!("{CRITERION}: gltf::rig read the two-node loop as nodes {names:?}"),
    }
}
