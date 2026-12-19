use std::collections::{BTreeMap, BTreeSet};
use std::ops::Range;
use std::path::Path;

use deep_canvas_scene3d::module::EXR_READER;
use deep_scene3d_render::env::f32_to_f16;
use exr::meta::attribute::{AttributeValue, Text};
use exr::prelude::{read_all_flat_layers_from_file, FlatSamples, IntegerBounds, Vec2};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use super::mattes::{self, Matte};
use super::{hex, Guard, Job};
use crate::hub::Hub;
use crate::scene3d::Layers;

const ZIP_COMPRESSION: u8 = 3;
const ZIP_LINES: usize = 16;
const COLOR_WITHIN: f32 = 1.0 / 2048.0;
const COLOR: [&str; 4] = ["color.R", "color.G", "color.B", "color.A"];
const DEPTH: &str = "depth.Z";
const NORMAL: [&str; 3] = ["normal.X", "normal.Y", "normal.Z"];
const ID: &str = "id.ID";
const MATTE: &str = "matte";
const MANIFEST: &str = "manifest";

enum Samples {
    Uint(Vec<u32>),
    Half(Vec<u16>),
    Float(Vec<f32>),
}

impl Samples {
    fn pixel_type(&self) -> i32 {
        match self {
            Samples::Uint(_) => 0,
            Samples::Half(_) => 1,
            Samples::Float(_) => 2,
        }
    }

    fn put(&self, row: Range<usize>, out: &mut Vec<u8>) {
        match self {
            Samples::Uint(v) => v[row].iter().for_each(|x| out.extend(x.to_le_bytes())),
            Samples::Half(v) => v[row].iter().for_each(|x| out.extend(x.to_le_bytes())),
            Samples::Float(v) => v[row].iter().for_each(|x| out.extend(x.to_le_bytes())),
        }
    }
}

#[derive(Clone, Copy)]
struct Wrong {
    tone_mapped: bool,
    depth_half: bool,
    mattes: mattes::Wrong,
    manifest_by_document_order: bool,
    manifest_lacks_value: bool,
}

pub(super) fn floats(bytes: &[u8]) -> Vec<f32> {
    let words = bytes.as_chunks::<4>().0;
    words.iter().map(|w| f32::from_le_bytes(*w)).collect()
}

fn exposed(color: &[u8], scale: f64) -> Vec<u8> {
    (floats(color).into_iter().enumerate())
        .flat_map(|(i, v)| {
            match i % 4 {
                3 => v,
                _ => v * scale as f32,
            }
            .to_le_bytes()
        })
        .collect()
}

fn uints(bytes: &[u8]) -> Vec<u32> {
    let words = bytes.as_chunks::<4>().0;
    words.iter().map(|w| u32::from_le_bytes(*w)).collect()
}

fn plane(values: &[f32], stride: usize, k: usize, n: usize) -> Vec<f32> {
    let mut out: Vec<f32> = values.iter().skip(k).step_by(stride).copied().collect();
    out.resize(n, 0.0);
    out
}

fn halves(values: &[f32]) -> Vec<u16> {
    values.iter().map(|x| f32_to_f16(*x)).collect()
}

fn matte_channel(name: &str) -> String {
    format!("{MATTE}.{name}.A")
}

fn channels(frame: &Layers, wrong: Wrong, mattes: &[(String, Vec<f32>)]) -> Vec<(String, Samples)> {
    let n = (frame.size[0] * frame.size[1]) as usize;
    let color = match wrong.tone_mapped {
        true => frame.toned.iter().map(|c| f32::from(*c) / 255.0).collect(),
        false => floats(&frame.color),
    };
    let normal = floats(&frame.normal);
    let depth = plane(&floats(&frame.depth), 1, 0, n);
    let mut ids = uints(&frame.ids);
    ids.resize(n, 0);
    let mut out: Vec<(String, Samples)> = Vec::new();
    for (k, name) in COLOR.into_iter().enumerate() {
        out.push((name.into(), Samples::Half(halves(&plane(&color, 4, k, n)))));
    }
    for (k, name) in NORMAL.into_iter().enumerate() {
        out.push((name.into(), Samples::Half(halves(&plane(&normal, 3, k, n)))));
    }
    out.push(match wrong.depth_half {
        true => (DEPTH.into(), Samples::Half(halves(&depth))),
        false => (DEPTH.into(), Samples::Float(depth)),
    });
    out.push((ID.into(), Samples::Uint(ids)));
    for (name, plane) in mattes {
        out.push((matte_channel(name), Samples::Half(halves(plane))));
    }
    out
}

