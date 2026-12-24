use super::accessor::{accessor_rows, numbers};
use super::*;
use serde_json::json;

fn tetrahedron() -> Vec<u8> {
    let pos: [[f32; 3]; 4] = [
        [0.0, 0.0, 0.0],
        [1.0, 0.0, 0.0],
        [0.0, 1.0, 0.0],
        [0.0, 0.0, 1.0],
    ];
    let idx: [u16; 12] = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3];
    let mut bin: Vec<u8> = pos.iter().flatten().flat_map(|x| x.to_le_bytes()).collect();
    bin.extend(idx.iter().flat_map(|i| i.to_le_bytes()));
    while !bin.len().is_multiple_of(4) {
        bin.push(0);
    }
    let doc = json!({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": bin.len()}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 48}, {"buffer": 0, "byteOffset": 48, "byteLength": 24}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 4, "type": "VEC3"},
                      {"bufferView": 1, "componentType": 5123, "count": 12, "type": "SCALAR"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1}]}],
        "nodes": [{"name": "tip", "mesh": 0}],
    });
    let mut text = serde_json::to_vec(&doc).unwrap();
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let mut out = b"glTF".to_vec();
    out.extend(2u32.to_le_bytes());
    out.extend(((12 + 8 + text.len() + 8 + bin.len()) as u32).to_le_bytes());
    out.extend((text.len() as u32).to_le_bytes());
    out.extend(0x4E4F_534Au32.to_le_bytes());
    out.extend(&text);
    out.extend((bin.len() as u32).to_le_bytes());
    out.extend(0x004E_4942u32.to_le_bytes());
    out.extend(&bin);
    out
}

#[test]
fn a_glb_node_reads_to_its_mesh_by_index_and_by_name() {
    let glb = tetrahedron();
    for node in [json!(0), json!("tip")] {
        let m = mesh(&glb, &node).unwrap();
        assert_eq!((m.positions.len(), m.triangles()), (4, 4));
        assert_eq!(m.positions[1], [1.0, 0.0, 0.0]);
        assert!(m
            .normals
            .iter()
            .all(|n| (crate::geom::length(*n) - 1.0).abs() < 1e-9));
    }
    assert!(mesh(&glb, &json!(3)).is_err());
    assert!(mesh(&glb[..40], &json!(0)).is_err());
}

#[test]
fn a_byte_stride_under_its_element_is_refused() {
    let view = json!({"byteStride": 0});
    let rows = accessor_rows::<f64, 3>(&json!({}), &view, &[0; 12], 100_000, 5126, 4, false, |v| v);
    assert!(rows.is_err());
}

#[test]
fn an_accessor_refused_for_its_rows_or_its_stride_is_named_with_the_number_and_its_limit() {
    let doc = |stride: u64| {
        json!({
            "buffers": [{"byteLength": 24}],
            "bufferViews": [{"buffer": 0, "byteLength": 12, "byteStride": stride}],
            "accessors": [{"bufferView": 0, "componentType": 5126, "count": 2, "type": "VEC3"}],
        })
    };
    for (stride, names) in [
        (12, ["2 rows", "of 12 bytes", "accessor 0"]),
        (0, ["byteStride 0", "element 12 bytes", "accessor 0"]),
    ] {
        let fault = numbers(&doc(stride), &[0; 24], 0, 3).unwrap_err();
        for named in names {
            assert!(fault.contains(named), "{fault}");
        }
    }
}

#[test]
fn a_buffer_view_past_its_buffer_is_refused() {
    let view = json!({"byteOffset": u64::MAX, "byteLength": 12});
    let rows = accessor_rows::<f64, 3>(&json!({}), &view, &[0; 24], 1, 5126, 4, false, |v| v);
    assert!(rows.is_err());
}

