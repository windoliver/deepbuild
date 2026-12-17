use std::io::Cursor;

use exr::block::chunk::{Chunk, CompressedBlock};
use exr::block::UncompressedBlock;
use exr::meta::attribute::SampleType;
use exr::prelude::Compression;
use serde_json::{json, Value};

use crate::{over_cap, refused, Image, Kind, Limits};

const COMPRESSIONS: [&str; 12] = [
    "NONE", "RLE", "ZIPS", "ZIP", "PIZ", "PXR24", "B44", "B44A", "DWAA", "DWAB", "HTJ2K256",
    "HTJ2K32",
];
const READS: usize = 10;

fn unreadable(why: &str) -> Value {
    refused("unreadable", json!({"format": "openexr", "why": why}))
}

#[derive(Default, Debug)]
struct Part {
    name: Option<String>,
    kind: Option<String>,
    compression: Option<u8>,
    data: Option<[i32; 4]>,
    display: Option<[i32; 4]>,
    channels: Vec<Channel>,
}

#[derive(Debug, Clone)]
struct Channel {
    name: String,
    sampling: [i32; 2],
}

struct Scan<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl Scan<'_> {
    fn cstr(&mut self) -> Result<String, Value> {
        let rest = self
            .bytes
            .get(self.at..)
            .ok_or_else(|| unreadable("header ends early"))?;
        let n = rest
            .iter()
            .take(256)
            .position(|b| *b == 0)
            .ok_or_else(|| unreadable("a header name without its end"))?;
        let s = String::from_utf8_lossy(&rest[..n]).into_owned();
        self.at += n + 1;
        Ok(s)
    }

    fn take(&mut self, n: usize) -> Result<&[u8], Value> {
        let s = self
            .bytes
            .get(
                self.at
                    ..self
                        .at
                        .checked_add(n)
                        .ok_or_else(|| unreadable("header size"))?,
            )
            .ok_or_else(|| unreadable("header ends early"))?;
        self.at += n;
        Ok(s)
    }

    fn i32(&mut self) -> Result<i32, Value> {
        let b = self.take(4)?;
        Ok(i32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }
}

fn boxi(v: &[u8]) -> Option<[i32; 4]> {
    (v.len() == 16)
        .then(|| [0, 4, 8, 12].map(|i| i32::from_le_bytes([v[i], v[i + 1], v[i + 2], v[i + 3]])))
}

fn channels(v: &[u8]) -> Vec<Channel> {
    let mut out = vec![];
    let mut at = 0;
    while at < v.len() && v[at] != 0 {
        let Some(n) = v[at..].iter().position(|b| *b == 0) else {
            break;
        };
        let name = String::from_utf8_lossy(&v[at..at + n]).into_owned();
        at += n + 1;
        let Some(rest) = v.get(at..at + 16) else {
            break;
        };
        let int = |i: usize| i32::from_le_bytes([rest[i], rest[i + 1], rest[i + 2], rest[i + 3]]);
        out.push(Channel {
            name,
            sampling: [int(8), int(12)],
        });
        at += 16;
    }
    out
}

fn parts(bytes: &[u8]) -> Result<(u32, Vec<Part>), Value> {
    let mut s = Scan { bytes, at: 4 };
    let version = u32::from_le_bytes(s.take(4)?.try_into().map_err(|_| unreadable("version"))?);
    let multipart = version & 0x1000 != 0;
    let mut parts = vec![];
    loop {
        let mut part = Part::default();
        let mut any = false;
        loop {
            let name = s.cstr()?;
            if name.is_empty() {
                break;
            }
            any = true;
            let _type = s.cstr()?;
            let size = s.i32()?;
            let size = usize::try_from(size).map_err(|_| unreadable("attribute size"))?;
            let v = s.take(size)?;
            match name.as_str() {
                "channels" => part.channels = channels(v),
                "compression" => part.compression = v.first().copied(),
                "dataWindow" => part.data = boxi(v),
                "displayWindow" => part.display = boxi(v),
                "type" => {
                    part.kind = Some(String::from_utf8_lossy(v).trim_end_matches('\0').into())
                }
                "name" => {
                    part.name = Some(String::from_utf8_lossy(v).trim_end_matches('\0').into())
                }
                _ => {}
            }
        }
        if !any {
            break;
        }
        parts.push(part);
        if !multipart {
            break;
        }
    }
    Ok((version, parts))
}

fn window_size(b: [i32; 4]) -> Option<[u32; 2]> {
    let w = i64::from(b[2]) - i64::from(b[0]) + 1;
    let h = i64::from(b[3]) - i64::from(b[1]) + 1;
    (w > 0 && h > 0 && w <= i64::from(u32::MAX) && h <= i64::from(u32::MAX))
        .then_some([w as u32, h as u32])
}

