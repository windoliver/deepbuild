pub(crate) const SIGNATURE: [u8; 8] = [137, 80, 78, 71, 13, 10, 26, 10];

pub(crate) struct Chunks<'b> {
    pub head: &'b [u8],
    pub palette: &'b [u8],
    pub data: Vec<u8>,
}

pub(crate) fn chunks(bytes: &[u8]) -> Option<Chunks<'_>> {
    if bytes.get(..8)? != SIGNATURE {
        return None;
    }
    let mut at = 8;
    let mut out = Chunks {
        head: &[],
        palette: &[],
        data: Vec::new(),
    };
    loop {
        let len = u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as usize;
        let body = bytes.get(at + 8..(at + 8).checked_add(len)?)?;
        match bytes.get(at + 4..at + 8)? {
            b"IHDR" => out.head = body,
            b"PLTE" => out.palette = body,
            b"IDAT" => out.data.extend_from_slice(body),
            b"IEND" => return (out.head.len() == 13).then_some(out),
            _ => {}
        }
        at += 12 + len;
    }
}

pub(crate) fn paeth(a: u8, b: u8, c: u8) -> u8 {
    let p = i16::from(a) + i16::from(b) - i16::from(c);
    let (pa, pb, pc) = (
        (p - i16::from(a)).abs(),
        (p - i16::from(b)).abs(),
        (p - i16::from(c)).abs(),
    );
    if pa <= pb && pa <= pc {
        a
    } else if pb <= pc {
        b
    } else {
        c
    }
}

pub(crate) fn pixels(data: &[u8], rows: usize, stride: usize, bpp: usize) -> Option<Vec<u8>> {
    let size = rows.checked_mul(stride + 1)?;
    let options = zune_inflate::DeflateOptions::default()
        .set_limit(size)
        .set_size_hint(size);
    let raw = zune_inflate::DeflateDecoder::new_with_options(data, options)
        .decode_zlib()
        .ok()?;
    if raw.len() != size {
        return None;
    }
    let mut out = vec![0u8; rows * stride];
    for r in 0..rows {
        let line = &raw[r * (stride + 1)..(r + 1) * (stride + 1)];
        for i in 0..stride {
            let a = if i >= bpp {
                out[r * stride + i - bpp]
            } else {
                0
            };
            let b = if r > 0 { out[(r - 1) * stride + i] } else { 0 };
            let c = if r > 0 && i >= bpp {
                out[(r - 1) * stride + i - bpp]
            } else {
                0
            };
            let x = line[i + 1];
            out[r * stride + i] = match line[0] {
                0 => x,
                1 => x.wrapping_add(a),
                2 => x.wrapping_add(b),
                3 => x.wrapping_add(((u16::from(a) + u16::from(b)) / 2) as u8),
                4 => x.wrapping_add(paeth(a, b, c)),
                _ => return None,
            };
        }
    }
    Some(out)
}
