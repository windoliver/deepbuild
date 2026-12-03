mod glb;

use deep_canvas_scene3d::gltf;
use glb::{names, Binary, TRIANGLE};
use serde_json::{json, Value};

const CRITERION: &str = "#4389.1f56e526";

const POSED_NODE: usize = 1;

fn child_node_posed(pose: Value) -> Vec<u8> {
    let mut b = Binary::default();
    let positions = b.floats(&TRIANGLE);
    let indices = b.view(&[0u16, 1, 2].map(u16::to_le_bytes).concat());
    let mut child = json!({"mesh": 0});
    for (k, v) in pose.as_object().unwrap() {
        child[k] = v.clone();
    }
    b.file(json!({
        "accessors": [
            {"bufferView": positions, "componentType": 5126, "count": 3, "type": "VEC3"},
            {"bufferView": indices, "componentType": 5123, "count": 3, "type": "SCALAR"},
        ],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1}]}],
        "nodes": [{"children": [POSED_NODE]}, child],
        "scenes": [{"nodes": [0]}],
        "scene": 0,
    }))
}

fn poses() -> [(&'static str, Value); 2] {
    [
        ("rotation [1e200, 0, 0, 1], whose matrix reaches -Infinity", json!({"rotation": [1e200, 0.0, 0.0, 1.0]})),
        (
            "rotation [1e200, 0, 0, 1] at scale [1, 0, 1], whose matrix reaches NaN",
            json!({"rotation": [1e200, 0.0, 0.0, 1.0], "scale": [1.0, 0.0, 1.0]}),
        ),
    ]
}

fn non_finite(world: &[[f64; 4]; 3]) -> usize {
    world.iter().flatten().filter(|x| !x.is_finite()).count()
}

#[test]
fn a_node_transform_reaching_nan_or_infinity_is_refused_by_import_naming_the_node() {
    let clean = gltf::import(&child_node_posed(json!({"translation": [1.0, 2.0, 3.0]})), "fixture", 0, &|_| None)
        .unwrap_or_else(|fault| panic!("{CRITERION}: the translated node's file is refused: {fault}"));
    assert!(clean.nodes.iter().all(|n| non_finite(&n.world) == 0), "{CRITERION}: the translated node's world is not finite");
    let mut failures = Vec::new();
    for (what, pose) in poses() {
        match gltf::import(&child_node_posed(pose), "fixture", 0, &|_| None) {
            Ok(imported) => failures.push(format!(
                "node {POSED_NODE} at {what} imports, its world holding {} non-finite numbers",
                imported.nodes.iter().map(|n| non_finite(&n.world)).sum::<usize>()
            )),
            Err(fault) if !names(&fault, "node", POSED_NODE) => {
                failures.push(format!("node {POSED_NODE} at {what} is refused without naming node {POSED_NODE}: {fault}"))
            }
            Err(_) => {}
        }
    }
    assert!(failures.is_empty(), "{CRITERION}: gltf::import:\n  {}", failures.join("\n  "));
}

#[test]
fn a_node_transform_reaching_nan_or_infinity_is_refused_by_rig_naming_the_node() {
    let clean = gltf::rig(&child_node_posed(json!({"translation": [1.0, 2.0, 3.0]})), 0)
        .unwrap_or_else(|fault| panic!("{CRITERION}: the translated node's rig is refused: {fault}"));
    assert_eq!(clean.len(), 2, "{CRITERION}: the translated node's rig");
    let mut failures = Vec::new();
    for (what, pose) in poses() {
        match gltf::rig(&child_node_posed(pose), 0) {
            Ok(rig) => failures.push(format!(
                "node {POSED_NODE} at {what} rigs, its local matrix holding {} non-finite numbers",
                rig.get(&POSED_NODE.to_string()).map_or(0, |(_, local)| non_finite(local))
            )),
            Err(fault) if !names(&fault, "node", POSED_NODE) => {
                failures.push(format!("node {POSED_NODE} at {what} is refused without naming node {POSED_NODE}: {fault}"))
            }
            Err(_) => {}
        }
    }
    assert!(failures.is_empty(), "{CRITERION}: gltf::rig:\n  {}", failures.join("\n  "));
}