fn compression_name(c: u8) -> String {
    COMPRESSIONS
        .get(usize::from(c))
        .map_or_else(|| format!("unknown ({c})"), |n| (*n).to_string())
}

fn lines_per_chunk(c: u8) -> u64 {
    match c {
        0..=2 => 1,
        3 | 5 => 16,
        4 | 6..=8 | 11 => 32,
        _ => 256,
    }
}

fn sized_from_count(ac: u64) {
    let layout = usize::try_from(ac)
        .ok()
        .and_then(|n| std::alloc::Layout::array::<u16>(n).ok())
        .unwrap_or(std::alloc::Layout::new::<[u16; 2]>());
    let mut held: Vec<u16> = Vec::new();
    if held.try_reserve_exact(layout.size() / 2).is_err() {
        std::alloc::handle_alloc_error(layout);
    }
    held.resize((layout.size() / 2).min(48 << 20), 1);
    std::hint::black_box(&held);
}

fn dwa_guard(
    chunk: &Chunk,
    index: usize,
    channels: usize,
    width: u64,
    expected: u64,
    limits: &Limits,
) -> Result<(), Value> {
    let (pixels, lines) = match &chunk.compressed_block {
        CompressedBlock::ScanLine(b) => (&b.compressed_pixels_le, 32u64),
        CompressedBlock::Tile(b) => (&b.compressed_pixels_le, 32u64),
        _ => return Ok(()),
    };
    if pixels.is_empty() || pixels.len() as u64 == expected {
        return Ok(());
    }
    let counter = |i: usize| {
        pixels
            .get(i * 8..i * 8 + 8)
            .map(|b| u64::from_le_bytes(b.try_into().unwrap_or([0; 8])))
    };
    let Some(ac) = counter(8) else {
        return Ok(());
    };
    if limits.planted.is(crate::DWAA_SIZES_FROM_COUNT) {
        sized_from_count(ac);
    }
    let blocks = width.div_ceil(8) * lines.div_ceil(8) * channels as u64;
    let holds = [
        ("unknown_uncompressed", counter(1), expected),
        ("rle_uncompressed", counter(6), expected),
        ("rle_raw", counter(7), expected),
        ("ac", counter(8), blocks * 63),
        ("dc", counter(9), blocks),
    ];
    for (what, claims, holds) in holds {
        let claims = claims.unwrap_or(0);
        if claims > holds {
            return Err(refused(
                "chunk_count",
                json!({"format": "openexr", "chunk": index, "count": what, "claims": claims,
                    "holds": holds}),
            ));
        }
    }
    Ok(())
}

