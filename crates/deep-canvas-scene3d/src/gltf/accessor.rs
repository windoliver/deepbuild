use serde_json::Value;

use super::{bad, buffer, probe, Fault, MAX_BYTES};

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

pub(super) fn accessor_in(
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

pub(super) fn fixed<const N: usize>(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    i: usize,
) -> Result<Vec<[f64; N]>, Fault> {
    rows_in(doc, bin, ext, i, |v| v)
}

const F32_EXPONENT: u32 = 0x7f80_0000;

const UNSIGNED: [u64; 3] = [5121, 5123, 5125];

pub(super) fn index_rows(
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

#[cfg(test)]
pub(super) fn numbers(doc: &Value, bin: &[u8], i: usize, width: usize) -> Result<Vec<f64>, Fault> {
    numbers_in(doc, bin, &[], i, width)
}

pub(super) fn numbers_in(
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
pub(super) fn accessor_rows<T: Copy + Default, const N: usize>(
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
        let exponent = |b: &[u8; 4]| u32::from_le_bytes(*b) & F32_EXPONENT;
        if each.iter().map(exponent).max() == Some(F32_EXPONENT) {
            let k = each
                .iter()
                .position(|b| exponent(b) == F32_EXPONENT)
                .unwrap_or_default();
            let v = float(each[k]);
            return Err(bad(&format!("a non-finite number {v} at row {}", k / N)));
        }
        return Ok(rows
            .iter()
            .map(|row| row.map(|b| number(float(b))))
            .collect());
    }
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
