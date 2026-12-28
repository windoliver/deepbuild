use std::time::Duration;

use serde_json::{json, Value};

use crate::axes::Marker;
use crate::select::Page;

const FLICKS: u128 = 705_600_000;

pub(crate) struct Viewer {
    pub(crate) markers: Vec<Marker>,
    due: Option<i64>,
    waking: Option<i64>,
    locked: bool,
    pinned: bool,
    pointer: Option<[f64; 2]>,
    moves: u32,
}

impl Default for Viewer {
    fn default() -> Viewer {
        Viewer {
            markers: Vec::new(),
            due: Some(i64::MIN),
            waking: None,
            locked: false,
            pinned: false,
            pointer: None,
            moves: 0,
        }
    }
}

pub(crate) enum Next {
    Read(Value),
    Wake(Duration),
    Rest,
}

pub(crate) fn code(key: &str) -> Option<(String, String)> {
    let named = |code: &str, key: &str| Some((code.to_owned(), key.to_owned()));
    match key {
        "escape" => named("Escape", "Escape"), // copy-exception: a DOM key code sent to the hub, never drawn
        "tab" => named("Tab", "Tab"), // copy-exception: a DOM key code sent to the hub, never drawn
        "enter" => named("Enter", "Enter"), // copy-exception: a DOM key code sent to the hub, never drawn
        "space" => named("Space", " "), // copy-exception: a DOM key code sent to the hub, never drawn
        k if k.len() == 1 && k.bytes().all(|b| b.is_ascii_alphabetic()) => {
            Some((format!("Key{}", k.to_ascii_uppercase()), k.to_owned())) // copy-exception: a DOM key code sent to the hub, never drawn
        }
        _ => None,
    }
}

impl Viewer {
    pub(crate) fn again(&mut self) {
        self.due = Some(i64::MIN);
        self.waking = None;
    }

    pub(crate) fn took(&mut self, state: &Value) {
        if let Some(camera) = state.get("camera") {
            self.markers = crate::axes::markers(state);
            self.due = camera["moves_at"].as_i64();
        }
    }

    pub(crate) fn answered(&mut self, answered: bool) {
        if !answered {
            self.due = None;
        }
    }

    pub(crate) fn next(&mut self, (session, panel): (Option<&str>, &Page), now: i64) -> Next {
        let Some(due) = self.due else {
            return Next::Rest;
        };
        if due > now {
            if self.waking == Some(due) {
                return Next::Rest;
            }
            self.waking = Some(due);
            let flicks = (due - now) as u128;
            return Next::Wake(Duration::from_nanos(
                (flicks * 1_000_000_000).div_ceil(FLICKS) as u64,
            ));
        }
        let mut call = json!({"call": "scope", "at": now});
        panel.aim(&mut call, session);
        Next::Read(json!({ "call": call }))
    }

    pub(crate) fn locked(&self) -> bool {
        self.locked
    }

    pub(crate) fn hold(&mut self, on: &Page, at: i64) {
        let reply = crate::record::call(
            "canvas.user",
            json!({"call": {"call": "pointer_lock", "doc": on.doc, "at": at}}),
        );
        let held = reply.as_ref().and_then(|r| r["held"]["panel"].as_str()) == Some(on.panel());
        self.locked = held;
        #[cfg(feature = "canvas-fixture")]
        let held = held && !crate::canvas_fixture::running();
        self.pin(held);
    }

    pub(crate) fn frees(&mut self) {
        self.locked = false;
        self.pin(false);
    }

    fn pin(&mut self, held: bool) {
        if held != self.pinned {
            self.pinned = held;
            lock::pointer(held);
        }
    }

    pub(crate) fn moved(&mut self, at: [f64; 2]) -> Option<[f64; 2]> {
        let last = self.pointer.replace(at);
        if !self.locked {
            return None;
        }
        match self.pinned {
            true => lock::delta(&mut self.moves),
            false => last
                .map(|[x, y]| [at[0] - x, at[1] - y])
                .filter(|travel| *travel != [0.0, 0.0]),
        }
    }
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
        fn CGEventSourceCounterForEventType(state: i32, event: u32) -> u32;
    }

    const COMBINED_SESSION: i32 = 0;
    const MOVES: [u32; 4] = [5, 6, 7, 27];

    pub(super) fn pointer(held: bool) {
        unsafe {
            CGAssociateMouseAndMouseCursorPosition(u32::from(!held));
            match held {
                true => CGDisplayHideCursor(CGMainDisplayID()),
                false => CGDisplayShowCursor(CGMainDisplayID()),
            };
        }
    }

    pub(super) fn delta(seen: &mut u32) -> Option<[f64; 2]> {
        let count = (MOVES.iter())
            .map(|&kind| unsafe { CGEventSourceCounterForEventType(COMBINED_SESSION, kind) })
            .fold(0, u32::wrapping_add);
        if std::mem::replace(seen, count) == count {
            return None;
        }
        let (mut x, mut y) = (0, 0);
        unsafe { CGGetLastMouseDelta(&mut x, &mut y) };
        Some([f64::from(x), f64::from(y)])
    }
}

#[cfg(not(target_os = "macos"))]
mod lock {
    pub(super) fn pointer(_: bool) {}

    pub(super) fn delta(_: &mut u32) -> Option<[f64; 2]> {
        None
    }
}
