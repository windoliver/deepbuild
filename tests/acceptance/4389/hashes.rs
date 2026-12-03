use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::gltf;
use serde_json::Value;

const CRITERION: &str = "#4389.44878a96";

const MERGE_BASE_MESHES: [(&str, u64, &str); 3] = [
    ("Box.glb", 1, "546a16b6d7ce99bd9e6f2368c43147b6597daedebbd2ca0d520d91cdd0ce5526"),
    ("BoxTextured.glb", 1, "42c39547b67d7911b30ddd027dff9dc7c6a0bda8db2a530054c828fca00ecb46"),
    ("Duck.glb", 2, "8f9944affce83619c47a75c7a1b253be8c6039e9559b08f6346c706e02c7b3e0"),
];

fn khronos_sample(name: &str) -> Vec<u8> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/1729/fixtures").join(name);
    std::fs::read(&path).unwrap_or_else(|e| panic!("{CRITERION}: {} can't be read: {e}", path.display()))
}

fn mesh_hash(mesh: &Mesh) -> String {
    let mut bytes = Vec::new();
    let mut numbers = |values: Vec<f64>| {
        bytes.extend((values.len() as u64).to_le_bytes());
        bytes.extend(values.iter().flat_map(|v| v.to_bits().to_le_bytes()));
    };
    numbers(mesh.positions.iter().flatten().copied().collect());
    numbers(mesh.normals.iter().flatten().copied().collect());
    numbers(mesh.uv0.iter().flatten().copied().collect());
    numbers(mesh.uv1.iter().flatten().copied().collect());
    numbers(mesh.tangents.iter().flatten().copied().collect());
    numbers(mesh.indices.iter().map(|&i| f64::from(i)).collect());
    numbers(mesh.faces.iter().map(|&i| f64::from(i)).collect());
    for (name, triangles) in &mesh.parts {
        bytes.extend(name.as_bytes());
        bytes.extend(triangles.iter().flat_map(|t| t.to_le_bytes()));
    }
    sha256_hex(&bytes)
}

#[test]
fn the_khronos_sample_glbs_load_to_the_merge_bases_mesh_hashes() {
    let mut failures = Vec::new();
    for (name, node, hash) in MERGE_BASE_MESHES {
        match gltf::mesh(&khronos_sample(name), &Value::from(node)) {
            Ok(mesh) if mesh_hash(&mesh) == hash => {}
            Ok(mesh) => failures.push(format!(
                "{name} node {node}: {} vertices, {} triangles, hash {}, not the merge base's {hash}",
                mesh.positions.len(),
                mesh.triangles(),
                mesh_hash(&mesh)
            )),
            Err(fault) => failures.push(format!("{name} node {node}: refused: {fault}")),
        }
    }
    assert!(failures.is_empty(), "{CRITERION}:\n  {}", failures.join("\n  "));
}
