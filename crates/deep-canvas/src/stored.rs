use crate::canon::sha256_hex;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unread {
    Missing,
    Mismatch,
}

impl Unread {
    pub fn code(self) -> &'static str {
        match self {
            Unread::Missing => "asset_missing",
            Unread::Mismatch => "asset_mismatch",
        }
    }
}

pub fn is_name(name: &str) -> bool {
    name.len() == 64 && name.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

pub fn read(
    name: &str,
    file_named: impl FnOnce(&str) -> Option<Vec<u8>>,
) -> Result<Vec<u8>, Unread> {
    if !is_name(name) {
        return Err(Unread::Missing);
    }
    let bytes = file_named(name).ok_or(Unread::Missing)?;
    if sha256_hex(&bytes) != name {
        return Err(Unread::Mismatch);
    }
    Ok(bytes)
}
