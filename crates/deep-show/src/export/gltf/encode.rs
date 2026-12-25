use std::collections::BTreeMap;
use std::ffi::OsStr;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use deep_canvas_scene3d::gltf::decoded::{self, Decoded};
use serde_json::{json, Value};

use super::squeeze;
use super::write::glb;

const BASISU: &str = "KHR_texture_basisu";
const COLOR_SLOTS: [&str; 5] = [
    "baseColorTexture",
    "emissiveTexture",
    "sheenColorTexture",
    "specularColorTexture",
    "diffuseTransmissionColorTexture",
];

const DECODE: &str = r#"
import(require('url').pathToFileURL(process.env.DEEP_DRACO_DECODE).href)
  .then(async ({ plain }) => {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    process.stdout.write(await plain(Buffer.concat(chunks)));
  })
  .catch((e) => { process.stderr.write(String(e?.message ?? e)); process.exitCode = 2; });
"#;

const KTX: &str = r#"
const fs = require('fs');
const said = [];
const dir = process.env.DEEP_KTX;
require(`${dir}/ktx.cjs`)({ wasmBinary: fs.readFileSync(`${dir}/ktx.wasm`), print: (t) => said.push(t), printErr: (t) => said.push(t) }).then((m) => {
  m.FS.writeFile('/in', fs.readFileSync(0));
  let code;
  try { code = m.callMain(process.argv.slice(1)); m._fflush(0); } catch (e) { code = typeof e?.status === 'number' ? e.status : 1; }
  if (code !== 0) { process.stderr.write(said.join('\n')); process.exitCode = 1; return; }
  if (m.FS.analyzePath('/out.ktx2').exists) process.stdout.write(m.FS.readFile('/out.ktx2'));
});
"#;

fn engine(part: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/jobs/engine")
        .join(part)
}

fn node<A: AsRef<OsStr>>(
    args: &[A],
    envs: &[(&str, &Path)],
    input: &[u8],
) -> Result<Vec<u8>, String> {
    let mut child = Command::new("node")
        .args(args)
        .envs(envs.iter().copied())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("node didn't start: {e}"))?;
    let mut stdin = child.stdin.take().ok_or("node took no input")?;
    let out = std::thread::scope(|s| {
        s.spawn(move || stdin.write_all(input));
        child.wait_with_output()
    })
    .map_err(|e| format!("node stopped: {e}"))?;
    match out.status.success() {
        true => Ok(out.stdout),
        false => Err(format!(
            "node exited with {}: {}",
            out.status,
            String::from_utf8_lossy(&out.stderr).trim()
        )),
    }
}

pub(super) fn draco(plain: &[u8], position_bits: u32) -> Result<Vec<u8>, String> {
    let ask = json!({"params": {"mesh": "draco", "position_bits": position_bits},
        "inputs": {"mesh": crate::capture::base64(plain)}});
    let run = engine("draco/run.mjs");
    let said = node(&[run.as_os_str()], &[], ask.to_string().as_bytes())?;
    let answer: Value =
        serde_json::from_slice(&said).map_err(|e| format!("draco3d's answer isn't JSON: {e}"))?;
    if let Some(why) = answer.get("refused").and_then(Value::as_str) {
        return Err(why.to_string());
    }
    answer
        .pointer("/outputs/mesh")
        .and_then(Value::as_str)
        .and_then(deep_canvas_sheet::base64)
        .ok_or_else(|| "draco3d's answer holds no mesh".to_string())
}

fn rows(d: &Decoded) -> Vec<[f64; 3]> {
    d.attributes
        .get("POSITION")
        .map(|p| {
            p.values
                .as_chunks::<3>()
                .0
                .iter()
                .map(|&[x, y, z]| [x, y, z])
                .collect()
        })
        .unwrap_or_default()
}

fn off_by(a: &[f64; 3], b: &[f64; 3]) -> f64 {
    (0..3).map(|c| (a[c] - b[c]).abs()).fold(0.0, f64::max)
}

fn nearest(sorted: &[[f64; 3]], axis: usize, p: &[f64; 3]) -> f64 {
    let at = sorted.partition_point(|s| s[axis] < p[axis]);
    let mut best = f64::INFINITY;
    for s in &sorted[at..] {
        if s[axis] - p[axis] > best {
            break;
        }
        best = best.min(off_by(s, p));
    }
    for s in sorted[..at].iter().rev() {
        if p[axis] - s[axis] > best {
            break;
        }
        best = best.min(off_by(s, p));
    }
    best
}

