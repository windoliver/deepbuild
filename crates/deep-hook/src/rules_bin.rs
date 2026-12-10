use std::fs;
use std::path::Path;

use deep_contracts::Value;
use ring::digest::{digest, SHA256};

const MAGIC: &[u8; 8] = b"DEEPRULE";
const VERSION: u32 = 1;
const HEAD: usize = 44;
const SUM: usize = 32;
const DEPTH: usize = 256;

pub(crate) fn current(dir: &Path, json: &[u8]) -> Option<Value> {
    let bytes = mapped(&dir.join("rules.bin"))?;
    let (signed, sum) = bytes.split_at(bytes.len().checked_sub(SUM)?);
    if signed.len() < HEAD
        || &signed[..8] != MAGIC
        || u32::from_le_bytes(signed[8..12].try_into().ok()?) != VERSION
        || digest(&SHA256, signed).as_ref() != sum
    {
        return None;
    }
    if !cfg!(feature = "plant-stale-rules-bin")
        && digest(&SHA256, json).as_ref() != &signed[12..HEAD]
    {
        return None;
    }
    let mut at = HEAD;
    let tree = value(signed, &mut at, 0)?;
    (at == signed.len()).then_some(tree)
}

fn take<'a>(bytes: &'a [u8], at: &mut usize, n: usize) -> Option<&'a [u8]> {
    let slice = bytes.get(*at..at.checked_add(n)?)?;
    *at += n;
    Some(slice)
}

fn count(bytes: &[u8], at: &mut usize) -> Option<usize> {
    usize::try_from(u32::from_le_bytes(take(bytes, at, 4)?.try_into().ok()?)).ok()
}

fn text(bytes: &[u8], at: &mut usize) -> Option<String> {
    let n = count(bytes, at)?;
    std::str::from_utf8(take(bytes, at, n)?)
        .ok()
        .map(str::to_string)
}

fn value(bytes: &[u8], at: &mut usize, depth: usize) -> Option<Value> {
    if depth > DEPTH {
        return None;
    }
    let tag = *take(bytes, at, 1)?.first()?;
    Some(match tag {
        0 => Value::Null,
        1 => Value::Bool(true),
        2 => Value::Bool(false),
        3 => Value::Number(f64::from_le_bytes(take(bytes, at, 8)?.try_into().ok()?)),
        4 => Value::String(text(bytes, at)?),
        5 => Value::Array(
            (0..count(bytes, at)?)
                .map(|_| value(bytes, at, depth + 1))
                .collect::<Option<_>>()?,
        ),
        6 => Value::Object(
            (0..count(bytes, at)?)
                .map(|_| Some((text(bytes, at)?, value(bytes, at, depth + 1)?)))
                .collect::<Option<_>>()?,
        ),
        _ => return None,
    })
}

#[cfg(unix)]
struct Map {
    at: *mut u8,
    len: usize,
}

#[cfg(unix)]
impl std::ops::Deref for Map {
    type Target = [u8];
    fn deref(&self) -> &[u8] {
        unsafe { std::slice::from_raw_parts(self.at, self.len) }
    }
}

#[cfg(unix)]
impl Drop for Map {
    fn drop(&mut self) {
        unsafe { munmap(self.at, self.len) };
    }
}

#[cfg(unix)]
extern "C" {
    fn mmap(addr: *mut u8, len: usize, prot: i32, flags: i32, fd: i32, offset: i64) -> *mut u8;
    fn munmap(addr: *mut u8, len: usize) -> i32;
}

#[cfg(unix)]
fn mapped(path: &Path) -> Option<Map> {
    use std::os::fd::AsRawFd;
    const PROT_READ: i32 = 1;
    const MAP_PRIVATE: i32 = 2;
    let file = fs::File::open(path).ok()?;
    let len = usize::try_from(file.metadata().ok()?.len())
        .ok()
        .filter(|n| *n > 0)?;
    let at = unsafe {
        mmap(
            std::ptr::null_mut(),
            len,
            PROT_READ,
            MAP_PRIVATE,
            file.as_raw_fd(),
            0,
        )
    };
    (at as isize != -1).then_some(Map { at, len })
}

#[cfg(not(unix))]
fn mapped(path: &Path) -> Option<Vec<u8>> {
    fs::read(path).ok()
}

pub(crate) fn read(dir: &Path, text: &str) -> Result<Value, String> {
    current(dir, text.as_bytes()).map_or_else(
        || deep_contracts::parse(text).map_err(|_| "isn't JSON".to_string()),
        Ok,
    )
}
