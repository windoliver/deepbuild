use deep_canvas_scene3d::gltf::decoded;
use serde_json::{json, Value};

use super::{look, tools, write, zip, Format, Plants, Stage, UpAxis};

#[derive(Default)]
struct Bin {
    bytes: Vec<u8>,
    views: Vec<Value>,
    accessors: Vec<Value>,
}

impl Bin {
    fn view(&mut self, data: &[u8]) -> usize {
        let at = self.bytes.len();
        self.bytes.extend_from_slice(data);
        while !self.bytes.len().is_multiple_of(4) {
            self.bytes.push(0);
        }
        self.views
            .push(json!({"buffer": 0, "byteOffset": at, "byteLength": data.len()}));
        self.views.len() - 1
    }

    fn floats(&mut self, ty: &str, values: &[f32]) -> usize {
        let width = decoded::width_of(ty).unwrap_or(1);
        let data: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
        let view = self.view(&data);
        self.accessors.push(json!({"bufferView": view, "componentType": 5126, "count": values.len() / width, "type": ty}));
        self.accessors.len() - 1
    }

    fn indices(&mut self, values: &[u32]) -> usize {
        let data: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
        let view = self.view(&data);
        self.accessors.push(json!({"bufferView": view, "componentType": 5125, "count": values.len(), "type": "SCALAR"}));
        self.accessors.len() - 1
    }

    fn glb(self, mut doc: Value) -> Vec<u8> {
        doc["asset"] = json!({"version": "2.0"});
        doc["accessors"] = json!(self.accessors);
        doc["bufferViews"] = json!(self.views);
        doc["buffers"] = json!([{"byteLength": self.bytes.len()}]);
        let mut text = serde_json::to_vec(&doc).expect("json");
        while !text.len().is_multiple_of(4) {
            text.push(b' ');
        }
        let total = 12 + 8 + text.len() + 8 + self.bytes.len();
        let mut out = b"glTF".to_vec();
        for n in [2, total, text.len()] {
            out.extend((n as u32).to_le_bytes());
        }
        out.extend(b"JSON");
        out.extend(&text);
        out.extend((self.bytes.len() as u32).to_le_bytes());
        out.extend(b"BIN\0");
        out.extend(&self.bytes);
        out
    }

    fn triangle(&mut self) -> Value {
        let pos = self.floats("VEC3", &[0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
        let indices = self.indices(&[0, 1, 2]);
        json!({"attributes": {"POSITION": pos}, "indices": indices, "material": 0})
    }
}

fn png(w: u32, h: u32) -> Vec<u8> {
    let mut out = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut out, w, h);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        let mut writer = enc.write_header().expect("header");
        writer
            .write_image_data(&vec![200; (w * h * 4) as usize])
            .expect("pixels");
    }
    out
}

fn metres(rate: Option<[u64; 2]>) -> Stage {
    Stage {
        up_axis: UpAxis::Y,
        meters_per_unit: 1.0,
        rate,
    }
}

fn usda(glb: &[u8], stage: &Stage) -> (String, Vec<Value>) {
    let w = write(glb, Format::Usda, stage, &Plants::default()).expect("written");
    (String::from_utf8(w.layer).expect("text"), w.warnings)
}

