//! DeepBuild patch (windoliver/deepbuild#4281): what the window's frame path reports, and, in a
//! `test-faults` build only, the faults and planted wrong programs its tests drive: a removed
//! device, a resize whose buffers can't be resized, and `DEEP_4281_PLANT`.

use std::sync::atomic::{AtomicU64, Ordering};

use gpui::{DevicePixels, Size};
use gpui_util::ResultExt;
use windows::Win32::{
    Foundation::HWND,
    Graphics::{Direct3D11::ID3D11Texture2D, Dxgi::IDXGISwapChain1, Gdi::ValidateRect},
};

static DEVICE_RECOVERIES: AtomicU64 = AtomicU64::new(0);
static FAILED_RESIZES: AtomicU64 = AtomicU64::new(0);

pub(crate) fn recovered() {
    DEVICE_RECOVERIES.fetch_add(1, Ordering::SeqCst);
}

pub(crate) fn resize_failed(size: Size<DevicePixels>, error: anyhow::Error) {
    log::error!("Failed resize to {size:?}, drawing on at the old size: {error:#}");
    FAILED_RESIZES.fetch_add(1, Ordering::SeqCst);
    if planted() == Planted::ResizeFailureIsDeviceLoss {
        remove_device();
    }
}

pub(crate) fn validate_before_callbacks(hwnd: HWND) {
    if planted() != Planted::ValidatedAfterPaint {
        unsafe { ValidateRect(Some(hwnd), None).ok().log_err() };
    }
}

pub(crate) fn validate_after_callbacks(hwnd: HWND) {
    if planted() == Planted::ValidatedAfterPaint {
        unsafe { ValidateRect(Some(hwnd), None).ok().log_err() };
    }
}

pub(crate) fn keeps_lost_composition() -> bool {
    planted() == Planted::CompositionNotRebuilt
}

pub(crate) fn hold_back_buffer(swap_chain: &IDXGISwapChain1) -> Option<ID3D11Texture2D> {
    fails_this_resize()
        .then(|| unsafe { swap_chain.GetBuffer(0) }.ok())
        .flatten()
}

/// Times the window's device was lost and recovered since start.
#[cfg(feature = "test-faults")]
pub fn device_recoveries() -> u64 {
    DEVICE_RECOVERIES.load(Ordering::SeqCst)
}

/// Resizes reported as failed since start.
#[cfg(feature = "test-faults")]
pub fn failed_resizes() -> u64 {
    FAILED_RESIZES.load(Ordering::SeqCst)
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Planted {
    None,
    VsyncNeverParks,
    DeviceRemovedUnheard,
    CompositionNotRebuilt,
    ResizeFailureIsDeviceLoss,
    ValidatedAfterPaint,
}

#[cfg(not(feature = "test-faults"))]
pub(crate) fn planted() -> Planted {
    Planted::None
}

#[cfg(not(feature = "test-faults"))]
fn fails_this_resize() -> bool {
    false
}

#[cfg(not(feature = "test-faults"))]
pub(crate) fn watch(_removed: &std::sync::Arc<crate::WakeEvent>) {}

#[cfg(not(feature = "test-faults"))]
fn remove_device() {}

#[cfg(feature = "test-faults")]
use faults::fails_this_resize;
#[cfg(feature = "test-faults")]
pub(crate) use faults::{planted, watch};
#[cfg(feature = "test-faults")]
pub use faults::{fail_next_resize, plant_validates_after_paint, remove_device};

#[cfg(feature = "test-faults")]
mod faults {
    use super::Planted;
    use crate::WakeEvent;
    use std::sync::{
        Arc, LazyLock, Mutex, Weak,
        atomic::{AtomicBool, Ordering},
    };

    static PLANTED: LazyLock<Planted> = LazyLock::new(|| {
        match std::env::var("DEEP_4281_PLANT").as_deref() {
            Ok("vsync_never_parks") => Planted::VsyncNeverParks,
            Ok("device_removed_unheard") => Planted::DeviceRemovedUnheard,
            Ok("composition_not_rebuilt") => Planted::CompositionNotRebuilt,
            Ok("resize_failure_is_device_loss") => Planted::ResizeFailureIsDeviceLoss,
            Ok("validated_after_paint") => Planted::ValidatedAfterPaint,
            _ => Planted::None,
        }
    });
    static WATCHED: Mutex<Option<Weak<WakeEvent>>> = Mutex::new(None);
    static FAIL_NEXT_RESIZE: AtomicBool = AtomicBool::new(false);
    static VALIDATES_AFTER_PAINT: AtomicBool = AtomicBool::new(false);

    pub(crate) fn planted() -> Planted {
        if VALIDATES_AFTER_PAINT.load(Ordering::SeqCst) {
            Planted::ValidatedAfterPaint
        } else {
            *PLANTED
        }
    }

    /// Plants the base's trailing `ValidateRect`, as `DEEP_4281_PLANT=validated_after_paint` does.
    pub fn plant_validates_after_paint() {
        VALIDATES_AFTER_PAINT.store(true, Ordering::SeqCst);
    }

    pub(crate) fn watch(removed: &Arc<WakeEvent>) {
        *WATCHED.lock().unwrap_or_else(|e| e.into_inner()) = Some(Arc::downgrade(removed));
    }

    /// Signals the window device's removed-device event, as a driver reset would.
    pub fn remove_device() {
        let watched = WATCHED.lock().unwrap_or_else(|e| e.into_inner()).clone();
        if let Some(removed) = watched.and_then(|watched| watched.upgrade()) {
            removed.set();
        }
    }

    /// The next renderer resize holds a back buffer, so DXGI can't resize the buffers.
    pub fn fail_next_resize() {
        FAIL_NEXT_RESIZE.store(true, Ordering::SeqCst);
    }

    pub(super) fn fails_this_resize() -> bool {
        FAIL_NEXT_RESIZE.swap(false, Ordering::SeqCst)
    }
}
