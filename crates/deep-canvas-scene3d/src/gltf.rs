//! `mesh.asset@1`'s reader (canvas primitives: Builder: `mesh.asset {sha256 (glTF), node}`;
//! issue #420): a glTF 2.0 file, binary (GLB) or JSON with its buffers inline as data URIs,
//! read to one node's mesh in the node's own space: every triangle primitive's positions,
//! normals (made from its faces where it has none) and indices. Only what a mesh needs is read.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Value};

use crate::geom::{add, cross, degenerate, sub, unit, Mesh, V2, V3};

pub mod decoded;
mod operator;
mod picture;
mod probe;
mod topology;
mod walk;

pub use operator::lobe_operator;
pub use probe::{held, import_ids, plant, probe, Held, Refusal, IMPORTER, PLANTED};
use walk::import_from;

/// The largest asset read, bytes.
pub const MAX_BYTES: usize = 64 << 20;

/// Why an asset can't be read, as the path of the field at fault under the item.
pub type Fault = String;

fn bad(what: &str) -> Fault {
    format!("params/sha256: {what}")
}

fn u32_at(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?))
}

/// A `gen@1` provider's mesh output as the asset store holds it (#192): little-endian `u32
/// vertex_count, u32 index_count, f32 positions[3n], f32 normals[3n], f32 uv0[2n], u32 indices`,
/// exactly that long, read as a glTF of one node whose one primitive's accessors view those bytes.
fn provided(bytes: &[u8]) -> Option<Value> {
    let n = u32_at(bytes, 0)? as usize;
    let ni = u32_at(bytes, 4)? as usize;
    if bytes.len() != 8 + 32 * n + 4 * ni {
        return None;
    }
    let view = |at: usize, len: usize| json!({"buffer": 0, "byteOffset": at, "byteLength": len});
    let float = |view: usize, ty: &str| json!({"bufferView": view, "componentType": 5126, "count": n, "type": ty});
    let doc = json!({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": bytes.len()}],
        "bufferViews": [view(8, 12 * n), view(8 + 12 * n, 12 * n), view(8 + 24 * n, 8 * n), view(8 + 32 * n, 4 * ni)],
        "accessors": [float(0, "VEC3"), float(1, "VEC3"), float(2, "VEC2"),
                      {"bufferView": 3, "componentType": 5125, "count": ni, "type": "SCALAR"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, "indices": 3}]}],
        "nodes": [{"mesh": 0}],
        "scenes": [{"nodes": [0]}],
        "scene": 0,
    });
    Some(doc)
}

fn cad(bytes: &[u8]) -> Option<&'static str> {
    let head = String::from_utf8_lossy(&bytes[..bytes.len().min(256)]);
    let head = head.trim_start();
    if head.starts_with("ISO-10303-21") {
        Some("a STEP file")
    } else if head.starts_with("DBRep_DrawableShape") || head.contains("CASCADE Topology") {
        Some("an Open CASCADE .brep file")
    } else if (head.starts_with("#usda") || head.starts_with("PXR-USDC"))
        && bytes.windows(9).any(|w| w == b"BrepArray")
    {
        Some("a usd-brep file")
    } else {
        None
    }
}

/// The document's JSON and its binary chunk (empty for a JSON file), borrowed from `bytes`.
fn split(bytes: &[u8]) -> Result<(Value, &[u8]), Fault> {
    if bytes.len() > MAX_BYTES {
        return Err(bad("larger than 64 MB"));
    }
    if let Some(format) = cad(bytes) {
        return Err(bad(&format!(
            "{format}, a B-rep: a document never names one; tessellate it into a .glb with the tessellate job and name that"
        )));
    }
    if bytes.get(..4) != Some(b"glTF") {
        return match serde_json::from_slice(bytes) {
            Ok(json) => Ok((json, &[])),
            Err(_) => provided(bytes)
                .map(|doc| (doc, bytes))
                .ok_or_else(|| bad("neither GLB nor glTF JSON")),
        };
    }
    if u32_at(bytes, 4) != Some(2) {
        return Err(bad("not glTF 2.0"));
    }
    let mut at = 12;
    let (mut json, mut bin) = (None, &[][..]);
    while at + 8 <= bytes.len() {
        let len = u32_at(bytes, at).ok_or_else(|| bad("a cut chunk"))? as usize;
        let kind = u32_at(bytes, at + 4).ok_or_else(|| bad("a cut chunk"))?;
        let body = bytes
            .get(at + 8..at + 8 + len)
            .ok_or_else(|| bad("a cut chunk"))?;
        match kind {
            0x4E4F_534A => {
                json = Some(serde_json::from_slice(body).map_err(|_| bad("its JSON chunk"))?)
            }
            0x004E_4942 => bin = body,
            _ => {}
        }
        at += 8 + len;
    }
    Ok((json.ok_or_else(|| bad("no JSON chunk"))?, bin))
}

/// Buffer `i`'s bytes: the GLB's binary chunk, a base64 data URI, or an external file the host
/// resolved by hash (`ext`, by buffer index; #423).
fn buffer<'a>(
    doc: &Value,
    bin: &'a [u8],
    ext: &'a [Option<Vec<u8>>],
    i: usize,
) -> Result<Cow<'a, [u8]>, Fault> {
    let b = doc
        .pointer(&format!("/buffers/{i}"))
        .ok_or_else(|| bad("a missing buffer"))?;
    if let Some(Some(bytes)) = ext.get(i) {
        return Ok(Cow::Borrowed(bytes));
    }
    match b.get("uri").and_then(Value::as_str) {
        None => Ok(Cow::Borrowed(bin)),
        Some(uri) => {
            let data = uri
                .split_once(";base64,")
                .map(|(_, d)| d)
                .ok_or_else(|| bad("an external buffer"))?;
            deep_canvas::base64::decode(data)
                .map(Cow::Owned)
                .ok_or_else(|| bad("a buffer's base64"))
        }
    }
}

fn data_uri(uri: &str) -> Option<Vec<u8>> {
    deep_canvas::base64::decode(uri.split_once(";base64,")?.1)
}

fn inline(doc: &Value) -> Vec<Option<Vec<u8>>> {
    let buffers = doc.get("buffers").and_then(Value::as_array);
    buffers
        .map_or(&[][..], Vec::as_slice)
        .iter()
        .map(|b| b.get("uri").and_then(Value::as_str).and_then(data_uri))
        .collect()
}

#[derive(Default)]
pub(crate) struct Rows {
    values: Vec<f64>,
    width: usize,
}

impl Rows {
    pub(crate) fn len(&self) -> usize {
        self.values.len().checked_div(self.width).unwrap_or(0)
    }

    pub(crate) fn iter(&self) -> std::slice::ChunksExact<'_, f64> {
        self.values.chunks_exact(self.width.max(1))
    }

    pub(crate) fn get(&self, k: usize) -> Option<&[f64]> {
        (k < self.len()).then(|| &self[k])
    }
}

impl std::ops::Index<usize> for Rows {
    type Output = [f64];

    fn index(&self, k: usize) -> &[f64] {
        &self.values[k * self.width..(k + 1) * self.width]
    }
}

impl std::fmt::Debug for Rows {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_list().entries(self.iter()).finish()
    }
}

fn accessor_in(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    i: usize,
    width: usize,
) -> Result<Rows, Fault> {
    Ok(Rows {
        values: numbers_in(doc, bin, ext, i, width)?,
        width,
    })
}

fn fixed<const N: usize>(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    i: usize,
) -> Result<Vec<[f64; N]>, Fault> {
    rows_in(doc, bin, ext, i, |v| v)
}

