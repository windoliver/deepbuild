use std::sync::Arc;

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas_effects::check::Checked;
use deep_canvas_scene3d::light::Maps;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, OpArray, Scene, SolidOp};
use serde_json::{json, Value};

use super::{read_at_hits, written, Reads, FEWEST_TEXTURES};
use crate::op::{self, TexIn};
use crate::tests::stamped;
use crate::{path, rays, Planted};

fn worn(id: &str, inputs: Value, steps: Value, outputs: Value) -> SolidOp {
    let params = json!({"kind": "material", "origin": "composed", "about": id, "inputs": inputs,
        "steps": steps, "outputs": outputs, "cost": {"ns_per_px": 5000}});
    SolidOp {
        id: id.into(),
        item: Arc::new(json!({"kind": "gpu.material@1", "params": params})),
        t: 0.0,
        doc_seed: 7,
        lobe_inputs: false,
        wide_fetches: true,
    }
}

fn operator(id: &str, inputs: Value, steps: Value, outputs: Value) -> (Checked, Vec<TexIn>) {
    op::read(&worn(id, inputs, steps, outputs), Default::default())
        .unwrap_or_else(|e| panic!("{id}: {e}"))
}

fn tiles() -> (Checked, Vec<TexIn>) {
    let image = "a".repeat(64);
    operator(
        "tiles",
        json!({
            "photo": {"type": "texture", "from": {"texture": image}},
            "kinds": {"type": "texture", "from": {"texture": {"layers": [image, "b".repeat(64)]}}},
        }),
        json!({
            "uv": {"op": "uv0@1"},
            "world": {"op": "position@1", "args": {"space": "world"}},
            "p": {"op": "clamp@1", "args": {"x": "world", "lo": -100, "hi": 100}},
            "flat": {"op": "split@1", "args": {"x": "p", "pick": "xy"}},
            "n": {"op": "normal@1", "args": {"space": "world"}},
            "seed": {"op": "seed@1"},
            "picture": {"op": "sample@1", "args": {"tex": "photo", "uv": "uv"}},
            "tile": {"op": "sample@1", "args": {"tex": "kinds", "uv": "uv", "layer": 1}},
            "sides": {"op": "triplanar_sample@1", "args": {"tex": "photo", "p": "p", "n": "n"}},
            "cell": {"op": "cells@1", "args": {"p": "p", "seed": "seed"}},
            "rough": {"op": "noise@1", "args": {"p": "flat", "seed": "seed"}},
            "sum": {"op": "repeat@1", "args": {"count": 3, "index": "i",
                "accumulate": {"total": {"type": "f32", "init": "rough"}},
                "body": {"total": {"op": "mul@1", "args": {"a": "total", "b": 0.5}}}}},
            "wide": {"op": "fwidth@1", "args": {"x": "sum.total"}},
            "hole": {"op": "lt@1", "args": {"a": "cell.f1", "b": 0.1}},
            "gone": {"op": "discard_if@1", "args": {"cond": "hole"}},
            "both": {"op": "mul@1", "args": {"a": "picture", "b": "tile"}},
            "all": {"op": "add@1", "args": {"a": "both", "b": "sides.color"}},
            "color": {"op": "split@1", "args": {"x": "all", "pick": "xyz"}},
        }),
        json!({"base_color": "color", "roughness": "wide"}),
    )
}

fn rim() -> (Checked, Vec<TexIn>) {
    operator(
        "rim",
        json!({}),
        json!({
            "at": {"op": "screen_uv@1"},
            "x": {"op": "split@1", "args": {"x": "at", "pick": "x"}},
            "steep": {"op": "ddx@1", "args": {"x": "x"}},
            "glow": {"op": "compose@1", "args": {"x": "x", "y": "steep", "z": 0}},
        }),
        json!({"emission": "glow", "alpha": "x"}),
    )
}

fn flat() -> (Checked, Vec<TexIn>) {
    operator(
        "flat",
        json!({
            "photo": {"type": "texture", "from": {"texture": "a".repeat(64)}},
            "frame": {"type": "f32", "from": {"param": "frame"}, "default": 0.5, "range": [0, 1]},
        }),
        json!({
            "picture": {"op": "sample@1", "args": {"tex": "photo", "uv": [0.5, 0.5]}},
            "wide": {"op": "fwidth@1", "args": {"x": "frame"}},
            "color": {"op": "split@1", "args": {"x": "picture", "pick": "xyz"}},
        }),
        json!({"base_color": "color", "roughness": "wide"}),
    )
}

