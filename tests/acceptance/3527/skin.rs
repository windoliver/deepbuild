mod glb;

use deep_canvas_scene3d::gltf;
use serde_json::{json, Value};

const SKIN_LOOP: &str = "#3527.e05e447c";

#[test]
fn primitives_of_a_skinned_node_whose_two_joints_list_each_other_are_refused_at_params_sha256() {
    let bytes = glb::with_nodes(
        json!([
            {"name": "body", "mesh": 0, "skin": 0},
            {"name": "hip", "children": [2]},
            {"name": "knee", "children": [1]},
        ]),
        json!({"skins": [{"joints": [1, 2]}]}),
    );
    let what = format!("{SKIN_LOOP}: gltf::primitives(<skin whose joints hip and knee loop>, node body)");
    let read = glb::within(&what, move || {
        gltf::primitives(&bytes, &Value::from("body")).map(|p| p.primitives.len())
    });
    match read {
        Ok(primitives) => panic!("{what} returned node body's {primitives} primitives, not a refusal"),
        Err(fault) => assert!(
            fault.starts_with("params/sha256"),
            "{what} was refused as {fault:?}, not at params/sha256"
        ),
    }
}
