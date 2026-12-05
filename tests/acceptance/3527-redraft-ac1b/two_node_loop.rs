use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::Duration;

use deep_canvas_scene3d::gltf;
use serde_json::{json, Value};

const DEADLINE: Duration = Duration::from_secs(5);

fn glb(nodes: Value) -> Vec<u8> {
    let doc = json!({
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": nodes,
    });
    let mut text = serde_json::to_vec(&doc).unwrap();
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let mut out = b"glTF".to_vec();
    out.extend(2u32.to_le_bytes());
    out.extend(((12 + 8 + text.len()) as u32).to_le_bytes());
    out.extend((text.len() as u32).to_le_bytes());
    out.extend(0x4E4F_534Au32.to_le_bytes());
    out.extend(&text);
    out
}

fn rig_in_time(bytes: Vec<u8>, call: &str) -> Result<usize, String> {
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(gltf::rig(&bytes, 0).map(|rig| rig.len()));
    });
    match rx.recv_timeout(DEADLINE) {
        Ok(read) => read,
        Err(RecvTimeoutError::Timeout) => panic!(
            "#3527.03722d52: {call} did not return within {} s",
            DEADLINE.as_secs()
        ),
        Err(RecvTimeoutError::Disconnected) => {
            panic!("#3527.03722d52: {call} panicked instead of returning")
        }
    }
}

#[test]
fn rig_refuses_a_glb_whose_two_nodes_list_each_other_as_children_at_params_sha256_inside_its_deadline() {
    let tree = rig_in_time(
        glb(json!([{"name": "a", "children": [1]}, {"name": "b"}])),
        "gltf::rig on the two-node tree a -> b, scene 0,",
    );
    assert_eq!(
        tree,
        Ok(2),
        "#3527.03722d52: gltf::rig on the two-node tree a -> b read {tree:?}, not its 2 nodes"
    );
    let call = "gltf::rig on the two-node loop a -> b -> a, scene 0,";
    let looped = rig_in_time(
        glb(json!([{"name": "a", "children": [1]}, {"name": "b", "children": [0]}])),
        call,
    );
    match looped {
        Err(fault) => assert!(
            fault.starts_with("params/sha256"),
            "#3527.03722d52: {call} was refused at {fault:?}, not at params/sha256"
        ),
        Ok(nodes) => panic!("#3527.03722d52: {call} read the loop as a rig of {nodes} nodes"),
    }
}