fn attribute(out: &mut Vec<u8>, name: &str, kind: &str, value: &[u8]) {
    for text in [name, kind] {
        out.extend(text.as_bytes());
        out.push(0);
    }
    out.extend((value.len() as i32).to_le_bytes());
    out.extend(value);
}

fn zip_block(raw: &[u8]) -> Vec<u8> {
    let half = raw.len().div_ceil(2);
    let mut split = vec![0u8; raw.len()];
    for (i, b) in raw.iter().enumerate() {
        split[if i % 2 == 0 { i / 2 } else { half + i / 2 }] = *b;
    }
    let mut previous = split.first().copied().unwrap_or(0);
    for b in split.iter_mut().skip(1) {
        let here = *b;
        *b = here.wrapping_sub(previous).wrapping_add(128);
        previous = here;
    }
    let packed = miniz_oxide::deflate::compress_to_vec_zlib(&split, 6);
    match packed.len() < raw.len() {
        true => packed,
        false => raw.to_vec(),
    }
}

fn openexr([w, h]: [u32; 2], mut channels: Vec<(String, Samples)>, manifest: &str) -> Vec<u8> {
    channels.sort_by(|a, b| a.0.cmp(&b.0));
    let mut list = Vec::new();
    for (name, samples) in &channels {
        list.extend(name.as_bytes());
        list.push(0);
        list.extend(samples.pixel_type().to_le_bytes());
        list.extend([0u8; 4]);
        list.extend(1i32.to_le_bytes());
        list.extend(1i32.to_le_bytes());
    }
    list.push(0);
    let window: Vec<u8> = [0, 0, w as i32 - 1, h as i32 - 1]
        .iter()
        .flat_map(|v| v.to_le_bytes())
        .collect();
    let long_names = channels.iter().any(|(name, _)| name.len() > 31);
    let mut out = vec![
        0x76,
        0x2f,
        0x31,
        0x01,
        2,
        if long_names { 4 } else { 0 },
        0,
        0,
    ];
    attribute(&mut out, "channels", "chlist", &list);
    attribute(&mut out, "compression", "compression", &[ZIP_COMPRESSION]);
    attribute(&mut out, "dataWindow", "box2i", &window);
    attribute(&mut out, "displayWindow", "box2i", &window);
    attribute(&mut out, "lineOrder", "lineOrder", &[0]);
    attribute(&mut out, MANIFEST, "string", manifest.as_bytes());
    attribute(&mut out, "pixelAspectRatio", "float", &1f32.to_le_bytes());
    attribute(&mut out, "screenWindowCenter", "v2f", &[0; 8]);
    attribute(&mut out, "screenWindowWidth", "float", &1f32.to_le_bytes());
    out.push(0);
    let (w, h) = (w as usize, h as usize);
    let blocks = h.div_ceil(ZIP_LINES);
    let table = out.len();
    out.resize(table + 8 * blocks, 0);
    for b in 0..blocks {
        let offset = (out.len() as u64).to_le_bytes();
        out[table + 8 * b..table + 8 * b + 8].copy_from_slice(&offset);
        let mut raw = Vec::new();
        for y in b * ZIP_LINES..((b + 1) * ZIP_LINES).min(h) {
            for (_, samples) in &channels {
                samples.put(y * w..(y + 1) * w, &mut raw);
            }
        }
        let data = zip_block(&raw);
        out.extend(((b * ZIP_LINES) as i32).to_le_bytes());
        out.extend((data.len() as i32).to_le_bytes());
        out.extend(data);
    }
    out
}