#[test]
fn an_accessor_with_no_buffer_view_reads_as_zeros_up_to_the_largest_asset() {
    let doc = |count: usize| json!({"accessors": [{"componentType": 5126, "count": count}]});
    assert_eq!(numbers(&doc(2), &[], 0, 3).unwrap(), [0.0; 6]);
    let fault = numbers(&doc(MAX_BYTES / 12 + 1), &[], 0, 3).unwrap_err();
    for named in ["5592406 rows", "67108864 bytes", "accessor 0"] {
        assert!(fault.contains(named), "{fault}");
    }
}

fn tree(children: &[&[u64]]) -> Vec<u8> {
    let nodes: Vec<Value> = children.iter().map(|c| json!({"children": c})).collect();
    serde_json::to_vec(&json!({"nodes": nodes, "scenes": [{"nodes": [0]}]})).unwrap()
}

#[test]
fn normalized_indices_and_float_sparse_indices_are_refused_naming_the_accessor() {
    let doc = json!({
        "buffers": [{"byteLength": 8}],
        "bufferViews": [{"buffer": 0, "byteLength": 4}, {"buffer": 0, "byteOffset": 4, "byteLength": 4}],
        "accessors": [
            {"bufferView": 0, "componentType": 5123, "normalized": true, "count": 2},
            {"componentType": 5126, "count": 2, "sparse": {"count": 1,
                "indices": {"bufferView": 0, "componentType": 5126},
                "values": {"bufferView": 1}}},
        ],
    });
    let fault = index_rows(&doc, &[0; 8], &[], 0).unwrap_err();
    assert!(fault.contains("normalized, in accessor 0"), "{fault}");
    let fault = numbers(&doc, &[0; 8], 1, 1).unwrap_err();
    assert!(
        fault.contains("not an unsigned integer, in accessor 1"),
        "{fault}"
    );
}

#[test]
fn a_negative_infinity_is_refused_naming_its_row_and_accessor() {
    let mut bin = [0f32; 6];
    bin[4] = f32::NEG_INFINITY;
    let bytes: Vec<u8> = bin.iter().flat_map(|x| x.to_le_bytes()).collect();
    let doc = json!({
        "buffers": [{"byteLength": 24}],
        "bufferViews": [{"buffer": 0, "byteLength": 24}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 2, "type": "VEC3"}],
    });
    let fault = numbers(&doc, &bytes, 0, 3).unwrap_err();
    for named in ["-inf", "row 1", "accessor 0"] {
        assert!(fault.contains(named), "{fault}");
    }
}

