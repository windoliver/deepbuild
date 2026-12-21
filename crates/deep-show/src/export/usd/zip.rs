use serde_json::Value;

use super::unwritable;

const ALIGN: usize = 64;
const PADDING: u16 = 0x1986;
const DATE: u16 = 0x21;

pub(super) fn stored(files: &[(&str, &[u8])], unaligned: Option<usize>) -> Result<Vec<u8>, Value> {
    let word = |n: usize| {
        u32::try_from(n)
            .map(u32::to_le_bytes)
            .map_err(|_| unwritable("a USDZ member past 4 GB"))
    };
    let (mut out, mut central) = (Vec::new(), Vec::new());
    for (k, (name, data)) in files.iter().enumerate() {
        let offset = out.len();
        let mut pad = (ALIGN - (offset + 30 + name.len()) % ALIGN) % ALIGN;
        if (1..4).contains(&pad) {
            pad += ALIGN;
        }
        if unaligned == Some(k) {
            pad = if pad == 0 { 5 } else { pad + 1 };
        }
        let crc = crc32fast::hash(data);
        let head = |central: bool, extra: usize| -> Result<Vec<u8>, Value> {
            let mut h = Vec::new();
            h.extend(
                match central {
                    true => 0x0201_4b50u32,
                    false => 0x0403_4b50,
                }
                .to_le_bytes(),
            );
            if central {
                h.extend(20u16.to_le_bytes());
            }
            h.extend(20u16.to_le_bytes());
            h.extend([0u8; 4]);
            h.extend(0u16.to_le_bytes());
            h.extend(DATE.to_le_bytes());
            h.extend(crc.to_le_bytes());
            h.extend(word(data.len())?);
            h.extend(word(data.len())?);
            h.extend((name.len() as u16).to_le_bytes());
            h.extend((extra as u16).to_le_bytes());
            if central {
                h.extend([0u8; 10]);
                h.extend(word(offset)?);
            }
            h.extend(name.as_bytes());
            Ok(h)
        };
        out.extend(head(false, pad)?);
        if pad > 0 {
            out.extend(PADDING.to_le_bytes());
            out.extend(((pad - 4) as u16).to_le_bytes());
            out.extend(std::iter::repeat_n(0u8, pad - 4));
        }
        out.extend_from_slice(data);
        central.extend(head(true, 0)?);
    }
    let (at, size) = (word(out.len())?, word(central.len())?);
    let n = (files.len() as u16).to_le_bytes();
    out.extend(central);
    out.extend(0x0605_4b50u32.to_le_bytes());
    out.extend([0u8; 4]);
    out.extend(n);
    out.extend(n);
    out.extend(size);
    out.extend(at);
    out.extend(0u16.to_le_bytes());
    Ok(out)
}