enum Held<'a> {
    Half(Vec<f32>, f32),
    Float(&'a [f32]),
    Uint(&'a [u32]),
}

fn type_name(s: &FlatSamples) -> (&'static str, usize) {
    match s {
        FlatSamples::F16(v) => ("16-bit half floats", v.len()),
        FlatSamples::F32(v) => ("32-bit floats", v.len()),
        FlatSamples::U32(v) => ("32-bit unsigned integers", v.len()),
    }
}

fn first_differing(
    read: &FlatSamples,
    held: &Held<'_>,
) -> Result<Option<(usize, String, String)>, String> {
    let at = |i: usize, r: String, h: String| Some((i, r, h));
    Ok(match (read, held) {
        (FlatSamples::F16(r), Held::Half(h, within)) if r.len() == h.len() => (0..h.len())
            .find(|&i| {
                let near = (r[i].to_f32() - h[i]).abs() <= h[i].abs() * within;
                r[i].to_bits() != f32_to_f16(h[i]) && !near
            })
            .and_then(|i| at(i, r[i].to_f32().to_string(), h[i].to_string())),
        (FlatSamples::F32(r), Held::Float(h)) if r.len() == h.len() => (0..h.len())
            .find(|&i| r[i].to_bits() != h[i].to_bits())
            .and_then(|i| at(i, r[i].to_string(), h[i].to_string())),
        (FlatSamples::U32(r), Held::Uint(h)) if r.len() == h.len() => (0..h.len())
            .find(|&i| r[i] != h[i])
            .and_then(|i| at(i, r[i].to_string(), h[i].to_string())),
        (read, held) => {
            let (kind, n) = match held {
                Held::Half(h, _) => ("16-bit half floats", h.len()),
                Held::Float(h) => ("32-bit floats", h.len()),
                Held::Uint(h) => ("32-bit unsigned integers", h.len()),
            };
            let (read_kind, read_n) = type_name(read);
            return Err(format!(
                "it is written as {read_n} {read_kind}, not as {n} {kind}"
            ));
        }
    })
}

type Part = exr::image::Layer<exr::image::AnyChannels<FlatSamples>>;

struct Truth<'a> {
    frame: &'a Layers,
    mattes: &'a [(String, Vec<f32>)],
    asked: &'a [Matte],
}

fn manifest_of(layer: &Part) -> Option<Value> {
    match layer.attributes.other.get(&Text::from(MANIFEST))? {
        AttributeValue::Text(text) => serde_json::from_str(&text.to_string()).ok(),
        _ => None,
    }
}

fn manifest_holds(layer: &Part, asked: &[Matte], w: usize) -> Result<(), (String, String)> {
    let Some(manifest) = manifest_of(layer) else {
        return Err((
            MANIFEST.into(),
            "the header carries no manifest the reader can parse".into(),
        ));
    };
    let ids = layer.channel_data.list.iter().find(|c| c.name.eq(ID));
    if let Some(FlatSamples::U32(values)) = ids.map(|c| &c.sample_data) {
        let lacked = (values.iter().enumerate())
            .find(|(_, v)| **v != 0 && manifest["ids"][v.to_string()].as_str().is_none());
        if let Some((i, v)) = lacked {
            let (x, y) = (i % w.max(1), i / w.max(1));
            let why = format!(
                "the ID layer holds the value {v} at pixel ({x}, {y}), which the manifest lacks"
            );
            return Err(("id".into(), why));
        }
    }
    let listed = matte_list(asked);
    if manifest["mattes"] != listed {
        let why = format!(
            "the manifest lists the mattes {}, where the file's matte layers are {listed}",
            manifest["mattes"]
        );
        return Err((MANIFEST.into(), why));
    }
    Ok(())
}

