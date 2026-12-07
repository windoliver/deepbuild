use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, RwLock};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Event {
    Encoded { frame: u64, surfaces: Vec<u64> },
    Completed { frame: u64, gpu_ns: u64 },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Planted {
    None = 0,
    DividesAlpha = 1,
    AfterScene = 2,
}

pub type Hook = Arc<dyn Fn(Event) + Send + Sync>;

static HOOK: RwLock<Option<Hook>> = RwLock::new(None);
static PLANTED: AtomicU8 = AtomicU8::new(Planted::None as u8);
static NEXT_FRAME: AtomicU64 = AtomicU64::new(1);

pub fn set_hook(hook: Option<Hook>) {
    let mut guard = HOOK.write().unwrap_or_else(|e| e.into_inner());
    let old = std::mem::replace(&mut *guard, hook);
    drop(guard);
    drop(old);
}

pub fn plant(planted: Planted) {
    PLANTED.store(planted as u8, Ordering::SeqCst);
}

pub(super) fn planted() -> Planted {
    match PLANTED.load(Ordering::SeqCst) {
        1 => Planted::DividesAlpha,
        2 => Planted::AfterScene,
        _ => Planted::None,
    }
}

fn hook() -> Option<Hook> {
    HOOK.read().unwrap_or_else(|e| e.into_inner()).clone()
}

pub(super) fn has_hook() -> bool {
    hook().is_some()
}

pub(super) fn next_frame() -> u64 {
    NEXT_FRAME.fetch_add(1, Ordering::SeqCst)
}

pub(super) fn report(event: Event) {
    if let Some(hook) = hook() {
        hook(event);
    }
}
