use wasmparser::{Parser, Payload};

use super::OFFSETS;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Entry {
    pub rewritten: u32,
    pub written: u32,
    pub copy: u32,
    pub raise: u32,
}

pub fn offsets(bytes: &[u8]) -> Vec<Entry> {
    let mut out = Vec::new();
    for payload in Parser::new(0).parse_all(bytes) {
        let Ok(Payload::CustomSection(c)) = payload else {
            continue;
        };
        if c.name() != OFFSETS {
            continue;
        }
        let mut r = wasmparser::BinaryReader::new(c.data(), 0);
        let n = r.read_var_u32().unwrap_or(0);
        for _ in 0..n {
            let mut next = || r.read_var_u32().ok();
            match (next(), next(), next(), next()) {
                (Some(rewritten), Some(written), Some(copy), Some(raise)) => out.push(Entry {
                    rewritten,
                    written,
                    copy,
                    raise,
                }),
                _ => break,
            }
        }
    }
    out
}
pub fn locate(map: &[Entry], offset: u32, written: bool, raised: bool) -> u32 {
    let e = match map.binary_search_by_key(&offset, |e| e.rewritten) {
        Ok(i) => map[i],
        Err(0) => return offset,
        Err(i) => map[i - 1],
    };
    match (written, raised) {
        (true, _) => e.written,
        (false, true) if e.raise != 0 => e.raise,
        (false, true) => offset,
        (false, false) => e.copy,
    }
}
