use serde_json::{json, Value};

use crate::{bc6h, fits, refused, Image, Kind, Limits};

pub const MAGIC: [u8; 12] = [
    0xAB, 0x4B, 0x54, 0x58, 0x20, 0x32, 0x30, 0xBB, 0x0D, 0x0A, 0x1A, 0x0A,
];

const BC6H_UFLOAT: u32 = 143;
const BC6H_SFLOAT: u32 = 144;
const RGBA16F: u32 = 97;
const READS: [&str; 3] = ["BC6H_UFLOAT", "BC6H_SFLOAT", "R16G16B16A16_SFLOAT"];

struct Header {
    format: u32,
    size: [u32; 2],
    levels: Vec<(usize, usize)>,
}

fn u32_at(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?))
}

fn u64_at(b: &[u8], at: usize) -> Option<u64> {
    Some(u64::from_le_bytes(b.get(at..at + 8)?.try_into().ok()?))
}

fn unreadable(why: &str) -> Value {
    refused("unreadable", json!({"format": "ktx2", "why": why}))
}

fn level_size(size: [u32; 2], level: usize) -> [u64; 2] {
    size.map(|n| (u64::from(n) >> level).max(1))
}

fn level_bytes(format: u32, [w, h]: [u64; 2]) -> u64 {
    match format {
        RGBA16F => (w * h).saturating_mul(8),
        _ => (w.div_ceil(4) * h.div_ceil(4)).saturating_mul(16),
    }
}

pub fn is_hdr(bytes: &[u8]) -> bool {
    bytes.starts_with(&MAGIC)
        && u32_at(bytes, 12).is_some_and(|f| matches!(f, BC6H_UFLOAT | BC6H_SFLOAT | RGBA16F))
}

fn header(bytes: &[u8]) -> Result<Header, Value> {
    let field = |at| u32_at(bytes, at).ok_or_else(|| unreadable("the header is cut short"));
    let format = field(12)?;
    if !matches!(format, BC6H_UFLOAT | BC6H_SFLOAT | RGBA16F) {
        return Err(refused(
            "format_unsupported",
            json!({"format": "ktx2", "vk_format": format, "reads": READS}),
        ));
    }
    let size = [field(20)?, field(24)?];
    let (depth, layers, faces, count, scheme) =
        (field(28)?, field(32)?, field(36)?, field(40)?, field(44)?);
    if scheme != 0 {
        return Err(refused(
            "format_unsupported",
            json!({"format": "ktx2", "supercompression": scheme, "reads": "none"}),
        ));
    }
    if size.contains(&0) || depth > 1 || layers > 1 || faces != 1 {
        return Err(refused(
            "format_unsupported",
            json!({"format": "ktx2", "why": "one 2D image, not an array, cube or volume",
                "size": size, "depth": depth, "layers": layers, "faces": faces}),
        ));
    }
    let count = count.max(1) as usize;
    if count > 32 {
        return Err(unreadable("more levels than any size has"));
    }
    let mut levels = vec![];
    for level in 0..count {
        let at = 80 + level * 24;
        let (offset, length) = u64_at(bytes, at)
            .zip(u64_at(bytes, at + 8))
            .ok_or_else(|| unreadable("the level index is cut short"))?;
        let want = level_bytes(format, level_size(size, level));
        if length != want
            || offset
                .checked_add(length)
                .is_none_or(|end| end > bytes.len() as u64)
        {
            return Err(refused(
                "unreadable",
                json!({"format": "ktx2", "level": level, "why": "its texels are not where the index says",
                    "bytes": length, "expected": want}),
            ));
        }
        levels.push((offset as usize, length as usize));
    }
    Ok(Header {
        format,
        size,
        levels,
    })
}