fn matched<const N: usize>(
    (doc, bin, ext, prim): Source<'_>,
    k: &str,
    count: usize,
) -> Result<Option<Vec<[f64; N]>>, Fault> {
    let Some(i) = prim
        .pointer(&format!("/attributes/{k}"))
        .and_then(Value::as_u64)
    else {
        return Ok(None);
    };
    let rows = fixed::<N>(doc, bin, ext, i as usize)?;
    if rows.len() != count {
        return Err(bad(&format!("{k} that doesn't match its positions")));
    }
    Ok(Some(rows))
}

fn joined<T: Copy>(into: &mut Vec<T>, rows: Vec<T>) {
    match into.is_empty() {
        true => *into = rows,
        false => into.extend_from_slice(&rows),
    }
}

fn handedness(w: f64) -> f64 {
    match probe::planted("tangent_sign_flipped") {
        true => -w,
        false => w,
    }
}

const UNSIGNED: [u64; 3] = [5121, 5123, 5125];

fn index_rows(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    i: usize,
) -> Result<Vec<u32>, Fault> {
    let a = doc.pointer(&format!("/accessors/{i}"));
    let component = a
        .and_then(|a| a.get("componentType"))
        .and_then(Value::as_u64);
    let normalized = a.and_then(|a| a.get("normalized")).and_then(Value::as_bool) == Some(true);
    if let Some(c) = component.filter(|c| !UNSIGNED.contains(c) || normalized) {
        let what = if normalized {
            "normalized"
        } else {
            "not an unsigned integer"
        };
        return Err(bad(&format!(
            "indices of component type {c}, {what}, in accessor {i}"
        )));
    }
    Ok(rows_in::<u32, 1>(doc, bin, ext, i, |x| x as u32)?.into_flattened())
}

fn component_bytes(component: u64) -> Result<usize, Fault> {
    match component {
        5120 | 5121 => Ok(1),
        5122 | 5123 => Ok(2),
        5125 | 5126 => Ok(4),
        _ => Err(bad("a component type")),
    }
}

/// Accessor `i`'s numbers, row after row of `width`.
#[cfg(test)]
fn numbers(doc: &Value, bin: &[u8], i: usize, width: usize) -> Result<Vec<f64>, Fault> {
    numbers_in(doc, bin, &[], i, width)
}

fn numbers_in(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    i: usize,
    width: usize,
) -> Result<Vec<f64>, Fault> {
    match width {
        1 => flat::<1>(doc, bin, ext, i),
        2 => flat::<2>(doc, bin, ext, i),
        3 => flat::<3>(doc, bin, ext, i),
        4 => flat::<4>(doc, bin, ext, i),
        9 => flat::<9>(doc, bin, ext, i),
        16 => flat::<16>(doc, bin, ext, i),
        _ => Err(bad(&format!("rows of {width} numbers, in accessor {i}"))),
    }
}

fn flat<const N: usize>(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    i: usize,
) -> Result<Vec<f64>, Fault> {
    Ok(rows_in::<f64, N>(doc, bin, ext, i, |v| v)?.into_flattened())
}

fn rows_in<T: Copy + Default, const N: usize>(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    i: usize,
    number: impl Fn(f64) -> T + Copy,
) -> Result<Vec<[T; N]>, Fault> {
    let a = doc
        .pointer(&format!("/accessors/{i}"))
        .ok_or_else(|| bad("a missing accessor"))?;
    let count = a
        .get("count")
        .and_then(Value::as_u64)
        .ok_or_else(|| bad("an accessor's count"))? as usize;
    let component = a
        .get("componentType")
        .and_then(Value::as_u64)
        .ok_or_else(|| bad("a component type"))?;
    // A normalized integer reads as a fraction of its type's largest value (glTF 3.11).
    let normalized = a.get("normalized").and_then(Value::as_bool) == Some(true)
        && !probe::planted("quantized_unnormalized");
    let source = (doc, bin, ext, i);
    let mut out = if a.get("bufferView").is_some() {
        view_rows(source, a, count, component, normalized, number)?
    } else {
        let zeros = count.checked_mul(component_bytes(component)? * N);
        if zeros.is_none_or(|bytes| bytes > MAX_BYTES) {
            return Err(bad(&format!(
                "{count} rows with no buffer view, past the {MAX_BYTES} bytes an asset holds, in accessor {i}"
            )));
        }
        vec![[T::default(); N]; count]
    };
    let Some(sparse) = a.get("sparse") else {
        return Ok(out);
    };
    let replaced = sparse
        .get("count")
        .and_then(Value::as_u64)
        .ok_or_else(|| bad("an accessor's count"))? as usize;
    let index_type = sparse
        .pointer("/indices/componentType")
        .and_then(Value::as_u64)
        .ok_or_else(|| bad("a component type"))?;
    if !UNSIGNED.contains(&index_type) {
        return Err(bad(&format!(
            "sparse indices of component type {index_type}, not an unsigned integer, in accessor {i}"
        )));
    }
    let indices: Vec<[f64; 1]> = view_rows(
        source,
        &sparse["indices"],
        replaced,
        index_type,
        false,
        |v| v,
    )?;
    let values: Vec<[T; N]> = view_rows(
        source,
        &sparse["values"],
        replaced,
        component,
        normalized,
        number,
    )?;
    for ([index], value) in indices.into_iter().zip(values) {
        let row = index as usize;
        *out.get_mut(row).ok_or_else(|| {
            bad(&format!(
                "a sparse index of {row} past {count} rows, in accessor {i}"
            ))
        })? = value;
    }
    Ok(out)
}

fn view_rows<T: Copy + Default, const N: usize>(
    (doc, bin, ext, i): (&Value, &[u8], &[Option<Vec<u8>>], usize),
    at: &Value,
    count: usize,
    component: u64,
    normalized: bool,
    number: impl Fn(f64) -> T,
) -> Result<Vec<[T; N]>, Fault> {
    let size = component_bytes(component)?;
    let view_i = at
        .get("bufferView")
        .and_then(Value::as_u64)
        .ok_or_else(|| bad("a missing buffer view"))? as usize;
    let view = doc
        .pointer(&format!("/bufferViews/{view_i}"))
        .ok_or_else(|| bad("a missing buffer view"))?;
    let data = buffer(
        doc,
        bin,
        ext,
        view.get("buffer").and_then(Value::as_u64).unwrap_or(0) as usize,
    )?;
    accessor_rows(at, view, &data, count, component, size, normalized, number).map_err(|fault| {
        let stride = view.get("byteStride").unwrap_or(&Value::Null);
        let element = size * N;
        format!("{fault}, in accessor {i} (byteStride {stride}, element {element} bytes)")
    })
}

