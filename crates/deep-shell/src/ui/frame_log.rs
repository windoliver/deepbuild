use std::collections::HashMap;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use deep_gpu::counted::Wgpu;

use super::window::WindowId;

struct Drawn {
    armed: i64,
    vsync: i64,
    refresh: i64,
    pipelines: Vec<String>,
    gpu_bytes: u64,
}

static OPEN: AtomicBool = AtomicBool::new(false);
static SEQ: AtomicU64 = AtomicU64::new(0);
static HEARD: AtomicI64 = AtomicI64::new(0);
static DREW: AtomicI64 = AtomicI64::new(0);
static PEAK_GPU_BYTES: AtomicU64 = AtomicU64::new(0);
static COMPILED: AtomicUsize = AtomicUsize::new(0);
static COMPILE_NEXT: AtomicBool = AtomicBool::new(false);
static COMPILE_ASKED: AtomicBool = AtomicBool::new(false);
const HEARD_WITHIN: i64 = 100_000_000;
static GRID: Mutex<Option<(i64, i64)>> = Mutex::new(None);
// cache: entries one per window asked for a frame not yet drawn, bytes one i64 each
static ARMED: Mutex<Option<HashMap<WindowId, i64>>> = Mutex::new(None);
// cache: entries one per frame drawn and not yet presented, at most 240, bytes one Drawn each
static DRAWN: Mutex<Option<HashMap<u64, Drawn>>> = Mutex::new(None);

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

#[cfg(target_os = "macos")]
fn now_ns() -> i64 {
    (objc2_quartz_core::CACurrentMediaTime() * 1e9).round() as i64
}

#[cfg(not(target_os = "macos"))]
fn now_ns() -> i64 {
    0
}

pub fn open(path: &Path) -> std::io::Result<()> {
    let out = Arc::new(Mutex::new(BufWriter::new(File::create(path)?)));
    OPEN.store(true, Ordering::SeqCst);
    super::presentation::set_hook(Some(Arc::new(move |label, at| {
        let Some(drawn) = locked(&DRAWN).as_mut().and_then(|d| d.remove(&label)) else {
            return;
        };
        let line = serde_json::json!({
            "frame": label, "armed_ns": drawn.armed, "vsync_ns": drawn.vsync,
            "presented_ns": (at.max(0.) * 1e9).round() as i64, "refresh_ns": drawn.refresh,
            "pipelines": drawn.pipelines, "gpu_bytes": drawn.gpu_bytes,
        });
        let mut out = locked(&out);
        let _ = writeln!(out, "{line}");
        let _ = out.flush();
    })));
    Ok(())
}

pub(crate) fn logging() -> bool {
    OPEN.load(Ordering::Relaxed)
}

pub(crate) fn note_vsync(timestamp: f64, duration: f64) {
    if logging() && duration > 0. {
        *locked(&GRID) = Some((
            (timestamp * 1e9).round() as i64,
            (duration * 1e9).round() as i64,
        ));
    }
}

pub(crate) fn heard() {
    if logging() {
        HEARD.store(now_ns(), Ordering::SeqCst);
    }
}

fn armed_at(now: i64, heard: i64, drew: i64) -> i64 {
    if heard > drew && now - heard < HEARD_WITHIN {
        heard
    } else {
        now
    }
}

pub(crate) fn arm(id: WindowId) {
    if logging() {
        let at = armed_at(
            now_ns(),
            HEARD.load(Ordering::SeqCst),
            DREW.load(Ordering::SeqCst),
        );
        locked(&ARMED)
            .get_or_insert_with(HashMap::new)
            .entry(id)
            .or_insert(at);
    }
}

fn allocated(device: &Wgpu) -> u64 {
    #[cfg(target_os = "macos")]
    {
        use objc2_metal::MTLDevice as _;
        unsafe { device.as_hal::<wgpu::hal::api::Metal>() }
            .map_or(0, |hal| hal.raw_device().currentAllocatedSize() as u64)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = device;
        0
    }
}

pub fn compile_on_next_frame() {
    if !COMPILE_ASKED.swap(true, Ordering::SeqCst) {
        COMPILE_NEXT.store(true, Ordering::SeqCst);
    }
}

pub(crate) fn compiles_now() -> bool {
    COMPILE_NEXT.swap(false, Ordering::SeqCst)
}

pub fn peak_gpu_bytes() -> Option<u64> {
    Some(PEAK_GPU_BYTES.load(Ordering::Relaxed)).filter(|b| *b > 0)
}

fn first_vsync_from(armed: i64, grid: Option<(i64, i64)>) -> i64 {
    match grid {
        Some((at, every)) if every > 0 && armed <= at => at - (at - armed) / every * every,
        Some((at, every)) if every > 0 => at + (armed - at + every - 1) / every * every,
        _ => armed,
    }
}

pub(crate) fn drawing(id: WindowId, display: Duration, device: &Wgpu) {
    let gpu_bytes = allocated(device);
    PEAK_GPU_BYTES.fetch_max(gpu_bytes, Ordering::Relaxed);
    if !logging() {
        return;
    }
    let seen = COMPILED.swap(device.counts().compiled(), Ordering::SeqCst);
    let pipelines = device
        .counts()
        .compiles(seen)
        .into_iter()
        .map(|(label, _)| label)
        .collect();
    let now = now_ns();
    DREW.store(now, Ordering::SeqCst);
    let armed = locked(&ARMED)
        .as_mut()
        .and_then(|a| a.remove(&id))
        .unwrap_or(now);
    let grid = *locked(&GRID);
    let refresh = grid.map_or(display.as_nanos() as i64, |(_, every)| every);
    let seq = SEQ.fetch_add(1, Ordering::SeqCst) + 1;
    let drawn = Drawn {
        armed,
        vsync: first_vsync_from(armed, grid),
        refresh,
        pipelines,
        gpu_bytes,
    };
    let mut all = locked(&DRAWN);
    let all = all.get_or_insert_with(HashMap::new);
    all.retain(|&k, _| k + 240 > seq);
    all.insert(seq, drawn);
    super::presentation::label_next(seq);
}

#[cfg(test)]
mod tests {
    use super::{armed_at, first_vsync_from};

    #[test]
    fn a_frame_is_armed_by_the_input_that_asked_for_it_when_that_came_after_the_last_frame() {
        assert_eq!(armed_at(5_000_000, 4_000_000, 3_000_000), 4_000_000);
        assert_eq!(armed_at(5_000_000, 2_000_000, 3_000_000), 5_000_000);
        assert_eq!(armed_at(200_000_000, 50_000_000, 0), 200_000_000);
    }

    #[test]
    fn a_frame_is_due_at_the_first_vsync_at_or_after_its_arming() {
        let grid = Some((1_000, 100));
        assert_eq!(first_vsync_from(1_000, grid), 1_000);
        assert_eq!(first_vsync_from(1_001, grid), 1_100);
        assert_eq!(first_vsync_from(1_250, grid), 1_300);
        assert_eq!(first_vsync_from(950, grid), 1_000);
        assert_eq!(first_vsync_from(800, grid), 800);
        assert_eq!(first_vsync_from(777, None), 777);
    }
}
