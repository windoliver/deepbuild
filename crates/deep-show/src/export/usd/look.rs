use deep_canvas_marks::scene::ImageSampling;
use deep_canvas_scene3d::gltf::decoded::File;
use serde_json::Value;

use super::layer::{float, quoted, tuple, Text};
use super::{unwritable, warning};

const HELD: [&str; 3] = [
    "KHR_materials_emissive_strength",
    "KHR_materials_clearcoat",
    "KHR_materials_ior",
];

pub(super) struct Maps {
    pub assets: Vec<Option<String>>,
    pub files: Vec<(String, Vec<u8>)>,
    pub warnings: Vec<Value>,
}

fn view(file: &File, v: u64) -> Option<&[u8]> {
    let view = file.doc.pointer(&format!("/bufferViews/{v}"))?;
    if view.get("buffer").and_then(Value::as_u64) != Some(0) {
        return None;
    }
    let at = view.get("byteOffset").and_then(Value::as_u64).unwrap_or(0) as usize;
    let len = view.get("byteLength").and_then(Value::as_u64)? as usize;
    file.bin.get(at..at.checked_add(len)?)
}

pub(super) fn maps(file: &File, max_size: Option<u32>) -> Result<Maps, Value> {
    let mut out = Maps {
        assets: Vec::new(),
        files: Vec::new(),
        warnings: Vec::new(),
    };
    let images = file
        .doc
        .get("images")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    for (i, image) in images.iter().enumerate() {
        let label = image
            .get("name")
            .and_then(Value::as_str)
            .map_or_else(|| format!("image {i}"), str::to_string);
        let Some(bytes) = image
            .get("bufferView")
            .and_then(Value::as_u64)
            .and_then(|v| view(file, v))
        else {
            out.warnings.push(warning(
                &label,
                format!("{label} not written: it isn't held in the file's binary buffer"),
            ));
            out.assets.push(None);
            continue;
        };
        let ext = match bytes {
            [0x89, b'P', b'N', b'G', ..] => "png",
            [0xFF, 0xD8, 0xFF, ..] => "jpg",
            _ => {
                out.warnings.push(warning(
                    &label,
                    format!("{label} not written: a USD layer's textures are PNG or JPEG"),
                ));
                out.assets.push(None);
                continue;
            }
        };
        let (bytes, ext) = match max_size {
            Some(max) => fitted(bytes, ext, max, &label, &mut out.warnings)?,
            None => (bytes.to_vec(), ext),
        };
        let asset = format!("textures/image_{i}.{ext}");
        out.files.push((asset.clone(), bytes));
        out.assets.push(Some(asset));
    }
    Ok(out)
}

fn fitted(
    bytes: &[u8],
    ext: &'static str,
    max: u32,
    label: &str,
    warnings: &mut Vec<Value>,
) -> Result<(Vec<u8>, &'static str), Value> {
    let picture = image::load_from_memory(bytes)
        .map_err(|e| unwritable(format!("{label} doesn't decode: {e}")))?;
    let (w, h) = picture.dimensions();
    if w.max(h) <= max {
        return Ok((bytes.to_vec(), ext));
    }
    let (Ok(w16), Ok(h16)) = (u16::try_from(w), u16::try_from(h)) else {
        return Err(unwritable(format!(
            "{label} is {w}×{h} px, past the 65,535 px a side the resampler takes"
        )));
    };
    let k = f64::from(max) / f64::from(w.max(h));
    let side = |n: u16| ((f64::from(n) * k).round() as u16).max(1);
    let to = [side(w16), side(h16)];
    let rgba = deep_marks_vello::resample(
        picture.to_rgba8().into_raw(),
        [w16, h16],
        ImageSampling::Cubic,
        to,
    );
    let mut png = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut png, u32::from(to[0]), u32::from(to[1]));
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        let mut writer = enc.write_header().map_err(|e| unwritable(e.to_string()))?;
        writer
            .write_image_data(&rgba)
            .map_err(|e| unwritable(e.to_string()))?;
    }
    warnings.push(warning(label, format!(
        "{label} scaled from {w}×{h} to {}×{} px by Vello CPU's cubic sampler: the profile's max_size is {max} px",
        to[0], to[1]
    )));
    Ok((png, "png"))
}

