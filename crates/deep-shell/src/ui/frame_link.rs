use std::cell::RefCell;
use std::collections::HashSet;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Arc, RwLock};
use std::time::Duration;

use super::app::App;
use super::window::{Window, WindowId};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Planted {
    None = 0,
    NeverStops = 1,
    IgnoresScheduleFrame = 2,
    RestartsAfterRefresh = 3,
}

pub type Hook = Arc<dyn Fn() + Send + Sync>;

static PLANTED: AtomicU8 = AtomicU8::new(Planted::None as u8);
static HOOK: RwLock<Option<Hook>> = RwLock::new(None);
#[cfg(any(target_os = "macos", test))]
static PAUSED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

thread_local! {
    // cache: entries one per window waiting to present, bytes one window id each
    static PRESENTS: RefCell<HashSet<WindowId>> = RefCell::default();
}

pub fn plant(planted: Planted) {
    PLANTED.store(planted as u8, Ordering::SeqCst);
}

#[cfg(any(target_os = "macos", test))]
fn planted() -> Planted {
    match PLANTED.load(Ordering::SeqCst) {
        1 => Planted::NeverStops,
        2 => Planted::IgnoresScheduleFrame,
        3 => Planted::RestartsAfterRefresh,
        _ => Planted::None,
    }
}

pub fn set_hook(hook: Option<Hook>) {
    let old = std::mem::replace(&mut *HOOK.write().unwrap_or_else(|e| e.into_inner()), hook);
    drop(old);
}

pub(crate) fn note_callback() {
    let hook = HOOK.read().unwrap_or_else(|e| e.into_inner()).clone();
    if let Some(hook) = hook {
        hook();
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn never_stops() -> bool {
    planted() == Planted::NeverStops
}

#[cfg(target_os = "macos")]
pub(crate) fn ignores_schedule_frame() -> bool {
    planted() == Planted::IgnoresScheduleFrame
}

#[cfg(any(target_os = "macos", test))]
fn paused() {
    PAUSED.store(true, Ordering::SeqCst);
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn sits_out() -> bool {
    PAUSED.swap(false, Ordering::SeqCst) && planted() == Planted::RestartsAfterRefresh
}

pub(crate) fn wants_present(id: WindowId) -> bool {
    PRESENTS.with(|p| p.borrow().contains(&id))
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn take_present(id: WindowId) -> bool {
    PRESENTS.with(|p| p.borrow_mut().remove(&id))
}

impl Window {
    pub fn request_present(&mut self) {
        let id = self.window_id();
        PRESENTS.with(|p| p.borrow_mut().insert(id));
    }

    pub fn refresh_interval(&self, _: &App) -> Option<Duration> {
        #[cfg(target_os = "macos")]
        {
            let view = match self.native_handle {
                Some(winit::raw_window_handle::RawWindowHandle::AppKit(handle)) => {
                    handle.ns_view.as_ptr().cast()
                }
                _ => std::ptr::null_mut(),
            };
            let hz = mac::most_frames_per_second(view)?;
            Some(Duration::from_secs_f64(1. / f64::from(hz)))
        }
        #[cfg(not(target_os = "macos"))]
        None
    }
}

#[cfg(target_os = "macos")]
pub(crate) use mac::Link;

#[cfg(target_os = "macos")]
mod mac {
    use std::cell::Cell;

    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, NSObject};
    use objc2::{define_class, msg_send, sel, DefinedClass, MainThreadMarker, MainThreadOnly};
    use objc2_foundation::{NSRunLoop, NSRunLoopCommonModes};
    use objc2_quartz_core::{CADisplayLink, CAFrameRateRange};

    type Step = Box<dyn Fn()>;

    define_class!(
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "DeepShellFrameLinkTarget"]
        #[ivars = Step]
        struct Target;

        impl Target {
            #[unsafe(method(step:))]
            fn step(&self, link: &CADisplayLink) {
                crate::ui::frame_log::note_vsync(link.timestamp(), link.duration());
                (self.ivars())();
            }
        }
    );

    pub(crate) fn most_frames_per_second(ns_view: *mut AnyObject) -> Option<f32> {
        unsafe {
            let mut screen: *mut AnyObject = std::ptr::null_mut();
            if let Some(view) = ns_view.as_ref() {
                let window: *mut AnyObject = msg_send![view, window];
                if let Some(window) = window.as_ref() {
                    screen = msg_send![window, screen];
                }
            }
            if screen.is_null() {
                screen = msg_send![objc2::class!(NSScreen), mainScreen];
            }
            let hz: isize = msg_send![screen.as_ref()?, maximumFramesPerSecond];
            (hz > 0).then_some(hz as f32)
        }
    }

    pub(crate) struct Link {
        link: Retained<CADisplayLink>,
        paused: Cell<bool>,
    }

    impl Link {
        pub(crate) fn new(ns_view: *mut AnyObject, step: impl Fn() + 'static) -> Option<Link> {
            let mtm = MainThreadMarker::new()?;
            let view = unsafe { ns_view.as_ref()? };
            let answers: bool = unsafe {
                msg_send![view, respondsToSelector: sel!(displayLinkWithTarget:selector:)]
            };
            if !answers {
                return None;
            }
            let target = Target::alloc(mtm).set_ivars(Box::new(step) as Step);
            let target: Retained<Target> = unsafe { msg_send![super(target), init] };
            let link: Option<Retained<CADisplayLink>> =
                unsafe { msg_send![view, displayLinkWithTarget: &*target, selector: sel!(step:)] };
            let link = link?;
            if let Some(hz) = most_frames_per_second(ns_view) {
                link.setPreferredFrameRateRange(CAFrameRateRange {
                    minimum: hz,
                    maximum: hz,
                    preferred: hz,
                });
            }
            link.setPaused(true);
            unsafe { link.addToRunLoop_forMode(&NSRunLoop::mainRunLoop(), NSRunLoopCommonModes) };
            Some(Link {
                link,
                paused: Cell::new(true),
            })
        }

        pub(crate) fn resume(&self) -> bool {
            let paused = self.paused.replace(false);
            if paused {
                self.link.setPaused(false);
            }
            paused
        }

        pub(crate) fn pause(&self) {
            if !self.paused.replace(true) {
                self.link.setPaused(true);
                super::paused();
            }
        }
    }

    impl Drop for Link {
        fn drop(&mut self) {
            self.link.invalidate();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ui::{div, Context, Dispatcher, IntoElement, Render, WindowOptions};

    struct Blank;

    impl Render for Blank {
        fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
            div()
        }
    }

    #[test]
    fn a_present_request_is_answered_once() {
        let app = App::start(Dispatcher::test());
        let cx = &mut *app.borrow_mut();
        let id = cx
            .open_window(WindowOptions::default(), |_, cx| cx.new(|_| Blank))
            .expect("a window")
            .window_id();
        assert!(!take_present(id));
        cx.update_window(id, |window, _| window.request_present());
        assert!(wants_present(id));
        assert!(take_present(id));
        assert!(
            !wants_present(id) && !take_present(id),
            "a present request outlived its present"
        );
    }

    #[test]
    fn the_planted_late_restart_sits_out_only_the_first_callback_after_a_pause() {
        plant(Planted::RestartsAfterRefresh);
        assert!(!sits_out(), "a link that never paused sat a callback out");
        paused();
        assert!(sits_out());
        assert!(!sits_out(), "the late restart sat out a second callback");
        plant(Planted::None);
        paused();
        assert!(!sits_out(), "the unplanted link sat a callback out");
    }
}
