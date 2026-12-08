use serde_json::{json, Value};

use crate::{over_cap, refused, Image, Kind, Limits};

const FORMATS: [&str; 2] = ["32-bit_rle_rgbe", "32-bit_rle_xyze"];

fn unreadable(why: &str) -> Value {
    refused("unreadable", json!({"format": "radiance", "why": why}))
}

struct Header {
    size: [u32; 2],
    flip_y: bool,
    flip_x: bool,
    pixels_at: usize,
}

fn header(bytes: &[u8]) -> Result<Header, Value> {
    let mut at = 0usize;
    let mut first = true;
    loop {
        let end = bytes[at..]
            .iter()
            .position(|b| *b == b'\n')
            .map(|n| at + n)
            .ok_or_else(|| unreadable("a header without its blank line"))?;
        let line = &bytes[at..end];
        at = end + 1;
        if first {
            if !line.starts_with(b"#?") {
                return Err(unreadable("no #? signature"));
            }
            first = false;
            continue;
        }
        if line.is_empty() {
            break;
        }
        if let Some(format) = line.strip_prefix(b"FORMAT=") {
            let format = String::from_utf8_lossy(format).trim().to_string();
            if format != FORMATS[0] {
                return Err(refused(
                    "format_unsupported",
                    json!({"format": format, "reads": [FORMATS[0]]}),
                ));
            }
        }
    }
    let end = bytes[at..]
        .iter()
        .position(|b| *b == b'\n')
        .map(|n| at + n)
        .ok_or_else(|| unreadable("no resolution line"))?;
    let res = std::str::from_utf8(&bytes[at..end]).map_err(|_| unreadable("resolution line"))?;
    let parts: Vec<&str> = res.split_whitespace().collect();
    let n = |s: &str| s.parse::<u32>().map_err(|_| unreadable("resolution line"));
    let (size, flip_y, flip_x) = match parts.as_slice() {
        ["-Y", h, "+X", w] => ([n(w)?, n(h)?], false, false),
        ["+Y", h, "+X", w] => ([n(w)?, n(h)?], true, false),
        ["-Y", h, "-X", w] => ([n(w)?, n(h)?], false, true),
        ["+Y", h, "-X", w] => ([n(w)?, n(h)?], true, true),
        _ => {
            return Err(refused(
                "orientation_unsupported",
                json!({"format": "radiance", "resolution": res}),
            ))
        }
    };
    if size[0] == 0 || size[1] == 0 {
        return Err(unreadable("an empty image"));
    }
    Ok(Header {
        size,
        flip_y,
        flip_x,
        pixels_at: end + 1,
    })
}

fn scanline(bytes: &[u8], at: &mut usize, line: &mut [[u8; 4]]) -> Result<(), Value> {
    let w = line.len();
    let short = || unreadable("pixels end early");
    let rle = (8..32768).contains(&w)
        && bytes.get(*at..*at + 4).is_some_and(|b| {
            b[0] == 2 && b[1] == 2 && (usize::from(b[2]) << 8 | usize::from(b[3])) == w
        });
    if !rle {
        for px in line.iter_mut() {
            px.copy_from_slice(bytes.get(*at..*at + 4).ok_or_else(short)?);
            *at += 4;
        }
        return Ok(());
    }
    *at += 4;
    for ch in 0..4 {
        let mut x = 0usize;
        while x < w {
            let n = usize::from(*bytes.get(*at).ok_or_else(short)?);
            *at += 1;
            if n > 128 {
                let run = n - 128;
                let v = *bytes.get(*at).ok_or_else(short)?;
                *at += 1;
                if x + run > w {
                    return Err(unreadable("a run past the scanline's end"));
                }
                for px in &mut line[x..x + run] {
                    px[ch] = v;
                }
                x += run;
            } else {
                if n == 0 || x + n > w {
                    return Err(unreadable("a run past the scanline's end"));
                }
                let src = bytes.get(*at..*at + n).ok_or_else(short)?;
                for (px, v) in line[x..x + n].iter_mut().zip(src) {
                    px[ch] = *v;
                }
                *at += n;
                x += n;
            }
        }
    }
    Ok(())
}

pub fn rgbe(px: [u8; 4], srgb: bool) -> [f32; 3] {
    if px[3] == 0 {
        return [0.0; 3];
    }
    let f = deep_canvas::ops::powi(2.0, i32::from(px[3]) - 136);
    [0, 1, 2].map(|c| {
        let v = f64::from(px[c]) * f;
        if srgb {
            crate::srgb_to_linear(v) as f32
        } else {
            v as f32
        }
    })
}

pub fn decode(bytes: &[u8], limits: &Limits) -> Result<Image, Value> {
    let h = header(bytes)?;
    if let Some(r) = over_cap(
        h.size,
        crate::store::bytes_per_texel(&limits.planted) as f64,
        limits,
    ) {
        return Err(r);
    }
    let [w, hh] = h.size;
    let srgb = limits.planted.is(crate::READS_SRGB_CURVE);
    let mut rgb = vec![[0f32; 3]; w as usize * hh as usize];
    let mut line = vec![[0u8; 4]; w as usize];
    let mut at = h.pixels_at;
    for row in 0..hh {
        scanline(bytes, &mut at, &mut line)?;
        let y = if h.flip_y { hh - 1 - row } else { row };
        for (x, px) in line.iter().enumerate() {
            let x = if h.flip_x { w as usize - 1 - x } else { x };
            rgb[y as usize * w as usize + x] = rgbe(*px, srgb);
        }
    }
    Ok(Image {
        size: h.size,
        rgb,
        kind: Kind::Radiance,
        hdr: true,
        dropped: vec![],
        warnings: vec![],
    })
}
