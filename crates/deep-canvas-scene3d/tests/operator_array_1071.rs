use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels};
use serde_json::json;

const STEP: i64 = 11_760_000;

#[test]
fn a_frame_hands_a_material_operator_the_logic_array_it_reads_at_the_frame_s_step() {
    let look = Look3::read(&json!({"roles": {"ink": "#202020", "ground": "#ffffff"}})).unwrap();
    let doc = json!({
        "format": 1, "profile": "scene", "size": [64, 64], "camera": "cam",
        "transport": {"span": "10s", "frame_rate": [60, 1]},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                "params": {"projection": "perspective", "position": [0, 0, 6], "target": [0, 0, 0], "fov": 40}},
            "heat": {"id": "heat", "kind": "gpu.material@1", "name": "Heat", "order": "a1", "params": {
                "about": "Grey by the heat.", "origin": "composed",
                "inputs": {"heat": {"type": "f32", "from": {"array": {"source": "game.heat", "as": "f32", "count": 2}}, "default": 0}},
                "steps": {"i": {"op": "const@1", "args": {"value": 0, "type": "u32"}},
                          "h": {"op": "read@1", "args": {"buf": "heat", "i": "i"}},
                          "base": {"op": "compose@1", "args": {"x": "h", "y": "h", "z": "h"}}},
                "outputs": {"base_color": "base"}, "cost": {"ns_per_px": 2}}},
            "iron": {"id": "iron", "kind": "material@1", "name": "Iron", "order": "a2", "params": {"base_color": [1, 1, 1, 1], "op": "heat"}},
            "ingot": {"id": "ingot", "kind": "mark.box@1", "name": "Ingot", "order": "a3", "params": {"size": [1, 1, 1]}, "material": "iron"}
        },
        "arrays": {"game.heat": {"type": "f64", "count": 2, "every": STEP, "linear": false,
            "steps": [{"step": 0, "changed": [[0, 2]], "values": [[0, [0.25, 0.5]]]},
                      {"step": 3, "changed": [[0, 1]], "values": [[0, [1.0]]]}]}}
    });
    let words = |t: i64| {
        let scene = evaluate(&doc, t, &look, &mut Labels::new()).expect("the scene evaluates");
        scene.op_arrays.get("heat/heat").map(|a| a.words.to_vec())
    };
    let bits = |v: [f32; 2]| Some(v.map(f32::to_bits).to_vec());
    assert_eq!(words(STEP), bits([0.25, 0.5]));
    assert_eq!(words(5 * STEP), bits([1.0, 0.5]));
}