#[test]
fn a_skins_non_finite_inverse_bind_matrix_is_refused_naming_its_accessor() {
    let mut ibm = [0f32; 16];
    ibm[5] = f32::NAN;
    let bin: Vec<u8> = [[0f32; 3], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]]
        .iter()
        .flatten()
        .chain(&ibm)
        .flat_map(|x| x.to_le_bytes())
        .collect();
    let doc = json!({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": 100, "uri": format!("data:application/octet-stream;base64,{}", deep_canvas::base64::encode(&bin))}],
        "bufferViews": [{"buffer": 0, "byteLength": 36}, {"buffer": 0, "byteOffset": 36, "byteLength": 64}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3"},
                      {"bufferView": 1, "componentType": 5126, "count": 1, "type": "MAT4"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
        "skins": [{"joints": [1], "inverseBindMatrices": 1}],
        "nodes": [{"mesh": 0, "skin": 0}, {}],
    });
    let fault = primitives(&serde_json::to_vec(&doc).unwrap(), &json!(0))
        .err()
        .expect("a refusal");
    assert!(fault.contains("in accessor 1"), "{fault}");
}

#[test]
fn a_node_listed_twice_is_refused_by_both_walks_naming_the_node() {
    for (file, named) in [
        (tree(&[&[1, 1], &[]]), "node 1 is reached twice"),
        (tree(&[&[1, 2], &[3], &[3], &[]]), "node 3 is reached twice"),
    ] {
        let imported = import(&file, "", 0, &|_| None).err().expect("a refusal");
        assert!(imported.contains(named), "{imported}");
        assert!(rig(&file, 0).unwrap_err().contains(named));
    }
}

fn tetrahedron_listing(key: &str, extension: &str) -> Vec<u8> {
    let (mut doc, bin) = split(&tetrahedron()).map(|(d, b)| (d, b.to_vec())).unwrap();
    doc["buffers"][0]["uri"] = json!(format!(
        "data:application/octet-stream;base64,{}",
        deep_canvas::base64::encode(&bin)
    ));
    doc["scenes"] = json!([{"nodes": [0]}]);
    doc["extensionsUsed"] = json!([extension]);
    if key == "extensionsRequired" {
        doc[key] = json!([extension]);
    }
    serde_json::to_vec(&doc).unwrap()
}

#[test]
fn a_required_extension_the_import_doesnt_read_is_refused_naming_it() {
    for unread in ["KHR_draco_mesh_compression", "EXT_meshopt_compression"] {
        let file = tetrahedron_listing("extensionsRequired", unread);
        let fault = import(&file, "", 0, &|_| None).err().expect("a refusal");
        assert_eq!(code(&fault), "extension_required", "{fault}");
        assert!(fault.starts_with("params/sha256: "), "{fault}");
        assert!(
            fault.contains(unread) && fault.contains("convert"),
            "{fault}"
        );
        assert_eq!(
            mesh(&file, &json!(0)).err().as_deref(),
            Some(fault.as_str())
        );
        assert!(import(
            &tetrahedron_listing("extensionsUsed", unread),
            "",
            0,
            &|_| None
        )
        .is_ok());
    }
    let read = tetrahedron_listing("extensionsRequired", "KHR_mesh_quantization");
    assert!(import(&read, "", 0, &|_| None).is_ok());
}

#[test]
fn a_lobe_texture_on_uv1_is_dropped_and_not_drawn_by_the_operator() {
    let (mut doc, bin) = split(&tetrahedron()).map(|(d, b)| (d, b.to_vec())).unwrap();
    doc["buffers"][0]["uri"] = json!(format!(
        "data:application/octet-stream;base64,{}",
        deep_canvas::base64::encode(&bin)
    ));
    doc["scenes"] = json!([{"nodes": [0]}]);
    doc["extensionsUsed"] = json!(["KHR_materials_clearcoat", "KHR_texture_transform"]);
    doc["images"] = json!([{"uri": format!(
        "data:image/png;base64,{}",
        deep_canvas::base64::encode(b"texels")
    )}]);
    doc["textures"] = json!([{"source": 0}]);
    doc["materials"] = json!([{"extensions": {"KHR_materials_clearcoat": {
        "clearcoatFactor": 1.0,
        "clearcoatTexture": {"index": 0, "texCoord": 1},
        "clearcoatRoughnessTexture": {"index": 0, "extensions": {"KHR_texture_transform": {"texCoord": 1}}},
        "clearcoatNormalTexture": {"index": 0}
    }}}]);
    doc["meshes"][0]["primitives"][0]["material"] = json!(0);
    let im = import(&serde_json::to_vec(&doc).unwrap(), "", 0, &|_| None).unwrap();
    assert_eq!(
        im.dropped,
        [
            (0, "KHR_materials_clearcoat/clearcoatTexture".to_string()),
            (
                0,
                "KHR_materials_clearcoat/clearcoatRoughnessTexture".to_string()
            ),
        ]
    );
    let op = lobe_operator(&im.materials[0]).expect("the coat normal map's operator");
    let outputs: Vec<&String> = op["params"]["outputs"]
        .as_object()
        .unwrap()
        .keys()
        .collect();
    assert_eq!(outputs, ["coat_normal"]);
}

fn skinned_two_uv_tetrahedron() -> Vec<u8> {
    let columns: [(&str, u64, &str, Vec<u8>); 7] = [
        (
            "POSITION",
            5126,
            "VEC3",
            floats(&[0., 0., 0., 1., 0., 0., 0., 1., 0., 0., 0., 1.]),
        ),
        ("TEXCOORD_0", 5126, "VEC2", floats(&[0.; 8])),
        ("TEXCOORD_1", 5126, "VEC2", floats(&[1.; 8])),
        ("TANGENT", 5126, "VEC4", floats(&[1., 0., 0., 1.].repeat(4))),
        ("JOINTS_0", 5121, "VEC4", [0, 1, 2, 3].repeat(4)),
        (
            "WEIGHTS_0",
            5126,
            "VEC4",
            floats(&[
                1., 0., 0., 0., 0.5, 0.3, 0.2, 0., 0.5, 0.5, 0., 0., 1., 0., 0., 0.,
            ]),
        ),
        (
            "indices",
            5123,
            "SCALAR",
            [0u16, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]
                .iter()
                .flat_map(|i| i.to_le_bytes())
                .collect(),
        ),
    ];
    let mut bin = Vec::new();
    let (mut views, mut accessors, mut attributes) = (Vec::new(), Vec::new(), json!({}));
    for (k, (name, component, kind, bytes)) in columns.iter().enumerate() {
        let count = if *kind == "SCALAR" { 12 } else { 4 };
        views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": bytes.len()}));
        accessors.push(
            json!({"bufferView": k, "componentType": component, "count": count, "type": kind}),
        );
        attributes[name] = json!(k);
        bin.extend(bytes);
    }
    let indices = attributes.as_object_mut().unwrap().remove("indices");
    let png: Vec<u8> = [
        &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13][..],
        b"IHDR",
        &[0, 0, 0, 3, 0, 0, 0, 2, 8, 6, 0, 0, 0],
    ]
    .concat();
    let doc = json!({
        "asset": {"version": "2.0", "generator": "a test's own writer"},
        "buffers": [{"byteLength": bin.len(), "uri": format!("data:application/octet-stream;base64,{}", deep_canvas::base64::encode(&bin))}],
        "bufferViews": views,
        "accessors": accessors,
        "images": [{"uri": format!("data:image/png;base64,{}", deep_canvas::base64::encode(&png))}],
        "textures": [{"source": 0}],
        "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}},
                       "emissiveTexture": {"index": 0}, "normalTexture": {"index": 0}}],
        "meshes": [{"primitives": [{"attributes": attributes, "indices": indices, "material": 0}]}],
        "nodes": [{"mesh": 0}],
        "scenes": [{"nodes": [0]}],
        "scene": 0,
    });
    serde_json::to_vec(&doc).unwrap()
}

