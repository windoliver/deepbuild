const PNG: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
const KTX2: [u8; 12] = [
    0xAB, b'K', b'T', b'X', b' ', b'2', b'0', 0xBB, 0x0D, 0x0A, 0x1A, 0x0A,
];

fn u16_be(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from(u16::from_be_bytes(
        b.get(at..at + 2)?.try_into().ok()?,
    )))
}

fn u32_be(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(b.get(at..at + 4)?.try_into().ok()?))
}

fn u32_le(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?))
}

fn u24_le(b: &[u8], at: usize) -> Option<u32> {
    let t = b.get(at..at + 3)?;
    Some(u32::from(t[0]) | (u32::from(t[1]) << 8) | (u32::from(t[2]) << 16))
}

fn jpeg_size(b: &[u8]) -> Option<[u32; 2]> {
    let mut at = 2;
    loop {
        if *b.get(at)? != 0xFF {
            return None;
        }
        let marker = *b.get(at + 1)?;
        match marker {
            0xFF => at += 1,
            0x01 | 0xD0..=0xD9 => at += 2,
            0xC0..=0xCF if ![0xC4, 0xC8, 0xCC].contains(&marker) => {
                return Some([u16_be(b, at + 7)?, u16_be(b, at + 5)?]);
            }
            _ => at += 2 + u16_be(b, at + 2)? as usize,
        }
    }
}

fn webp_size(b: &[u8]) -> Option<[u32; 2]> {
    match b.get(12..16)? {
        b"VP8 " if b.get(23..26)? == [0x9D, 0x01, 0x2A] => {
            let side = |at| Some(u32_le(b, at)? & 0x3FFF);
            Some([side(26)?, side(28)?])
        }
        b"VP8L" if *b.get(20)? == 0x2F => {
            let bits = u32_le(b, 21)?;
            Some([(bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1])
        }
        b"VP8X" => Some([u24_le(b, 24)? + 1, u24_le(b, 27)? + 1]),
        _ => None,
    }
}

pub(super) fn format_and_size(b: &[u8]) -> Option<(&'static str, [u32; 2])> {
    if b.starts_with(&PNG) && b.get(12..16)? == b"IHDR" {
        Some(("png", [u32_be(b, 16)?, u32_be(b, 20)?]))
    } else if b.starts_with(&KTX2) {
        Some(("ktx2", [u32_le(b, 20)?, u32_le(b, 24)?]))
    } else if b.starts_with(&[0xFF, 0xD8]) {
        Some(("jpeg", jpeg_size(b)?))
    } else if b.starts_with(b"RIFF") && b.get(8..12)? == b"WEBP" {
        Some(("webp", webp_size(b)?))
    } else {
        None
    }
}