pub fn decode(bytes: &[u8], limits: &Limits) -> Result<Image, Value> {
    let (version, parts) = parts(bytes)?;
    let first = parts.first().ok_or_else(|| unreadable("no header"))?;
    let deep = version & 0x800 != 0 || first.kind.as_deref().is_some_and(|k| k.starts_with("deep"));
    if deep {
        return Err(refused(
            "deep_unsupported",
            json!({"format": "openexr", "part": 0, "type": first.kind.as_deref().unwrap_or("deep")}),
        ));
    }
    let compression = first
        .compression
        .ok_or_else(|| unreadable("no compression"))?;
    if usize::from(compression) >= READS {
        return Err(refused(
            "compression_unsupported",
            json!({"format": "openexr", "compression": compression_name(compression)}),
        ));
    }
    if limits.exact && matches!(compression, 8 | 9) {
        return Err(refused(
            "compression_inexact",
            json!({"format": "openexr", "compression": compression_name(compression),
                "why": "its inverse DCT and transfer curve round on each machine's float math, and the canvas reads only what decodes to the same bits everywhere"}),
        ));
    }
    let data_box = first.data.ok_or_else(|| unreadable("data window"))?;
    let data = window_size(data_box).ok_or_else(|| unreadable("data window"))?;
    let as_image = limits.planted.is(crate::EXR_DATA_WINDOW_AS_IMAGE);
    let display = match as_image {
        true => Some(data),
        false => first.display.and_then(window_size),
    }
    .ok_or_else(|| unreadable("display window"))?;
    if let Some(r) = over_cap(
        display,
        crate::store::bytes_per_texel(&limits.planted) as f64,
        limits,
    ) {
        return Err(r);
    }
    let rows = u64::from(data[0]) * lines_per_chunk(compression) * 16;
    if u64::from(data[0]) * u64::from(data[1]) > limits.cap || rows > limits.cap {
        return Err(refused(
            "over_cap",
            json!({"cap": "max_decoded_bytes", "limit": limits.cap, "data_window": data}),
        ));
    }
    let mut dropped = vec![];
    for c in &first.channels {
        if !["R", "G", "B", "A", "Y"].contains(&c.name.as_str()) {
            dropped.push(json!({"channel": c.name}));
        } else if c.sampling != [1, 1] {
            return Err(refused(
                "subsampled",
                json!({"format": "openexr", "channel": c.name, "sampling": c.sampling}),
            ));
        }
    }
    for (i, p) in parts.iter().enumerate().skip(1) {
        dropped.push(json!({"part": i, "name": p.name}));
    }
    let has = |n: &str| first.channels.iter().any(|c| c.name == n);
    let gray = !(has("R") && has("G") && has("B"));
    if gray && !has("Y") {
        return Err(refused(
            "channels_missing",
            json!({"format": "openexr", "channels": first.channels.iter().map(|c| c.name.clone()).collect::<Vec<_>>()}),
        ));
    }

    let reader =
        exr::block::read(Cursor::new(bytes), false).map_err(|e| unreadable(&e.to_string()))?;
    let meta = reader.meta_data().clone();
    let header = meta
        .headers
        .first()
        .ok_or_else(|| unreadable("no header"))?
        .clone();
    let chunks = reader
        .filter_chunks(false, |_, tile, block| {
            block.layer == 0 && tile.level_index.x() == 0 && tile.level_index.y() == 0
        })
        .map_err(|e| unreadable(&e.to_string()))?;
    let dwa = matches!(
        header.compression,
        Compression::DWAA(_) | Compression::DWAB(_)
    );
    let channel_bytes: u64 = header
        .channels
        .list
        .iter()
        .map(|c| match c.sample_type {
            SampleType::F16 => 2,
            _ => 4,
        })
        .sum();
    let [w, h] = display;
    let mut rgb = vec![[0f32; 3]; w as usize * h as usize];
    let mut outside = false;
    let shown = first.display.unwrap_or_default();
    let placed = !as_image && !limits.planted.is(crate::EXR_DROPS_WINDOW_OFFSET);
    let origin = [0, 1].map(|i| match placed {
        true => i64::from(data_box[i]) - i64::from(shown[i]),
        false => 0,
    });
    let slot = |name: &str| -> Option<usize> {
        match name {
            "R" => Some(0),
            "G" => Some(1),
            "B" => Some(2),
            "Y" if gray => Some(3),
            _ => None,
        }
    };
    for (index, chunk) in chunks.enumerate() {
        let chunk = chunk.map_err(|e| unreadable(&e.to_string()))?;
        if dwa {
            let width = u64::from(data[0]);
            let expected = width * 32 * channel_bytes;
            dwa_guard(
                &chunk,
                index,
                header.channels.list.len(),
                width,
                expected,
                limits,
            )?;
        }
        let block = UncompressedBlock::decompress_chunk(chunk, &meta, false).map_err(|e| {
            refused(
                "unreadable",
                json!({"format": "openexr", "chunk": index, "why": e.to_string()}),
            )
        })?;
        for line in block.lines(&header.channels) {
            let ch = &header.channels.list[line.location.channel];
            let Some(c) = slot(&ch.name.to_string()) else {
                continue;
            };
            let y = origin[1] + line.location.position.y() as i64;
            let size = match ch.sample_type {
                SampleType::F16 => 2,
                _ => 4,
            };
            for (k, s) in line.value.chunks_exact(size).enumerate() {
                let x = origin[0] + (line.location.position.x() + k) as i64;
                if x < 0 || y < 0 || x >= i64::from(w) || y >= i64::from(h) {
                    outside = true;
                    continue;
                }
                let v = match ch.sample_type {
                    SampleType::F16 => half::f16::from_ne_bytes([s[0], s[1]]).to_f32(),
                    SampleType::F32 => f32::from_ne_bytes([s[0], s[1], s[2], s[3]]),
                    SampleType::U32 => u32::from_ne_bytes([s[0], s[1], s[2], s[3]]) as f32,
                };
                let px = &mut rgb[y as usize * w as usize + x as usize];
                if c == 3 {
                    *px = [v; 3];
                } else {
                    px[c] = v;
                }
            }
        }
    }
    if outside {
        dropped.push(json!({"what": "data outside the display window"}));
    }
    Ok(Image {
        size: display,
        rgb,
        kind: Kind::OpenExr,
        hdr: true,
        dropped,
        warnings: vec![],
    })
}
