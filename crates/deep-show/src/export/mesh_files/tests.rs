use serde_json::{json, Value};

use super::*;

fn white() -> Vec<u8> {
    crate::snapshot::png(vec![255; 4], [1, 1])
}

struct Glb {
    image: Vec<u8>,
    bin: Vec<u8>,
    views: Vec<Value>,
    accessors: Vec<Value>,
}

impl Glb {
    fn view(&mut self, bytes: &[u8]) -> usize {
        while !self.bin.len().is_multiple_of(4) {
            self.bin.push(0);
        }
        self.views
            .push(json!({"buffer": 0, "byteOffset": self.bin.len(), "byteLength": bytes.len()}));
        self.bin.extend_from_slice(bytes);
        self.views.len() - 1
    }

    fn floats(&mut self, ty: &str, values: &[f32]) -> usize {
        let width = decoded::width_of(ty).unwrap_or(1);
        let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
        let view = self.view(&bytes);
        self.accessors.push(json!({"bufferView": view, "componentType": 5126, "count": values.len() / width, "type": ty}));
        self.accessors.len() - 1
    }

    fn indices(&mut self, values: &[u32]) -> usize {
        let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
        let view = self.view(&bytes);
        self.accessors.push(json!({"bufferView": view, "componentType": 5125, "count": values.len(), "type": "SCALAR"}));
        self.accessors.len() - 1
    }

    fn bytes(mut self, mut doc: Value) -> Vec<u8> {
        let maps = doc["maps"].as_u64().unwrap_or(1);
        let image = self.image.clone();
        let images: Vec<Value> = (0..maps)
            .map(|_| json!({"bufferView": self.view(&image), "mimeType": "image/png"}))
            .collect();
        doc["images"] = json!(images);
        doc["textures"] = (0..maps).map(|k| json!({"source": k})).collect();
        doc["accessors"] = json!(self.accessors);
        doc["bufferViews"] = json!(self.views);
        doc["buffers"] = json!([{"byteLength": self.bin.len()}]);
        while !self.bin.len().is_multiple_of(4) {
            self.bin.push(0);
        }
        let mut text = serde_json::to_vec(&doc).expect("json");
        while !text.len().is_multiple_of(4) {
            text.push(b' ');
        }
        let mut out = b"glTF".to_vec();
        out.extend(2u32.to_le_bytes());
        out.extend(((28 + text.len() + self.bin.len()) as u32).to_le_bytes());
        out.extend((text.len() as u32).to_le_bytes());
        out.extend(b"JSON");
        out.extend(text);
        out.extend((self.bin.len() as u32).to_le_bytes());
        out.extend(b"BIN\0");
        out.extend(self.bin);
        out
    }
}

struct Box3 {
    positions: Vec<f32>,
    normals: Vec<f32>,
    uv: Vec<f32>,
    colors: Vec<f32>,
    indices: Vec<u32>,
}

fn box_of(half: [f32; 3]) -> Box3 {
    let mut b = Box3 {
        positions: Vec::new(),
        normals: Vec::new(),
        uv: Vec::new(),
        colors: Vec::new(),
        indices: Vec::new(),
    };
    for axis in 0..3 {
        for sign in [1.0f32, -1.0] {
            let (u, v) = ((axis + 1) % 3, (axis + 2) % 3);
            let base = (b.positions.len() / 3) as u32;
            for (k, (a, c)) in [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)]
                .into_iter()
                .enumerate()
            {
                let mut p = [0.0f32; 3];
                p[axis] = sign * half[axis];
                p[u] = a * sign * half[u];
                p[v] = c * half[v];
                let mut n = [0.0f32; 3];
                n[axis] = sign;
                b.positions.extend(p);
                b.normals.extend(n);
                b.uv.extend([(a + 1.0) / 2.0, 0.1 * k as f32]);
                b.colors.extend([0.5, 0.25 * axis as f32, 1.0]);
            }
            b.indices.extend([0, 1, 2, 0, 2, 3].map(|i| base + i));
        }
    }
    b
}

fn glb_of(b: &Box3, node: Value, open: bool) -> Vec<u8> {
    let mut g = Glb {
        image: white(),
        bin: Vec::new(),
        views: Vec::new(),
        accessors: Vec::new(),
    };
    let position = g.floats("VEC3", &b.positions);
    let normal = g.floats("VEC3", &b.normals);
    let uv = g.floats("VEC2", &b.uv);
    let color = g.floats("VEC3", &b.colors);
    let kept = b.indices.len() - if open { 3 } else { 0 };
    let indices = g.indices(&b.indices[..kept]);
    let mut node = node;
    node["mesh"] = json!(0);
    g.bytes(json!({
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [node],
        "meshes": [{"primitives": [{"attributes": {"POSITION": position, "NORMAL": normal, "TEXCOORD_0": uv, "COLOR_0": color}, "indices": indices, "material": 0}]}],
        "materials": [{"name": "painted brick", "pbrMetallicRoughness": {"baseColorFactor": [0.5, 0.25, 0.125, 0.75], "baseColorTexture": {"index": 0}}}],
    }))
}

