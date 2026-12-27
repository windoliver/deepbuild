use std::cell::Cell;
use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::memo::Memo;
use deep_canvas_scene3d::scene::{evaluate_with, Labels, Scene, Solid};
use serde_json::{json, Value};

fn file_of_two_plates(width: f32) -> Vec<u8> {
    let corners: [[f32; 3]; 3] = [[0.0; 3], [width, 0.0, 0.0], [0.0, 1.0, 0.0]];
    let colors: [[f32; 3]; 3] = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
    let numbers = corners.iter().chain(&colors).flatten();
    let bytes: Vec<u8> = numbers.flat_map(|v| v.to_le_bytes()).collect();
    let data = deep_canvas::base64::encode(&bytes);
    let plate = |color: usize| json!({"primitives": [{"attributes": {"POSITION": 0, "COLOR_0": 1}, "material": color}]});
    let part = |color: usize| json!({"attributes": {"POSITION": 0}, "material": color});
    let column = |view: usize| json!({"bufferView": view, "componentType": 5126, "count": 3, "type": "VEC3"});
    let file = json!({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": 72, "uri": format!("data:application/octet-stream;base64,{data}")}],
        "bufferViews": [{"buffer": 0, "byteLength": 36}, {"buffer": 0, "byteOffset": 36, "byteLength": 36}],
        "accessors": [column(0), column(1)],
        "materials": [{"pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1]}},
                      {"pbrMetallicRoughness": {"baseColorFactor": [0.25, 0.25, 0.25, 1]}}],
        "meshes": [plate(0), plate(1), {"primitives": [part(0), part(1)]}],
        "nodes": [{"name": "bright", "mesh": 0}, {"name": "dim", "mesh": 1}, {"name": "in_two_parts", "mesh": 2}],
        "scenes": [{"nodes": [0, 1, 2]}],
    });
    file.to_string().into_bytes()
}

fn drawn(scene: &Scene) -> BTreeMap<String, (f64, Option<f64>)> {
    let solids = scene.layers.iter().flat_map(|layer| &layer.solids);
    let one = |solid: &Solid| {
        let mesh = solid.mesh.as_ref().expect("a stored part has a mesh");
        let widest = mesh.positions.iter().map(|p| p[0]).fold(0.0, f64::max);
        let red = mesh.attributes.get("color.r").map(|red| red[0]);
        (solid.id.clone(), (widest, red))
    };
    solids.map(one).collect()
}

fn five_parts_of_two_files() -> (Value, [(String, Vec<u8>); 2]) {
    let (narrow, wide) = ("1".repeat(64), "2".repeat(64));
    let part = |sha: &str, node: &str| json!({"kind": "mesh.asset@1", "params": {"sha256": sha, "node": node}});
    let mut steel = part(&wide, "dim");
    steel["material"] = json!("steel");
    let mut skinned = part(&narrow, "bright");
    skinned["skin"] = json!({"positions": [[0, 0, 0], [2, 0, 0], [0, 1, 0]]});
    let doc = json!({"size": [400, 300], "camera": "cam", "items": {
        "narrow_bright": part(&narrow, "bright"),
        "narrow_dim": part(&narrow, "dim"),
        "narrow_skinned": skinned,
        "wide_bright": part(&wide, "bright"),
        "wide_steel": steel,
        "steel": {"kind": "material@1", "params": {"metallic": 1}},
        "cam": {"kind": "camera@1", "params": {"projection": "perspective",
            "position": [0, 2, 10], "target": [0, 0, 0], "fov": 40}}}});
    let files = [
        (narrow, file_of_two_plates(1.0)),
        (wide, file_of_two_plates(3.0)),
    ];
    (doc, files)
}

fn look() -> Look3 {
    Look3::read(&json!({"roles": {}})).expect("a look")
}

fn three_frames_of(doc: &Value, files: &[(String, Vec<u8>); 2]) -> [(Scene, usize); 3] {
    let reads = Cell::new(0);
    let read = |sha: &str| {
        reads.set(reads.get() + 1);
        let found = files.iter().find(|(stored, _)| stored == sha);
        found.map(|(_, bytes)| bytes.clone())
    };
    let mut labels = Labels::new();
    [0, 11_760_000, 23_520_000].map(|t| {
        let scene = evaluate_with(doc, t, &look(), &mut labels, &read).expect("the scene");
        (scene, reads.take())
    })
}

#[test]
fn parts_of_stored_files_are_read_on_the_first_frame_and_never_again() {
    let (doc, files) = five_parts_of_two_files();
    let [(first, read_first), later @ ..] = three_frames_of(&doc, &files);
    let first = drawn(&first);
    let quarter = deep_canvas::color::srgb_encode(0.25);
    let widths: Vec<(&str, f64)> = first
        .iter()
        .map(|(id, (wide, _))| (&id[..], *wide))
        .collect();
    let expected = [
        ("narrow_bright", 1.0),
        ("narrow_dim", 1.0),
        ("narrow_skinned", 2.0),
        ("wide_bright", 3.0),
        ("wide_steel", 3.0),
    ];
    assert_eq!(widths, expected);
    for (id, tone) in [("narrow_bright", 1.0), ("narrow_dim", quarter)] {
        let red = first[id].1.expect("a part the file colors");
        assert!((red - tone).abs() < 1e-6, "{id}'s red is {red}, not {tone}");
    }
    assert!(read_first > 0);
    for (scene, read_again) in &later {
        assert_eq!((drawn(scene), *read_again), (first.clone(), 0));
    }
}

#[test]
fn a_node_in_two_parts_is_the_same_two_meshes_on_every_frame() {
    let (mut doc, files) = five_parts_of_two_files();
    doc["items"]["wide_bright"]["params"]["node"] = json!("in_two_parts");
    let frames = three_frames_of(&doc, &files).map(|(scene, _)| {
        let solids = scene.layers.iter().flat_map(|layer| &layer.solids);
        let own = solids.filter(|solid| solid.id == "wide_bright");
        own.filter_map(|solid| solid.mesh.clone())
            .collect::<Vec<_>>()
    });
    for (frame, meshes) in frames.iter().enumerate() {
        assert_eq!(meshes.len(), 2);
        for (part, (mesh, first)) in meshes.iter().zip(&frames[0]).enumerate() {
            let same = Arc::ptr_eq(mesh, first);
            assert!(same, "part {part} is another copy on frame {frame}");
        }
    }
}

#[test]
fn a_probe_that_sees_the_scene_at_another_moment_reads_no_file_again() {
    let (mut doc, files) = five_parts_of_two_files();
    let params =
        json!({"type": "reflection", "size": [3, 3, 3], "reflection": {"capture_at": "1s"}});
    doc["items"]["probe"] = json!({"kind": "light.probe@1", "params": params});
    let [_, later @ ..] = three_frames_of(&doc, &files);
    for (scene, read_again) in &later {
        let seen = drawn(&scene.probes[0].at_times[0]);
        assert_eq!((seen, *read_again), (drawn(scene), 0));
    }
}

#[test]
fn a_scene_handed_no_file_is_refused_though_another_read_that_file_before_it() {
    let (doc, files) = five_parts_of_two_files();
    let memo = Arc::<Memo>::default();
    let refusal = |read: &dyn Fn(&str) -> Option<Vec<u8>>| {
        let mut labels = Labels::sharing(memo.clone());
        let scene = evaluate_with(&doc, 0, &look(), &mut labels, read);
        scene.err().map(|refused| (refused.code, refused.path))
    };
    let all = |sha: &str| (files.iter().find(|(stored, _)| stored == sha)).map(|f| f.1.clone());
    assert_eq!(refusal(&all), None);
    for (kept, part) in [(0, "wide_bright"), (1, "narrow_bright")] {
        let one = |sha: &str| (files[kept].0 == sha).then(|| files[kept].1.clone());
        let missing = ("asset_missing", format!("items/{part}/params/sha256"));
        assert_eq!(refusal(&one), Some(missing));
    }
}
