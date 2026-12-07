use std::sync::atomic::{AtomicU64, Ordering};

static COMMITTED: AtomicU64 = AtomicU64::new(0);
static COMPLETED: AtomicU64 = AtomicU64::new(0);
static GPU_NS: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Ledger {
    pub committed: u64,
    pub completed: u64,
    pub gpu_ns: u64,
}

pub fn read() -> Ledger {
    Ledger {
        committed: COMMITTED.load(Ordering::SeqCst),
        completed: COMPLETED.load(Ordering::SeqCst),
        gpu_ns: GPU_NS.load(Ordering::SeqCst),
    }
}

pub(super) fn committed() {
    COMMITTED.fetch_add(1, Ordering::SeqCst);
}

pub(super) fn completed(gpu_ns: u64) {
    GPU_NS.fetch_add(gpu_ns, Ordering::SeqCst);
    COMPLETED.fetch_add(1, Ordering::SeqCst);
}