#[allow(clippy::too_many_arguments)]
fn accessor_rows<T: Copy + Default, const N: usize>(
    a: &Value,
    view: &Value,
    data: &[u8],
    count: usize,
    component: u64,
    size: usize,
    normalized: bool,
    number: impl Fn(f64) -> T,
) -> Result<Vec<[T; N]>, Fault> {
    let bytes = |v: &Value, k: &str| v.get(k).and_then(Value::as_u64).unwrap_or(0) as usize;
    let (view_at, rows_at) = (bytes(view, "byteOffset"), bytes(a, "byteOffset"));
    let stride = view
        .get("byteStride")
        .and_then(Value::as_u64)
        .map_or(size * N, |s| s as usize);
    // Rows of a stride under its element overlap, and the buffer's end never stops their count.
    if stride < size * N {
        return Err(bad("a byte stride under its element"));
    }
    let held = bytes(view, "byteLength");
    let rows_end = match count.checked_sub(1) {
        Some(last) => last
            .checked_mul(stride)
            .and_then(|b| b.checked_add(rows_at)?.checked_add(size * N)),
        None => Some(rows_at),
    };
    if rows_end.is_none_or(|end| end > held) {
        return Err(bad(&format!(
            "{count} rows past its buffer view of {held} bytes"
        )));
    }
    if view_at.checked_add(held).is_none_or(|end| end > data.len()) {
        return Err(bad("a buffer view past its buffer"));
    }
    let base = view_at + rows_at;
    if size == 4 && stride == size * N {
        let words = data
            .get(base..base + count * stride)
            .ok_or_else(|| bad("an accessor past its buffer"))?;
        let (each, _) = words.as_chunks::<4>();
        let (rows, _) = each.as_chunks::<N>();
        if component == 5125 {
            return Ok(rows
                .iter()
                .map(|row| row.map(|b| number(f64::from(u32::from_le_bytes(b)))))
                .collect());
        }
        let float = |b: [u8; 4]| f64::from(f32::from_le_bytes(b));
        if let Some(k) = each.iter().position(|b| !float(*b).is_finite()) {
            let v = float(each[k]);
            return Err(bad(&format!("a non-finite number {v} at row {}", k / N)));
        }
        return Ok(rows
            .iter()
            .map(|row| row.map(|b| number(float(b))))
            .collect());
    }
    // A row past the buffer fails, so the rows kept never outnumber what it holds.
    let mut out = Vec::with_capacity(count.min(data.len() / stride.max(1) + 1));
    for r in 0..count {
        let mut values = [T::default(); N];
        for (c, value) in values.iter_mut().enumerate() {
            let at = base + r * stride + c * size;
            let b = data
                .get(at..at + size)
                .ok_or_else(|| bad("an accessor past its buffer"))?;
            let v = match component {
                5120 => f64::from(b[0] as i8),
                5121 => f64::from(b[0]),
                5122 => f64::from(i16::from_le_bytes([b[0], b[1]])),
                5123 => f64::from(u16::from_le_bytes([b[0], b[1]])),
                5125 => f64::from(u32::from_le_bytes([b[0], b[1], b[2], b[3]])),
                _ => f64::from(f32::from_le_bytes([b[0], b[1], b[2], b[3]])),
            };
            if !v.is_finite() {
                return Err(bad(&format!("a non-finite number {v} at row {r}")));
            }
            *value = number(match (normalized, component) {
                (true, 5120) => (v / 127.0).max(-1.0),
                (true, 5121) => v / 255.0,
                (true, 5122) => (v / 32767.0).max(-1.0),
                (true, 5123) => v / 65535.0,
                _ => v,
            });
        }
        out.push(values);
    }
    Ok(out)
}

/// The node's index: `node` as a number, or the node of that name.
fn node_of(doc: &Value, node: &Value) -> Result<usize, Fault> {
    let nodes = doc
        .get("nodes")
        .and_then(Value::as_array)
        .ok_or_else(|| "params/node".to_string())?;
    let i = match node {
        Value::Number(n) => n.as_u64().map(|n| n as usize),
        Value::String(name) => nodes
            .iter()
            .position(|n| n.get("name").and_then(Value::as_str) == Some(name)),
        _ => None,
    };
    i.filter(|i| *i < nodes.len())
        .ok_or_else(|| "params/node".to_string())
}

const SECOND_THREAD_FROM: usize = 16_384;

type Source<'a> = (&'a Value, &'a [u8], &'a [Option<Vec<u8>>], &'a Value);

type Column<T> = Result<Option<Vec<T>>, Fault>;

struct Attributes {
    normals: Column<V3>,
    uv: Column<V2>,
    tangents: Column<[f64; 4]>,
    colors: Column<[f64; 4]>,
}

fn primary(
    source: Source<'_>,
    pos_i: usize,
    first: bool,
) -> Result<(Vec<V3>, Vec<u32>, bool), Fault> {
    let (doc, bin, ext, prim) = source;
    let positions: Vec<V3> = fixed(doc, bin, ext, pos_i)?;
    let indices: Vec<u32> = match prim.get("indices").and_then(Value::as_u64) {
        Some(i) => index_rows(doc, bin, ext, i as usize)?,
        None => (0..positions.len() as u32).collect(),
    };
    if indices.iter().any(|i| *i as usize >= positions.len()) {
        return Err(bad("an index past its positions"));
    }
    let indices = topology::triangles(prim, indices);
    let (triangles, rest) = indices.as_chunks::<3>();
    let clean = first && rest.is_empty() && !triangles.iter().any(|t| degenerate(&positions, *t));
    Ok((positions, indices, clean))
}

fn attributes(source: Source<'_>, count: usize) -> Attributes {
    let (doc, bin, ext, prim) = source;
    let normals = match prim.pointer("/attributes/NORMAL").and_then(Value::as_u64) {
        Some(i) => {
            fixed(doc, bin, ext, i as usize).map(|n| Some(n.into_iter().map(unit).collect()))
        }
        None => Ok(None),
    };
    let color = prim
        .pointer("/attributes/COLOR_0")
        .and_then(Value::as_u64)
        .and_then(|i| doc.pointer(&format!("/accessors/{i}/type")))
        .and_then(Value::as_str);
    Attributes {
        normals,
        uv: matched(source, "TEXCOORD_0", count),
        tangents: matched(source, "TANGENT", count).map(|r| {
            r.map(|r| {
                r.into_iter()
                    .map(|[x, y, z, w]| [x, y, z, handedness(w)])
                    .collect()
            })
        }),
        colors: match color {
            Some("VEC3") => matched(source, "COLOR_0", count)
                .map(|r| r.map(|r| r.into_iter().map(|[r, g, b]| [r, g, b, 1.0]).collect())),
            _ => matched(source, "COLOR_0", count),
        },
    }
}