fn floats(values: &[f32]) -> Vec<u8> {
    values.iter().flat_map(|x| x.to_le_bytes()).collect()
}

#[test]
fn the_probe_reports_uv_sets_tangents_textures_by_role_most_influences_and_generator() {
    let entry = probe(&skinned_two_uv_tetrahedron(), "", &|_| None, &|_| Ok(()));
    let mesh = &entry["probe"]["mesh"];
    assert_eq!(entry["errors"], json!([]), "{entry}");
    assert_eq!(mesh["uv_sets"], json!(2));
    assert_eq!(mesh["tangents"], json!(true));
    assert_eq!(mesh["max_influences"], json!(3));
    assert_eq!(mesh["generator"], json!("a test's own writer"));
    let png = |role: &str| json!({"role": role, "size": [3, 2], "format": "png"});
    assert_eq!(
        mesh["textures"],
        json!([png("base_color"), png("emissive"), png("normal")])
    );
}

fn rigged(sets: &[([u8; 4], [f32; 4])]) -> Vec<u8> {
    let mut bin = floats(&[0., 0., 0., 1., 0., 0., 0., 1., 0.]);
    let mut views = vec![json!({"buffer": 0, "byteLength": bin.len()})];
    let mut accessors = vec![json!({"bufferView": 0, "componentType": 5126, "count": 3,
        "type": "VEC3", "min": [0, 0, 0], "max": [1, 1, 0]})];
    let mut attributes = json!({"POSITION": 0});
    for (k, (joints, weights)) in sets.iter().enumerate() {
        for (name, component, bytes) in [
            ("JOINTS", 5121, joints.repeat(3)),
            ("WEIGHTS", 5126, floats(&weights.repeat(3))),
        ] {
            attributes[format!("{name}_{k}")] = json!(views.len());
            accessors.push(
                json!({"bufferView": views.len(), "componentType": component,
                "count": 3, "type": "VEC4"}),
            );
            views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": bytes.len()}));
            bin.extend(bytes);
        }
    }
    let file = json!({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": bin.len(), "uri": format!("data:application/octet-stream;base64,{}", deep_canvas::base64::encode(&bin))}],
        "bufferViews": views,
        "accessors": accessors,
        "meshes": [{"primitives": [{"attributes": attributes}]}],
        "skins": [{"joints": [1, 2, 3, 4, 5]}],
        "nodes": [{"mesh": 0, "skin": 0}, {"name": "a", "children": [2, 3, 4, 5]}, {"name": "b"}, {"name": "c"}, {"name": "d"}, {"name": "e"}],
        "scenes": [{"nodes": [0, 1]}],
        "scene": 0,
    });
    file.to_string().into_bytes()
}

