//! Issue #377: a GPU-layer view in the window. The view's slots are textures on the app's one
//! device (#4382), which the shell samples in place, in scene order, so whatever paints after it
//! (the question card among them) draws over it; the shell reports which of its frames sample each
//! slot and when each completes, and this hands those reports to every live view's ring, which
//! releases a slot only once the shell's frame is done reading it.
//!
//! The UI thread spends only the latch and one paint call here; rendering, encoding and the copy
//! path's read-back run on the render thread.

use std::sync::{Mutex, Once};

use deep_gpu::view::Ui;
use deep_shell::ui::gpu_surfaces::{set_hook, Event};
use deep_shell::ui::{layer_colorspace, Bounds, Pixels, Window};

// cache: entries one per live GPU-layer view, bytes one view handle each
static VIEWS: Mutex<Vec<Ui>> = Mutex::new(Vec::new());
static HOOK: Once = Once::new();

pub fn watch(ui: &Ui) {
    HOOK.call_once(install);
    VIEWS
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .push(ui.clone());
}

/// Stops routing reports to `ui`, whose view is gone.
pub fn unwatch(ui: &Ui) {
    VIEWS
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .retain(|v| !v.is(ui));
}

fn install() {
    set_hook(Some(std::sync::Arc::new(|event| {
        let views = VIEWS.lock().unwrap_or_else(|e| e.into_inner());
        for ui in views.iter() {
            match &event {
                Event::Encoded { frame, surfaces } => ui.committed(*frame, surfaces),
                Event::Completed { frame, gpu_ns } => ui.completed(*frame, *gpu_ns),
            }
        }
    })));
}

/// Paints the view's newest ready slot over `bounds`; returns the frame it shows.
pub fn paint(ui: &Ui, bounds: Bounds<Pixels>, window: &mut Window) -> Option<u64> {
    let (shown, frame) = ui.latch()?;
    window.paint_surface(bounds, &shown);
    Some(frame)
}

/// #177: latches the view's newest slot as [`paint`] does, but leaves `bounds` transparent in its
/// place, so the window stays clear over a live view's HDR surface beneath it; whatever paints
/// after it (the question card, overlays) draws over that as usual. The slot isn't sampled, so it
/// frees on the next latch. Returns the frame it shows.
pub fn paint_clear(ui: &Ui, bounds: Bounds<Pixels>, window: &mut Window) -> Option<u64> {
    let (_, frame) = ui.latch()?;
    window.paint_clear(bounds);
    Some(frame)
}

/// The frame a window drew since `layer_colorspace::read_next_frame`, as RGBA.
pub fn take_frame() -> Option<image::RgbaImage> {
    let frame = layer_colorspace::take_frame()?;
    let mut rgba = frame.bgra;
    deep_gpu::surface::swap_red_blue(&mut rgba);
    image::RgbaImage::from_raw(frame.width, frame.height, rgba)
}
