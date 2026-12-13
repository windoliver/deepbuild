#![cfg(not(target_arch = "wasm32"))]

use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Instant;

static SYSTEM_FALLBACK: AtomicBool = AtomicBool::new(false);
// cache: entries 11, bytes 1_000
static FROM_SYSTEM: Mutex<Vec<(&str, &str)>> = Mutex::new(Vec::new());

const SYSTEM_CJK: &str = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf";
const CHECKOUT_FONTS: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../deep-text/fonts");

fn folder() -> PathBuf {
    let exe = std::env::current_exe().ok();
    let resolved = exe.as_ref().and_then(|exe| exe.canonicalize().ok());
    [exe, resolved]
        .into_iter()
        .flatten()
        .filter_map(|exe| Some(exe.parent()?.to_path_buf()))
        .flat_map(|dir| [dir.join("fonts"), dir.join("../Resources/fonts")])
        .find(|dir| dir.is_dir())
        .unwrap_or_else(|| PathBuf::from(CHECKOUT_FONTS))
}

fn map(path: &Path) -> Option<&'static [u8]> {
    let file = File::open(path).ok()?;
    let mapped = unsafe { memmap2::Mmap::map(&file) }.ok()?;
    // fixed: one mapped file per bundled face, at its first read
    Some(&Box::leak(Box::new(mapped))[..])
}

pub fn read(file: &str) -> Option<&'static [u8]> {
    static FOLDER: OnceLock<PathBuf> = OnceLock::new();
    let found = map(&FOLDER.get_or_init(folder).join(file));
    if found.is_some()
        || !SYSTEM_FALLBACK.load(Ordering::Relaxed)
        || !file.starts_with("NotoSansSC")
    {
        return found;
    }
    let bytes = map(Path::new(SYSTEM_CJK))?;
    let face = deep_text::FACES.iter().find(|f| f.file == file)?;
    FROM_SYSTEM
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .push((face.file, SYSTEM_CJK));
    Some(bytes)
}

pub fn plant_system_fallback(on: bool) {
    SYSTEM_FALLBACK.store(on, Ordering::Relaxed);
}

pub fn system_path(file: &str) -> Option<&'static str> {
    FROM_SYSTEM
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .iter()
        .find(|(f, _)| *f == file)
        .map(|(_, path)| *path)
}

pub fn clock_ms() -> f64 {
    static START: OnceLock<Instant> = OnceLock::new();
    START.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.
}

#[ctor::ctor(unsafe)]
fn install() {
    deep_text::set_reader(read, clock_ms);
}