fn turned_mirrored_box() -> (Box3, Value) {
    let half = std::f64::consts::FRAC_1_SQRT_2;
    let node = json!({"name": "part", "extras": {"id": "part", "kind": "mark.box@1"},
        "translation": [0.25, 0.5, 0.125], "rotation": [0.0, half, 0.0, half], "scale": [-1.0, 1.0, 1.0]});
    (box_of([0.005, 0.015, 0.010]), node)
}

fn stored(zip: &[u8], name: &str) -> Vec<u8> {
    let mut at = 0;
    while zip[at..at + 4] == [0x50, 0x4b, 0x03, 0x04] {
        let word = |k: usize| u16::from_le_bytes([zip[at + k], zip[at + k + 1]]) as usize;
        let size = u32::from_le_bytes(zip[at + 18..at + 22].try_into().expect("size")) as usize;
        let start = at + 30 + word(26) + word(28);
        if &zip[at + 30..at + 30 + word(26)] == name.as_bytes() {
            return zip[start..start + size].to_vec();
        }
        at = start + size;
    }
    panic!("{name} isn't in the package");
}

fn attribute(tag: &str, key: &str) -> f64 {
    let from = tag.find(&format!("{key}=\"")).expect(key) + key.len() + 2;
    tag[from..from + tag[from..].find('"').expect("quote")]
        .parse()
        .expect("number")
}

fn read_3mf(bytes: &[u8]) -> (String, Vec<V3>, Vec<[usize; 3]>) {
    let model = String::from_utf8(stored(bytes, "3D/3dmodel.model")).expect("utf-8");
    let unit = model
        .split("unit=\"")
        .nth(1)
        .and_then(|r| r.split('"').next())
        .unwrap_or_default()
        .to_string();
    let vertices = model
        .split("<vertex ")
        .skip(1)
        .map(|t| ["x", "y", "z"].map(|k| attribute(t, k)))
        .collect();
    let triangles = model
        .split("<triangle ")
        .skip(1)
        .map(|t| ["v1", "v2", "v3"].map(|k| attribute(t, k) as usize))
        .collect();
    (unit, vertices, triangles)
}

fn read_stl(bytes: &[u8]) -> Vec<[V3; 3]> {
    let count = u32::from_le_bytes(bytes[80..84].try_into().expect("count")) as usize;
    assert_eq!(bytes.len(), 84 + 50 * count, "50 bytes a facet");
    let float = |at: usize| {
        f64::from(f32::from_le_bytes(
            bytes[at..at + 4].try_into().expect("f32"),
        ))
    };
    (0..count)
        .map(|f| {
            let at = 84 + 50 * f + 12;
            [0, 1, 2].map(|c| [0, 1, 2].map(|k| float(at + 12 * c + 4 * k)))
        })
        .collect()
}

fn extents_and_volume(triangles: &[[V3; 3]]) -> (V3, f64) {
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    let mut volume = 0.0;
    for [a, b, c] in triangles {
        for p in [a, b, c] {
            for k in 0..3 {
                lo[k] = lo[k].min(p[k]);
                hi[k] = hi[k].max(p[k]);
            }
        }
        volume += dot(*a, cross(*b, *c)) / 6.0;
    }
    ([0, 1, 2].map(|k| hi[k] - lo[k]), volume)
}

fn assert_part(extents: V3, volume: f64, expected: V3) {
    for k in 0..3 {
        assert!(
            (extents[k] - expected[k]).abs() <= 0.001,
            "axis {k}: {extents:?} against {expected:?}"
        );
    }
    let whole = expected[0] * expected[1] * expected[2];
    assert!(
        ((volume - whole) / whole).abs() <= 1e-6,
        "volume {volume} against {whole}"
    );
}

