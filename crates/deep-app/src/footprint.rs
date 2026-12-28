//! #1431: the app's footprint, read beside the gauges for what it owns (technical design: Numbers version 0 has to hold,
//! "The app's footprint"): its physical footprint, its heap, each long-lived cache's gauge and `unaccounted`, the rest
//! no one names, with the GPU device's own report beside them. The shell's renderer counts what it holds on the device
//! itself (`deep_shell::ui::held`), and each reading mirrors those counts into the app's gauges first.

use std::sync::Mutex;
use std::time::Instant;

use deep_canvas::gauge::{Gauge, Place};
use deep_gpu::footprint::{self, Minutes, Readers};
use deep_shell::ui::Window;
use serde_json::{json, Value};

/// The shell's glyph atlas: one texture array of glyph and label pages.
static GLYPHS: Gauge = Gauge::new(
    "Renderer::glyph_atlas", // copy-exception: a gauge's key, read in the footprint record, never drawn
    Place::Device,
    16,
    256_000_000,
);
/// The images the shell's renderers keep uploaded until the app drops them.
static IMAGES: Gauge = Gauge::new(
    "Renderer::images", // copy-exception: a gauge's key, read in the footprint record, never drawn
    Place::Device,
    16_384,
    512_000_000,
);
/// Each window's retained frame, one window's size each.
static FRAMES: Gauge = Gauge::new(
    "Native::retained", // copy-exception: a gauge's key, read in the footprint record, never drawn
    Place::Device,
    16,
    512_000_000,
);
/// Each window's drawables, the surface textures it presents through.
static DRAWABLES: Gauge = Gauge::new(
    "Native::drawables", // copy-exception: a gauge's key, read in the footprint record, never drawn
    Place::Device,
    48,
    1_024_000_000,
);
static PATHS: Gauge = Gauge::new(
    "Renderer::path_atlas", // copy-exception: a gauge's key, read in the footprint record, never drawn
    Place::Device,
    1,
    512_000_000,
);

/// Mirrors the shell's own counts of what its renderer holds on the device into the app's gauges.
pub fn mirror() {
    for (gauge, (entries, bytes)) in [&GLYPHS, &IMAGES, &FRAMES, &DRAWABLES, &PATHS]
        .into_iter()
        .zip(deep_shell::ui::held::held())
    {
        gauge.set(entries, bytes);
    }
}

/// The process's reading through `readers`, the shell's holders mirrored first.
pub fn reading(readers: Readers) -> Value {
    mirror();
    footprint::read(readers).json()
}

/// The app's reading now.
pub fn read(_window: &Window) -> Value {
    reading(footprint::SYSTEM)
}

#[cfg(target_os = "macos")]
pub fn thread_cpu_ms() -> f64 {
    let mut t = libc::timespec {
        tv_sec: 0,
        tv_nsec: 0,
    };
    unsafe { libc::clock_gettime(libc::CLOCK_THREAD_CPUTIME_ID, &mut t) };
    t.tv_sec as f64 * 1e3 + t.tv_nsec as f64 / 1e6
}

/// What `deep doctor` says on the app's socket to ask for its reading.
pub const ASK: &str = "footprint";

/// The app's own series: a reading each minute since it started, the last hour kept.
static SERIES: Mutex<Option<(Instant, Minutes)>> = Mutex::new(None);

/// Takes the app's reading once each whole minute since it started; the app's loop calls it every tick.
pub fn each_minute() {
    let Ok(mut series) = SERIES.lock() else {
        return;
    };
    let (start, minutes) = series.get_or_insert_with(|| (Instant::now(), Minutes::new(60)));
    let at = start.elapsed().as_secs_f64();
    if minutes.taken((at / 60.0) as u64) {
        return;
    }
    mirror();
    minutes.add(at, &footprint::read(footprint::SYSTEM));
}

/// The answer to `deep doctor`: a reading taken now, its last hour's minutes and their mean `unaccounted`, the void
/// minutes left out of it.
pub fn answer() -> String {
    let now = reading(footprint::SYSTEM);
    let (minutes, (mean, void)) = match SERIES.lock().ok().as_deref() {
        Some(Some((_, m))) => (m.json(), m.mean_unaccounted()),
        _ => (Value::Array(Vec::new()), (None, 0)),
    };
    json!({"reading": now, "minutes": minutes, "unaccounted_mean": mean, "void_minutes": void})
        .to_string()
}