/// The node's mesh, every triangle primitive in turn.
pub fn mesh(bytes: &[u8], node: &Value) -> Result<Mesh, Fault> {
    let (doc, bin) = split(bytes)?;
    admits_required_extensions(&doc)?;
    let n = node_of(&doc, node)?;
    let mesh_i = doc
        .pointer(&format!("/nodes/{n}/mesh"))
        .and_then(Value::as_u64)
        .ok_or_else(|| "params/node".to_string())?;
    let prims = doc
        .pointer(&format!("/meshes/{mesh_i}/primitives"))
        .and_then(Value::as_array)
        .ok_or_else(|| bad("a mesh without primitives"))?;
    let ext = inline(&doc);
    let mut m = Mesh::default();
    let (mut uv, mut tangents): (Vec<V2>, Vec<[f64; 4]>) = (Vec::new(), Vec::new());
    let mut colors: Vec<[f64; 4]> = Vec::new();
    let mut first_seen = false;
    let mut left_out = None;
    for (face, prim) in prims.iter().enumerate() {
        let name = format!("{mesh_i}/{face}");
        if let Some(input) = topology::left_out(prim)? {
            left_out.get_or_insert((name, input));
            continue;
        }
        topology::read_by_import(&doc, prim, &name)?;
        let pos_i = prim
            .pointer("/attributes/POSITION")
            .and_then(Value::as_u64)
            .ok_or_else(|| bad("a primitive without positions"))? as usize;
        let rows = doc
            .pointer(&format!("/accessors/{pos_i}/count"))
            .and_then(Value::as_u64)
            .unwrap_or(0) as usize;
        let base = m.positions.len() as u32;
        let source = (&doc, bin, &ext[..], prim);
        let (own, beside) = std::thread::scope(|s| {
            let beside =
                (rows >= SECOND_THREAD_FROM).then(|| s.spawn(move || attributes(source, rows)));
            let own = primary(source, pos_i, base == 0);
            let beside = beside.map(|thread| {
                thread
                    .join()
                    .unwrap_or_else(|e| std::panic::resume_unwind(e))
            });
            (own, beside)
        });
        let (positions, indices, clean) = own?;
        let read = beside.unwrap_or_else(|| attributes(source, positions.len()));
        let normals: Vec<V3> = match read.normals? {
            Some(normals) => normals,
            None => {
                let mut acc = vec![[0.0; 3]; positions.len()];
                for t in indices.as_chunks::<3>().0 {
                    let [a, b, c] = [t[0], t[1], t[2]].map(|i| i as usize);
                    let nrm = cross(
                        sub(positions[b], positions[a]),
                        sub(positions[c], positions[a]),
                    );
                    for v in [a, b, c] {
                        acc[v] = add(acc[v], nrm);
                    }
                }
                acc.into_iter().map(unit).collect()
            }
        };
        if normals.len() != positions.len() {
            return Err(bad("normals that don't match its positions"));
        }
        let from = m.triangles();
        // The simplify job's index-only levels over these vertices (#425), coarser after.
        if let Some(lod) = prim.pointer("/extras/lod") {
            m.lod_extent = lod["extent"].as_f64().unwrap_or(0.0);
            for (k, level) in lod["levels"].as_array().into_iter().flatten().enumerate() {
                let (Some(acc), Some(error)) = (level["indices"].as_u64(), level["error"].as_f64())
                else {
                    return Err(bad("a level without indices or error"));
                };
                let idx: Vec<u32> = index_rows(&doc, bin, &ext, acc as usize)?
                    .into_iter()
                    .map(|r| base + r)
                    .collect();
                if !idx.len().is_multiple_of(3)
                    || idx.iter().any(|i| (*i - base) as usize >= positions.len())
                {
                    return Err(bad("a level's index past its positions"));
                }
                match m.lods.get_mut(k) {
                    Some(l) => l.0.extend(idx),
                    None => m.lods.push((idx, error)),
                }
            }
        }
        joined(&mut m.positions, positions);
        joined(&mut m.normals, normals);
        let (triangles, _) = indices.as_chunks::<3>();
        if clean {
            m.faces = vec![face as u32; triangles.len()];
            m.indices = indices;
        } else {
            m.indices.reserve(indices.len());
            m.faces.reserve(triangles.len());
            for t in triangles {
                m.tri(base + t[0], base + t[1], base + t[2], face as u32);
            }
        }
        m.part(&format!("primitive.{face}"), from);
        // #427: uv0 from TEXCOORD_0 and the file's own tangents, kept only while every
        // primitive so far has them, one per vertex.
        match read.uv? {
            Some(r) if !first_seen || !uv.is_empty() => joined(&mut uv, r),
            _ => uv.clear(),
        }
        match read.tangents? {
            Some(r) if !first_seen || !tangents.is_empty() => joined(&mut tangents, r),
            _ => tangents.clear(),
        }
        match read.colors? {
            Some(r) if !first_seen || !colors.is_empty() => joined(&mut colors, r),
            _ => colors.clear(),
        }
        first_seen = true;
    }
    if let (false, Some((name, input))) = (first_seen, left_out) {
        return Err(topology::mode_unread(&name, input));
    }
    if first_seen {
        if uv.len() == m.positions.len() {
            m.uv0 = uv;
        }
        if tangents.len() == m.positions.len() {
            m.tangents = tangents;
        }
        if colors.len() == m.positions.len() && !colors.is_empty() {
            for (k, name) in ["color.r", "color.g", "color.b", "color.a"]
                .iter()
                .enumerate()
            {
                let encode = |v: f64| match k {
                    3 => v,
                    _ => deep_canvas::color::srgb_encode(v),
                };
                let channel = colors.iter().map(|c| encode(c[k])).collect();
                m.attributes.insert((*name).to_string(), channel);
            }
        }
    }
    Ok(m)
}

pub struct Sequence {
    pub frame_rate: f64,
    pub start: f64,
    pub frames: Vec<Vec<(String, usize)>>,
}

pub fn sequence(bytes: &[u8]) -> Result<Sequence, Fault> {
    let (doc, _) = split(bytes)?;
    let timing = doc
        .pointer("/extras/sequence")
        .ok_or_else(|| bad("no extras.sequence"))?;
    let frame_rate = timing["frame_rate"]
        .as_f64()
        .filter(|r| r.is_finite() && *r > 0.0)
        .ok_or_else(|| bad("an extras.sequence without a positive frame_rate"))?;
    let start = timing["start"]
        .as_f64()
        .filter(|s| s.is_finite())
        .ok_or_else(|| bad("an extras.sequence without a start"))?;
    let scene = doc["scene"].as_u64().unwrap_or(0);
    let roots = doc
        .pointer(&format!("/scenes/{scene}/nodes"))
        .and_then(Value::as_array)
        .ok_or_else(|| bad("a sequence without a scene"))?;
    let meshed = |n: u64| doc.pointer(&format!("/nodes/{n}/mesh")).is_some();
    let named = |n: u64| {
        doc["nodes"][n as usize]["name"]
            .as_str()
            .unwrap_or("")
            .to_string()
    };
    let mut frames = Vec::with_capacity(roots.len());
    for root in roots {
        let root = root
            .as_u64()
            .ok_or_else(|| bad("a scene node that isn't an index"))?;
        let children = doc
            .pointer(&format!("/nodes/{root}/children"))
            .and_then(Value::as_array)
            .map(|c| c.iter().filter_map(Value::as_u64).collect::<Vec<_>>())
            .unwrap_or_default();
        let mut nodes: Vec<(String, usize)> = std::iter::once((String::new(), root))
            .chain(children.into_iter().map(|n| (named(n), n)))
            .filter(|(_, n)| meshed(*n))
            .map(|(path, n)| (path, n as usize))
            .collect();
        nodes.sort_by(|a, b| a.0.cmp(&b.0));
        if nodes.is_empty() {
            return Err(bad("a sequence frame without a mesh"));
        }
        frames.push(nodes);
    }
    if frames.is_empty() {
        return Err(bad("a sequence without frames"));
    }
    Ok(Sequence {
        frame_rate,
        start,
        frames,
    })
}

pub fn frame(bytes: &[u8], nodes: &[(String, usize)]) -> Result<Mesh, Fault> {
    let mut out = Mesh::default();
    for (_, n) in nodes {
        out.append(&mesh(bytes, &Value::from(*n))?, "");
    }
    Ok(out)
}

// ---- #453: each primitive as geometry.shading reads it (Check input: loop kinds: shading defects)

