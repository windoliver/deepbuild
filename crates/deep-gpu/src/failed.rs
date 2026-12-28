use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::Mutex;
use std::thread::ThreadId;

#[cfg(target_os = "macos")]
use crate::device::Backend;
use crate::device::Device;

const UNCLAIMED: usize = 64;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FailedBuffer {
    pub submission: u64,
    pub index: usize,
    pub of: usize,
    pub poll: u32,
    pub label: Option<String>,
    pub error: String,
    pub thread: Option<ThreadId>,
}

impl FailedBuffer {
    pub fn describe(&self) -> String {
        format!(
            "native command buffer {} of {} ({}) failed: {}",
            self.index + 1,
            self.of,
            self.label.as_deref().unwrap_or("unlabelled"),
            self.error
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    Completed,
    Error,
    Running,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PlantedBuffer {
    pub label: String,
    pub statuses: Vec<Status>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Check {
    Every,
    TrustsWorkDone,
    FreesAbandonedAtOnce,
    LastBufferOnly,
    FenceOnly,
    StopsAtFirstUnfinished,
}

const CHECKS: [Check; 6] = [
    Check::Every,
    Check::TrustsWorkDone,
    Check::FreesAbandonedAtOnce,
    Check::LastBufferOnly,
    Check::FenceOnly,
    Check::StopsAtFirstUnfinished,
];

static CHECK: AtomicU8 = AtomicU8::new(0);

pub fn plant_check(check: Check) {
    let at = CHECKS.iter().position(|c| *c == check).unwrap_or(0);
    CHECK.store(at as u8, Ordering::Relaxed);
}

pub fn check() -> Check {
    CHECKS[usize::from(CHECK.load(Ordering::Relaxed))]
}

#[derive(Default)]
pub struct Unclaimed(Mutex<Vec<FailedBuffer>>);

#[cfg(target_os = "macos")]
fn metal(device: &Device) -> Option<impl std::ops::Deref<Target = wgpu::hal::metal::Device> + '_> {
    if device.backend != Backend::Gpu {
        return None;
    }
    unsafe { device.device.as_hal::<wgpu::hal::api::Metal>() }
}

#[cfg(target_os = "macos")]
fn taken(hal: &wgpu::hal::metal::Device) -> impl Iterator<Item = FailedBuffer> {
    hal.take_failed().into_iter().map(|f| FailedBuffer {
        submission: f.value,
        index: f.index,
        of: f.of,
        poll: f.poll,
        label: f.label,
        error: f.error,
        thread: f.thread,
    })
}

pub fn take_first(device: &wgpu::Device) -> Option<FailedBuffer> {
    #[cfg(target_os = "macos")]
    if let Some(hal) = unsafe { device.as_hal::<wgpu::hal::api::Metal>() } {
        return taken(&hal).next();
    }
    let _ = device;
    None
}

pub fn last_submission(device: &Device) -> u64 {
    #[cfg(target_os = "macos")]
    if device.backend == Backend::Gpu {
        return wgpu::hal::metal::last_submitted();
    }
    let _ = device;
    0
}

pub fn claim(device: &Device, ours: impl Fn(&FailedBuffer) -> bool) -> Vec<FailedBuffer> {
    let mut unclaimed = device.unclaimed.0.lock().unwrap_or_else(|e| e.into_inner());
    #[cfg(target_os = "macos")]
    if let Some(hal) = metal(device) {
        unclaimed.extend(taken(&hal));
    }
    let (claimed, left): (Vec<_>, Vec<_>) = unclaimed.drain(..).partition(ours);
    let skip = left.len().saturating_sub(UNCLAIMED);
    unclaimed.extend(left.into_iter().skip(skip));
    claimed
}

pub fn plant_next_submission(device: &Device, buffers: &[PlantedBuffer]) {
    #[cfg(target_os = "macos")]
    if let Some(hal) = metal(device) {
        use wgpu::hal::metal::{Planted, PlantedBuffer as Hal, Reads};
        hal.plant_reads(match check() {
            Check::LastBufferOnly => Reads::Last,
            Check::FenceOnly => Reads::Fence,
            Check::StopsAtFirstUnfinished => Reads::UntilUnfinished,
            _ => Reads::Every,
        });
        hal.plant_next_submission(
            buffers
                .iter()
                .map(|b| Hal {
                    label: b.label.clone(),
                    statuses: b
                        .statuses
                        .iter()
                        .map(|s| match s {
                            Status::Completed => Planted::Real,
                            Status::Error => Planted::Error,
                            Status::Running => Planted::Running,
                        })
                        .collect(),
                })
                .collect(),
        );
    }
    let _ = (device, buffers);
}
