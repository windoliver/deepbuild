use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::time::Duration;

use deep_shell::ui::*;
use serde_json::{json, Value};

use crate::axes::Marker;
use crate::scene_view::{SceneView, Session};

const FLICKS: u128 = 705_600_000;

#[derive(Clone)]
pub(crate) struct Viewer {
    markers: Rc<RefCell<Vec<Marker>>>,
    read_at: Rc<Cell<Option<i64>>>,
    waking: Rc<Cell<Option<i64>>>,
    locked: Rc<Cell<bool>>,
}

impl Default for Viewer {
    fn default() -> Viewer {
        Viewer {
            markers: Rc::default(),
            read_at: Rc::new(Cell::new(Some(i64::MIN))),
            waking: Rc::default(),
            locked: Rc::default(),
        }
    }
}

pub(crate) fn code(key: &str) -> Option<(String, String)> {
    let named = |code: &str, key: &str| Some((code.to_owned(), key.to_owned()));
    match key {
        "escape" => named("Escape", "Escape"),
        "tab" => named("Tab", "Tab"),
        "enter" => named("Enter", "Enter"),
        "space" => named("Space", " "),
        k if k.len() == 1 && k.bytes().all(|b| b.is_ascii_alphabetic()) => {
            Some((format!("Key{}", k.to_ascii_uppercase()), k.to_owned()))
        }
        _ => None,
    }
}

impl Viewer {
    pub(crate) fn again(&self) {
        self.read_at.set(Some(i64::MIN));
        self.waking.set(None);
    }

    pub(crate) fn took(&self, state: &Value) {
        if state.get("axes").is_some() {
            *self.markers.borrow_mut() = crate::axes::markers(state);
        }
        if let Some(camera) = state.get("camera") {
            self.read_at.set(camera["moves_at"].as_i64());
        }
    }

    pub(crate) fn markers(&self) -> Vec<Marker> {
        self.markers.borrow().clone()
    }

    pub(crate) fn locked(&self) -> bool {
        self.locked.get()
    }

    pub(crate) fn read(
        &self,
        (session, panel): (&str, Option<&str>),
        view: &RefCell<SceneView>,
        window: &mut Window,
        cx: &mut App,
    ) {
        let now = view.borrow().now();
        let Some(due) = self.read_at.get() else {
            return;
        };
        if due > now {
            self.wake(due, now, window, cx);
            return;
        }
        let panel = panel.unwrap_or(crate::views::SESSION_PAGE);
        let call = json!({"call": "scope", "panel": panel, "session": session, "at": now});
        let Some(reply) = crate::record::call("canvas.user", json!({ "call": call })) else {
            self.read_at.set(None);
            return;
        };
        self.took(&reply["state"]);
        if let Some(session) = Session::of(&reply["state"]) {
            view.borrow_mut().steer(session);
        }
        if self.read_at.get().is_some_and(|due| due <= now) {
            window.request_animation_frame();
        }
    }

    fn wake(&self, due: i64, now: i64, window: &mut Window, cx: &mut App) {
        if self.waking.get() == Some(due) {
            return;
        }
        self.waking.set(Some(due));
        let flicks = (due - now).max(0) as u128;
        let wait = Duration::from_nanos((flicks * 1_000_000_000).div_ceil(FLICKS) as u64);
        window
            .spawn(cx, async move |cx| {
                cx.background_executor().timer(wait).await;
                let _ = cx.update(|window, _| window.refresh());
            })
            .detach();
    }

    pub(crate) fn hold(&self, held: bool) {
        if held == self.locked.get() {
            return;
        }
        self.locked.set(held);
        lock::pointer(held);
    }

    pub(crate) fn moved(&self) -> Option<[f64; 2]> {
        self.locked.get().then(lock::delta)
    }
}

pub(crate) fn held(panel: Option<&str>) -> bool {
    let reply = crate::record::call("canvas.user", json!({"call": {"call": "pointer_lock"}}));
    let held = reply.as_ref().and_then(|r| r["held"]["panel"].as_str().map(str::to_owned));
    held.is_some_and(|held| held == panel.unwrap_or(crate::views::SESSION_PAGE))
}

#[cfg(target_os = "macos")]
mod lock {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGAssociateMouseAndMouseCursorPosition(connected: u32) -> i32;
        fn CGMainDisplayID() -> u32;
        fn CGDisplayHideCursor(display: u32) -> i32;
        fn CGDisplayShowCursor(display: u32) -> i32;
        fn CGGetLastMouseDelta(x: *mut i32, y: *mut i32);
    }

    pub(super) fn pointer(held: bool) {
        unsafe {
            CGAssociateMouseAndMouseCursorPosition(u32::from(!held));
            match held {
                true => CGDisplayHideCursor(CGMainDisplayID()),
                false => CGDisplayShowCursor(CGMainDisplayID()),
            };
        }
    }

    pub(super) fn delta() -> [f64; 2] {
        let (mut x, mut y) = (0, 0);
        unsafe { CGGetLastMouseDelta(&mut x, &mut y) };
        [f64::from(x), f64::from(y)]
    }
}

#[cfg(not(target_os = "macos"))]
mod lock {
    pub(super) fn pointer(_: bool) {}

    pub(super) fn delta() -> [f64; 2] {
        [0.0, 0.0]
    }
}