#[test]
fn a_textured_clip_writes_a_y_up_metre_stage_keyed_at_its_sample_rate() {
    let mut b = Bin::default();
    let pos = b.floats("VEC3", &[0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
    let normal = b.floats("VEC3", &[0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0]);
    let uv = b.floats("VEC2", &[0.0, 0.25, 1.0, 0.25, 0.0, 1.0]);
    let indices = b.indices(&[0, 2, 1]);
    let times = b.floats("SCALAR", &[0.0, 1.0 / 60.0, 2.0 / 60.0]);
    let moves = b.floats("VEC3", &[0.0, 0.0, 0.0, 0.0, 0.5, 0.0, 0.0, 1.0, 0.0]);
    let image = b.view(&png(8, 4));
    let doc = json!({"scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "lid 1", "extras": {"id": "lid 1", "kind": "chest.lid@1"}, "mesh": 0}],
        "meshes": [{"name": "lid", "primitives": [{"attributes": {"POSITION": pos, "NORMAL": normal, "TEXCOORD_0": uv}, "indices": indices, "material": 0}]}],
        "materials": [{"name": "wood", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}],
        "textures": [{"source": 0}], "images": [{"bufferView": image, "mimeType": "image/png"}],
        "animations": [{"name": "open", "samplers": [{"input": times, "output": moves, "interpolation": "LINEAR"}],
            "channels": [{"sampler": 0, "target": {"node": 0, "path": "translation"}}]}]});
    let w = write(
        &b.glb(doc),
        Format::Usda,
        &metres(Some([60, 1])),
        &Plants::default(),
    )
    .expect("written");
    assert_eq!(
        (w.up_axis, w.meters_per_unit, w.time_codes_per_second),
        ("Y", 1.0, Some(60.0))
    );
    let names: Vec<&str> = w.textures.iter().map(|(n, _)| n.as_str()).collect();
    assert_eq!(names, ["textures/image_0.png"]);
    let text = String::from_utf8(w.layer).expect("text");
    for line in [
        "defaultPrim = \"Root\"",
        "upAxis = \"Y\"",
        "metersPerUnit = 1",
        "timeCodesPerSecond = 60",
        "startTimeCode = 0",
        "endTimeCode = 2",
        "def Xform \"lid_1\" (",
        "string id = \"lid 1\"",
        "1: (0, 0.5, 0),",
        "2: (0, 1, 0),",
        "int[] faceVertexIndices = [0, 2, 1]",
        "texCoord2f[] primvars:st = [(0, 0.75), (1, 0.75), (0, 0)] (interpolation = \"vertex\")",
        "normal3f[] normals = [(0, 0, 1), (0, 0, 1), (0, 0, 1)] (interpolation = \"vertex\")",
        "uniform token subdivisionScheme = \"none\"",
        "asset inputs:file = @textures/image_0.png@",
    ] {
        assert!(text.contains(line), "{line} isn't in\n{text}");
    }
}

#[test]
fn a_z_up_centimetre_stage_turns_and_scales_points() {
    let mut b = Bin::default();
    let pos = b.floats("VEC3", &[1.0, 2.0, 3.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0]);
    let indices = b.indices(&[0, 1, 2]);
    let doc = json!({"nodes": [{"name": "door", "mesh": 0, "translation": [0.0, 2.0, 0.0]}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": pos}, "indices": indices}]}]});
    let stage = Stage {
        up_axis: UpAxis::Z,
        meters_per_unit: 0.01,
        rate: None,
    };
    let (text, _) = usda(&b.glb(doc), &stage);
    for line in [
        "upAxis = \"Z\"",
        "metersPerUnit = 0.01",
        "point3f[] points = [(100, -300, 200), (0, 0, 0), (0, -100, 0)]",
        "double3 xformOp:translate = (0, 0, 200)",
    ] {
        assert!(text.contains(line), "{line} isn't in\n{text}");
    }
}

#[test]
fn a_thousand_instances_make_one_point_instancer_of_a_thousand_indices() {
    let mut b = Bin::default();
    let prim = b.triangle();
    let rows: Vec<f32> = (0..1000).flat_map(|k| [k as f32, 0.0, 0.0]).collect();
    let at = b.floats("VEC3", &rows);
    let turns: Vec<f32> = (0..1000)
        .flat_map(|_| {
            [
                0.0,
                std::f32::consts::FRAC_1_SQRT_2,
                0.0,
                std::f32::consts::FRAC_1_SQRT_2,
            ]
        })
        .collect();
    let turned = b.floats("VEC4", &turns);
    let doc = json!({"nodes": [{"name": "crates", "extras": {"id": "crates", "kind": "instance@1"}, "mesh": 0,
            "extensions": {"EXT_mesh_gpu_instancing": {"attributes": {"TRANSLATION": at, "ROTATION": turned}}}}],
        "meshes": [{"primitives": [prim]}], "materials": [{"name": "crate"}],
        "extensionsUsed": ["EXT_mesh_gpu_instancing"]});
    let (text, _) = usda(&b.glb(doc), &metres(None));
    assert_eq!(text.matches("def PointInstancer \"crates\"").count(), 1);
    assert_eq!(text.matches("def Mesh").count(), 1);
    let indices = text
        .lines()
        .find(|l| l.trim_start().starts_with("int[] protoIndices = ["))
        .expect("protoIndices");
    assert_eq!(indices.matches('0').count(), 1000);
    assert!(text.contains("quath[] orientations = [(0.70703125, 0, 0.70703125, 0),"));
    assert!(
        text.contains("quatf[] orientationsf = [(0.7071067690849304, 0, 0.7071067690849304, 0),")
    );
}

#[test]
fn lobes_the_preview_surface_cant_hold_are_warnings_naming_the_material() {
    let mut b = Bin::default();
    let prim = b.triangle();
    let doc = json!({"nodes": [{"name": "gem", "mesh": 0}], "meshes": [{"primitives": [prim]}],
        "materials": [{"name": "glass", "extensions": {
            "KHR_materials_transmission": {"transmissionFactor": 1.0},
            "KHR_materials_sheen": {"sheenColorFactor": [1.0, 1.0, 1.0]},
            "KHR_materials_volume": {"thicknessFactor": 0.1},
            "KHR_materials_clearcoat": {"clearcoatFactor": 0.5}}}]});
    let (text, warnings) = usda(&b.glb(doc), &metres(None));
    let named: Vec<(&str, &str)> = warnings
        .iter()
        .filter_map(|w| Some((w.get("item")?.as_str()?, w.get("what")?.as_str()?)))
        .collect();
    for lobe in ["transmission", "sheen", "volume"] {
        assert!(
            named
                .iter()
                .any(|(item, what)| *item == "glass"
                    && what.contains(&format!("KHR_materials_{lobe}"))),
            "{lobe} isn't warned in {warnings:?}"
        );
    }
    assert!(!named.iter().any(|(_, what)| what.contains("clearcoat")));
    assert!(text.contains("float inputs:clearcoat = 0.5"));
}

#[test]
fn every_usdz_member_starts_at_a_64_byte_offset_stored_with_the_root_first() {
    let files: [(&str, &[u8]); 3] = [
        ("scene.usdc", b"PXR-USDC and more"),
        ("textures/image_0.png", &[7; 100]),
        ("textures/image_1.jpg", &[9; 3]),
    ];
    let package = zip::stored(&files, None).expect("zip");
    let mut at = 0;
    for (name, data) in files {
        let u16_at = |i: usize| usize::from(u16::from_le_bytes([package[i], package[i + 1]]));
        assert_eq!(&package[at..at + 4], b"PK\x03\x04");
        assert_eq!(u16_at(at + 8), 0, "{name} is compressed");
        let (n, extra) = (u16_at(at + 26), u16_at(at + 28));
        assert_eq!(&package[at + 30..at + 30 + n], name.as_bytes());
        let start = at + 30 + n + extra;
        assert_eq!(start % 64, 0, "{name} starts at {start}");
        assert_eq!(&package[start..start + data.len()], data);
        at = start + data.len();
    }
}

#[test]
fn a_map_past_max_size_is_scaled_down_to_it() {
    let mut b = Bin::default();
    let big = b.view(&png(8, 4));
    let small = b.view(&png(2, 2));
    let glb = b.glb(json!({"images": [{"bufferView": big}, {"bufferView": small}]}));
    let file = decoded::open(&glb).expect("glb");
    let maps = look::maps(&file, Some(4)).expect("maps");
    let sizes: Vec<(u32, u32)> = maps
        .files
        .iter()
        .map(|(_, bytes)| image::load_from_memory(bytes).expect("png").dimensions())
        .collect();
    assert_eq!(sizes, [(4, 2), (2, 2)]);
}

#[test]
fn checker_errors_come_from_its_output_never_its_exit_code_alone() {
    let failed = "Validation Result with no explicit variants set\nError: (usdUtilsValidators:UsdzPackageValidator.ByteMisalignment) File 'textures/a.png' in package 'a.usdz' has an invalid offset 1.\nFailed!\n";
    let codes = |errors: Vec<Value>| -> Vec<String> {
        errors
            .iter()
            .filter_map(|e| e.get("code")?.as_str().map(str::to_string))
            .collect()
    };
    assert_eq!(
        codes(tools::errors(failed, "", true)),
        ["usdUtilsValidators:UsdzPackageValidator.ByteMisalignment"]
    );
    assert_eq!(
        codes(tools::errors("Success!\n", "", false)),
        ["usdchecker.verdict"]
    );
    assert_eq!(
        codes(tools::errors(
            "",
            "Runtime Error: in Open -- Failed to open layer\n",
            true
        )),
        ["runtime_error"]
    );
    assert!(tools::errors("Validation Result\nSuccess!\n", "", true).is_empty());
}
