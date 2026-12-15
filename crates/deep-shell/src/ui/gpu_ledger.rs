use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Instant;

static COMMITTED: AtomicU64 = AtomicU64::new(0);
static COMPLETED: AtomicU64 = AtomicU64::new(0);
static GPU_NS: AtomicU64 = AtomicU64::new(0);
static SUBMITTED: [AtomicU64; Submission::ALL.len()] =
    [const { AtomicU64::new(0) }; Submission::ALL.len()];
static MAIN_ONLY: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Ledger {
    pub committed: u64,
    pub completed: u64,
    pub gpu_ns: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Submission {
    Frame,
    Copy,
    Present,
    PresentAgain,
    ReadBack,
    OffscreenRead,
}

impl Submission {
    const ALL: [Submission; 6] = [
        Submission::Frame,
        Submission::Copy,
        Submission::Present,
        Submission::PresentAgain,
        Submission::ReadBack,
        Submission::OffscreenRead,
    ];

    fn name(self) -> &'static str {
        match self {
            Submission::Frame => "frame",
            Submission::Copy => "copy",
            Submission::Present => "present",
            Submission::PresentAgain => "present_again",
            Submission::ReadBack => "read_back",
            Submission::OffscreenRead => "offscreen_read",
        }
    }
}

pub fn read() -> Ledger {
    Ledger {
        committed: COMMITTED.load(Ordering::SeqCst),
        completed: COMPLETED.load(Ordering::SeqCst),
        gpu_ns: GPU_NS.load(Ordering::SeqCst),
    }
}

pub fn submitted() -> Vec<(&'static str, u64)> {
    Submission::ALL
        .iter()
        .map(|s| (s.name(), SUBMITTED[*s as usize].load(Ordering::SeqCst)))
        .collect()
}

pub fn plant_main_only() {
    MAIN_ONLY.store(true, Ordering::SeqCst);
}

pub(super) fn submit(
    queue: &wgpu::Queue,
    submission: Submission,
    work: wgpu::CommandBuffer,
    done: impl FnOnce(u64) + Send + 'static,
) {
    queue.submit([work]);
    let counted = submission == Submission::Frame || !MAIN_ONLY.load(Ordering::SeqCst);
    if counted {
        COMMITTED.fetch_add(1, Ordering::SeqCst);
    }
    SUBMITTED[submission as usize].fetch_add(1, Ordering::SeqCst);
    let submitted = Instant::now();
    queue.on_submitted_work_done(move || {
        let gpu_ns = submitted.elapsed().as_nanos() as u64;
        if counted {
            GPU_NS.fetch_add(gpu_ns, Ordering::SeqCst);
            COMPLETED.fetch_add(1, Ordering::SeqCst);
        }
        done(gpu_ns);
    });
}