fn strays(points: &[[f64; 3]], among: &[[f64; 3]], axis: usize, bound: f64) -> Vec<(usize, f64)> {
    let mut sorted = among.to_vec();
    sorted.sort_by(|a, b| a[axis].total_cmp(&b[axis]));
    points
        .iter()
        .map(|p| nearest(&sorted, axis, p))
        .enumerate()
        .filter(|&(_, d)| d > bound)
        .collect()
}

fn misses(source: &Decoded, back: &Decoded, bits: u32) -> Vec<String> {
    let (from, to) = (rows(source), rows(back));
    let mut out = Vec::new();
    if from.len() != to.len() {
        out.push(format!(
            "decodes {} vertices where the source has {}",
            to.len(),
            from.len()
        ));
    }
    if source.indices.len() != back.indices.len() {
        out.push(format!(
            "decodes {} indices where the source has {}",
            back.indices.len(),
            source.indices.len()
        ));
    }
    let span = |c: usize| {
        let (lo, hi) = from
            .iter()
            .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), p| {
                (lo.min(p[c]), hi.max(p[c]))
            });
        hi - lo
    };
    let (axis, extent) = (0..3)
        .map(|c| (c, span(c)))
        .fold((0, 0.0), |a, b| if b.1 > a.1 { b } else { a });
    let largest = from.iter().flatten().fold(0.0, |m: f64, x| m.max(x.abs()));
    let step = extent / f64::from((1u32 << bits) - 1);
    let bound = step / 2.0 + 4.0 * f64::from(f32::EPSILON) * (extent + largest);
    for (which, points, among, other) in [
        ("decoded", &to, &from, "source"),
        ("source", &from, &to, "decoded"),
    ] {
        out.extend(strays(points, among, axis, bound).into_iter().map(|(i, d)| {
            format!("{which} position {i} lies {d} m on an axis from every {other} position, past half its {bits}-bit quantization step {step} m")
        }));
    }
    out
}

pub(super) fn draco_holds(
    plain: &[u8],
    compressed: &[u8],
    position_bits: u32,
    output: &str,
) -> Vec<Value> {
    let alone = |what: String| vec![json!({"output": output, "what": what})];
    let source = match decoded::open(plain) {
        Ok(f) => f,
        Err(e) => return alone(format!("output {output}'s plain file doesn't read: {e}")),
    };
    let decode = engine("check/decode.mjs");
    let back = match node(
        &["-e", DECODE],
        &[("DEEP_DRACO_DECODE", &decode)],
        compressed,
    )
    .and_then(|b| decoded::open(&b).map_err(|e| e.to_string()))
    {
        Ok(f) => f,
        Err(e) => {
            return alone(format!(
                "output {output} doesn't decode through the round trip's Draco decoder: {e}"
            ))
        }
    };
    let mut issues = Vec::new();
    for (m, mesh) in source
        .doc
        .get("meshes")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
    {
        let n = mesh
            .get("primitives")
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        for k in 0..n {
            let found = match (source.primitive(m, k), back.primitive(m, k)) {
                (Ok(a), Ok(b)) => misses(&a, &b, position_bits),
                _ => vec!["doesn't read back".to_string()],
            };
            issues.extend(found.into_iter().map(|what| {
                json!({"output": output, "mesh": m,
                    "what": format!("output {output}'s mesh {m} primitive {k} {what}")})
            }));
        }
    }
    issues
}

fn packed_at() -> String {
    format!("/extensions/{}", squeeze::EXT)
}

fn view_bytes<'a>(doc: &Value, bin: &'a [u8], v: usize) -> Result<&'a [u8], String> {
    let view = doc
        .pointer(&format!("/bufferViews/{v}"))
        .ok_or_else(|| format!("the file has no buffer view {v}"))?;
    let view = view.pointer(&packed_at()).unwrap_or(view);
    let num = |k: &str| view.get(k).and_then(Value::as_u64).unwrap_or(0) as usize;
    if num("buffer") != 0 {
        return Err(format!(
            "buffer view {v} reads a buffer other than the binary chunk"
        ));
    }
    bin.get(num("byteOffset")..num("byteOffset") + num("byteLength"))
        .ok_or_else(|| format!("buffer view {v} reads past the binary chunk"))
}

