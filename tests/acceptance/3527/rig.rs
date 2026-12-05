mod glb;

use deep_canvas_scene3d::gltf;
use serde_json::json;

const TWO_NODE_LOOP: &str = "#3527.03722d52";
const OTHER_LOOPS: &str = "#3527.3560efcd";
const PAST_4096: &str = "#3527.ebdf23b5";

fn refused_as_reached_twice(criterion: &str, fixture: &str, bytes: Vec<u8>) {
    let what = format!("{criterion}: gltf::rig(<{fixture}>, 0)");
    let read = glb::within(&what, move || gltf::rig(&bytes, 0).map(|rig| rig.len()));
    match read {
        Ok(names) => panic!("{what} read {names} nodes, not a refusal"),
        Err(fault) => assert!(
            fault.starts_with("params/sha256") && fault.contains("reached twice"),
            "{what} was refused as {fault:?}, not at params/sha256 saying a node is reached twice"
        ),
    }
}

#[test]
fn two_nodes_that_list_each_other_are_refused_by_rig_at_params_sha256() {
    refused_as_reached_twice(TWO_NODE_LOOP, "two-node loop", glb::two_node_loop());
}

#[test]
fn a_self_loop_a_three_node_loop_and_a_node_under_two_parents_are_refused_by_rig() {
    let fixtures = [
        ("one node that lists itself", json!([{"name": "hull", "mesh": 0, "children": [0]}])),
        (
            "three-node loop",
            json!([
                {"name": "hull", "mesh": 0, "children": [1]},
                {"name": "turret", "children": [2]},
                {"name": "barrel", "children": [0]},
            ]),
        ),
        (
            "node under two parents",
            json!([
                {"name": "hull", "mesh": 0, "children": [1, 2]},
                {"name": "turret", "children": [2]},
                {"name": "barrel"},
            ]),
        ),
    ];
    for (fixture, nodes) in fixtures {
        refused_as_reached_twice(OTHER_LOOPS, fixture, glb::with_nodes(nodes, json!({})));
    }
}

#[test]
fn five_thousand_nodes_sharing_one_name_are_refused_as_a_tree_past_4096_nodes() {
    let mut nodes = vec![json!({"name": "part", "mesh": 0, "children": (1..5000).collect::<Vec<_>>()})];
    nodes.extend((1..5000).map(|_| json!({"name": "part"})));
    let bytes = glb::with_nodes(json!(nodes), json!({}));
    let what = format!("{PAST_4096}: gltf::rig(<5,000 nodes named part>, 0)");
    match glb::within(&what, move || gltf::rig(&bytes, 0).map(|rig| rig.len())) {
        Ok(names) => panic!("{what} took the file: 5,000 nodes read as a rig of {names} name(s)"),
        Err(fault) => assert!(
            fault.starts_with("params/sha256") && fault.contains("4,096"),
            "{what} was refused as {fault:?}, not at params/sha256 as a tree past 4,096 nodes"
        ),
    }
}
