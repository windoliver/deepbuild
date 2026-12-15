use deep_canvas::ops::pow;
use serde_json::{json, Value};
use zune_core::bytestream::ZCursor;
use zune_core::colorspace::ColorSpace;
use zune_core::options::DecoderOptions;
use zune_jpeg::JpegDecoder;

use crate::{over_cap, refused, srgb_to_linear, Image, Kind, Limits};

const URN: &[u8] = b"urn:iso:std:iso:ts:21496:-1\0";

struct Segment<'a> {
    marker: u8,
    payload: &'a [u8],
    at: usize,
}

fn segments(bytes: &[u8]) -> Vec<Segment<'_>> {
    let mut out = vec![];
    let mut at = 2;
    while at + 4 <= bytes.len() && bytes[at] == 0xFF {
        let marker = bytes[at + 1];
        if marker == 0xD8 || (0xD0..=0xD7).contains(&marker) || marker == 0x01 {
            at += 2;
            continue;
        }
        if marker == 0xD9 || marker == 0xDA {
            break;
        }
        let len = usize::from(u16::from_be_bytes([bytes[at + 2], bytes[at + 3]]));
        let Some(payload) = bytes.get(at + 4..at + 2 + len) else {
            break;
        };
        if len < 2 {
            break;
        }
        out.push(Segment {
            marker,
            payload,
            at: at + 4,
        });
        at += 2 + len;
    }
    out
}

fn iso_payload<'a>(segs: &[Segment<'a>]) -> Option<&'a [u8]> {
    segs.iter()
        .find(|s| s.marker == 0xE2 && s.payload.starts_with(URN))
        .map(|s| &s.payload[URN.len()..])
}

fn has_trace(segs: &[Segment]) -> bool {
    segs.iter().any(|s| {
        (s.marker == 0xE2 && s.payload.starts_with(URN))
            || (s.marker == 0xE1
                && s.payload.starts_with(b"http://ns.adobe.com/xap/1.0/\0")
                && s.payload.windows(6).any(|w| w == b"hdrgm:"))
    })
}

fn mpf_images(bytes: &[u8], segs: &[Segment]) -> Vec<(usize, usize, u32)> {
    let Some(s) = segs
        .iter()
        .find(|s| s.marker == 0xE2 && s.payload.starts_with(b"MPF\0"))
    else {
        return vec![];
    };
    let tiff = &s.payload[4..];
    let base = s.at + 4;
    let little = match tiff.get(0..2) {
        Some(b"II") => true,
        Some(b"MM") => false,
        _ => return vec![],
    };
    let u16_at = |i: usize| {
        tiff.get(i..i + 2).map(|b| {
            if little {
                u16::from_le_bytes([b[0], b[1]])
            } else {
                u16::from_be_bytes([b[0], b[1]])
            }
        })
    };
    let u32_at = |i: usize| {
        tiff.get(i..i + 4).map(|b| {
            let a = [b[0], b[1], b[2], b[3]];
            if little {
                u32::from_le_bytes(a)
            } else {
                u32::from_be_bytes(a)
            }
        })
    };
    let Some(ifd) = u32_at(4).map(|v| v as usize) else {
        return vec![];
    };
    let Some(count) = u16_at(ifd) else {
        return vec![];
    };
    let mut entries = None;
    for i in 0..usize::from(count) {
        let e = ifd + 2 + i * 12;
        if u16_at(e) == Some(0xB002) {
            entries = u32_at(e + 4).zip(u32_at(e + 8));
        }
    }
    let Some((len, offset)) = entries else {
        return vec![];
    };
    let mut out = vec![];
    for k in 0..(len as usize / 16).min(16) {
        let e = offset as usize + k * 16;
        let (Some(attr), Some(size), Some(off)) = (u32_at(e), u32_at(e + 4), u32_at(e + 8)) else {
            break;
        };
        let start = if off == 0 { 0 } else { base + off as usize };
        if start < bytes.len() {
            out.push((start, (start + size as usize).min(bytes.len()), attr));
        }
    }
    out
}

fn after_first_image(bytes: &[u8]) -> Option<usize> {
    let mut at = 2;
    while at + 4 <= bytes.len() && bytes[at] == 0xFF {
        let marker = bytes[at + 1];
        let len = usize::from(u16::from_be_bytes([bytes[at + 2], bytes[at + 3]]));
        if marker == 0xDA {
            at += 2 + len;
            while at + 1 < bytes.len() {
                if bytes[at] == 0xFF && bytes[at + 1] == 0xD9 {
                    return Some(at + 2);
                }
                at += 1;
            }
            return None;
        }
        at += 2 + len;
    }
    None
}

