mod glb;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::gltf;
use glb::{names, Binary, TRIANGLE};
use serde_json::{json, Value};

const CRITERION: &str = "#4389.a184db72";
const PLANTED: &str = "#4389.44878a96";

const ATTRIBUTES: [(&str, &str, usize); 4] = [
    ("POSITION", "VEC3", 3),
    ("NORMAL", "VEC3", 3),
    ("TEXCOORD_0", "VEC2", 2),
    ("TANGENT", "VEC4", 4),
];

const POISONS: [f32; 2] = [f32::NAN, f32::INFINITY];

struct Poison {
    accessor: usize,
    value: f32,
    sparse: bool,
}

fn valid_rows(accessor: usize) -> Vec<f32> {
    match accessor {
        0 => TRIANGLE.to_vec(),
        1 => [0.0, 0.0, 1.0].repeat(3),
        2 => vec![0.0, 0.0, 1.0, 0.0, 0.0, 1.0],
        _ => [1.0, 0.0, 0.0, 1.0].repeat(3),
    }
}

fn triangle_with_every_attribute(poison: Option<&Poison>) -> Vec<u8> {
    let mut b = Binary::default();
    let mut accessors = Vec::new();
    for (k, (_, kind, width)) in ATTRIBUTES.iter().enumerate() {
        let here = poison.filter(|p| p.accessor == k);
        let mut rows = valid_rows(k);
        if let Some(p) = here.filter(|p| !p.sparse) {
            rows[3 * width - 1] = p.value;
        }
        let view = b.floats(&rows);
        let mut accessor = json!({"bufferView": view, "componentType": 5126, "count": 3, "type": kind});
        if let Some(p) = here.filter(|p| p.sparse) {
            let indices = b.view(&[2u8]);
            let mut row = valid_rows(k)[2 * width..3 * width].to_vec();
            row[width - 1] = p.value;
            let values = b.floats(&row);
            accessor["sparse"] = json!({"count": 1,
                "indices": {"bufferView": indices, "componentType": 5121},
                "values": {"bufferView": values}});
        }
        accessors.push(accessor);
    }
    let indices = b.view(&[0u16, 1, 2].map(u16::to_le_bytes).concat());
    accessors.push(json!({"bufferView": indices, "componentType": 5123, "count": 3, "type": "SCALAR"}));
    b.file(json!({
        "accessors": accessors,
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2, "TANGENT": 3}, "indices": 4}]}],
        "nodes": [{"mesh": 0}],
        "scenes": [{"nodes": [0]}],
        "scene": 0,
    }))
}

fn non_finite_numbers(mesh: &Mesh) -> usize {
    let positions = mesh.positions.iter().chain(&mesh.normals).flatten();
    let uv = mesh.uv0.iter().flatten();
    let tangents = mesh.tangents.iter().flatten();
    positions.chain(uv).chain(tangents).filter(|x| !x.is_finite()).count()
}

fn the_clean_triangle_loads_every_attribute() {
    let mesh = gltf::mesh(&triangle_with_every_attribute(None), &Value::from(0))
        .unwrap_or_else(|fault| panic!("{CRITERION}: the clean triangle is refused: {fault}"));
    let held = (mesh.positions.len(), mesh.normals.len(), mesh.uv0.len(), mesh.tangents.len());
    assert_eq!(held, (3, 3, 3, 3), "{CRITERION}: the clean triangle's positions, normals, uv0 and tangents");
    assert_eq!(non_finite_numbers(&mesh), 0, "{CRITERION}: the clean triangle holds a non-finite number");
}

fn refusals_naming_the_poisoned_accessor(sparse: bool) -> Vec<String> {
    let mut failures = Vec::new();
    for (k, (attribute, ..)) in ATTRIBUTES.iter().enumerate() {
        for value in POISONS {
            let poison = Poison { accessor: k, value, sparse };
            let place = if sparse { "a sparse override of accessor" } else { "accessor" };
            let what = format!("{value} in {place} {k} ({attribute}), row 2");
            match gltf::mesh(&triangle_with_every_attribute(Some(&poison)), &Value::from(0)) {
                Ok(mesh) => failures.push(format!(
                    "{what}: gltf::mesh loads it, the mesh holding {} non-finite numbers",
                    non_finite_numbers(&mesh)
                )),
                Err(fault) if !names(&fault, "accessor", k) => {
                    failures.push(format!("{what}: refused without naming accessor {k}: {fault}"))
                }
                Err(_) => {}
            }
        }
    }
    failures
}

#[test]
fn nan_or_infinity_in_position_normal_texcoord_or_tangent_is_refused_naming_its_accessor() {
    the_clean_triangle_loads_every_attribute();
    let failures = refusals_naming_the_poisoned_accessor(false);
    assert!(failures.is_empty(), "{CRITERION} {PLANTED}:\n  {}", failures.join("\n  "));
}

#[test]
fn nan_or_infinity_in_a_sparse_override_is_refused_naming_its_accessor() {
    the_clean_triangle_loads_every_attribute();
    let failures = refusals_naming_the_poisoned_accessor(true);
    assert!(failures.is_empty(), "{CRITERION} {PLANTED}:\n  {}", failures.join("\n  "));
}
