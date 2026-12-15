use std::sync::Arc;

use accesskit::{
    ActionHandler, ActionRequest, ActivationHandler, DeactivationHandler, Rect, TreeUpdate,
};
use winit::raw_window_handle::RawWindowHandle;

use super::window::WindowId;

#[derive(Clone, Debug, PartialEq)]
pub enum AccessRequest {
    InitialTreeRequested,
    ActionRequested(ActionRequest),
    AccessibilityDeactivated,
}

#[derive(Debug)]
pub struct AccessEvent {
    pub window_id: WindowId,
    pub request: AccessRequest,
}

#[derive(Clone)]
struct Handler {
    window_id: WindowId,
    send: Arc<dyn Fn(AccessEvent) + Send + Sync>,
}

impl Handler {
    fn send(&self, request: AccessRequest) {
        (self.send)(AccessEvent {
            window_id: self.window_id,
            request,
        });
    }
}

impl ActivationHandler for Handler {
    fn request_initial_tree(&mut self) -> Option<TreeUpdate> {
        self.send(AccessRequest::InitialTreeRequested);
        None
    }
}

impl ActionHandler for Handler {
    fn do_action(&mut self, request: ActionRequest) {
        self.send(AccessRequest::ActionRequested(request));
    }
}

impl DeactivationHandler for Handler {
    fn deactivate_accessibility(&mut self) {
        self.send(AccessRequest::AccessibilityDeactivated);
    }
}

pub struct Adapter {
    inner: native::Adapter,
}

impl Adapter {
    pub fn new(
        handle: RawWindowHandle,
        window_id: WindowId,
        send: impl Fn(AccessEvent) + Send + Sync + 'static,
    ) -> Adapter {
        let handler = Handler {
            window_id,
            send: Arc::new(send),
        };
        Adapter {
            inner: native::Adapter::new(handle, handler),
        }
    }

    pub fn update_if_active(&mut self, updater: impl FnOnce() -> TreeUpdate) {
        self.inner.update_if_active(updater);
    }

    pub fn set_focused(&mut self, focused: bool) {
        self.inner.set_focused(focused);
    }

    pub fn set_bounds(&mut self, outer: Rect, inner: Rect) {
        self.inner.set_bounds(outer, inner);
    }
}

#[cfg(target_os = "macos")]
mod native {
    use std::sync::Once;

    use accesskit::{Rect, TreeUpdate};
    use objc2::rc::Retained;
    use objc2_app_kit::NSView;
    use winit::raw_window_handle::RawWindowHandle;

    use super::super::access_mac::{add_focus_forwarder_to_window_class, SubclassingAdapter};
    use super::Handler;

    static FOCUS_FORWARDER: Once = Once::new();

    pub(super) struct Adapter {
        adapter: Option<SubclassingAdapter>,
    }

    impl Adapter {
        pub(super) fn new(handle: RawWindowHandle, handler: Handler) -> Adapter {
            let RawWindowHandle::AppKit(appkit) = handle else {
                return Adapter { adapter: None };
            };
            FOCUS_FORWARDER
                .call_once(|| unsafe { add_focus_forwarder_to_window_class(c"WinitWindow") });
            let view = unsafe { Retained::retain(appkit.ns_view.as_ptr().cast::<NSView>()) };
            Adapter {
                adapter: view.map(|view| SubclassingAdapter::new(view, handler.clone(), handler)),
            }
        }

        pub(super) fn update_if_active(&mut self, updater: impl FnOnce() -> TreeUpdate) {
            if let Some(events) = self
                .adapter
                .as_mut()
                .and_then(|a| a.update_if_active(updater))
            {
                events.raise();
            }
        }

        pub(super) fn set_focused(&mut self, focused: bool) {
            if let Some(events) = self
                .adapter
                .as_mut()
                .and_then(|a| a.update_view_focus_state(focused))
            {
                events.raise();
            }
        }

        pub(super) fn set_bounds(&mut self, _: Rect, _: Rect) {}
    }
}

#[cfg(target_os = "windows")]
mod native {
    use accesskit::{Rect, TreeUpdate};
    use accesskit_windows::{SubclassingAdapter, HWND};
    use winit::raw_window_handle::RawWindowHandle;

    use super::Handler;

    pub(super) struct Adapter {
        adapter: Option<SubclassingAdapter>,
    }

    impl Adapter {
        pub(super) fn new(handle: RawWindowHandle, handler: Handler) -> Adapter {
            let RawWindowHandle::Win32(win32) = handle else {
                return Adapter { adapter: None };
            };
            let hwnd = HWND(win32.hwnd.get() as *mut _);
            Adapter {
                adapter: Some(SubclassingAdapter::new(hwnd, handler.clone(), handler)),
            }
        }

        pub(super) fn update_if_active(&mut self, updater: impl FnOnce() -> TreeUpdate) {
            if let Some(events) = self
                .adapter
                .as_mut()
                .and_then(|a| a.update_if_active(updater))
            {
                events.raise();
            }
        }

        pub(super) fn set_focused(&mut self, _: bool) {}

        pub(super) fn set_bounds(&mut self, _: Rect, _: Rect) {}
    }
}

#[cfg(target_os = "linux")]
mod native {
    use accesskit::{Rect, TreeUpdate};
    use winit::raw_window_handle::RawWindowHandle;

    use super::Handler;

    pub(super) struct Adapter {
        adapter: accesskit_unix::Adapter,
    }

    impl Adapter {
        pub(super) fn new(_: RawWindowHandle, handler: Handler) -> Adapter {
            Adapter {
                adapter: accesskit_unix::Adapter::new(handler.clone(), handler.clone(), handler),
            }
        }

        pub(super) fn update_if_active(&mut self, updater: impl FnOnce() -> TreeUpdate) {
            self.adapter.update_if_active(updater);
        }

        pub(super) fn set_focused(&mut self, focused: bool) {
            self.adapter.update_window_focus_state(focused);
        }

        pub(super) fn set_bounds(&mut self, outer: Rect, inner: Rect) {
            self.adapter.set_root_window_bounds(outer, inner);
        }
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
mod native {
    use accesskit::{Rect, TreeUpdate};
    use winit::raw_window_handle::RawWindowHandle;

    use super::Handler;

    pub(super) struct Adapter;

    impl Adapter {
        pub(super) fn new(_: RawWindowHandle, _: Handler) -> Adapter {
            Adapter
        }

        pub(super) fn update_if_active(&mut self, _: impl FnOnce() -> TreeUpdate) {}

        pub(super) fn set_focused(&mut self, _: bool) {}

        pub(super) fn set_bounds(&mut self, _: Rect, _: Rect) {}
    }
}
