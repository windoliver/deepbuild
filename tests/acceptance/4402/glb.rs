#![allow(dead_code)]

use serde_json::{json, Value};

pub const HEAVY: [u32; 2] = [250, 200];
pub const LIGHT: [u32; 2] = [2, 3];
pub const MESHES: usize = 8;

pub struct Grid {
    pub glb: Vec<u8>,
    pub chunk: usize,
    pub positions: Vec<[f32; 3]>,
    pub indices: Vec<u32>,
}

pub struct Quad {
    pub glb: Vec<u8>,
    pub uv0: Vec<[f64; 2]>,
    pub tangents: Vec<[f64; 4]>,
}

pub fn le_f32(values: &[f32]) -> Vec<u8> {
    values.iter().flat_map(|x| x.to_le_bytes()).collect()
}

pub fn le_u32(values: &[u32]) -> Vec<u8> {
    values.iter().flat_map(|x| x.to_le_bytes()).collect()
}

pub fn le_u16(values: &[u16]) -> Vec<u8> {
    values.iter().flat_map(|x| x.to_le_bytes()).collect()
}

pub fn glb(doc: &Value, bin: &[u8]) -> Vec<u8> {
    let mut text = serde_json::to_vec(doc).expect("the JSON writes");
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let mut bin = bin.to_vec();
    while !bin.len().is_multiple_of(4) {
        bin.push(0);
    }
    let total = 12 + 8 + text.len() + 8 + bin.len();
    let mut out = Vec::with_capacity(total);
    out.extend_from_slice(b"glTF");
    out.extend_from_slice(&2u32.to_le_bytes());
    out.extend_from_slice(&(total as u32).to_le_bytes());
    out.extend_from_slice(&(text.len() as u32).to_le_bytes());
    out.extend_from_slice(b"JSON");
    out.extend_from_slice(&text);
    out.extend_from_slice(&(bin.len() as u32).to_le_bytes());
    out.extend_from_slice(b"BIN\0");
    out.extend_from_slice(&bin);
    out
}

fn views_over(parts: &[Vec<u8>]) -> (Vec<u8>, Vec<Value>) {
    let mut bin = Vec::new();
    let mut views = Vec::new();
    for part in parts {
        views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": part.len()}));
        bin.extend_from_slice(part);
        while !bin.len().is_multiple_of(4) {
            bin.push(0);
        }
    }
    (bin, views)
}

pub fn grid(k: usize, [cols, rows]: [u32; 2]) -> Grid {
    let (nx, ny) = (cols + 1, rows + 1);
    let n = (nx * ny) as usize;
    let mut positions = Vec::with_capacity(n);
    let (mut normals, mut uv) = (Vec::with_capacity(n * 3), Vec::with_capacity(n * 2));
    let (mut lo, mut hi) = ([f32::MAX; 3], [f32::MIN; 3]);
    for j in 0..ny {
        for i in 0..nx {
            let (u, v) = (i as f32 / cols as f32, j as f32 / rows as f32);
            let p = [
                u - 0.5,
                0.02 * ((u * 7.0 + k as f32).sin() * (v * 5.0 + 0.3 * k as f32).cos()),
                v - 0.5,
            ];
            for c in 0..3 {
                lo[c] = lo[c].min(p[c]);
                hi[c] = hi[c].max(p[c]);
            }
            positions.push(p);
            normals.extend_from_slice(&[0.0f32, 1.0, 0.0]);
            uv.extend_from_slice(&[u, v]);
        }
    }
    let mut indices = Vec::with_capacity((cols * rows * 6) as usize);
    for j in 0..rows {
        for i in 0..cols {
            let a = j * nx + i;
            let (b, c) = (a + 1, a + nx);
            indices.extend_from_slice(&[a, c, b, b, c, c + 1]);
        }
    }
    let flat: Vec<f32> = positions.iter().flatten().copied().collect();
    let (bin, views) = views_over(&[le_f32(&flat), le_f32(&normals), le_f32(&uv), le_u32(&indices)]);
    let doc = json!({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": bin.len()}],
        "bufferViews": views,
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": n, "type": "VEC3", "min": lo, "max": hi},
            {"bufferView": 1, "componentType": 5126, "count": n, "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": n, "type": "VEC2"},
            {"bufferView": 3, "componentType": 5125, "count": indices.len(), "type": "SCALAR"},
        ],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, "indices": 3}]}],
        "nodes": [{"mesh": 0}],
        "scenes": [{"nodes": [0]}],
        "scene": 0,
    });
    Grid {
        glb: glb(&doc, &bin),
        chunk: bin.len(),
        positions,
        indices,
    }
}

pub fn quad_with_normalized_uv_and_signed_tangents() -> Quad {
    let positions = [0.0f32, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0, 1.0, 0.0];
    let normals = [0.0f32, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0];
    let uv: [u16; 8] = [0, 65535, 65535, 65535, 65535, 0, 32768, 13107];
    let tangents = [1.0f32, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0, -1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, -1.0];
    let indices: [u16; 6] = [0, 1, 2, 0, 2, 3];
    let (bin, views) = views_over(&[
        le_f32(&positions),
        le_f32(&normals),
        le_u16(&uv),
        le_f32(&tangents),
        le_u16(&indices),
    ]);
    let doc = json!({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": bin.len()}],
        "bufferViews": views,
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": 4, "type": "VEC3", "min": [0, 0, 0], "max": [1, 1, 0]},
            {"bufferView": 1, "componentType": 5126, "count": 4, "type": "VEC3"},
            {"bufferView": 2, "componentType": 5123, "normalized": true, "count": 4, "type": "VEC2"},
            {"bufferView": 3, "componentType": 5126, "count": 4, "type": "VEC4"},
            {"bufferView": 4, "componentType": 5123, "count": 6, "type": "SCALAR"},
        ],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2, "TANGENT": 3}, "indices": 4}]}],
        "nodes": [{"mesh": 0}],
        "scenes": [{"nodes": [0]}],
        "scene": 0,
    });
    Quad {
        glb: glb(&doc, &bin),
        uv0: uv
            .chunks(2)
            .map(|r| [f64::from(r[0]) / 65535.0, f64::from(r[1]) / 65535.0])
            .collect(),
        tangents: tangents
            .chunks(4)
            .map(|r| [r[0], r[1], r[2], r[3]].map(f64::from))
            .collect(),
    }
}