#[test]
fn a_turned_mirrored_box_prints_as_3mf_and_stl_in_millimetres_z_up_and_outward() {
    let (b, node) = turned_mirrored_box();
    let glb = glb_of(&b, node, false);
    let written = three_mf(&glb, "part", Plants::default()).expect("3mf");
    assert_eq!(written.files[0].name, "part.3mf");
    assert_eq!(
        written.stated,
        Some(Frame {
            unit: "millimeter",
            up: "+z"
        })
    );
    assert_eq!(
        written.written_in,
        Frame {
            unit: "mm",
            up: "+z"
        }
    );
    for part in ["[Content_Types].xml", "_rels/.rels"] {
        assert!(!stored(&written.files[0].bytes, part).is_empty(), "{part}");
    }
    let (unit, vertices, triangles) = read_3mf(&written.files[0].bytes);
    assert_eq!(unit, "millimeter");
    assert_eq!(vertices.len(), 8, "positions welded where equal");
    let corners: Vec<[V3; 3]> = triangles.iter().map(|t| t.map(|i| vertices[i])).collect();
    let (extents, volume) = extents_and_volume(&corners);
    assert_part(extents, volume, [20.0, 10.0, 30.0]);
    assert_eq!(read_back(&glb, &written.files[0]), Ok(()));
    let written = stl(&glb, "part", Plants::default()).expect("stl");
    assert_eq!(written.files[0].name, "part.stl");
    assert_eq!(
        (written.stated, written.written_in),
        (
            None,
            Frame {
                unit: "mm",
                up: "+z"
            }
        )
    );
    let (extents, volume) = extents_and_volume(&read_stl(&written.files[0].bytes));
    assert_part(extents, volume, [20.0, 10.0, 30.0]);
    assert_eq!(read_back(&glb, &written.files[0]), Ok(()));
}

#[test]
fn the_read_back_fails_a_part_written_in_metres_naming_each_file() {
    let (b, node) = turned_mirrored_box();
    let glb = glb_of(&b, node, false);
    let in_metres = Plants { in_metres: true };
    for written in [
        three_mf(&glb, "cube", in_metres),
        stl(&glb, "cube", in_metres),
    ] {
        let file = &written.expect("written").files[0];
        let failed = read_back(&glb, file).expect_err("a part 1,000 times too small");
        assert!(
            failed.starts_with(&format!("{} reads back", file.name)),
            "{failed}"
        );
    }
}

#[test]
fn a_part_with_an_open_edge_is_refused_for_both_naming_the_count() {
    let (b, node) = turned_mirrored_box();
    let glb = glb_of(&b, node, true);
    assert_eq!(
        three_mf(&glb, "part", Plants::default()).err(),
        Some(Refused::Open { edges: 3 })
    );
    assert_eq!(
        stl(&glb, "part", Plants::default()).err(),
        Some(Refused::Open { edges: 3 })
    );
}

fn numbers(line: &str) -> Vec<f64> {
    line.split_whitespace()
        .skip(1)
        .map(|w| f64::from(w.parse::<f32>().expect("number")))
        .collect()
}

fn moved(p: &[f32]) -> Vec<f64> {
    vec![
        f64::from(p[0]) + 1.0,
        f64::from(p[1]) + 2.0,
        f64::from(p[2]) + 3.0,
    ]
    .into_iter()
    .map(|c| f64::from(c as f32))
    .collect()
}

#[test]
fn obj_holds_each_vertex_in_world_space_with_its_normal_flipped_uv_and_base_color_map() {
    let b = box_of([0.005, 0.015, 0.010]);
    let node = json!({"name": "brick", "extras": {"id": "brick", "kind": "mark.box@1"}, "translation": [1.0, 2.0, 3.0]});
    let written = obj(&glb_of(&b, node, false), "house").expect("obj");
    assert_eq!(
        (written.stated, written.written_in),
        (
            None,
            Frame {
                unit: "m",
                up: "+y"
            }
        )
    );
    let names: Vec<&str> = written.files.iter().map(|f| f.name.as_str()).collect();
    assert_eq!(names, ["house.obj", "house.mtl", "house_0.png"]);
    assert_eq!(written.files[2].bytes, white());
    let mtl = String::from_utf8(written.files[1].bytes.clone()).expect("mtl");
    assert_eq!(
        mtl,
        "newmtl painted_brick\nKd 0.5 0.25 0.125\nd 0.75\nmap_Kd house_0.png\n"
    );
    let text = String::from_utf8(written.files[0].bytes.clone()).expect("obj");
    let lines = |tag: &str| -> Vec<&str> {
        text.lines()
            .filter(|l| l.split_whitespace().next() == Some(tag))
            .collect()
    };
    assert_eq!(lines("mtllib"), ["mtllib house.mtl"]);
    assert_eq!(lines("o"), ["o brick"]);
    assert_eq!(lines("usemtl"), ["usemtl painted_brick"]);
    let v: Vec<Vec<f64>> = lines("v").into_iter().map(numbers).collect();
    let expected: Vec<Vec<f64>> = b.positions.chunks(3).map(moved).collect();
    assert_eq!(v, expected);
    let vn: Vec<Vec<f64>> = lines("vn").into_iter().map(numbers).collect();
    assert_eq!(
        vn,
        b.normals
            .chunks(3)
            .map(|n| n.iter().map(|x| f64::from(*x)).collect::<Vec<_>>())
            .collect::<Vec<_>>()
    );
    let vt: Vec<Vec<f64>> = lines("vt").into_iter().map(numbers).collect();
    assert_eq!(
        vt,
        b.uv.chunks(2)
            .map(|t| vec![f64::from(t[0]), f64::from((1.0 - f64::from(t[1])) as f32)])
            .collect::<Vec<_>>()
    );
    let faces: Vec<String> = b
        .indices
        .chunks(3)
        .map(|t| {
            let c = |i: u32| format!("{0}/{0}/{0}", i + 1);
            format!("f {} {} {}", c(t[0]), c(t[1]), c(t[2]))
        })
        .collect();
    assert_eq!(lines("f"), faces);
}

