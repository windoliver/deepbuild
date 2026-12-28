use std::collections::BTreeMap;

use meshopt::encoding::{self as codec, EncodeExpMode};
use serde_json::{json, Value};

use super::write::{glb, Gltf, Role, ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER};

pub(super) const TOOL: &str = "meshoptimizer@1.3";
pub(super) const EXT: &str = "EXT_meshopt_compression";

fn rows_of<const N: usize>(bytes: &[u8]) -> Vec<[u8; N]> {
    bytes.as_chunks::<N>().0.to_vec()
}

fn encode_rows(bytes: &[u8], stride: usize) -> Result<Vec<u8>, String> {
    let e = |r: meshopt::Result<Vec<u8>>| r.map_err(|e| format!("{e:?}"));
    match stride {
        4 => e(codec::encode_vertex_buffer_level(
            &rows_of::<4>(bytes),
            2,
            Some(0),
        )),
        8 => e(codec::encode_vertex_buffer_level(
            &rows_of::<8>(bytes),
            2,
            Some(0),
        )),
        12 => e(codec::encode_vertex_buffer_level(
            &rows_of::<12>(bytes),
            2,
            Some(0),
        )),
        16 => e(codec::encode_vertex_buffer_level(
            &rows_of::<16>(bytes),
            2,
            Some(0),
        )),
        s => Err(format!("a vertex stride of {s} bytes")),
    }
}

fn decode_rows(data: &[u8], count: usize, stride: usize) -> Result<Vec<u8>, String> {
    let e = |e: meshopt::Error| format!("{e:?}");
    Ok(match stride {
        4 => codec::decode_vertex_buffer::<[u8; 4]>(data, count)
            .map_err(e)?
            .concat(),
        8 => codec::decode_vertex_buffer::<[u8; 8]>(data, count)
            .map_err(e)?
            .concat(),
        12 => codec::decode_vertex_buffer::<[u8; 12]>(data, count)
            .map_err(e)?
            .concat(),
        16 => codec::decode_vertex_buffer::<[u8; 16]>(data, count)
            .map_err(e)?
            .concat(),
        s => return Err(format!("a vertex stride of {s} bytes")),
    })
}

fn floats(bytes: &[u8]) -> Vec<[f32; 3]> {
    bytes
        .as_chunks::<12>()
        .0
        .iter()
        .map(|c| {
            let f = |k: usize| f32::from_le_bytes([c[k], c[k + 1], c[k + 2], c[k + 3]]);
            [f(0), f(4), f(8)]
        })
        .collect()
}

fn mantissa(word: u32) -> i32 {
    ((word << 8) as i32) >> 8
}

fn exponent(word: u32) -> i32 {
    (word as i32) >> 24
}

fn decoded_exp(words: &[[u32; 3]]) -> Vec<[f32; 3]> {
    let mut copy = words.to_vec();
    codec::decode_filter_exp(&mut copy);
    copy.iter().map(|r| r.map(f32::from_bits)).collect()
}

fn positions(source: &[[f32; 3]], one_step_off: bool) -> (Vec<[u32; 3]>, f32) {
    let mut words = codec::encode_filter_exp(source, 16, EncodeExpMode::SharedVector);
    let step = words
        .iter()
        .map(|w| 2f32.powi(exponent(w[0])))
        .fold(0.0, f32::max);
    if one_step_off {
        let decoded = decoded_exp(&words);
        for ((w, d), s) in words.iter_mut().zip(&decoded).zip(source) {
            for c in 0..3 {
                let m = mantissa(w[c]) + if d[c] >= s[c] { 1 } else { -1 };
                w[c] = ((exponent(w[c]) as u32) << 24) | ((m as u32) & 0x00ff_ffff);
            }
        }
    }
    (words, step)
}

pub(super) fn compress(
    g: &Gltf,
    one_step_off: bool,
) -> Result<(Vec<u8>, BTreeMap<usize, f32>), String> {
    let mut json = g.json.clone();
    let mut bin = Vec::new();
    let mut fallback = 0usize;
    let mut views = Vec::new();
    let mut steps: BTreeMap<usize, f32> = BTreeMap::new();
    let align = |v: &mut Vec<u8>| {
        while !v.len().is_multiple_of(4) {
            v.push(0);
        }
    };
    for v in &g.views {
        align(&mut bin);
        let (data, mode, filter, target) = match v.role {
            Role::Other => {
                views.push(
                    json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": v.bytes.len()}),
                );
                bin.extend_from_slice(&v.bytes);
                continue;
            }
            Role::Vertex { position: true } if v.stride == 12 => {
                let (words, step) = positions(&floats(&v.bytes), one_step_off);
                if let Some(m) = v.mesh {
                    let at = steps.entry(m).or_insert(0.0);
                    *at = at.max(step);
                }
                let decoded = decoded_exp(&words);
                if let Some(a) = json
                    .get_mut("accessors")
                    .and_then(|a| a.get_mut(v.accessor))
                {
                    let fold = |pick: fn(f32, f32) -> f32| {
                        (0..3)
                            .map(|k| decoded.iter().map(|p| p[k]).reduce(pick).unwrap_or(0.0))
                            .collect::<Vec<_>>()
                    };
                    a["min"] = json!(fold(f32::min));
                    a["max"] = json!(fold(f32::max));
                }
                let raw: Vec<u8> = words
                    .iter()
                    .flatten()
                    .flat_map(|w| w.to_le_bytes())
                    .collect();
                (
                    encode_rows(&raw, 12)?,
                    "ATTRIBUTES",
                    Some("EXPONENTIAL"),
                    ARRAY_BUFFER,
                )
            }
            Role::Vertex { .. } => (
                encode_rows(&v.bytes, v.stride)?,
                "ATTRIBUTES",
                None,
                ARRAY_BUFFER,
            ),
            Role::Index => {
                let indices: Vec<u32> = v
                    .bytes
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .map(|c| u32::from_le_bytes(*c))
                    .collect();
                let most = indices.iter().max().map_or(0, |m| *m as usize + 1);
                let (data, mode) = match indices.len() % 3 {
                    0 => (codec::encode_index_buffer(&indices, most), "TRIANGLES"),
                    _ => (codec::encode_index_sequence(&indices, most), "INDICES"),
                };
                (
                    data.map_err(|e| format!("{e:?}"))?,
                    mode,
                    None,
                    ELEMENT_ARRAY_BUFFER,
                )
            }
        };
        let mut ext = json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": data.len(), "byteStride": v.stride, "count": v.count, "mode": mode});
        if let Some(f) = filter {
            ext["filter"] = json!(f);
        }
        bin.extend_from_slice(&data);
        while !fallback.is_multiple_of(4) {
            fallback += 1;
        }
        let mut view = json!({"buffer": 1, "byteOffset": fallback, "byteLength": v.bytes.len(), "target": target, "extensions": {EXT: ext}});
        if target == ARRAY_BUFFER {
            view["byteStride"] = json!(v.stride);
        }
        fallback += v.bytes.len();
        views.push(view);
    }
    align(&mut bin);
    json.insert("bufferViews".into(), Value::Array(views));
    json.insert(
        "buffers".into(),
        json!([{"byteLength": bin.len()}, {"byteLength": fallback, "extensions": {EXT: {"fallback": true}}}]),
    );
    for key in ["extensionsUsed", "extensionsRequired"] {
        let list = json.entry(key).or_insert_with(|| json!([]));
        if let Some(a) = list.as_array_mut() {
            a.push(json!(EXT));
        }
    }
    Ok((glb(&Value::Object(json), &bin)?, steps))
}

