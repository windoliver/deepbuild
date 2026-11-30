use std::path::{Path, PathBuf};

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

pub fn read(root: &Path, name: &str) -> Result<Vec<u8>, Unread> {
    checked(name, |name| root.join(&name[..2]).join(&name[2..]))
}

pub fn read_flat(root: &Path, name: &str) -> Result<Vec<u8>, Unread> {
    checked(name, |name| root.join(name))
}

fn checked(name: &str, file: impl FnOnce(&str) -> PathBuf) -> Result<Vec<u8>, Unread> {
    if !is_name(name) {
        return Err(Unread::Missing);
    }
    let bytes = std::fs::read(file(name)).map_err(|_| Unread::Missing)?;
    if sha256_hex(&bytes) != name {
        return Err(Unread::Mismatch);
    }
    Ok(bytes)
}
