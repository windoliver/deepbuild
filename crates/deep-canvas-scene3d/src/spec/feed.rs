use serde_json::{json, Map, Value};

use super::item;

pub(crate) const LOGIC: &str = "feed";

pub(crate) const RIG_ID: &str = "rig";

pub const RIG: &str = "e77e3da1d6bde7a7c6af1307759ff8ee810bf1f74858f1388cffb9c577d180fe";

pub const PROGRAM: &str = "e83d48584e43e07fb10637506491246a3f9702e35fec19c807586c7b504e04b3";

const WRITES_AT: usize = 1024;

const ARRAYS: [(&str, &str, &[f64]); 20] = [
    ("bits", "i32", &[0.0, 1.0]),
    ("counts", "i32", &[4.0, 6.0]),
    ("counts2", "i32", &[3.0, 3.0]),
    ("flags", "bool", &[1.0, 1.0]),
    ("flags2", "bool", &[1.0, 0.0]),
    ("gens", "i32", &[0.0, 0.0]),
    ("gens2", "i32", &[0.0, 1.0]),
    ("indices", "i32", &[0.0, 1.0, 2.0, 0.0, 2.0, 3.0]),
    ("indices2", "i32", &[0.0, 2.0, 1.0, 0.0, 3.0, 2.0]),
    ("levels", "f64", &[0.5, 1.0]),
    ("levels2", "f64", &[0.25, 0.75]),
    (
        "normals",
        "vec3",
        &[0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0],
    ),
    ("places", "vec3", &[0.0, 0.0, 0.0, 1.0, 0.0, 0.0]),
    ("places2", "vec3", &[0.0, 0.0, 0.0, 2.0, 0.0, 0.0]),
    (
        "positions",
        "vec3",
        &[0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0, 1.0, 0.0],
    ),
    (
        "positions2",
        "vec3",
        &[0.0, 0.0, 0.0, 2.0, 0.0, 0.0, 2.0, 2.0, 0.0, 0.0, 2.0, 0.0],
    ),
    (
        "tints",
        "quat",
        &[
            1.0, 0.0, 0.0, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 0.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0,
        ],
    ),
    ("turns", "quat", &[0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0]),
    ("turns2", "quat", &[0.0, 0.0, 0.0, 1.0, 0.0, 1.0, 0.0, 0.0]),
    ("uvs", "vec2", &[0.0, 0.0, 1.0, 0.0, 1.0, 1.0, 0.0, 1.0]),
];

fn width(ty: &str) -> usize {
    match ty {
        "vec2" => 2,
        "vec3" => 3,
        "quat" => 4,
        _ => 1,
    }
}

pub fn fixture_wat() -> String {
    let mut bytes: Vec<u8> = Vec::new();
    for (_, ty, values) in ARRAYS {
        for v in values {
            match ty {
                "bool" | "i32" => bytes.extend((*v as i32).to_le_bytes()),
                _ => bytes.extend(v.to_le_bytes()),
            }
        }
        bytes.resize(bytes.len().next_multiple_of(8), 0);
    }
    let data: String = bytes.iter().map(|b| format!("\\{b:02x}")).collect();
    format!(
        "(module
  (memory (export \"memory\") 1 1)
  (global (export \"reads_at\") i32 (i32.const 0))
  (global (export \"writes_at\") i32 (i32.const {WRITES_AT}))
  (data (i32.const {WRITES_AT}) \"{data}\")
  (func (export \"init\") (param i64))
  (func (export \"step\") (param i64)))"
    )
}

pub fn fixture_rig() -> Vec<u8> {
    let points: Vec<u8> = [0.0f32, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0]
        .iter()
        .flat_map(|v| v.to_le_bytes())
        .collect();
    let uri = format!(
        "data:application/octet-stream;base64,{}",
        deep_canvas::base64::encode(&points)
    );
    let gltf = json!({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": points.len(), "uri": uri}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": points.len()}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3", "min": [0, 0, 0], "max": [1, 1, 0]}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
        "nodes": [{"name": "hull", "mesh": 0, "children": [1]}, {"name": "turret", "mesh": 0, "translation": [0, 1, 0]}],
        "scenes": [{"nodes": [0]}],
        "scene": 0,
    });
    serde_json::to_vec(&gltf).unwrap_or_default()
}

pub(crate) fn rig() -> Value {
    item("mesh.asset@1", json!({"sha256": RIG}))
}

pub(crate) fn logic() -> Value {
    let writes: Map<String, Value> = ARRAYS
        .iter()
        .map(|(name, ty, values)| {
            let count = values.len() / width(ty);
            (name.to_string(), json!({"type": ty, "count": count}))
        })
        .collect();
    item(
        "logic@1",
        json!({"program": PROGRAM, "reads": [], "writes": writes}),
    )
}

pub(crate) fn column(name: &str, ty: &str) -> Value {
    json!({"array": format!("{LOGIC}.{name}"), "as": ty})
}
