use std::cell::RefCell;
use std::rc::Rc;

use super::app::{App, Context, Subscription};
use super::window::Window;

type WindowCallback = Box<dyn FnMut(&mut Window, &mut App) -> bool>;
type Slots = Vec<(u64, Option<WindowCallback>)>;

#[derive(Clone, Default)]
pub(crate) struct WindowObservers {
    next: Rc<RefCell<u64>>,
    callbacks: Rc<RefCell<Slots>>,
}

impl WindowObservers {
    pub(crate) fn insert(&self, callback: WindowCallback) -> Subscription {
        let id = {
            let mut next = self.next.borrow_mut();
            *next += 1;
            *next
        };
        self.callbacks.borrow_mut().push((id, Some(callback)));
        let callbacks = Rc::downgrade(&self.callbacks);
        Subscription::new(move || {
            if let Some(callbacks) = callbacks.upgrade() {
                callbacks.borrow_mut().retain(|(other, _)| *other != id);
            }
        })
    }

    pub(crate) fn notify(&self, window: &mut Window, cx: &mut App) {
        let ids: Vec<u64> = self.callbacks.borrow().iter().map(|(id, _)| *id).collect();
        for id in ids {
            let taken = self
                .callbacks
                .borrow_mut()
                .iter_mut()
                .find(|(other, _)| *other == id)
                .and_then(|(_, f)| f.take());
            let Some(mut callback) = taken else { continue };
            let keep = callback(window, cx);
            let mut callbacks = self.callbacks.borrow_mut();
            match callbacks.iter().position(|(other, _)| *other == id) {
                Some(at) if keep => callbacks[at].1 = Some(callback),
                Some(at) => {
                    callbacks.remove(at);
                }
                None => {}
            }
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowVisibility {
    Visible,
    Hidden,
}

impl WindowVisibility {
    pub fn is_visible(self) -> bool {
        self == WindowVisibility::Visible
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum WindowAppearance {
    #[default]
    Light,
    VibrantLight,
    Dark,
    VibrantDark,
}

impl Window {
    pub fn visibility(&self) -> WindowVisibility {
        if self.is_visible() {
            WindowVisibility::Visible
        } else {
            WindowVisibility::Hidden
        }
    }

    pub fn appearance(&self) -> WindowAppearance {
        self.appearance
    }

    pub fn set_appearance(&mut self, appearance: WindowAppearance, cx: &mut App) {
        if self.appearance != appearance {
            self.appearance = appearance;
            let observers = self.appearance_observers.clone();
            observers.notify(self, cx);
            self.refresh();
        }
    }

    pub fn observe_window_appearance(
        &self,
        mut callback: impl FnMut(&mut Window, &mut App) + 'static,
    ) -> Subscription {
        self.appearance_observers
            .insert(Box::new(move |window, cx| {
                callback(window, cx);
                true
            }))
    }

    pub(crate) fn bounds_changed(&mut self, cx: &mut App) {
        let observers = self.bounds_observers.clone();
        observers.notify(self, cx);
    }
}

impl<T: 'static> Context<'_, T> {
    pub fn observe_window_activation(
        &self,
        window: &mut Window,
        mut callback: impl FnMut(&mut T, &mut Window, &mut Context<T>) + 'static,
    ) -> Subscription {
        let view = self.weak_entity();
        window
            .activation_observers
            .insert(Box::new(move |window, cx| {
                view.update(cx, |view, cx| callback(view, window, cx))
                    .is_ok()
            }))
    }

    pub fn observe_window_visibility(
        &self,
        window: &mut Window,
        mut callback: impl FnMut(&mut T, WindowVisibility, &mut Window, &mut Context<T>) + 'static,
    ) -> Subscription {
        let view = self.weak_entity();
        window
            .visibility_observers
            .insert(Box::new(move |window, cx| {
                let visibility = window.visibility();
                view.update(cx, |view, cx| callback(view, visibility, window, cx))
                    .is_ok()
            }))
    }

    pub fn observe_window_display(
        &self,
        window: &mut Window,
        mut callback: impl FnMut(&mut T, &mut Window, &mut Context<T>) + 'static,
    ) -> Subscription {
        let view = self.weak_entity();
        window.display_observers.insert(Box::new(move |window, cx| {
            view.update(cx, |view, cx| callback(view, window, cx))
                .is_ok()
        }))
    }

    pub fn observe_window_bounds(
        &self,
        window: &mut Window,
        mut callback: impl FnMut(&mut T, &mut Window, &mut Context<T>) + 'static,
    ) -> Subscription {
        let view = self.weak_entity();
        window.bounds_observers.insert(Box::new(move |window, cx| {
            view.update(cx, |view, cx| callback(view, window, cx))
                .is_ok()
        }))
    }
}