#[derive(Clone, PartialEq)]
struct Map {
    asset: String,
    set: u64,
    wrap: [&'static str; 2],
}

struct Reader {
    name: &'static str,
    map: Map,
    color_space: &'static str,
    scale: [f64; 4],
    bias: [f64; 4],
    outputs: Vec<&'static str>,
}

fn map(
    doc: &Value,
    info: Option<&Value>,
    maps: &Maps,
    owner: &str,
    slot: &str,
    warnings: &mut Vec<Value>,
) -> Option<Map> {
    let info = info?;
    let texture = doc.pointer(&format!("/textures/{}", info.get("index")?.as_u64()?))?;
    if info.pointer("/extensions/KHR_texture_transform").is_some() {
        warnings.push(warning(owner, format!("its {slot} map's KHR_texture_transform not written: the layer reads the map untransformed")));
    }
    let set = info.get("texCoord").and_then(Value::as_u64).unwrap_or(0);
    if set > 1 {
        warnings.push(warning(owner, format!("its {slot} map reads uv set {set}, and the layer writes uv sets 0 and 1: not written")));
        return None;
    }
    let Some(source) = texture.get("source").and_then(Value::as_u64) else {
        warnings.push(warning(
            owner,
            format!("its {slot} map not written: its texture names no PNG or JPEG image"),
        ));
        return None;
    };
    let asset = maps.assets.get(source as usize)?.clone()?;
    let sampler = texture
        .get("sampler")
        .and_then(Value::as_u64)
        .and_then(|s| doc.pointer(&format!("/samplers/{s}")));
    let wrap = |key: &str| match sampler.and_then(|s| s.get(key)).and_then(Value::as_u64) {
        Some(33071) => "clamp",
        Some(33648) => "mirror",
        _ => "repeat",
    };
    Some(Map {
        asset,
        set,
        wrap: [wrap("wrapS"), wrap("wrapT")],
    })
}

pub(super) fn material(
    t: &mut Text,
    doc: &Value,
    m: &Value,
    name: &str,
    path: &str,
    maps: &Maps,
    warnings: &mut Vec<Value>,
) {
    let owner = m.get("name").and_then(Value::as_str).unwrap_or(name);
    let num = |p: &str, d: f64| m.pointer(p).and_then(Value::as_f64).unwrap_or(d);
    let base: [f64; 4] =
        std::array::from_fn(|c| num(&format!("/pbrMetallicRoughness/baseColorFactor/{c}"), 1.0));
    let metallic = num("/pbrMetallicRoughness/metallicFactor", 1.0);
    let roughness = num("/pbrMetallicRoughness/roughnessFactor", 1.0);
    let strength = num(
        "/extensions/KHR_materials_emissive_strength/emissiveStrength",
        1.0,
    );
    let emissive: [f64; 3] =
        std::array::from_fn(|c| num(&format!("/emissiveFactor/{c}"), 0.0) * strength);
    let occluded = num("/occlusionTexture/strength", 1.0);
    let bumped = num("/normalTexture/scale", 1.0);
    let alpha = m
        .get("alphaMode")
        .and_then(Value::as_str)
        .unwrap_or("OPAQUE");
    let mut slot = |p: &str, label: &str| map(doc, m.pointer(p), maps, owner, label, warnings);
    let color = slot("/pbrMetallicRoughness/baseColorTexture", "base color");
    let rough = slot(
        "/pbrMetallicRoughness/metallicRoughnessTexture",
        "metallic-roughness",
    );
    let normal = slot("/normalTexture", "normal");
    let occlusion = slot("/occlusionTexture", "occlusion");
    let emission = slot("/emissiveTexture", "emissive");
    let mut readers: Vec<Reader> = Vec::new();
    let mut inputs: Vec<String> = Vec::new();
    let link = |ty: &str, input: &str, reader: &str, output: &str| {
        format!("{ty} inputs:{input}.connect = <{path}/{reader}.outputs:{output}>")
    };
    let opaque = alpha == "OPAQUE";
    match color {
        Some(map) => {
            let mut outputs = vec!["rgb"];
            inputs.push(link("color3f", "diffuseColor", "BaseColorMap", "rgb"));
            if !opaque {
                outputs.push("a");
                inputs.push(link("float", "opacity", "BaseColorMap", "a"));
            }
            readers.push(Reader {
                name: "BaseColorMap",
                map,
                color_space: "sRGB",
                scale: base,
                bias: [0.0; 4],
                outputs,
            });
        }
        None => {
            inputs.push(format!(
                "color3f inputs:diffuseColor = {}",
                tuple(&base[..3], float)
            ));
            if !opaque {
                inputs.push(format!("float inputs:opacity = {}", float(base[3])));
            }
        }
    }
    if alpha == "MASK" {
        let cutoff = m.get("alphaCutoff").and_then(Value::as_f64).unwrap_or(0.5);
        inputs.push(format!("float inputs:opacityThreshold = {}", float(cutoff)));
    }
    let shared = matches!((&rough, &occlusion), (Some(a), Some(b)) if a == b);
    match (rough, shared) {
        (Some(map), true) => {
            inputs.push(link("float", "occlusion", "OrmMap", "r"));
            inputs.push(link("float", "roughness", "OrmMap", "g"));
            inputs.push(link("float", "metallic", "OrmMap", "b"));
            readers.push(Reader {
                name: "OrmMap",
                map,
                color_space: "raw",
                scale: [occluded, roughness, metallic, 1.0],
                bias: [1.0 - occluded, 0.0, 0.0, 0.0],
                outputs: vec!["r", "g", "b"],
            });
        }
        (Some(map), false) => {
            inputs.push(link("float", "roughness", "MetallicRoughnessMap", "g"));
            inputs.push(link("float", "metallic", "MetallicRoughnessMap", "b"));
            readers.push(Reader {
                name: "MetallicRoughnessMap",
                map,
                color_space: "raw",
                scale: [1.0, roughness, metallic, 1.0],
                bias: [0.0; 4],
                outputs: vec!["g", "b"],
            });
        }
        (None, _) => {
            inputs.push(format!("float inputs:metallic = {}", float(metallic)));
            inputs.push(format!("float inputs:roughness = {}", float(roughness)));
        }
    }
    if let (Some(map), false) = (occlusion, shared) {
        inputs.push(link("float", "occlusion", "OcclusionMap", "r"));
        let o = 1.0 - occluded;
        readers.push(Reader {
            name: "OcclusionMap",
            map,
            color_space: "raw",
            scale: [occluded, occluded, occluded, 1.0],
            bias: [o, o, o, 0.0],
            outputs: vec!["r"],
        });
    }
    if let Some(map) = normal {
        inputs.push(link("normal3f", "normal", "NormalMap", "rgb"));
        readers.push(Reader {
            name: "NormalMap",
            map,
            color_space: "raw",
            scale: [2.0 * bumped, 2.0 * bumped, 2.0, 1.0],
            bias: [-bumped, -bumped, -1.0, 0.0],
            outputs: vec!["rgb"],
        });
    }
    match emission {
        Some(map) => {
            inputs.push(link("color3f", "emissiveColor", "EmissiveMap", "rgb"));
            let [r, g, b] = emissive;
            readers.push(Reader {
                name: "EmissiveMap",
                map,
                color_space: "sRGB",
                scale: [r, g, b, 1.0],
                bias: [0.0; 4],
                outputs: vec!["rgb"],
            });
        }
        None if emissive.iter().any(|c| *c > 0.0) => {
            inputs.push(format!(
                "color3f inputs:emissiveColor = {}",
                tuple(&emissive, float)
            ));
        }
        None => {}
    }
    if let Some(coat) = m.pointer("/extensions/KHR_materials_clearcoat") {
        let factor = |k: &str| coat.get(k).and_then(Value::as_f64).unwrap_or(0.0);
        inputs.push(format!(
            "float inputs:clearcoat = {}",
            float(factor("clearcoatFactor"))
        ));
        inputs.push(format!(
            "float inputs:clearcoatRoughness = {}",
            float(factor("clearcoatRoughnessFactor"))
        ));
        if coat
            .as_object()
            .is_some_and(|o| o.keys().any(|k| k.ends_with("Texture")))
        {
            warnings.push(warning(owner, "its clearcoat maps (KHR_materials_clearcoat) not written: the layer writes the clearcoat factors".into()));
        }
    }
    if let Some(ior) = m
        .pointer("/extensions/KHR_materials_ior/ior")
        .and_then(Value::as_f64)
    {
        inputs.push(format!("float inputs:ior = {}", float(ior)));
    }
    for ext in m
        .get("extensions")
        .and_then(Value::as_object)
        .into_iter()
        .flat_map(|e| e.keys())
    {
        if !HELD.contains(&ext.as_str()) {
            let lobe = ext
                .strip_prefix("KHR_materials_")
                .unwrap_or(ext)
                .replace('_', " ");
            warnings.push(warning(
                owner,
                format!("its {lobe} lobe ({ext}) not written: UsdPreviewSurface holds no {lobe}"),
            ));
        }
    }
    t.open(&format!("def Material {}", quoted(name)), &[]);
    t.line(&format!(
        "token outputs:surface.connect = <{path}/Surface.outputs:surface>"
    ));
    t.open("def Shader \"Surface\"", &[]);
    t.line("uniform token info:id = \"UsdPreviewSurface\"");
    for input in &inputs {
        t.line(input);
    }
    t.line("token outputs:surface");
    t.close();
    let mut sets: Vec<u64> = readers.iter().map(|r| r.map.set).collect();
    sets.sort_unstable();
    sets.dedup();
    for set in sets {
        t.open(&format!("def Shader \"TexCoord{set}\""), &[]);
        t.line("uniform token info:id = \"UsdPrimvarReader_float2\"");
        let varname = if set == 0 { "st" } else { "st1" };
        t.line(&format!("string inputs:varname = {}", quoted(varname)));
        t.line("float2 outputs:result");
        t.close();
    }
    for r in &readers {
        t.open(&format!("def Shader {}", quoted(r.name)), &[]);
        t.line("uniform token info:id = \"UsdUVTexture\"");
        t.line(&format!("asset inputs:file = @{}@", r.map.asset));
        t.line(&format!(
            "float2 inputs:st.connect = <{path}/TexCoord{}.outputs:result>",
            r.map.set
        ));
        t.line(&format!(
            "token inputs:sourceColorSpace = {}",
            quoted(r.color_space)
        ));
        t.line(&format!("float4 inputs:scale = {}", tuple(&r.scale, float)));
        if r.bias != [0.0; 4] {
            t.line(&format!("float4 inputs:bias = {}", tuple(&r.bias, float)));
        }
        t.line(&format!("token inputs:wrapS = {}", quoted(r.map.wrap[0])));
        t.line(&format!("token inputs:wrapT = {}", quoted(r.map.wrap[1])));
        for o in &r.outputs {
            let ty = if *o == "rgb" { "float3" } else { "float" };
            t.line(&format!("{ty} outputs:{o}"));
        }
        t.close();
    }
    t.close();
}