fn held(path: &Path, truth: &Truth<'_>) -> Result<(), (String, String)> {
    let frame = truth.frame;
    let image = read_all_flat_layers_from_file(path).map_err(|e| {
        (
            "file".to_string(),
            format!("the reader can't read the written file: {e}"),
        )
    })?;
    let [w, h] = frame.size.map(|v| v as usize);
    let [layer] = image.layer_data.as_slice() else {
        let parts = image.layer_data.len();
        return Err((
            "file".into(),
            format!("the file holds {parts} parts, not one"),
        ));
    };
    let whole = IntegerBounds::new(Vec2(0, 0), Vec2(w, h));
    let data = IntegerBounds::new(layer.attributes.layer_position, layer.size);
    if data != whole || image.attributes.display_window != whole {
        return Err((
            "file".into(),
            format!(
                "its data window {data:?} and display window {:?} aren't the frame's {w} × {h}",
                image.attributes.display_window
            ),
        ));
    }
    let n = w * h;
    let color = floats(&frame.color);
    let normal = floats(&frame.normal);
    let depth = plane(&floats(&frame.depth), 1, 0, n);
    let mut ids = uints(&frame.ids);
    ids.resize(n, 0);
    let mut wanted: Vec<(String, String, Held<'_>)> = Vec::new();
    for (k, name) in COLOR.into_iter().enumerate() {
        wanted.push((
            "color".into(),
            name.into(),
            Held::Half(plane(&color, 4, k, n), COLOR_WITHIN),
        ));
    }
    wanted.push(("depth".into(), DEPTH.into(), Held::Float(&depth)));
    for (k, name) in NORMAL.into_iter().enumerate() {
        wanted.push((
            "normal".into(),
            name.into(),
            Held::Half(plane(&normal, 3, k, n), 0.0),
        ));
    }
    wanted.push(("id".into(), ID.into(), Held::Uint(&ids)));
    for (name, values) in truth.mattes {
        wanted.push((
            format!("{MATTE}.{name}"),
            matte_channel(name),
            Held::Half(values.clone(), 0.0),
        ));
    }
    for (layer_name, name, want) in &wanted {
        let read = layer
            .channel_data
            .list
            .iter()
            .find(|c| c.name.eq(name.as_str()))
            .map(|c| &c.sample_data)
            .ok_or_else(|| {
                (
                    layer_name.clone(),
                    format!("the file has no channel {name}"),
                )
            })?;
        let differs = first_differing(read, want)
            .map_err(|why| (layer_name.clone(), format!("{name}: {why}")))?;
        if let Some((i, r, h)) = differs {
            return Err((
                layer_name.clone(),
                format!(
                    "{name} at pixel ({}, {}) reads {r} where the frame's readback holds {h}",
                    i % w.max(1),
                    i / w.max(1)
                ),
            ));
        }
    }
    manifest_holds(layer, truth.asked, w)
}

fn failed(k: i64, layer: &str, what: String) -> Value {
    json!({"outcome": "failed", "code": "export.fidelity", "issues": [{"check": "export.fidelity",
        "code": "export.fidelity", "severity": "error", "frame": k, "layer": layer,
        "what": format!("frame {k}, layer {layer}: {what}")}]})
}

fn layers_written(mattes: &[Matte]) -> Value {
    let mut layers = vec![
        json!({"layer": "color", "channels": COLOR, "type": "half"}),
        json!({"layer": "depth", "channels": [DEPTH], "type": "float"}),
        json!({"layer": "normal", "channels": NORMAL, "type": "half"}),
        json!({"layer": "id", "channels": [ID], "type": "uint"}),
    ];
    for m in mattes {
        layers.push(json!({"layer": format!("{MATTE}.{}", m.name), "channels": [matte_channel(&m.name)], "type": "half"}));
    }
    json!(layers)
}

fn matte_list(asked: &[Matte]) -> Value {
    json!(asked.iter().map(Matte::as_written).collect::<Vec<_>>())
}

fn manifest(
    doc: &Value,
    ids: &[u32],
    picks: &BTreeMap<u32, String>,
    asked: &[Matte],
    wrong: Wrong,
) -> Value {
    let present: BTreeSet<u32> = ids.iter().copied().filter(|v| *v != 0).collect();
    let item_of = |v: &u32| picks.get(v).and_then(|s| s.split('#').next());
    let mut named: Map<String, Value> = match wrong.manifest_by_document_order {
        true => {
            let drawn: BTreeSet<&str> = present.iter().filter_map(item_of).collect();
            let listed = doc["items"]
                .as_object()
                .into_iter()
                .flatten()
                .map(|(id, _)| id);
            (listed.filter(|id| drawn.contains(id.as_str())).enumerate())
                .map(|(k, id)| ((k + 1).to_string(), json!(id)))
                .collect()
        }
        false => (present.iter())
            .filter_map(|v| Some((v.to_string(), json!(item_of(v)?))))
            .collect(),
    };
    if let Some(last) = named
        .keys()
        .next_back()
        .cloned()
        .filter(|_| wrong.manifest_lacks_value)
    {
        named.remove(&last);
    }
    json!({"ids": named, "mattes": matte_list(asked)})
}

impl Hub<'_> {
    pub(super) fn export_exr(
        &mut self,
        job: &Job,
        doc: &Value,
        frame: i64,
        frames: Range<i64>,
        (out, temp): (&Path, &Path),
    ) -> Result<Value, Value> {
        if !deep_canvas_scene3d::scene::has_3d(doc) {
            return Err(
                json!({"code": "not_3d", "why": "an exr export writes a 3D scene's targets, and this document has none"}),
            );
        }
        let asked = mattes::read(doc, job.mattes.as_ref())?;
        let size = job.size.unwrap_or_else(|| {
            crate::snapshot::px([0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(1.0)))
        });
        let wrong = Wrong {
            tone_mapped: self.guard_planted(Guard::ExrWritesToneMapped),
            depth_half: self.guard_planted(Guard::ExrDepthHalf),
            mattes: mattes::Wrong {
                from_ids: self.guard_planted(Guard::MatteFromIdLayer),
                ignores_front: self.guard_planted(Guard::MatteIgnoresFront),
                at_shutter_centre: self.guard_planted(Guard::MatteAtShutterCentre),
                srgb: self.guard_planted(Guard::MatteSrgbCurve),
            },
            manifest_by_document_order: self.guard_planted(Guard::ManifestByDocumentOrder),
            manifest_lacks_value: self.guard_planted(Guard::ManifestLacksValue),
        };
        let unwritable =
            |e: std::io::Error| json!({"code": "export_unwritable", "why": e.to_string()});
        let still = frames.end - frames.start == 1;
        let _ = std::fs::remove_file(temp);
        let _ = std::fs::remove_dir_all(temp);
        if !still {
            std::fs::create_dir_all(temp).map_err(unwritable)?;
        }
        let mut files = Map::new();
        let mut kept = Vec::new();
        let mut drawn = [0u32; 2];
        self.media.handed = Some(Vec::new());
        for k in frames.clone() {
            let mut layers = self
                .layers3d(doc, k * frame, size)
                .map_err(|u| json!({"code": u.code, "path": u.path, "frame": k}))?;
            layers.color = exposed(&layers.color, layers.exposure);
            let (name, path) = match still {
                true => (super::name_of(out), temp.to_path_buf()),
                false => (format!("{k:06}.exr"), temp.join(format!("{k:06}.exr"))),
            };
            let picks = self.gpu3().map(|g| g.picks()).unwrap_or_default();
            let mut ids = uints(&layers.ids);
            ids.resize((layers.size[0] * layers.size[1]) as usize, 0);
            let planes = match asked.is_empty() {
                true => Vec::new(),
                false => self
                    .raising_on_export(|hub| {
                        hub.matte_planes(
                            doc,
                            (k * frame, frame),
                            size,
                            &asked,
                            (&ids, wrong.mattes),
                        )
                    })
                    .map_err(|u| json!({"code": u.code, "path": u.path, "frame": k}))?,
            };
            self.unfailed(k)?;
            let mattes: Vec<(String, Vec<f32>)> =
                asked.iter().map(|m| m.name.clone()).zip(planes).collect();
            let header = manifest(doc, &ids, &picks, &asked, wrong);
            let bytes = openexr(
                layers.size,
                channels(&layers, wrong, &mattes),
                &header.to_string(),
            );
            std::fs::write(&path, &bytes).map_err(unwritable)?;
            let row = json!({"frame": k, "blake3": hex(blake3::hash(&bytes).as_bytes())});
            self.media.handed.get_or_insert_with(Vec::new).push(row);
            let truth = Truth {
                frame: &layers,
                mattes: &mattes,
                asked: &asked,
            };
            held(&path, &truth).map_err(|(layer, what)| failed(k, &layer, what))?;
            files.insert(name, json!(hex(Sha256::digest(&bytes))));
            if job.readback {
                let put = |b: &[u8]| {
                    crate::evidence::put(&self.scenario.evidence, b)
                        .map_err(|_| json!({"code": "evidence_unwritable"}))
                };
                kept.push(json!({"frame": k, "layers": {"color": put(&layers.color)?,
                    "depth": put(&layers.depth)?, "normal": put(&layers.normal)?, "id": put(&layers.ids)?}}));
            }
            drawn = layers.size;
        }
        if out.is_dir() {
            std::fs::remove_dir_all(out).map_err(unwritable)?;
        }
        std::fs::rename(temp, out).map_err(unwritable)?;
        let mut receipt = json!({"target": "exr", "format": "openexr", "compression": "zip", "size": drawn,
            "frames": frames.end - frames.start, "first": frames.start, "files": files,
            "layers": layers_written(&asked),
            "fidelity": {"check": "export.fidelity", "reader": EXR_READER, "frames": frames.end - frames.start,
                "color_within": COLOR_WITHIN}});
        if let Some(layers) = kept.first().map(|f| f["layers"].clone()) {
            receipt["readback"] = json!({"layers": layers, "frames": kept});
        }
        Ok(receipt)
    }
}