fn drawn_slots(file: &[u8]) -> Vec<(u32, f64)> {
    let skeleton = skinned::read_skeleton(file, "", &|_| None).unwrap();
    let prim = &skeleton.skinned[0].primitives[0];
    prim.joints[0].into_iter().zip(prim.weights[0]).collect()
}

#[test]
fn five_joint_slots_that_name_one_joint_twice_import_as_four_influences() {
    let file = rigged(&[
        ([0, 1, 2, 3], [0.3, 0.2, 0.1, 0.1]),
        ([1, 0, 0, 0], [0.3, 0.0, 0.0, 0.0]),
    ]);
    let entry = probe(&file, "", &|_| None, &|_| Ok(()));
    assert_eq!(entry["errors"], json!([]), "{entry}");
    assert_eq!(entry["probe"]["mesh"]["max_influences"], json!(4));
    let rows = entry["contents"].as_array().unwrap();
    for set in ["JOINTS_1", "WEIGHTS_1"] {
        let path = format!("/meshes/0/primitives/0/attributes/{set}");
        let row = rows.iter().find(|r| r["path"] == path.as_str()).unwrap();
        assert_eq!(row["state"], json!("kept"), "{row}");
    }
    let slots = drawn_slots(&file);
    assert_eq!(slots.iter().map(|s| s.0).collect::<Vec<_>>(), [0, 1, 2, 3]);
    for (held, want) in slots.iter().zip([0.3, 0.5, 0.1, 0.1]) {
        assert!((held.1 - want).abs() < 1e-7, "{slots:?}");
    }
}

#[test]
fn four_joint_slots_that_name_one_joint_twice_draw_with_the_slots_the_file_holds() {
    let weights = [0.3f32, 0.3, 0.2, 0.2];
    let file = rigged(&[([2, 0, 2, 1], weights)]);
    let entry = probe(&file, "", &|_| None, &|_| Ok(()));
    assert_eq!(
        entry["probe"]["mesh"]["max_influences"],
        json!(3),
        "{entry}"
    );
    let sum: f64 = weights.iter().map(|w| f64::from(*w)).sum();
    let want = weights.map(|w| f64::from(w) / sum);
    let slots: Vec<(u32, f64)> = [2, 0, 2, 1].into_iter().zip(want).collect();
    assert_eq!(drawn_slots(&file), slots);
}