fn halves(format: u32, size: [u64; 2], data: &[u8]) -> Vec<[u16; 4]> {
    let [w, h] = size.map(|n| n as usize);
    if format == RGBA16F {
        return data
            .as_chunks::<8>()
            .0
            .iter()
            .map(|p| std::array::from_fn(|i| u16::from_le_bytes([p[i * 2], p[i * 2 + 1]])))
            .collect();
    }
    let mut out = vec![[0, 0, 0, 0x3C00]; w * h];
    let blocks_wide = w.div_ceil(4);
    for (b, block) in data.as_chunks::<16>().0.iter().enumerate() {
        let texels = bc6h::block(block, format == BC6H_SFLOAT);
        let (bx, by) = ((b % blocks_wide) * 4, (b / blocks_wide) * 4);
        for (i, t) in texels.iter().enumerate() {
            let (x, y) = (bx + i % 4, by + i / 4);
            if x < w && y < h {
                out[y * w + x] = [t[0], t[1], t[2], 0x3C00];
            }
        }
    }
    out
}

pub fn decode(bytes: &[u8], limits: &Limits) -> Result<Image, Value> {
    let head = header(bytes)?;
    fits(head.size, limits)?;
    let (offset, length) = head.levels[0];
    let rgb = halves(
        head.format,
        level_size(head.size, 0),
        &bytes[offset..offset + length],
    )
    .into_iter()
    .map(|p| [0, 1, 2].map(|c| half::f16::from_bits(p[c]).to_f32()))
    .collect();
    Ok(Image {
        size: head.size,
        rgb,
        kind: Kind::Ktx2,
        hdr: true,
        dropped: head
            .levels
            .iter()
            .skip(1)
            .enumerate()
            .map(|(i, _)| json!({"level": i + 1}))
            .collect(),
        warnings: vec![],
    })
}

pub struct Transcoded {
    pub format: &'static str,
    pub size: [u32; 2],
    pub mips: usize,
    pub data: Vec<u8>,
}

pub fn transcode(bytes: &[u8], bc: bool, limits: &Limits) -> Result<Transcoded, Value> {
    let head = header(bytes)?;
    let blocks = bc && head.format != RGBA16F;
    let per_level = |level: usize| {
        let size = level_size(head.size, level);
        if blocks {
            level_bytes(head.format, size)
        } else {
            size[0] * size[1] * 8
        }
    };
    let total: u64 = (0..head.levels.len()).map(per_level).sum();
    if total > limits.cap {
        return Err(refused(
            "over_cap",
            json!({"cap": "max_decoded_bytes", "limit": limits.cap, "bytes": total, "size": head.size}),
        ));
    }
    let mut data = Vec::with_capacity(total as usize);
    for (level, &(offset, length)) in head.levels.iter().enumerate() {
        let texels = &bytes[offset..offset + length];
        if blocks {
            data.extend_from_slice(texels);
        } else {
            for p in halves(head.format, level_size(head.size, level), texels) {
                data.extend(p.iter().flat_map(|v| v.to_le_bytes()));
            }
        }
    }
    let format = match (blocks, head.format) {
        (false, _) => "rgba16float",
        (true, BC6H_SFLOAT) => "bc6h-rgb-float",
        (true, _) => "bc6h-rgb-ufloat",
    };
    Ok(Transcoded {
        format,
        size: head.size,
        mips: head.levels.len(),
        data,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_header_that_claims_a_level_past_64_bits_of_bytes_is_refused() {
        for (format, side) in [(RGBA16F, 1 << 31), (BC6H_UFLOAT, u32::MAX)] {
            let mut file = vec![0u8; 104];
            file[..12].copy_from_slice(&MAGIC);
            for (at, field) in [(12, format), (20, side), (24, side), (36, 1)] {
                file[at..at + 4].copy_from_slice(&u32::to_le_bytes(field));
            }
            let Err(answer) = crate::transcode_environment(&file, true, &Limits::default()) else {
                panic!("{side} by {side} pixels of format {format} pass the cap as 0 bytes");
            };
            assert_eq!(answer["refused"]["code"], "unreadable", "{answer}");
        }
    }
}
