// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::RefCell;
use std::rc::Rc;

use super::app::{App, Entity, Subscription};
use super::element::ElementId;
use super::keys::{KeyContext, Keystroke};
use super::window::{AnyWindowHandle, Window, WindowId};

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum WindowRequest {
    Activate,
    Minimize,
    StartMove,
    TitlebarDoubleClick,
    DisplayScale(f64),
}

pub struct KeystrokeEvent {
    pub keystroke: Keystroke,
    pub context_stack: Vec<KeyContext>,
}

type Interceptor = Box<dyn FnMut(&KeystrokeEvent, &mut Window, &mut App)>;
type Slot = (u64, Option<Interceptor>);
pub(crate) type ShouldClose = Box<dyn FnMut(&mut Window, &mut App) -> bool>;

#[derive(Clone, Default)]
pub(crate) struct Interceptors {
    next: Rc<RefCell<u64>>,
    all: Rc<RefCell<Vec<Slot>>>,
}

pub(crate) fn intercept(event: &KeystrokeEvent, window: &mut Window, cx: &mut App) {
    let interceptors = cx.interceptors.clone();
    let ids: Vec<u64> = interceptors
        .all
        .borrow()
        .iter()
        .map(|(id, _)| *id)
        .collect();
    for id in ids {
        let taken = (interceptors.all.borrow_mut().iter_mut())
            .find(|(other, _)| *other == id)
            .and_then(|(_, f)| f.take());
        let Some(mut f) = taken else { continue };
        f(event, window, cx);
        if let Some(slot) =
            (interceptors.all.borrow_mut().iter_mut()).find(|(other, _)| *other == id)
        {
            slot.1 = Some(f);
        }
        if !cx.propagate {
            return;
        }
    }
}

impl App {
    pub fn intercept_keystrokes(
        &mut self,
        f: impl FnMut(&KeystrokeEvent, &mut Window, &mut App) + 'static,
    ) -> Subscription {
        let id = {
            let mut next = self.interceptors.next.borrow_mut();
            *next += 1;
            *next
        };
        (self.interceptors.all.borrow_mut()).push((id, Some(Box::new(f))));
        let all = Rc::downgrade(&self.interceptors.all);
        Subscription::new(move || {
            if let Some(all) = all.upgrade() {
                all.borrow_mut().retain(|(other, _)| *other != id);
            }
        })
    }

    pub fn active_window(&self) -> Option<AnyWindowHandle> {
        self.active_window.map(AnyWindowHandle::from_id)
    }

    pub(crate) fn set_active_window(&mut self, id: Option<WindowId>) {
        self.active_window = id;
    }

    pub fn hide(&self) {
        self.hide_requested.set(true);
        self.wake();
    }

    pub fn activate(&self, ignoring_other_apps: bool) {
        self.activate_requested.set(Some(ignoring_other_apps));
        self.wake();
    }

    pub fn stop_active_drag(&mut self, _: &mut Window) -> bool {
        false
    }
}

impl Window {
    fn request(&self, request: WindowRequest) {
        self.requests.borrow_mut().push(request);
    }

    pub fn activate_window(&self) {
        self.request(WindowRequest::Activate);
    }

    pub fn minimize_window(&self) {
        self.request(WindowRequest::Minimize);
    }

    pub fn start_window_move(&self) {
        self.request(WindowRequest::StartMove);
    }

    pub fn titlebar_double_click(&self) {
        self.request(WindowRequest::TitlebarDoubleClick);
    }

    pub fn simulate_move_to_display_of_scale(&self, scale: f64) {
        self.request(WindowRequest::DisplayScale(scale));
    }

    pub fn remove_window(&mut self) {
        self.removed = true;
    }

    pub fn on_window_should_close(
        &mut self,
        _: &App,
        f: impl FnMut(&mut Window, &mut App) -> bool + 'static,
    ) {
        self.should_close = Some(Box::new(f));
    }

    #[track_caller]
    pub fn use_state<S: 'static>(
        &mut self,
        cx: &mut App,
        init: impl FnOnce(&mut Window, &mut App) -> S,
    ) -> Entity<S> {
        let at = std::panic::Location::caller();
        let key = ElementId::Name(format!("{}:{}:{}", at.file(), at.line(), at.column()).into());
        self.use_keyed_state(key, cx, init)
    }
}
