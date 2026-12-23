use serde_json::Value;

use super::{bad, Fault};

pub(super) fn mode(prim: &Value) -> u64 {
    prim.get("mode").and_then(Value::as_u64).unwrap_or(4)
}

pub(super) fn left_out(prim: &Value) -> Result<Option<&'static str>, Fault> {
    match mode(prim) {
        0 => Ok(Some("mode/points")),
        1..=3 => Ok(Some("mode/lines")),
        4..=6 => Ok(None),
        other => Err(bad(&format!("a primitive's mode of {other}"))),
    }
}

pub(super) fn triangles(prim: &Value, indices: Vec<u32>) -> Vec<u32> {
    match mode(prim) {
        5 => indices
            .windows(3)
            .enumerate()
            .flat_map(|(k, w)| [w[0], w[1 + k % 2], w[2 - k % 2]])
            .collect(),
        6 => indices
            .windows(2)
            .skip(1)
            .flat_map(|w| [w[0], w[1], indices[0]])
            .collect(),
        _ => indices,
    }
}

pub(super) fn mode_unread(primitive: &str, input: &str) -> Fault {
    bad(&format!(
        "mode_unread: primitive {primitive} is {input}, and its mesh holds no triangles"
    ))
}

pub(super) fn read_by_import(doc: &Value, prim: &Value, primitive: &str) -> Result<(), Fault> {
    let attributes = prim.get("attributes").and_then(Value::as_object);
    let without_bytes = |accessor: &Value| {
        let accessor = doc.pointer(&format!("/accessors/{}", accessor.as_u64()?))?;
        Some(accessor.get("bufferView").is_none() && accessor.get("sparse").is_none())
    };
    let held = attributes
        .into_iter()
        .flat_map(|a| a.values())
        .chain(prim.get("indices"))
        .any(|accessor| without_bytes(accessor) == Some(true));
    let extensions = prim.get("extensions").and_then(Value::as_object);
    let names: Vec<&str> = extensions
        .into_iter()
        .flat_map(|e| e.keys())
        .map(String::as_str)
        .collect();
    if held && !names.is_empty() {
        return Err(bad(&format!(
            "primitive {primitive} keeps its data in {}, which the import doesn't read",
            names.join(", ")
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::{code, mesh};

    fn one_primitive(mode: u64, corners: &[[f32; 3]]) -> Vec<u8> {
        let bytes: Vec<u8> = corners
            .iter()
            .flatten()
            .flat_map(|x| x.to_le_bytes())
            .collect();
        let uri = format!("data:;base64,{}", deep_canvas::base64::encode(&bytes));
        let positions = json!({"bufferView": 0, "componentType": 5126, "count": corners.len()});
        serde_json::to_vec(&json!({
            "buffers": [{"uri": uri}],
            "bufferViews": [{"buffer": 0, "byteLength": bytes.len()}],
            "accessors": [positions],
            "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "mode": mode}]}],
            "nodes": [{"mesh": 0}],
        }))
        .unwrap()
    }

    const A: [f32; 3] = [0.0, 0.0, 0.0];
    const B: [f32; 3] = [1.0, 0.0, 0.0];
    const C: [f32; 3] = [1.0, 1.0, 0.0];
    const D: [f32; 3] = [0.0, 1.0, 0.0];

    #[test]
    fn one_nodes_strip_and_fan_read_as_the_two_triangles_the_file_winds() {
        for (mode, corners) in [(5, [A, B, D, C]), (6, [A, B, C, D])] {
            let read = mesh(&one_primitive(mode, &corners), &json!(0)).expect("a mesh");
            assert_eq!(read.triangles(), 2, "mode {mode}");
            let up = read.normals.iter().all(|n| (n[2] - 1.0).abs() < 1e-9);
            assert!(up, "mode {mode}: {:?}", read.normals);
        }
    }

    #[test]
    fn one_nodes_mesh_of_lines_alone_is_refused_under_its_code_naming_the_primitive() {
        let fault = mesh(&one_primitive(1, &[A, B]), &json!(0)).expect_err("a refusal");
        assert!(fault.contains("primitive 0/0 is mode/lines"), "{fault}");
        assert_eq!(code(&fault), "mode_unread");
    }
}
