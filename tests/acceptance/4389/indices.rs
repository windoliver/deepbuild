mod glb;

use deep_canvas_scene3d::gltf;
use glb::{names, Binary, TRIANGLE};
use serde_json::{json, Value};

const CRITERION: &str = "#4389.09583b18";
const PLANTED: &str = "#4389.44878a96";

const INDEX_ACCESSOR: usize = 1;

fn triangle_indexed_as(component: u64) -> Vec<u8> {
    let mut b = Binary::default();
    let positions = b.floats(&TRIANGLE);
    let indices = match component {
        5126 => b.floats(&[0.0, 1.0, 2.0]),
        5122 => b.view(&[0i16, 1, 2].map(i16::to_le_bytes).concat()),
        _ => b.view(&[0u16, 1, 2].map(u16::to_le_bytes).concat()),
    };
    b.file(json!({
        "accessors": [
            {"bufferView": positions, "componentType": 5126, "count": 3, "type": "VEC3"},
            {"bufferView": indices, "componentType": component, "count": 3, "type": "SCALAR"},
        ],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": INDEX_ACCESSOR}]}],
        "nodes": [{"mesh": 0}],
        "scenes": [{"nodes": [0]}],
        "scene": 0,
    }))
}

fn judged<T>(read: impl Fn(&[u8]) -> Result<T, String>, loaded: impl Fn(&T) -> String) -> Vec<String> {
    let mut failures = Vec::new();
    if let Err(fault) = read(&triangle_indexed_as(5123)) {
        failures.push(format!("the UNSIGNED_SHORT (5123) triangle is refused: {fault}"));
    }
    for (component, kind) in [(5126, "FLOAT"), (5122, "SHORT")] {
        match read(&triangle_indexed_as(component)) {
            Ok(read) => failures.push(format!(
                "indices of componentType {component} ({kind}) load, as {}",
                loaded(&read)
            )),
            Err(fault) if !names(&fault, "accessor", INDEX_ACCESSOR) => failures.push(format!(
                "indices of componentType {component} ({kind}) are refused without naming accessor {INDEX_ACCESSOR}: {fault}"
            )),
            Err(_) => {}
        }
    }
    failures
}

#[test]
fn float_or_short_primitive_indices_are_refused_by_mesh_naming_the_accessor() {
    let failures = judged(
        |bytes| gltf::mesh(bytes, &Value::from(0)),
        |mesh| format!("triangle indices {:?}", mesh.indices),
    );
    assert!(failures.is_empty(), "{CRITERION} {PLANTED}: gltf::mesh:\n  {}", failures.join("\n  "));
}

#[test]
fn float_or_short_primitive_indices_are_refused_by_primitives_naming_the_accessor() {
    let failures = judged(
        |bytes| gltf::primitives(bytes, &Value::from(0)),
        |read| {
            let indices: Vec<_> = read
                .primitives
                .iter()
                .map(|p| match p {
                    gltf::Raw::Triangles { indices, .. } => format!("{indices:?}"),
                    gltf::Raw::Unread(why) => format!("unread {why}"),
                })
                .collect();
            format!("primitives {indices:?}")
        },
    );
    assert!(failures.is_empty(), "{CRITERION} {PLANTED}: gltf::primitives:\n  {}", failures.join("\n  "));
}