fn slots(v: &Value, out: &mut Vec<(String, u64)>) {
    match v {
        Value::Object(o) => {
            for (k, x) in o {
                match (
                    k.ends_with("Texture"),
                    x.get("index").and_then(Value::as_u64),
                ) {
                    (true, Some(i)) => out.push((k.clone(), i)),
                    _ => slots(x, out),
                }
            }
        }
        Value::Array(a) => a.iter().for_each(|x| slots(x, out)),
        _ => {}
    }
}

fn image_roles(doc: &Value) -> Result<BTreeMap<u64, bool>, String> {
    let mut found = Vec::new();
    slots(doc.get("materials").unwrap_or(&Value::Null), &mut found);
    let mut roles = BTreeMap::new();
    for (slot, texture) in found {
        let Some(image) = doc
            .pointer(&format!("/textures/{texture}/source"))
            .and_then(Value::as_u64)
        else {
            continue;
        };
        let color = COLOR_SLOTS.contains(&slot.as_str());
        if *roles.entry(image).or_insert(color) != color {
            return Err(format!(
                "image {image} is read both as color and as data, and one KTX2 image is either"
            ));
        }
    }
    Ok(roles)
}

fn created(image: &[u8], color: bool, mode: &str) -> Result<Vec<u8>, String> {
    let encode: &[&str] = match mode {
        "etc1s" => &["--encode", "basis-lz"],
        "uastc" => &["--encode", "uastc", "--zstd", "18"],
        other => return Err(format!("{other} isn't a KTX2 encoding: etc1s or uastc")),
    };
    let space = match color {
        true => [
            "--format",
            "R8G8B8A8_SRGB",
            "--assign-tf",
            "srgb",
            "--assign-primaries",
            "bt709",
        ],
        false => [
            "--format",
            "R8G8B8A8_UNORM",
            "--assign-tf",
            "linear",
            "--assign-primaries",
            "none",
        ],
    };
    let args = [
        &["-e", KTX, "--", "create"][..],
        &space[..],
        encode,
        &[
            "--fail-on-color-conversions",
            "--generate-mipmap",
            "/in",
            "/out.ktx2",
        ][..],
    ]
    .concat();
    node(&args, &[("DEEP_KTX", &engine("ktx"))], image)
}

pub(super) fn ktx2(plain: &[u8], color: &str, data: &str) -> Result<Vec<u8>, String> {
    let decoded::File { mut doc, bin } = decoded::open(plain).map_err(|e| e.to_string())?;
    let roles = image_roles(&doc)?;
    let mut encoded: BTreeMap<usize, Vec<u8>> = BTreeMap::new();
    let mut moved = Vec::new();
    let images = doc
        .get("images")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for (i, image) in images.iter().enumerate() {
        if !matches!(
            image.get("mimeType").and_then(Value::as_str),
            Some("image/png" | "image/jpeg")
        ) {
            continue;
        }
        let v = image
            .get("bufferView")
            .and_then(Value::as_u64)
            .ok_or_else(|| format!("image {i} isn't held in the file's binary chunk"))?
            as usize;
        let is_color = roles.get(&(i as u64)).copied().unwrap_or(false);
        let mode = if is_color { color } else { data };
        let ktx = created(view_bytes(&doc, &bin, v)?, is_color, mode)
            .map_err(|e| format!("ktx create refused image {i}: {e}"))?;
        encoded.insert(v, ktx);
        moved.push(i as u64);
    }
    if moved.is_empty() {
        return Ok(plain.to_vec());
    }
    let mut out = Vec::new();
    let mut views = doc
        .get("bufferViews")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for (v, view) in views.iter_mut().enumerate() {
        while !out.len().is_multiple_of(4) {
            out.push(0);
        }
        let bytes = match encoded.get(&v) {
            Some(b) => b.as_slice(),
            None => view_bytes(&doc, &bin, v)?,
        };
        let (at, length) = (json!(out.len()), json!(bytes.len()));
        let view = match view.pointer(&packed_at()).is_some() {
            true => &mut view["extensions"][squeeze::EXT],
            false => view,
        };
        view["byteOffset"] = at;
        view["byteLength"] = length;
        out.extend_from_slice(bytes);
    }
    doc["bufferViews"] = Value::Array(views);
    if let Some(b) = doc.pointer_mut("/buffers/0").and_then(Value::as_object_mut) {
        b.insert("byteLength".into(), json!(out.len()));
    }
    for &i in &moved {
        doc["images"][i as usize]["mimeType"] = json!("image/ktx2");
    }
    for t in doc
        .get_mut("textures")
        .and_then(Value::as_array_mut)
        .into_iter()
        .flatten()
    {
        let Some(source) = t.get("source").and_then(Value::as_u64) else {
            continue;
        };
        if let (true, Some(o)) = (moved.contains(&source), t.as_object_mut()) {
            o.remove("source");
            o.entry("extensions").or_insert_with(|| json!({}))[BASISU] = json!({"source": source});
        }
    }
    for key in ["extensionsUsed", "extensionsRequired"] {
        let list = doc[key].as_array().cloned().unwrap_or_default();
        if !list.contains(&json!(BASISU)) {
            doc[key] = Value::Array([list, vec![json!(BASISU)]].concat());
        }
    }
    glb(&doc, &out)
}