/// One primitive of a node's mesh, as the file holds it, or why the check can't read it: `draco`
/// or `meshopt` for compressed data no pinned tool decoded, `mode` for one not of triangles, and
/// `pose` for a skinned or morphed mesh the file holds away from its bind pose.
pub enum Raw {
    Triangles {
        positions: Vec<V3>,
        normals: Option<Vec<V3>>,
        indices: Vec<u32>,
    },
    Unread(&'static str),
}

/// A node's mesh as geometry.shading reads it: each primitive in file order, and whether it
/// deforms (its node has a skin, or a primitive has morph targets).
pub struct Primitives {
    pub primitives: Vec<Raw>,
    pub deforms: bool,
}

/// Node `n`'s world matrix in the file: its parents' matrices times its own.
fn world(doc: &Value, n: usize) -> Result<[[f64; 4]; 3], Fault> {
    let nodes = doc.get("nodes").and_then(Value::as_array);
    let parent = |c: usize| {
        nodes?.iter().position(|p| {
            p.get("children")
                .and_then(Value::as_array)
                .is_some_and(|ch| ch.iter().any(|x| x.as_u64() == Some(c as u64)))
        })
    };
    let mut m = local(&doc["nodes"][n], n)?;
    let mut reached = BTreeSet::from([n]);
    let mut at = n;
    while let Some(p) = parent(at).filter(|_| reached.len() <= 1024) {
        if !reached.insert(p) {
            return Err(bad(&format!("node_two_parents: node {p} is reached twice")));
        }
        m = mul(&local(&doc["nodes"][p], p)?, &m);
        at = p;
    }
    Ok(m)
}

/// Whether node `n`'s skin holds every joint at its bind pose: the joint's world matrix times its
/// inverse bind matrix is the identity within 1e-6 per entry.
fn at_bind_pose(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    skin: &Value,
) -> Result<bool, Fault> {
    let joints: Vec<usize> = skin
        .get("joints")
        .and_then(Value::as_array)
        .map(|j| {
            j.iter()
                .filter_map(Value::as_u64)
                .map(|j| j as usize)
                .collect()
        })
        .unwrap_or_default();
    let inverse = match skin.get("inverseBindMatrices").and_then(Value::as_u64) {
        Some(i) => accessor_in(doc, bin, ext, i as usize, 16)?,
        None => Rows::default(),
    };
    for (k, j) in joints.iter().enumerate() {
        let w = world(doc, *j)?;
        let ibm = inverse.get(k).map_or_else(
            || {
                [
                    [1.0, 0.0, 0.0, 0.0],
                    [0.0, 1.0, 0.0, 0.0],
                    [0.0, 0.0, 1.0, 0.0],
                ]
            },
            |c| [0, 1, 2].map(|r| [c[r], c[4 + r], c[8 + r], c[12 + r]]),
        );
        let m = mul(&w, &ibm);
        let off =
            (0..3).any(|r| (0..4).any(|c| (m[r][c] - if r == c { 1.0 } else { 0.0 }).abs() > 1e-6));
        if off {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Node `node`'s mesh, each primitive as the file holds it (positions, the file's own normals and
/// indices, never welded or made), or why it can't be read.
pub fn primitives(bytes: &[u8], node: &Value) -> Result<Primitives, Fault> {
    let (doc, bin) = split(bytes)?;
    let n = node_of(&doc, node)?;
    let mesh_i = doc
        .pointer(&format!("/nodes/{n}/mesh"))
        .and_then(Value::as_u64)
        .ok_or_else(|| "params/node".to_string())?;
    let mesh = &doc["meshes"][mesh_i as usize];
    let prims = mesh
        .get("primitives")
        .and_then(Value::as_array)
        .ok_or_else(|| bad("a mesh without primitives"))?;
    let morphed = prims.iter().any(|p| p.get("targets").is_some());
    let skin = doc
        .pointer(&format!("/nodes/{n}/skin"))
        .and_then(Value::as_u64)
        .map(|s| &doc["skins"][s as usize]);
    // A morphed mesh is at its bind pose when every weight its node or mesh gives is 0.
    let weighted = [
        doc.pointer(&format!("/nodes/{n}/weights")),
        mesh.get("weights"),
    ]
    .into_iter()
    .flatten()
    .filter_map(Value::as_array)
    .any(|w| w.iter().any(|x| x.as_f64().is_some_and(|x| x != 0.0)));
    let ext = inline(&doc);
    let posed = match skin {
        Some(s) => !at_bind_pose(&doc, bin, &ext, s)?,
        None => false,
    } || (morphed && weighted);
    let meshopt = |accessor: Option<u64>| {
        accessor
            .and_then(|a| doc.pointer(&format!("/accessors/{a}/bufferView")))
            .and_then(Value::as_u64)
            .and_then(|v| {
                doc.pointer(&format!(
                    "/bufferViews/{v}/extensions/EXT_meshopt_compression"
                ))
            })
            .is_some()
    };
    let mut out = Vec::new();
    for prim in prims {
        let pos_i = prim.pointer("/attributes/POSITION").and_then(Value::as_u64);
        let nrm_i = prim.pointer("/attributes/NORMAL").and_then(Value::as_u64);
        let idx_i = prim.get("indices").and_then(Value::as_u64);
        let why = if prim
            .pointer("/extensions/KHR_draco_mesh_compression")
            .is_some()
        {
            Some("draco")
        } else if [pos_i, nrm_i, idx_i]
            .into_iter()
            .chain(texcoords(prim).into_iter().map(Some))
            .any(meshopt)
        {
            Some("meshopt")
        } else if prim.get("mode").and_then(Value::as_u64).unwrap_or(4) != 4 {
            Some("mode")
        } else if posed {
            Some("pose")
        } else {
            None
        };
        if let Some(why) = why {
            out.push(Raw::Unread(why));
            continue;
        }
        let pos_i = pos_i.ok_or_else(|| bad("a primitive without positions"))? as usize;
        let positions: Vec<V3> = fixed(&doc, bin, &ext, pos_i)?;
        let indices: Vec<u32> = match idx_i {
            Some(i) => index_rows(&doc, bin, &ext, i as usize)?,
            None => (0..positions.len() as u32).collect(),
        };
        if indices.iter().any(|i| *i as usize >= positions.len()) {
            return Err(bad("an index past its positions"));
        }
        let normals = match nrm_i {
            Some(i) => {
                let n: Vec<V3> = fixed(&doc, bin, &ext, i as usize)?;
                if n.len() != positions.len() {
                    return Err(bad("normals that don't match its positions"));
                }
                Some(n)
            }
            None => None,
        };
        out.push(Raw::Triangles {
            positions,
            normals,
            indices,
        });
    }
    Ok(Primitives {
        primitives: out,
        deforms: skin.is_some() || morphed,
    })
}

/// A primitive's `TEXCOORD_0`, `TEXCOORD_1`, … accessors, up to the first index it lacks.
fn texcoords(prim: &Value) -> Vec<u64> {
    (0..)
        .map_while(|k| {
            prim.pointer(&format!("/attributes/TEXCOORD_{k}"))
                .and_then(Value::as_u64)
        })
        .collect()
}

/// One UV set of a primitive: a row per position, and whether a texture map of the primitive's
/// material reads it (geometry.shading's `uv_when: map`).
pub struct UvSet {
    pub uv: Vec<[f64; 2]>,
    pub mapped: bool,
}

/// The UV sets a material's texture maps read: each texture reference's `texCoord` (0 when it
/// names none, `KHR_texture_transform`'s when that overrides it), in the core material and its
/// extensions alike.
fn mapped_sets(v: &Value, out: &mut Vec<u64>) {
    match v {
        Value::Object(m) => {
            for (k, x) in m {
                if k.ends_with("Texture") && x.get("index").is_some() {
                    let set = x
                        .pointer("/extensions/KHR_texture_transform/texCoord")
                        .or_else(|| x.get("texCoord"))
                        .and_then(Value::as_u64)
                        .unwrap_or(0);
                    out.push(set);
                }
                mapped_sets(x, out);
            }
        }
        Value::Array(a) => a.iter().for_each(|x| mapped_sets(x, out)),
        _ => {}
    }
}

/// #1935: each UV set of node `node`'s primitives, in file order beside `primitives`: per
/// primitive its `TEXCOORD_0`, `TEXCOORD_1`, … up to the first it lacks, one row per position;
/// none for a primitive whose data a pinned tool must decode first.
pub fn uv_sets(bytes: &[u8], node: &Value) -> Result<Vec<Vec<UvSet>>, Fault> {
    let (doc, bin) = split(bytes)?;
    let ext = inline(&doc);
    let n = node_of(&doc, node)?;
    let mesh_i = doc
        .pointer(&format!("/nodes/{n}/mesh"))
        .and_then(Value::as_u64)
        .ok_or_else(|| "params/node".to_string())?;
    let prims = doc["meshes"][mesh_i as usize]
        .get("primitives")
        .and_then(Value::as_array)
        .ok_or_else(|| bad("a mesh without primitives"))?;
    let mut out = Vec::with_capacity(prims.len());
    for prim in prims {
        if prim
            .pointer("/extensions/KHR_draco_mesh_compression")
            .is_some()
        {
            out.push(Vec::new());
            continue;
        }
        let positions = prim
            .pointer("/attributes/POSITION")
            .and_then(|a| doc.pointer(&format!("/accessors/{a}/count")))
            .and_then(Value::as_u64);
        let mut maps = Vec::new();
        if let Some(m) = prim.get("material").and_then(Value::as_u64) {
            mapped_sets(&doc["materials"][m as usize], &mut maps);
        }
        let mut sets = Vec::new();
        for (k, a) in texcoords(prim).into_iter().enumerate() {
            let rows: Vec<V2> = fixed(&doc, bin, &ext, a as usize)?;
            if Some(rows.len() as u64) != positions {
                return Err(bad(&format!(
                    "TEXCOORD_{k} that doesn't match its positions"
                )));
            }
            sets.push(UvSet {
                uv: rows,
                mapped: maps.contains(&(k as u64)),
            });
        }
        out.push(sets);
    }
    Ok(out)
}

// ---- #423: a file's whole scene, with its materials and textures (Material: texture maps)

/// A file's scene as the import reads it: each node with a mesh, its world matrix in the file and
/// its triangle primitives; the `material@1` params each glTF material became; each image's bytes
/// by its SHA-256; and what the maps can't hold, per material.
pub struct Imported {
    pub nodes: Vec<Node>,
    /// The scene's KHR_lights_punctual lights: each one's node's world matrix and its light.
    pub lights: Vec<([[f64; 4]; 3], Value)>,
    pub materials: Vec<ImportedMaterial>,
    pub images: Vec<(String, Vec<u8>)>,
    pub dropped: Vec<(usize, String)>,
    pub dropped_primitives: Vec<(String, &'static str)>,
    pub kept: Vec<(usize, String, &'static str)>,
    pub variants: Vec<String>,
    pub animations: Vec<Animation>,
}

pub struct Node {
    pub index: usize,
    pub name: String,
    pub id: String,
    pub world: [[f64; 4]; 3],
    pub primitives: Vec<Primitive>,
    pub instances: Vec<[[f64; 4]; 3]>,
}

pub struct Primitive {
    pub index: usize,
    pub mesh: Mesh,
    pub material: Option<usize>,
    pub variants: Vec<(usize, Vec<usize>)>,
}

impl Primitive {
    pub fn material_under(&self, v: Option<usize>) -> Option<usize> {
        let mapped = v.and_then(|v| self.variants.iter().find(|(_, vs)| vs.contains(&v)));
        match mapped {
            Some((m, _)) if !probe::planted("variants_ignored") => Some(*m),
            _ => self.material,
        }
    }
}

pub struct ImportedMaterial {
    pub name: Value,
    pub params: Value,
    pub lobes: Vec<LobeMap>,
}

pub struct LobeMap {
    pub output: &'static str,
    pub input: String,
    pub map: Value,
    pub channels: &'static str,
}

pub struct Animation {
    pub name: String,
    pub channels: usize,
    pub dropped: Vec<String>,
}

/// A node's local matrix: its `matrix` (column-major), or T × R × S.
fn local(n: &Value, i: usize) -> Result<[[f64; 4]; 3], Fault> {
    let read = |k: &str, len: usize| -> Result<Option<Vec<f64>>, Fault> {
        let Some(a) = n.get(k).and_then(Value::as_array) else {
            return Ok(None);
        };
        let v: Vec<f64> = a
            .iter()
            .map(Value::as_f64)
            .collect::<Option<_>>()
            .ok_or_else(|| {
                bad(&format!(
                    "node {i}'s {k} holds an entry that isn't a finite number"
                ))
            })?;
        Ok(Some(v).filter(|v| v.len() == len))
    };
    let finite = |m: [[f64; 4]; 3]| match m.iter().flatten().all(|x| x.is_finite()) {
        true => Ok(m),
        false => Err(bad(&format!("node {i}'s transform isn't finite"))),
    };
    if let Some(c) = read("matrix", 16)? {
        if probe::planted("matrix_row_major") {
            return finite([
                [c[0], c[1], c[2], c[3]],
                [c[4], c[5], c[6], c[7]],
                [c[8], c[9], c[10], c[11]],
            ]);
        }
        return finite([
            [c[0], c[4], c[8], c[12]],
            [c[1], c[5], c[9], c[13]],
            [c[2], c[6], c[10], c[14]],
        ]);
    }
    let t = read("translation", 3)?.unwrap_or_else(|| vec![0.0; 3]);
    let q = read("rotation", 4)?.unwrap_or_else(|| vec![0.0, 0.0, 0.0, 1.0]);
    let sc = read("scale", 3)?.unwrap_or_else(|| vec![1.0; 3]);
    finite(trs(&t, &q, &sc))
}

fn trs(t: &[f64], q: &[f64], sc: &[f64]) -> [[f64; 4]; 3] {
    let (x, y, z, w) = (q[0], q[1], q[2], q[3]);
    let r = [
        [
            1.0 - 2.0 * (y * y + z * z),
            2.0 * (x * y - z * w),
            2.0 * (x * z + y * w),
        ],
        [
            2.0 * (x * y + z * w),
            1.0 - 2.0 * (x * x + z * z),
            2.0 * (y * z - x * w),
        ],
        [
            2.0 * (x * z - y * w),
            2.0 * (y * z + x * w),
            1.0 - 2.0 * (x * x + y * y),
        ],
    ];
    [0, 1, 2].map(|i| [r[i][0] * sc[0], r[i][1] * sc[1], r[i][2] * sc[2], t[i]])
}

fn mul(a: &[[f64; 4]; 3], b: &[[f64; 4]; 3]) -> [[f64; 4]; 3] {
    [0, 1, 2].map(|i| {
        [0, 1, 2, 3].map(|j| {
            a[i][0] * b[0][j]
                + a[i][1] * b[1][j]
                + a[i][2] * b[2][j]
                + if j == 3 { a[i][3] } else { 0.0 }
        })
    })
}

const WRAPS: [(u64, &str); 3] = [(10497, "repeat"), (33071, "clamp"), (33648, "mirror")];

fn wrap_name(v: Option<&Value>) -> &'static str {
    let code = v.and_then(Value::as_u64).unwrap_or(10497);
    WRAPS
        .iter()
        .find(|(c, _)| *c == code)
        .map_or("repeat", |(_, n)| n)
}

/// The material extensions whose fields the import maps (beside the texture transform, read on
/// each texture).
const READ: [&str; 2] = ["KHR_materials_emissive_strength", "KHR_materials_unlit"];

const READ_BESIDE_MATERIALS: [&str; 7] = [
    "KHR_texture_transform",
    "KHR_texture_basisu",
    "KHR_mesh_quantization",
    "KHR_lights_punctual",
    "KHR_materials_variants",
    "EXT_mesh_gpu_instancing",
    "KHR_animation_pointer",
];

fn reads(e: &str) -> bool {
    match e {
        "KHR_materials_unlit" if probe::planted("unlit_unread") => false,
        "KHR_texture_basisu" if probe::planted("basisu_unread") => false,
        _ => READ.contains(&e) || LOBES.contains(&e) || READ_BESIDE_MATERIALS.contains(&e),
    }
}

fn unread_required(doc: &Value) -> Option<(usize, &str)> {
    doc.get("extensionsRequired")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
        .filter_map(|(i, e)| Some((i, e.as_str()?)))
        .find(|(_, e)| !reads(e))
}

fn admits_required_extensions(doc: &Value) -> Result<(), Fault> {
    match unread_required(doc).filter(|_| !probe::planted("admits_required_extension")) {
        Some((_, e)) => Err(bad(&format!(
            "extension_required: the file requires {e}, which the import doesn't read; convert it in with the convert job, whose pinned tool decodes it"
        ))),
        None => Ok(()),
    }
}

/// #428's planted `drops_dispersion`, reachable only through `deep-gpu --planted`: the import
/// leaves KHR_materials_dispersion in `dropped`, and its materials draw dispersion 0
/// ([`crate::scene::Scene::plant_drops_dispersion`]).
pub fn drop_dispersion(im: &mut Imported) {
    for (i, m) in im.materials.iter_mut().enumerate() {
        if let Some(p) = m.params.as_object_mut() {
            if p.remove("dispersion").is_some() {
                im.dropped.push((i, "KHR_materials_dispersion".into()));
            }
        }
    }
}

/// The lobe extensions whose factors the import maps to their fields (#428); a texture inside
/// one is still listed in `dropped`.
const LOBES: [&str; 11] = [
    "KHR_materials_clearcoat",
    "KHR_materials_sheen",
    "KHR_materials_anisotropy",
    "KHR_materials_diffuse_transmission",
    "KHR_materials_transmission",
    "KHR_materials_ior",
    "KHR_materials_volume",
    "KHR_materials_dispersion",
    "KHR_materials_iridescence",
    "KHR_materials_specular",
    "KHR_materials_diffuse_roughness",
];

/// A material's lobe extensions as `material@1` fields (#428; Material): `m` the glTF material.
fn lobe_params(m: &Value, p: &mut Value) {
    let x = |e: &str, k: &str| m.pointer(&format!("/extensions/{e}/{k}"));
    let f = |e: &str, k: &str, d: f64| x(e, k).and_then(Value::as_f64).unwrap_or(d);
    let c = |e: &str, k: &str, d: [f64; 3]| x(e, k).cloned().unwrap_or_else(|| json!(d));
    let has = |e: &str| m.pointer(&format!("/extensions/{e}")).is_some();
    if has("KHR_materials_clearcoat") {
        let e = "KHR_materials_clearcoat";
        p["coat"] = json!(f(e, "clearcoatFactor", 0.0));
        p["coat_roughness"] = json!(f(e, "clearcoatRoughnessFactor", 0.0));
    }
    if has("KHR_materials_sheen") {
        let color = c("KHR_materials_sheen", "sheenColorFactor", [0.0; 3]);
        p["sheen"] = json!({"weight": 1.0, "color": color,
            "roughness": f("KHR_materials_sheen", "sheenRoughnessFactor", 0.0)});
    }
    if has("KHR_materials_anisotropy") {
        p["anisotropy"] = json!({
            "strength": f("KHR_materials_anisotropy", "anisotropyStrength", 0.0),
            "rotation": f("KHR_materials_anisotropy", "anisotropyRotation", 0.0).to_degrees(),
        });
    }
    if has("KHR_materials_diffuse_transmission") {
        let e = "KHR_materials_diffuse_transmission";
        p["translucency"] = json!({"kind": "thin", "amount": f(e, "diffuseTransmissionFactor", 0.0),
            "color": c(e, "diffuseTransmissionColorFactor", [1.0; 3])});
    }
    if has("KHR_materials_transmission") {
        p["transmission"] = json!(f("KHR_materials_transmission", "transmissionFactor", 0.0));
    }
    if has("KHR_materials_ior") {
        p["ior"] = json!(f("KHR_materials_ior", "ior", 1.5));
    }
    if has("KHR_materials_volume") {
        let e = "KHR_materials_volume";
        let mut att = json!({"color": c(e, "attenuationColor", [1.0; 3])});
        if let Some(d) = x(e, "attenuationDistance").and_then(Value::as_f64) {
            att["distance"] = json!(d);
        }
        p["absorption"] = json!({"thickness": f(e, "thicknessFactor", 0.0), "attenuation": att});
    }
    if has("KHR_materials_dispersion") {
        p["dispersion"] = json!(f("KHR_materials_dispersion", "dispersion", 0.0));
    }
    if has("KHR_materials_iridescence") {
        let e = "KHR_materials_iridescence";
        p["iridescence"] = json!({"weight": f(e, "iridescenceFactor", 0.0),
            "ior": f(e, "iridescenceIor", 1.3), "thickness": f(e, "iridescenceThicknessMaximum", 400.0)});
    }
    if has("KHR_materials_specular") {
        let e = "KHR_materials_specular";
        // glTF's specular strength 1 is our level 0.5 (Material).
        p["specular_level"] = json!(0.5 * f(e, "specularFactor", 1.0));
        p["specular_color"] = c(e, "specularColorFactor", [1.0; 3]);
    }
    if has("KHR_materials_diffuse_roughness") {
        p["diffuse_roughness"] = json!(f(
            "KHR_materials_diffuse_roughness",
            "diffuseRoughnessFactor",
            0.0
        ));
    }
}

const LOBE_MAPS: [(&str, &str, &str, &str); 14] = [
    ("KHR_materials_clearcoat", "clearcoatTexture", "coat", "r"),
    (
        "KHR_materials_clearcoat",
        "clearcoatRoughnessTexture",
        "coat_roughness",
        "g",
    ),
    (
        "KHR_materials_clearcoat",
        "clearcoatNormalTexture",
        "coat_normal",
        "rgb",
    ),
    (
        "KHR_materials_sheen",
        "sheenColorTexture",
        "sheen_color",
        "rgb",
    ),
    (
        "KHR_materials_sheen",
        "sheenRoughnessTexture",
        "sheen_roughness",
        "a",
    ),
    (
        "KHR_materials_transmission",
        "transmissionTexture",
        "transmission",
        "r",
    ),
    ("KHR_materials_volume", "thicknessTexture", "thickness", "g"),
    (
        "KHR_materials_iridescence",
        "iridescenceTexture",
        "iridescence",
        "r",
    ),
    (
        "KHR_materials_iridescence",
        "iridescenceThicknessTexture",
        "iridescence_thickness",
        "g",
    ),
    (
        "KHR_materials_specular",
        "specularTexture",
        "specular_level",
        "a",
    ),
    (
        "KHR_materials_specular",
        "specularColorTexture",
        "specular_color",
        "rgb",
    ),
    (
        "KHR_materials_anisotropy",
        "anisotropyTexture",
        "anisotropy",
        "rgb",
    ),
    (
        "KHR_materials_diffuse_roughness",
        "diffuseRoughnessTexture",
        "diffuse_roughness",
        "r",
    ),
    (
        "KHR_materials_diffuse_transmission",
        "diffuseTransmissionTexture",
        "translucency",
        "a",
    ),
];

pub(crate) fn lobe_role(output: &str) -> Option<&'static str> {
    let (.., channels) = LOBE_MAPS.iter().find(|(_, _, o, _)| *o == output)?;
    Some(match (output, *channels) {
        ("sheen_color" | "specular_color", _) => "color",
        ("coat_normal", _) => "normal",
        (_, "r") => "single_r",
        (_, "g") => "single_g",
        (_, "a") => "single_a",
        _ => "data",
    })
}

fn lobe_map(e: &str, k: &str) -> Option<(&'static str, &'static str)> {
    if probe::planted("drops_iridescence_thickness_texture") && k == "iridescenceThicknessTexture" {
        return None;
    }
    LOBE_MAPS
        .iter()
        .find(|(x, key, ..)| *x == e && *key == k)
        .map(|(_, _, output, channels)| (*output, *channels))
}

/// Whether node `node` (its index or name) has a primitive that names a material.
pub fn node_materials(bytes: &[u8], node: &Value) -> bool {
    let Ok((doc, _)) = split(bytes) else {
        return false;
    };
    let Ok(n) = node_of(&doc, node) else {
        return false;
    };
    doc.pointer(&format!("/nodes/{n}/mesh"))
        .and_then(Value::as_u64)
        .and_then(|m| doc.pointer(&format!("/meshes/{m}/primitives")))
        .and_then(Value::as_array)
        .is_some_and(|ps| ps.iter().any(|p| p.get("material").is_some()))
}

pub fn code(fault: &str) -> &'static str {
    [
        "mode_unread",
        "node_two_parents",
        "extension_required",
        "splat_kind",
    ]
    .into_iter()
    .find(|code| fault.contains(&format!(": {code}: ")))
    .unwrap_or("out_of_range")
}

fn listed(list: Option<&Value>, reached: &mut BTreeSet<u64>) -> Result<Vec<usize>, Fault> {
    list.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_u64)
        .map(|n| match reached.insert(n) {
            true => Ok(n as usize),
            false => Err(bad(&format!("node_two_parents: node {n} is reached twice"))),
        })
        .collect()
}

/// What [`rig`] reads: each node by name, with its parent's name and its local matrix.
type Rig = BTreeMap<String, (Option<String>, [[f64; 4]; 3])>;

/// #537: every node of a file's scene `scene` by name (or its index where it has none), with its
/// parent's name and its local matrix, so rigid part poses turn a node relative to its parent
/// (Instance `instance@1`: logic columns).
pub fn rig(bytes: &[u8], scene: usize) -> Result<Rig, Fault> {
    let (doc, _) = split(bytes)?;
    let nodes = doc.get("nodes").and_then(Value::as_array);
    let name = |i: usize| -> String {
        nodes
            .and_then(|n| n.get(i)?.get("name")?.as_str())
            .map_or_else(|| i.to_string(), str::to_string)
    };
    let roots = doc
        .pointer(&format!("/scenes/{scene}/nodes"))
        .filter(|r| r.is_array())
        .ok_or_else(|| "params/node/scene".to_string())?;
    let mut reached = BTreeSet::new();
    let mut stack: Vec<(usize, Option<String>)> = listed(Some(roots), &mut reached)?
        .into_iter()
        .map(|r| (r, None))
        .collect();
    let mut out = BTreeMap::new();
    let mut taken = 0;
    while let Some((i, parent)) = stack.pop() {
        let n = nodes
            .and_then(|l| l.get(i))
            .ok_or_else(|| bad("a missing node"))?;
        if taken > 4096 {
            return Err(bad("a node tree past 4,096 nodes"));
        }
        for c in listed(n.get("children"), &mut reached)? {
            stack.push((c, Some(name(i))));
        }
        out.insert(name(i), (parent, local(n, i)?));
        taken += 1;
    }
    Ok(out)
}

/// Reads a file's scene `scene` (0 for the first): `sha` is the file's hash, and `read` answers
/// `"<sha>/<uri>"` with an external buffer's or image's bytes, resolved by the host by hash.
pub fn import(
    bytes: &[u8],
    sha: &str,
    scene: usize,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Imported, Fault> {
    let (doc, bin) = split(bytes)?;
    if let Some((m, p)) = probe::splats(&doc) {
        return Err(bad(&probe::splat_what(m, p)));
    }
    admits_required_extensions(&doc)?;
    let roots = doc
        .pointer(&format!("/scenes/{scene}/nodes"))
        .filter(|r| r.is_array())
        .ok_or_else(|| "params/node/scene".to_string())?
        .clone();
    import_from(&doc, bin, sha, &roots, read)
}

/// One triangle primitive's mesh: positions, normals (made from its faces where it has none),
/// both uv sets and its tangents where it has them.
fn primitive(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    prim: &Value,
) -> Result<Mesh, Fault> {
    let attr = |k: &str| {
        prim.pointer(&format!("/attributes/{k}"))
            .and_then(Value::as_u64)
    };
    let pos_i = attr("POSITION").ok_or_else(|| bad("a primitive without positions"))?;
    let positions: Vec<V3> = fixed(doc, bin, ext, pos_i as usize)?;
    let index_i = prim.get("indices").and_then(Value::as_u64);
    let indices: Vec<u32> = match index_i {
        Some(i) => index_rows(doc, bin, ext, i as usize)?,
        None => (0..positions.len() as u32).collect(),
    };
    let trusts_count = probe::planted("trusts_count");
    let past = indices.iter().position(|i| *i as usize >= positions.len());
    if let (false, Some(row)) = (trusts_count, past) {
        return Err(bad(&format!(
            "accessor {} holds index {} at row {row}, past the primitive's {} positions",
            index_i.unwrap_or_default(),
            indices[row],
            positions.len()
        )));
    }
    let mut indices = topology::triangles(prim, indices);
    if trusts_count {
        let held = |t: &[u32; 3]| t.iter().all(|i| (*i as usize) < positions.len());
        indices = indices
            .as_chunks::<3>()
            .0
            .iter()
            .filter(|t| held(t))
            .flatten()
            .copied()
            .collect();
    }
    let normals: Vec<V3> = match attr("NORMAL") {
        Some(i) => fixed(doc, bin, ext, i as usize)?
            .into_iter()
            .map(unit)
            .collect(),
        None => {
            let mut acc = vec![[0.0; 3]; positions.len()];
            for t in indices.as_chunks::<3>().0 {
                let [a, b, c] = [t[0], t[1], t[2]].map(|i| i as usize);
                let nrm = cross(
                    sub(positions[b], positions[a]),
                    sub(positions[c], positions[a]),
                );
                for v in [a, b, c] {
                    acc[v] = add(acc[v], nrm);
                }
            }
            acc.into_iter().map(unit).collect()
        }
    };
    if normals.len() != positions.len() {
        return Err(bad("normals that don't match its positions"));
    }
    let uv = |k: &str| -> Result<Vec<[f64; 2]>, Fault> {
        match attr(k) {
            Some(i) => fixed(doc, bin, ext, i as usize),
            None => Ok(Vec::new()),
        }
    };
    let count = positions.len();
    let mut m = Mesh {
        positions,
        normals,
        ..Mesh::default()
    };
    for t in indices.as_chunks::<3>().0 {
        m.tri(t[0], t[1], t[2], 0);
    }
    m.part("primitive.0", 0);
    m.uv0 = uv("TEXCOORD_0")?;
    m.uv1 = uv("TEXCOORD_1")?;
    if let Some(i) = attr("TANGENT") {
        m.tangents = fixed::<4>(doc, bin, ext, i as usize)?
            .into_iter()
            .map(|[x, y, z, w]| [x, y, z, handedness(w)])
            .collect();
    }
    for (k, len) in [
        ("TEXCOORD_0", m.uv0.len()),
        ("TEXCOORD_1", m.uv1.len()),
        ("TANGENT", m.tangents.len()),
    ] {
        if len != 0 && len != count {
            return Err(bad(&format!("{k} that doesn't match its positions")));
        }
    }
    if let Some(i) = attr("COLOR_0") {
        let width = match doc.pointer(&format!("/accessors/{i}/type")) {
            Some(t) if t.as_str() == Some("VEC3") => 3,
            _ => 4,
        };
        let colors = accessor_in(doc, bin, ext, i as usize, width)?;
        if colors.len() != count {
            return Err(bad("COLOR_0 that doesn't match its positions"));
        }
        for (k, name) in ["color.r", "color.g", "color.b", "color.a"]
            .iter()
            .enumerate()
        {
            let channel = colors
                .iter()
                .map(|c| match k {
                    3 => c.get(3).copied().unwrap_or(1.0),
                    _ => deep_canvas::color::srgb_encode(c[k]),
                })
                .collect();
            m.attributes.insert((*name).to_string(), channel);
        }
    }
    Ok(m)
}

#[cfg(test)]
mod tests;