fn chunks(bytes: &[u8]) -> Result<(Value, Vec<u8>), String> {
    let word = |at: usize| -> Result<usize, String> {
        bytes
            .get(at..at + 4)
            .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize)
            .ok_or_else(|| "a cut GLB".to_string())
    };
    let json_len = word(12)?;
    let json: Value = serde_json::from_slice(bytes.get(20..20 + json_len).ok_or("a cut GLB")?)
        .map_err(|e| e.to_string())?;
    let at = 20 + json_len;
    let bin = match bytes.len() > at + 8 {
        true => {
            let len = word(at)?;
            bytes.get(at + 8..at + 8 + len).ok_or("a cut GLB")?.to_vec()
        }
        false => Vec::new(),
    };
    Ok((json, bin))
}

pub(super) fn decompress(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let (mut json, bin) = chunks(bytes)?;
    let views = json
        .get("bufferViews")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut out = Vec::new();
    let mut rewritten = Vec::new();
    for v in views {
        while out.len() % 4 != 0 {
            out.push(0);
        }
        let num = |o: &Value, k: &str| o.get(k).and_then(Value::as_u64).unwrap_or(0) as usize;
        let data = match v.pointer(&format!("/extensions/{EXT}")) {
            Some(e) => {
                let (off, len) = (num(e, "byteOffset"), num(e, "byteLength"));
                let (count, stride) = (num(e, "count"), num(e, "byteStride"));
                let src = bin
                    .get(off..off + len)
                    .ok_or("a compressed view past its buffer")?;
                let mode = e.get("mode").and_then(Value::as_str).unwrap_or("");
                match mode {
                    "ATTRIBUTES" => {
                        let mut raw = decode_rows(src, count, stride)?;
                        if e.get("filter").and_then(Value::as_str) == Some("EXPONENTIAL")
                            && stride == 12
                        {
                            let words: Vec<[u32; 3]> = raw
                                .as_chunks::<12>()
                                .0
                                .iter()
                                .map(|c| {
                                    let w = |k: usize| {
                                        u32::from_le_bytes([c[k], c[k + 1], c[k + 2], c[k + 3]])
                                    };
                                    [w(0), w(4), w(8)]
                                })
                                .collect();
                            raw = decoded_exp(&words)
                                .iter()
                                .flatten()
                                .flat_map(|f| f.to_le_bytes())
                                .collect();
                        }
                        raw
                    }
                    "TRIANGLES" | "INDICES" => {
                        let d = match (mode, stride) {
                            ("TRIANGLES", 4) => codec::decode_index_buffer::<u32>(src, count),
                            (_, 4) => codec::decode_index_sequence::<u32>(src, count),
                            _ => return Err(format!("a {stride}-byte index stride")),
                        };
                        d.map_err(|e| format!("{e:?}"))?
                            .iter()
                            .flat_map(|i| i.to_le_bytes())
                            .collect()
                    }
                    other => return Err(format!("meshopt mode {other}")),
                }
            }
            None => {
                let (off, len) = (num(&v, "byteOffset"), num(&v, "byteLength"));
                bin.get(off..off + len)
                    .ok_or("a view past its buffer")?
                    .to_vec()
            }
        };
        let mut view = json!({"buffer": 0, "byteOffset": out.len(), "byteLength": data.len()});
        for k in ["byteStride", "target"] {
            if let Some(x) = v.get(k) {
                view[k] = x.clone();
            }
        }
        out.extend_from_slice(&data);
        rewritten.push(view);
    }
    json["bufferViews"] = Value::Array(rewritten);
    json["buffers"] = json!([{"byteLength": out.len()}]);
    for key in ["extensionsUsed", "extensionsRequired"] {
        if let Some(a) = json.get_mut(key).and_then(Value::as_array_mut) {
            a.retain(|e| e != EXT);
        }
    }
    glb(&json, &out)
}
