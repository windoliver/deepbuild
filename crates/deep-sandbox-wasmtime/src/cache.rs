use std::cell::RefCell;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use sha2::{Digest, Sha256};
use wasmtime::{Engine, Module};

use crate::{Faults, Program, Tier, COMPILES, CRANELIFT};

const MAGIC: &[u8; 8] = b"deepwsm1";
const MOST_ENTRIES: usize = 256;
const MOST_BYTES: usize = 1 << 30;

pub(crate) struct Key<'a> {
    pub bytes: &'a [u8],
    pub pages: Option<u64>,
    pub faults: Faults,
    pub written: bool,
    pub tier: Tier,
}

struct Entry {
    sample: u64,
    bytes: Arc<[u8]>,
    pages: Option<u64>,
    faults: Faults,
    written: bool,
    tier: Tier,
    program: Program,
    size: usize,
    used: u64,
}

impl Entry {
    fn holds(&self, sample: u64, key: &Key) -> bool {
        self.sample == sample
            && self.pages == key.pages
            && self.faults == key.faults
            && self.written == key.written
            && self.tier == key.tier
            && *self.bytes == *key.bytes
    }
}

#[derive(Default)]
struct Kept {
    entries: Vec<Entry>,
    bytes: usize,
    tick: u64,
    generation: u64,
}

impl Kept {
    fn find(&mut self, sample: u64, key: &Key) -> Option<Program> {
        self.tick += 1;
        let tick = self.tick;
        let e = self.entries.iter_mut().find(|e| e.holds(sample, key))?;
        e.used = tick;
        Some(e.program.clone())
    }

    fn put(&mut self, sample: u64, key: &Key, program: &Program) {
        let size = program.size();
        self.tick += 1;
        self.bytes += size;
        self.entries.push(Entry {
            sample,
            bytes: program.source(),
            pages: key.pages,
            faults: key.faults,
            written: key.written,
            tier: key.tier,
            program: program.clone(),
            size,
            used: self.tick,
        });
        while self.entries.len() > 1
            && (self.entries.len() > MOST_ENTRIES || self.bytes > MOST_BYTES)
        {
            let Some(oldest) = (0..self.entries.len()).min_by_key(|&i| self.entries[i].used) else {
                break;
            };
            let gone = self.entries.swap_remove(oldest);
            self.bytes -= gone.size;
        }
    }

    fn clear(&mut self) {
        self.entries.clear();
        self.bytes = 0;
    }
}

static GENERATION: AtomicU64 = AtomicU64::new(0);

// cache: entries 256, bytes 1_073_741_824
static PROGRAMS: Mutex<Kept> = Mutex::new(Kept {
    entries: Vec::new(),
    bytes: 0,
    tick: 0,
    generation: 0,
});

thread_local! {
    // cache: entries 256, bytes 1_073_741_824
    static THREAD: RefCell<Kept> = RefCell::default();
}

fn sample(bytes: &[u8]) -> u64 {
    let mut h = DefaultHasher::new();
    bytes.len().hash(&mut h);
    let edge = bytes.len().min(4096);
    h.write(&bytes[..edge]);
    h.write(&bytes[bytes.len() - edge..]);
    for b in bytes.iter().step_by(4093) {
        h.write_u8(*b);
    }
    h.finish()
}

pub(crate) fn kept(
    key: Key,
    make: impl FnOnce() -> Result<Program, String>,
) -> Result<Program, String> {
    let sample = sample(key.bytes);
    let generation = GENERATION.load(Ordering::Acquire);
    let local = THREAD.with(|t| {
        let mut t = t.borrow_mut();
        if t.generation != generation {
            t.clear();
            t.generation = generation;
        }
        t.find(sample, &key)
    });
    if let Some(p) = local {
        return Ok(p);
    }
    COMPILES.fetch_add(1, Ordering::Relaxed);
    let shared = PROGRAMS
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .find(sample, &key);
    let program = match shared {
        Some(p) => p,
        None => {
            let p = make()?;
            PROGRAMS
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .put(sample, &key, &p);
            p
        }
    };
    THREAD.with(|t| t.borrow_mut().put(sample, &key, &program));
    Ok(program)
}

pub(crate) fn drop_all() {
    GENERATION.fetch_add(1, Ordering::AcqRel);
    PROGRAMS
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .clear();
    THREAD.with(|t| t.borrow_mut().clear());
}

fn dir() -> Option<PathBuf> {
    std::env::var_os("DEEP_WASM_CACHE_DIR")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| Path::new(&h).join(".deepbuild/cache/wasm")))
}

fn key_of(engine: &Engine, sized: &[u8]) -> [u8; 32] {
    let mut fingerprint = DefaultHasher::new();
    engine
        .precompile_compatibility_hash()
        .hash(&mut fingerprint);
    let mut d = Sha256::new();
    d.update(sized);
    d.update(crate::WASMTIME.as_bytes());
    d.update(fingerprint.finish().to_le_bytes());
    d.update(std::env::consts::ARCH.as_bytes());
    d.update(std::env::consts::OS.as_bytes());
    d.finalize().into()
}

pub(crate) fn module(engine: &Engine, sized: &[u8], skips_digest: bool) -> Result<Module, String> {
    let key = key_of(engine, sized);
    let path = dir().map(|d| {
        let name: String = key.iter().map(|b| format!("{b:02x}")).collect();
        d.join(format!("{name}.cwasm"))
    });
    if let Some(m) = path
        .as_ref()
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|file| verified(engine, &file, &key, skips_digest))
    {
        return Ok(m);
    }
    CRANELIFT.fetch_add(1, Ordering::Relaxed);
    let module = Module::new(engine, sized).map_err(|e| e.to_string())?;
    if let Some(p) = &path {
        store(p, &key, &module);
    }
    Ok(module)
}

fn verified(engine: &Engine, file: &[u8], key: &[u8; 32], skips_digest: bool) -> Option<Module> {
    let rest = file.strip_prefix(MAGIC.as_slice())?;
    let rest = rest.strip_prefix(crate::WASMTIME.as_bytes())?;
    let (named, rest) = rest.split_at_checked(32)?;
    let (digest, payload) = rest.split_at_checked(32)?;
    if (!skips_digest && named != key) || digest != Sha256::digest(payload).as_slice() {
        return None;
    }
    unsafe { Module::deserialize(engine, payload) }.ok()
}

fn store(path: &Path, key: &[u8; 32], module: &Module) {
    static PARTS: AtomicU64 = AtomicU64::new(0);
    let Ok(payload) = module.serialize() else {
        return;
    };
    let Some(dir) = path.parent() else { return };
    if std::fs::create_dir_all(dir).is_err() {
        return;
    }
    let mut file = Vec::with_capacity(MAGIC.len() + crate::WASMTIME.len() + 64 + payload.len());
    file.extend_from_slice(MAGIC);
    file.extend_from_slice(crate::WASMTIME.as_bytes());
    file.extend_from_slice(key);
    file.extend_from_slice(&Sha256::digest(&payload));
    file.extend_from_slice(&payload);
    let part = path.with_extension(format!(
        "{}-{}.part",
        std::process::id(),
        PARTS.fetch_add(1, Ordering::Relaxed)
    ));
    if std::fs::write(&part, &file).is_err() || std::fs::rename(&part, path).is_err() {
        let _ = std::fs::remove_file(&part);
    }
}