fn secondary(bytes: &[u8]) -> Option<&[u8]> {
    let segs = segments(bytes);
    let from_mpf = mpf_images(bytes, &segs)
        .into_iter()
        .find(|(s, _, _)| *s > 0)
        .and_then(|(s, e, _)| bytes.get(s..e));
    from_mpf
        .or_else(|| {
            let end = after_first_image(bytes)?;
            let rest = &bytes[end..];
            let start = rest.windows(3).position(|w| w == [0xFF, 0xD8, 0xFF])?;
            Some(&rest[start..])
        })
        .filter(|b| b.starts_with(&[0xFF, 0xD8, 0xFF]))
}

pub fn is_gainmap(bytes: &[u8]) -> bool {
    let segs = segments(bytes);
    has_trace(&segs)
        || secondary(bytes).is_some_and(|s| has_trace(&segments(s)))
        || mpf_images(bytes, &segs)
            .iter()
            .any(|(start, _, attr)| *start > 0 && attr & 0x00FF_FFFF == 0)
}

#[derive(Debug, Clone, Copy)]
struct Channel {
    min: f64,
    max: f64,
    gamma: f64,
    base_offset: f64,
    alternate_offset: f64,
}

#[derive(Debug)]
struct Metadata {
    base_headroom: f64,
    alternate_headroom: f64,
    channels: Vec<Channel>,
}

struct Be<'a> {
    p: &'a [u8],
    at: usize,
}

impl Be<'_> {
    fn bytes(&mut self, n: usize) -> Option<&[u8]> {
        let s = self.p.get(self.at..self.at + n)?;
        self.at += n;
        Some(s)
    }

    fn u16(&mut self) -> Option<u16> {
        self.bytes(2).map(|b| u16::from_be_bytes([b[0], b[1]]))
    }

    fn u32(&mut self) -> Option<u32> {
        self.bytes(4)
            .map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]]))
    }

    fn i32(&mut self) -> Option<i64> {
        self.u32().map(|v| i64::from(v as i32))
    }
}

fn frac(n: i64, d: u32) -> Option<f64> {
    (d != 0).then(|| n as f64 / f64::from(d))
}

fn metadata(p: &[u8]) -> Option<Metadata> {
    let mut r = Be { p, at: 0 };
    if r.u16()? != 0 {
        return None;
    }
    r.u16()?;
    let flags = *r.bytes(1)?.first()?;
    let count = if flags & 0x80 != 0 { 3 } else { 1 };
    let (base_headroom, alternate_headroom, mut channels) = if flags & 0x08 != 0 {
        let d = r.u32()?;
        let bh = frac(i64::from(r.u32()?), d)?;
        let ah = frac(i64::from(r.u32()?), d)?;
        let mut cs = vec![];
        for _ in 0..count {
            cs.push(Channel {
                min: frac(r.i32()?, d)?,
                max: frac(r.i32()?, d)?,
                gamma: frac(i64::from(r.u32()?), d)?,
                base_offset: frac(r.i32()?, d)?,
                alternate_offset: frac(r.i32()?, d)?,
            });
        }
        (bh, ah, cs)
    } else {
        let bh = frac(i64::from(r.u32()?), r.u32()?)?;
        let ah = frac(i64::from(r.u32()?), r.u32()?)?;
        let mut cs = vec![];
        for _ in 0..count {
            let min = frac(r.i32()?, r.u32()?)?;
            let max = frac(r.i32()?, r.u32()?)?;
            let gamma = frac(i64::from(r.u32()?), r.u32()?)?;
            let base_offset = frac(r.i32()?, r.u32()?)?;
            let alternate_offset = frac(r.i32()?, r.u32()?)?;
            cs.push(Channel {
                min,
                max,
                gamma,
                base_offset,
                alternate_offset,
            });
        }
        (bh, ah, cs)
    };
    channels.retain(|c| c.min.is_finite() && c.max.is_finite() && c.gamma > 0.0);
    (channels.len() == count).then_some(Metadata {
        base_headroom,
        alternate_headroom,
        channels,
    })
}

struct Rgb8 {
    size: [u32; 2],
    px: Vec<[u8; 3]>,
}

