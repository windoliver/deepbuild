mod glb;

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels, Refused};
use serde_json::{json, Value};

const DOCUMENT: &str = "#3527.498febc0";

fn posed_turret() -> Value {
    let array = |ty: &str, values: Value| {
        json!({"type": ty, "count": 1, "every": 10, "linear": false,
            "steps": [{"step": 0, "changed": [[0, 1]], "values": [[0, values]]}]})
    };
    json!({
        "size": [64, 64],
        "camera": "cam",
        "seed": 7,
        "arrays": {
            "brain.live": array("bool", json!([true])),
            "brain.gen": array("i32", json!([0])),
            "brain.yaw": array("f64", json!([30.0])),
        },
        "items": {
            "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                "position": [0, 2, 10], "target": [0, 0, 0], "fov": 40}},
            "tank": {"kind": "mesh.asset@1", "params": {"sha256": "a".repeat(64), "node": 0,
                "paint": {"fill": {"role": "block"}}}},
            "units": {"kind": "instance@1", "params": {
                "of": ["tank"],
                "live": {"array": "brain.live", "as": "bool"},
                "gen": {"array": "brain.gen", "as": "u32"},
                "parts": {"turret": {"array": "brain.yaw", "as": "f64"}},
            }},
        },
    })
}

fn evaluated(file: Vec<u8>) -> Result<Vec<String>, Refused> {
    let look = Look3::read(&json!({"roles": {"block": "#808080"}})).unwrap();
    let read = move |_: &str| Some(file.clone());
    evaluate_with(&posed_turret(), 0, &look, &mut Labels::new(), &read)
        .map(|scene| scene.layers.iter().flat_map(|l| &l.solids).map(|s| s.id.clone()).collect())
}

#[test]
fn an_instancer_posing_a_part_of_a_looped_mesh_asset_is_refused_naming_the_prototypes_asset() {
    let tree = glb::with_nodes(
        json!([{"name": "hull", "mesh": 0, "children": [1]}, {"name": "turret"}]),
        json!({}),
    );
    let drawn = glb::within(&format!("{DOCUMENT}: evaluate_with(<posed turret on a tree>)"), move || {
        evaluated(tree)
    });
    match drawn {
        Ok(ids) if ids.iter().any(|id| id.starts_with("units#0")) => {}
        other => panic!("{DOCUMENT}: the posed turret on a tree file doesn't draw units#0: {other:?}"),
    }
    let what = format!("{DOCUMENT}: evaluate_with(<posed turret on the two-node loop>)");
    match glb::within(&what, || evaluated(glb::two_node_loop())) {
        Ok(ids) => panic!("{what} drew {ids:?}, not a refusal"),
        Err(refused) => assert!(
            refused.path.starts_with("items/tank/params/sha256"),
            "{what} was refused as {} at {}, not naming the prototype's asset items/tank/params/sha256",
            refused.code,
            refused.path
        ),
    }
}