#[test]
fn obj_writes_baked_maps_in_the_uv_set_they_use_with_roughness_and_metalness_apart() {
    let mut g = Glb {
        image: white(),
        bin: Vec::new(),
        views: Vec::new(),
        accessors: Vec::new(),
    };
    let position = g.floats("VEC3", &[0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
    let normal = g.floats("VEC3", &[0.0, 0.0, 1.0].repeat(3));
    let uv0 = g.floats("VEC2", &[0.0; 6]);
    let uv1 = g.floats("VEC2", &[0.25, 0.75, 0.5, 0.75, 0.25, 0.5]);
    let indices = g.indices(&[0, 1, 2]);
    let glb = g.bytes(json!({
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "chest", "mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": position, "NORMAL": normal, "TEXCOORD_0": uv0, "TEXCOORD_1": uv1}, "indices": indices, "material": 0}]}],
        "materials": [{
            "name": "chest",
            "pbrMetallicRoughness": {"baseColorTexture": {"index": 0, "texCoord": 1}},
            "extras": {"roughnessTexture": {"index": 1, "texCoord": 1}, "metallicTexture": {"index": 2, "texCoord": 1}},
        }],
        "maps": 3,
    }));
    let written = obj(&glb, "chest").expect("obj");
    let names: Vec<&str> = written.files.iter().map(|f| f.name.as_str()).collect();
    assert_eq!(
        names,
        [
            "chest.obj",
            "chest.mtl",
            "chest_0.png",
            "chest_1.png",
            "chest_2.png"
        ]
    );
    assert_eq!(
        String::from_utf8(written.files[1].bytes.clone()).expect("mtl"),
        "newmtl chest\nKd 1 1 1\nmap_Kd chest_0.png\nmap_Pr chest_1.png\nmap_Pm chest_2.png\n"
    );
    let text = String::from_utf8(written.files[0].bytes.clone()).expect("obj");
    let vt: Vec<Vec<f64>> = text
        .lines()
        .filter(|l| l.starts_with("vt "))
        .map(numbers)
        .collect();
    assert_eq!(vt, [[0.25, 0.25], [0.5, 0.25], [0.25, 0.5]]);
}