fn valid(what: &str, text: &str) {
    let module = naga::front::wgsl::parse_str(text)
        .unwrap_or_else(|e| panic!("{what}: {}", e.emit_to_string(text)));
    naga::valid::Validator::new(
        naga::valid::ValidationFlags::all(),
        naga::valid::Capabilities::all(),
    )
    .validate(&module)
    .unwrap_or_else(|e| panic!("{what}: {}", e.emit_to_string(text)));
}

#[test]
fn operators_a_ray_can_hit_join_one_valid_module_in_a_final_and_in_a_reflection() {
    let ops = [tiles(), rim(), flat()];
    let ops: Vec<(&Checked, &[TexIn])> = ops.iter().map(|(c, t)| (c, &t[..])).collect();
    let reads = Reads {
        maps: 31,
        through: true,
        ..Reads::default()
    };
    let text = written(&ops, FEWEST_TEXTURES, reads);
    valid("a final", &path::shader_at_hits(&text, Default::default()));
    let scene = crate::shader(&Planted::default(), true);
    let reflection = rays::light::source(&scene, Some(&text));
    valid("a reflection", &reflection);
    valid("a screen probe", &rays::screen::source(&reflection));
}

fn glowing(steps: Value, seconds: i64) -> Scene {
    let doc = stamped(
        &[
            (
                "cam",
                json!({"kind": "camera@1", "params": {"projection": "orthographic",
                    "position": [0, 0, 20], "target": [0, 0, 0], "view_width": 2, "near": 0.1, "far": 100}}),
            ),
            (
                "glows",
                json!({"kind": "gpu.material@1", "params": {"kind": "material", "origin": "composed",
                    "about": "glows", "steps": steps, "outputs": {"emission": "glow"}, "cost": {"ns_per_px": 50}}}),
            ),
            (
                "paint",
                json!({"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "op": "glows"}}),
            ),
            (
                "face",
                json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0, 0, 0]}, "material": "paint"}),
            ),
        ],
        json!({}),
    );
    let look = Look3::read(&json!({"basis": "physical"})).unwrap();
    let at = seconds * FLICKS_PER_SECOND;
    evaluate(&doc, at, &look, &mut Labels::new()).unwrap()
}

fn mapped(mut scene: Scene, key: &str) -> Scene {
    let maps = Maps {
        key: key.into(),
        ..Maps::default()
    };
    for s in scene.layers.iter_mut().flat_map(|l| &mut l.solids) {
        s.maps = Some(Arc::new(maps.clone()));
    }
    scene
}

#[test]
fn what_rays_read_changes_with_a_map_an_operator_its_arrays_and_the_time_only_where_it_reads_them()
{
    let still = |red: f64| {
        let color = json!({"value": [red, 0, 0], "type": "vec3"});
        json!({"glow": {"op": "const@1", "args": color}})
    };
    let moving = json!({
        "sum": {"op": "repeat@1", "args": {"count": 2, "index": "i",
            "accumulate": {"total": {"type": "f32", "init": 0}},
            "body": {"now": {"op": "t@1"}, "total": {"op": "add@1", "args": {"a": "total", "b": "now"}}}}},
        "glow": {"op": "compose@1", "args": {"x": "sum.total", "y": 0, "z": 0}},
    });
    let fed = |value: u32| {
        let mut scene = glowing(still(0.1), 0);
        let words = Arc::new(vec![value]);
        let heat = OpArray {
            words,
            ..OpArray::default()
        };
        (scene.op_arrays).insert("glows/heat".into(), heat);
        read_at_hits(&scene)
    };
    let first = read_at_hits(&glowing(still(0.1), 0));
    assert_eq!(first, read_at_hits(&glowing(still(0.1), 1)));
    assert_ne!(first, read_at_hits(&glowing(still(0.2), 0)));
    let [early, late] = [0, 1].map(|s| read_at_hits(&glowing(moving.clone(), s)));
    assert_ne!(early, late);
    let [oak, ash] = ["oak", "ash"].map(|m| read_at_hits(&mapped(glowing(still(0.1), 0), m)));
    assert_ne!(oak, ash);
    assert_ne!(fed(1), fed(2));
}

#[test]
fn an_operator_that_moves_a_skinned_part_and_cuts_holes_in_it_still_draws_it() {
    let steps = json!({
        "p": {"op": "position@1", "args": {"space": "object"}},
        "x": {"op": "split@1", "args": {"x": "p", "pick": "x"}},
        "hole": {"op": "lt@1", "args": {"a": "x", "b": 0}},
        "gone": {"op": "discard_if@1", "args": {"cond": "hole"}},
    });
    let moves = |steps: &Value| {
        worn(
            "cape",
            json!({}),
            steps.clone(),
            json!({"vertex_offset": "p"}),
        )
    };
    assert!(!op::changes_nothing(&moves(&steps), true));
    let whole = json!({"p": steps["p"]});
    assert!(op::changes_nothing(&moves(&whole), true));
}