fn decoded(bytes: &[u8], what: &str, limits: &Limits) -> Result<Rgb8, Value> {
    let fail = |why: String| {
        refused(
            "unreadable",
            json!({"format": "gainmap_jpeg", "image": what, "why": why}),
        )
    };
    let options = |out| {
        DecoderOptions::default()
            .jpeg_set_out_colorspace(out)
            .set_strict_mode(false)
            .set_max_width(usize::from(u16::MAX))
            .set_max_height(usize::from(u16::MAX))
    };
    let mut head = JpegDecoder::new_with_options(ZCursor::new(bytes), options(ColorSpace::RGB));
    head.decode_headers().map_err(|e| fail(format!("{e:?}")))?;
    let (w, h) = head.dimensions().ok_or_else(|| fail("no size".into()))?;
    let size = [w as u32, h as u32];
    if let Some(r) = over_cap(
        size,
        crate::store::bytes_per_texel(&limits.planted) as f64,
        limits,
    ) {
        return Err(r);
    }
    let luma = matches!(
        head.input_colorspace(),
        Some(ColorSpace::Luma | ColorSpace::LumaA)
    );
    let out = if luma {
        ColorSpace::Luma
    } else {
        ColorSpace::RGB
    };
    let raw = JpegDecoder::new_with_options(ZCursor::new(bytes), options(out))
        .decode()
        .map_err(|e| fail(format!("{e:?}")))?;
    let channels = if luma { 1 } else { 3 };
    if raw.len() != w * h * channels {
        return Err(fail("fewer pixels than its size".into()));
    }
    let px = raw
        .chunks_exact(channels)
        .map(|p| if luma { [p[0]; 3] } else { [p[0], p[1], p[2]] })
        .collect();
    Ok(Rgb8 { size, px })
}

fn sdr(base: &Rgb8, warning: Value) -> Image {
    Image {
        size: base.size,
        rgb: base
            .px
            .iter()
            .map(|p| p.map(|v| srgb_to_linear(f64::from(v) / 255.0) as f32))
            .collect(),
        kind: Kind::GainMapJpeg,
        hdr: false,
        dropped: vec![],
        warnings: vec![warning],
    }
}

pub fn decode(bytes: &[u8], limits: &Limits) -> Result<Image, Value> {
    let base = decoded(bytes, "base", limits)?;
    let [w, h] = base.size;
    let map_bytes = secondary(bytes);
    let meta = map_bytes.and_then(|m| iso_payload(&segments(m)).and_then(metadata));
    let (Some(map_bytes), Some(meta)) = (map_bytes, meta) else {
        let warning = json!({"code": "gainmap_missing", "map": "ISO 21496-1 gain map",
            "why": if map_bytes.is_some() { "the gain map's metadata is missing" } else { "the gain-map image is missing" },
            "decoded_as": "sdr"});
        return Ok(sdr(&base, warning));
    };
    let map = decoded(map_bytes, "gain map", limits)?;
    let [mw, mh] = map.size;
    let map3 = meta.channels.len() == 3;
    let weight = if meta.alternate_headroom > meta.base_headroom {
        1.0
    } else {
        0.0
    };
    let ignores_gamma = limits.planted.is(crate::GAINMAP_IGNORES_GAMMA);
    let sample = |x: u32, y: u32, c: usize| -> f64 {
        let fx = ((f64::from(x) + 0.5) * f64::from(mw) / f64::from(w) - 0.5)
            .clamp(0.0, f64::from(mw - 1));
        let fy = ((f64::from(y) + 0.5) * f64::from(mh) / f64::from(h) - 0.5)
            .clamp(0.0, f64::from(mh - 1));
        let (x0, y0) = (fx.floor() as u32, fy.floor() as u32);
        let (x1, y1) = ((x0 + 1).min(mw - 1), (y0 + 1).min(mh - 1));
        let (tx, ty) = (fx - f64::from(x0), fy - f64::from(y0));
        let ch = if map3 { c } else { 0 };
        let at = |x: u32, y: u32| f64::from(map.px[(y * mw + x) as usize][ch]) / 255.0;
        let top = at(x0, y0) * (1.0 - tx) + at(x1, y0) * tx;
        let bottom = at(x0, y1) * (1.0 - tx) + at(x1, y1) * tx;
        top * (1.0 - ty) + bottom * ty
    };
    let mut rgb = Vec::with_capacity(w as usize * h as usize);
    for y in 0..h {
        for x in 0..w {
            let b = base.px[(y * w + x) as usize];
            rgb.push([0, 1, 2].map(|c| {
                let m = meta.channels[if meta.channels.len() == 3 { c } else { 0 }];
                let mut g = sample(x, y, c);
                if !ignores_gamma && m.gamma != 1.0 {
                    g = pow(g, 1.0 / m.gamma);
                }
                let log = m.min * (1.0 - g) + m.max * g;
                let base = srgb_to_linear(f64::from(b[c]) / 255.0);
                ((base + m.base_offset) * pow(2.0, log * weight) - m.alternate_offset).max(0.0)
                    as f32
            }));
        }
    }
    Ok(Image {
        size: [w, h],
        rgb,
        kind: Kind::GainMapJpeg,
        hdr: true,
        dropped: vec![],
        warnings: vec![],
    })
}