#[test]
fn ply_is_binary_little_endian_with_world_positions_normals_uv_and_srgb_colors_times_the_base_color(
) {
    let b = box_of([0.005, 0.015, 0.010]);
    let node = json!({"name": "brick", "extras": {"id": "brick", "kind": "mark.box@1"}, "translation": [1.0, 2.0, 3.0]});
    let written = ply(&glb_of(&b, node, false), "house").expect("ply");
    assert_eq!(
        (written.stated, written.written_in),
        (
            None,
            Frame {
                unit: "m",
                up: "+y"
            }
        )
    );
    assert_eq!(written.files[0].name, "house.ply");
    let bytes = &written.files[0].bytes;
    let end = bytes
        .windows(11)
        .position(|w| w == b"end_header\n")
        .expect("header")
        + 11;
    let header = std::str::from_utf8(&bytes[..end]).expect("header");
    assert_eq!(header, "ply\nformat binary_little_endian 1.0\nelement vertex 24\nproperty float x\nproperty float y\nproperty float z\nproperty float nx\nproperty float ny\nproperty float nz\nproperty float s\nproperty float t\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nproperty uchar alpha\nelement face 12\nproperty list uchar uint vertex_indices\nend_header\n");
    let float = |at: usize| {
        f64::from(f32::from_le_bytes(
            bytes[at..at + 4].try_into().expect("f32"),
        ))
    };
    for i in 0..24 {
        let at = end + 36 * i;
        let row: Vec<f64> = (0..8).map(|k| float(at + 4 * k)).collect();
        let mut expected = moved(&b.positions[3 * i..3 * i + 3]);
        expected.extend(b.normals[3 * i..3 * i + 3].iter().map(|x| f64::from(*x)));
        expected.extend([
            f64::from(b.uv[2 * i]),
            f64::from((1.0 - f64::from(b.uv[2 * i + 1])) as f32),
        ]);
        assert_eq!(row, expected, "vertex {i}");
        let srgba = [[137, 0, 99, 191], [137, 71, 99, 191], [137, 99, 99, 191]][i / 8];
        assert_eq!(bytes[at + 32..at + 36], srgba, "vertex {i}");
    }
    let faces = &bytes[end + 36 * 24..];
    assert_eq!(faces.len(), 12 * 13);
    for (f, t) in b.indices.chunks(3).enumerate() {
        let at = 13 * f;
        assert_eq!(faces[at], 3);
        let read: Vec<u32> = (0..3)
            .map(|k| {
                u32::from_le_bytes(
                    faces[at + 1 + 4 * k..at + 5 + 4 * k]
                        .try_into()
                        .expect("u32"),
                )
            })
            .collect();
        assert_eq!(read, t);
    }
}

fn unwrapped_triangle(image: Vec<u8>, material: Value) -> Vec<u8> {
    let mut g = Glb {
        image,
        bin: Vec::new(),
        views: Vec::new(),
        accessors: Vec::new(),
    };
    let position = g.floats("VEC3", &[0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
    let normal = g.floats("VEC3", &[0.0, 0.0, 1.0].repeat(3));
    let uv0 = g.floats("VEC2", &[0.0; 6]);
    let uv1 = g.floats("VEC2", &[0.25, 0.5, 0.75, 0.5, 0.5, 0.5]);
    let indices = g.indices(&[0, 1, 2]);
    g.bytes(json!({
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "lid", "mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": position, "NORMAL": normal, "TEXCOORD_0": uv0, "TEXCOORD_1": uv1}, "indices": indices, "material": 0}]}],
        "materials": [material],
    }))
}

#[test]
fn ply_gives_each_vertex_the_color_its_base_color_map_shows_there() {
    let red_then_blue = crate::snapshot::png(vec![255, 0, 0, 255, 0, 0, 255, 255], [2, 1]);
    let glb = unwrapped_triangle(
        red_then_blue,
        json!({"pbrMetallicRoughness": {"baseColorTexture": {"index": 0, "texCoord": 1}}}),
    );
    let bytes = ply(&glb, "lid").expect("ply").files.remove(0).bytes;
    let body = &bytes[bytes.len() - 13 - 3 * 36..];
    let colors: Vec<&[u8]> = (0..3).map(|i| &body[36 * i + 32..36 * i + 36]).collect();
    assert_eq!(
        colors,
        [[255, 0, 0, 255], [0, 0, 255, 255], [188, 0, 188, 255]]
    );
}

#[test]
fn each_format_names_the_maps_it_leaves_out() {
    let texture = json!({"index": 0, "texCoord": 1});
    let packed = json!({
        "pbrMetallicRoughness": {"baseColorTexture": texture, "metallicRoughnessTexture": texture},
        "normalTexture": texture,
        "emissiveTexture": texture,
    });
    let mut apart = packed.clone();
    apart["extras"] = json!({"roughnessTexture": texture, "metallicTexture": texture});
    let lost = |written: Result<Written, Refused>| -> Vec<(String, String)> {
        let rows = written.expect("written").left_out;
        rows.into_iter()
            .map(|(node, what)| (node, what.split(':').next().unwrap_or_default().into()))
            .collect()
    };
    let glb = unwrapped_triangle(white(), packed);
    let row = |what: &str| vec![("lid".to_string(), format!("its {what} maps not written"))];
    assert_eq!(
        lost(ply(&glb, "lid")),
        row("metallic-roughness, normal, emissive")
    );
    assert_eq!(
        lost(obj(&glb, "lid")),
        row("metallic-roughness, normal, emissive")
    );
    assert_eq!(
        lost(obj(&unwrapped_triangle(white(), apart), "lid")),
        row("normal, emissive")
    );
    let plain = unwrapped_triangle(white(), json!({"name": "bare"}));
    assert_eq!(lost(ply(&plain, "lid")), []);
}