pub(super) fn ktx2_holds(file: &[u8], output: &str) -> Vec<Value> {
    let f = match decoded::open(file) {
        Ok(f) => f,
        Err(e) => {
            return vec![
                json!({"output": output, "what": format!("output {output} doesn't read: {e}")}),
            ]
        }
    };
    let mut issues = Vec::new();
    for (i, image) in f
        .doc
        .get("images")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
    {
        if image.get("mimeType").and_then(Value::as_str) != Some("image/ktx2") {
            continue;
        }
        let checked = image
            .get("bufferView")
            .and_then(Value::as_u64)
            .ok_or_else(|| "it isn't held in the file's binary chunk".to_string())
            .and_then(|v| view_bytes(&f.doc, &f.bin, v as usize))
            .and_then(|b| {
                node(
                    &["-e", KTX, "--", "validate", "--gltf-basisu", "/in"],
                    &[("DEEP_KTX", &engine("check"))],
                    b,
                )
            });
        if let Err(e) = checked {
            issues.push(
                json!({"output": output, "image": image.get("name").cloned().unwrap_or(json!(i)),
                "what": format!("output {output}'s image {i} doesn't pass ktx validate --gltf-basisu: {e}")}),
            );
        }
    }
    issues
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png_of(seed: u8) -> Vec<u8> {
        let pixels: Vec<u8> = (0..8 * 8 * 4u32)
            .map(|i| (i as u8).wrapping_mul(37).wrapping_add(seed))
            .collect();
        let mut out = Vec::new();
        {
            let mut e = png::Encoder::new(&mut out, 8, 8);
            e.set_color(png::ColorType::Rgba);
            e.set_depth(png::BitDepth::Eight);
            e.write_header()
                .and_then(|mut w| w.write_image_data(&pixels))
                .unwrap();
        }
        out
    }

    fn placed(bin: &mut Vec<u8>, bytes: &[u8]) -> Value {
        while !bin.len().is_multiple_of(4) {
            bin.push(0);
        }
        let view = json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": bytes.len()});
        bin.extend_from_slice(bytes);
        view
    }

    fn fan(vertices: u32) -> Vec<u8> {
        let positions: Vec<f32> = (0..vertices * 3)
            .map(|i| (i as f32 * 12.9898 + 0.37).sin() * 0.7 + (i % 3) as f32 * 0.1)
            .collect();
        let indices: Vec<u32> = (0..vertices - 2).flat_map(|t| [0, t + 1, t + 2]).collect();
        let (min, max): (Vec<f32>, Vec<f32>) = (0..3)
            .map(|c| {
                let axis = positions.iter().skip(c).step_by(3).copied();
                (
                    axis.clone().fold(f32::INFINITY, f32::min),
                    axis.fold(f32::NEG_INFINITY, f32::max),
                )
            })
            .unzip();
        let mut bin = Vec::new();
        let views = [
            placed(
                &mut bin,
                &positions
                    .iter()
                    .flat_map(|f| f.to_le_bytes())
                    .collect::<Vec<u8>>(),
            ),
            placed(
                &mut bin,
                &indices
                    .iter()
                    .flat_map(|i| i.to_le_bytes())
                    .collect::<Vec<u8>>(),
            ),
            placed(&mut bin, &png_of(3)),
            placed(&mut bin, &png_of(90)),
        ];
        let doc = json!({
            "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
            "meshes": [{"name": "fan", "primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "material": 0}]}],
            "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}, "normalTexture": {"index": 1}}],
            "textures": [{"source": 0}, {"source": 1}],
            "images": [{"name": "base", "bufferView": 2, "mimeType": "image/png"}, {"name": "normal", "bufferView": 3, "mimeType": "image/png"}],
            "accessors": [
                {"bufferView": 0, "componentType": 5126, "count": vertices, "type": "VEC3", "min": min, "max": max},
                {"bufferView": 1, "componentType": 5125, "count": indices.len(), "type": "SCALAR"}],
            "bufferViews": views, "buffers": [{"byteLength": bin.len()}]});
        glb(&doc, &bin).unwrap()
    }

    fn word(b: &[u8], at: usize) -> usize {
        u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]]) as usize
    }

    fn image_at(file: &[u8], i: usize) -> std::ops::Range<usize> {
        let doc = decoded::open(file).unwrap().doc;
        let v = doc["images"][i]["bufferView"].as_u64().unwrap() as usize;
        let start =
            28 + word(file, 12) + doc["bufferViews"][v]["byteOffset"].as_u64().unwrap() as usize;
        start..start + doc["bufferViews"][v]["byteLength"].as_u64().unwrap() as usize
    }

    #[test]
    fn draco_at_14_bits_puts_every_position_within_its_quantization_step() {
        let plain = fan(40);
        let packed = draco(&plain, 14).unwrap();
        let doc = decoded::open(&packed).unwrap().doc;
        assert_eq!(
            doc["extensionsRequired"],
            json!(["KHR_draco_mesh_compression"])
        );
        assert_eq!(
            draco_holds(&plain, &packed, 14, "chest"),
            Vec::<Value>::new()
        );
    }

    #[test]
    fn draco_one_bit_coarser_fails_the_14_bit_hold_naming_the_mesh() {
        let plain = fan(40);
        let issues = draco_holds(&plain, &draco(&plain, 13).unwrap(), 14, "chest");
        assert!(!issues.is_empty());
        assert!(issues
            .iter()
            .all(|i| i["mesh"] == 0 && i["output"] == "chest"));
    }

    #[test]
    fn draco_hold_names_a_lost_vertex_its_indices_and_the_source_position_left_unmatched() {
        let whats: Vec<String> = draco_holds(&fan(40), &fan(39), 14, "chest")
            .iter()
            .map(|i| i["what"].as_str().unwrap_or("").to_string())
            .collect();
        assert_eq!(whats.len(), 3);
        assert_eq!(
            whats[..2],
            [
                "output chest's mesh 0 primitive 0 decodes 39 vertices where the source has 40",
                "output chest's mesh 0 primitive 0 decodes 111 indices where the source has 114"
            ]
        );
        assert!(whats[2].starts_with("output chest's mesh 0 primitive 0 source position 39 lies "));
    }

    #[test]
    fn ktx2_writes_each_image_as_basisu_by_its_role_and_passes_ktx_validate() {
        let out = ktx2(&fan(40), "etc1s", "uastc").unwrap();
        assert_eq!(ktx2_holds(&out, "chest"), Vec::<Value>::new());
        let doc = decoded::open(&out).unwrap().doc;
        for key in ["extensionsUsed", "extensionsRequired"] {
            assert_eq!(doc[key], json!([BASISU]));
        }
        for (i, transfer, scheme) in [(0, 2, 1), (1, 1, 2)] {
            assert_eq!(doc["images"][i]["mimeType"], "image/ktx2");
            assert_eq!(
                doc["textures"][i],
                json!({"extensions": {BASISU: {"source": i}}})
            );
            let k = &out[image_at(&out, i)];
            assert_eq!(&k[..12], b"\xabKTX 20\xbb\r\n\x1a\n");
            assert_eq!((k[word(k, 48) + 14], word(k, 44)), (transfer, scheme));
        }
    }

    #[test]
    fn ktx2_hold_names_a_byte_flipped_image() {
        let mut out = ktx2(&fan(40), "etc1s", "uastc").unwrap();
        let at = image_at(&out, 0).start + 12;
        out[at] ^= 0xff;
        let issues = ktx2_holds(&out, "chest");
        assert_eq!(issues.len(), 1);
        assert_eq!(
            (&issues[0]["output"], &issues[0]["image"]),
            (&json!("chest"), &json!("base"))
        );
    }
}
