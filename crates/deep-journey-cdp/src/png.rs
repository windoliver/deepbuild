use serde_json::{json, Value};

pub struct Image {
    pub width: usize,
    pub height: usize,
    pub pix: Vec<u8>,
}

pub fn decode(b: &[u8]) -> Option<Image> {
    let (mut width, mut height, mut channels) = (0usize, 0usize, 4usize);
    let mut idat = Vec::new();
    let mut at = 8;
    while at + 8 <= b.len() {
        let length = u32::from_be_bytes(b[at..at + 4].try_into().ok()?) as usize;
        let kind = &b[at + 4..at + 8];
        let data = b.get(at + 8..at + 8 + length)?;
        match kind {
            b"IHDR" => {
                width = u32::from_be_bytes(data[0..4].try_into().ok()?) as usize;
                height = u32::from_be_bytes(data[4..8].try_into().ok()?) as usize;
                channels = if data[9] == 6 { 4 } else { 3 };
            }
            b"IDAT" => idat.extend_from_slice(data),
            b"IEND" => break,
            _ => {}
        }
        at += 12 + length;
    }
    let raw = miniz_oxide::inflate::decompress_to_vec_zlib(&idat).ok()?;
    let stride = width * channels;
    let mut pix = vec![0u8; width * height * 4];
    let mut prev = vec![0u8; stride];
    let mut line = vec![0u8; stride];
    let paeth = |a: i16, b: i16, c: i16| {
        let p = a + b - c;
        let (pa, pb, pc) = ((p - a).abs(), (p - b).abs(), (p - c).abs());
        if pa <= pb && pa <= pc {
            a
        } else if pb <= pc {
            b
        } else {
            c
        }
    };
    for y in 0..height {
        let row = raw.get(y * (stride + 1)..(y + 1) * (stride + 1))?;
        let filter = row[0];
        line.copy_from_slice(&row[1..]);
        for i in 0..stride {
            let a = if i >= channels { line[i - channels] } else { 0 };
            let up = prev[i];
            let c = if i >= channels { prev[i - channels] } else { 0 };
            let add = match filter {
                0 => 0,
                1 => a,
                2 => up,
                3 => ((u16::from(a) + u16::from(up)) >> 1) as u8,
                _ => paeth(i16::from(a), i16::from(up), i16::from(c)) as u8,
            };
            line[i] = line[i].wrapping_add(add);
        }
        for x in 0..width {
            let (o, i) = ((y * width + x) * 4, x * channels);
            pix[o..o + 3].copy_from_slice(&line[i..i + 3]);
            pix[o + 3] = if channels == 4 { line[i + 3] } else { 255 };
        }
        std::mem::swap(&mut prev, &mut line);
    }
    Some(Image { width, height, pix })
}

pub fn differs(a: &Image, b: &Image, masks: &[[i64; 4]]) -> Value {
    if a.width != b.width || a.height != b.height {
        return json!({ "x": 0, "y": 0, "width": a.width.max(b.width), "height": a.height.max(b.height) });
    }
    let masked = |x: i64, y: i64| {
        masks
            .iter()
            .any(|m| x >= m[0] && x < m[0] + m[2] && y >= m[1] && y < m[1] + m[3])
    };
    let (mut min_x, mut min_y, mut max_x, mut max_y) =
        (a.width as i64, a.height as i64, -1i64, -1i64);
    for y in 0..a.height {
        for x in 0..a.width {
            let o = (y * a.width + x) * 4;
            if a.pix[o..o + 4] != b.pix[o..o + 4] && !masked(x as i64, y as i64) {
                let (x, y) = (x as i64, y as i64);
                min_x = min_x.min(x);
                max_x = max_x.max(x);
                min_y = min_y.min(y);
                max_y = max_y.max(y);
            }
        }
    }
    if max_x < 0 {
        return Value::Null;
    }
    json!({ "x": min_x, "y": min_y, "width": max_x - min_x + 1, "height": max_y - min_y + 1 })
}

fn crc32(data: &[u8]) -> u32 {
    let mut crc = !0u32;
    for &byte in data {
        crc ^= u32::from(byte);
        for _ in 0..8 {
            crc = (crc >> 1) ^ (0xEDB8_8320 & (!(crc & 1)).wrapping_add(1));
        }
    }
    !crc
}

pub fn zip(name: &str, data: &[u8]) -> Vec<u8> {
    let crc = crc32(data);
    let size = data.len() as u32;
    let fields = |out: &mut Vec<u8>| {
        out.extend(20u16.to_le_bytes());
        out.extend(0u16.to_le_bytes());
        out.extend(0u16.to_le_bytes());
        out.extend(0u32.to_le_bytes());
        out.extend(crc.to_le_bytes());
        out.extend(size.to_le_bytes());
        out.extend(size.to_le_bytes());
        out.extend((name.len() as u16).to_le_bytes());
        out.extend(0u16.to_le_bytes());
    };
    let mut out = b"PK\x03\x04".to_vec();
    fields(&mut out);
    out.extend(name.as_bytes());
    out.extend(data);
    let central = out.len() as u32;
    out.extend(b"PK\x01\x02");
    out.extend(20u16.to_le_bytes());
    fields(&mut out);
    out.extend([0u8; 8]);
    out.extend(0u32.to_le_bytes());
    out.extend(0u32.to_le_bytes());
    out.extend(name.as_bytes());
    let length = out.len() as u32 - central;
    out.extend(b"PK\x05\x06");
    out.extend([0u8; 4]);
    out.extend(1u16.to_le_bytes());
    out.extend(1u16.to_le_bytes());
    out.extend(length.to_le_bytes());
    out.extend(central.to_le_bytes());
    out.extend(0u16.to_le_bytes());
    out
}
