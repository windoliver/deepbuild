//! DeepBuild patch (windoliver/deepbuild#4281): the VSync worker runs only while a window has
//! requested a frame, through `schedule_frame` or GPUI's frame waker. With none requested it parks
//! on two events, a window's request and its device's removal, so a device removed while every
//! window is still is recovered at once.

use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

use crate::frame_path::{self, Planted};
use crate::VSyncProvider;
use gpui::FrameRequestSource;
use anyhow::{Context as _, Result};
use windows::{
    Win32::{
        Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0},
        Graphics::Direct3D11::{ID3D11Device, ID3D11Device4},
        System::Threading::{CreateEventW, INFINITE, SetEvent, WaitForMultipleObjects, WaitForSingleObject},
    },
    core::Interface as _,
};

pub(crate) struct Event(HANDLE);

// SAFETY: an event handle may be signaled, waited on and closed from any thread.
unsafe impl Send for Event {}
unsafe impl Sync for Event {}

impl Event {
    pub(crate) fn new(manual_reset: bool) -> Result<Self> {
        unsafe { CreateEventW(None, manual_reset, false, None) }
            .map(Self)
            .context("Creating an event")
    }

    pub(crate) fn set(&self) {
        unsafe { SetEvent(self.0) }.ok();
    }

    fn is_set(&self) -> bool {
        (unsafe { WaitForSingleObject(self.0, 0) }) == WAIT_OBJECT_0
    }
}

impl Drop for Event {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) }.ok();
    }
}

#[derive(Clone)]
pub(crate) struct FrameRequest {
    requested: Arc<AtomicBool>,
    wake: Arc<Event>,
}

impl FrameRequest {
    pub(crate) fn new(wake: Arc<Event>) -> Self {
        Self {
            requested: Arc::new(AtomicBool::new(false)),
            wake,
        }
    }

    pub(crate) fn request(&self) {
        self.requested.store(true, Ordering::Release);
        self.wake.set();
    }

    pub(crate) fn waker(&self) -> std::rc::Rc<dyn Fn()> {
        let request = self.clone();
        std::rc::Rc::new(move || request.request())
    }

    pub(crate) fn is_requested(&self) -> bool {
        self.requested.load(Ordering::Acquire)
    }

    pub(crate) fn take(&self) -> bool {
        self.requested.swap(false, Ordering::AcqRel)
    }
}

pub(crate) struct RemovalWatch {
    device: ID3D11Device4,
    cookie: u32,
    removed: Arc<Event>,
}

impl RemovalWatch {
    pub(crate) fn new(device: &ID3D11Device) -> Result<Self> {
        if frame_path::planted() == Planted::DeviceRemovedUnheard {
            anyhow::bail!("planted: no device-removed event is registered");
        }
        let device: ID3D11Device4 = device.cast().context("Reading ID3D11Device4")?;
        let removed = Arc::new(Event::new(true)?);
        let cookie = unsafe { device.RegisterDeviceRemovedEvent(removed.0) }
            .context("Registering the device-removed event")?;
        frame_path::watch(&removed);
        Ok(Self {
            device,
            cookie,
            removed,
        })
    }

    pub(crate) fn is_removed(&self) -> bool {
        self.removed.is_set()
    }
}

impl Drop for RemovalWatch {
    fn drop(&mut self) {
        unsafe { self.device.UnregisterDeviceRemoved(self.cookie) };
    }
}

#[derive(Default)]
pub(crate) struct FramePacer {
    woken: bool,
}

impl FramePacer {
    pub(crate) fn wait(&mut self, requested: bool, wake: &Event, watch: Option<&RemovalWatch>, vsync: &VSyncProvider) -> Option<FrameRequestSource> {
        if !requested {
            park(wake, watch);
            self.woken = true;
            None
        } else if std::mem::take(&mut self.woken) {
            Some(FrameRequestSource::LocalSchedule)
        } else {
            Some(vsync.wait_for_vsync())
        }
    }
}

fn park(wake: &Event, watch: Option<&RemovalWatch>) {
    let handles: &[HANDLE] = match watch {
        Some(watch) => &[wake.0, watch.removed.0],
        None => &[wake.0],
    };
    unsafe { WaitForMultipleObjects(handles, false, INFINITE) };
}
