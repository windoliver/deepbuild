use std::collections::HashSet;
use std::marker::PhantomData;

use super::super::app::{App, AppContext, Context, Entity};
use super::super::element::{AnyView, Render};
use super::{DrawnFrame, Window, WindowOptions};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct WindowId(pub(crate) u64);

impl WindowId {
    pub fn as_u64(self) -> u64 {
        self.0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct AnyWindowHandle {
    pub(super) id: WindowId,
}

impl AnyWindowHandle {
    pub(crate) fn from_id(id: WindowId) -> AnyWindowHandle {
        AnyWindowHandle { id }
    }

    pub fn window_id(&self) -> WindowId {
        self.id
    }

    pub fn update<C: AppContext, R>(
        &self,
        cx: &mut C,
        f: impl FnOnce(AnyView, &mut Window, &mut App) -> R,
    ) -> Result<R, WindowError> {
        cx.update_app(|cx| {
            cx.update_window(self.id, |window, cx| {
                let root = window.root.clone().expect("a window has a root view");
                f(root, window, cx)
            })
        })
        .ok_or_else(WindowError::closed)
    }
}

pub struct WindowHandle<V> {
    id: WindowId,
    kind: PhantomData<fn() -> V>,
}

impl<V> Clone for WindowHandle<V> {
    fn clone(&self) -> Self {
        *self
    }
}

impl<V> Copy for WindowHandle<V> {}

impl<V: 'static> WindowHandle<V> {
    pub fn window_id(&self) -> WindowId {
        self.id
    }

    pub fn update<C: AppContext, R>(
        &self,
        cx: &mut C,
        f: impl FnOnce(&mut V, &mut Window, &mut Context<V>) -> R,
    ) -> Result<R, WindowError> {
        cx.update_app(|cx| {
            cx.update_window(self.id, |window, cx| {
                let root = window
                    .root
                    .clone()
                    .and_then(|root| root.downcast::<V>().ok())
                    .expect("the window's root view has the handle's type");
                root.update(cx, |view, cx| f(view, window, cx))
            })
        })
        .ok_or_else(WindowError::closed)
    }

    pub fn entity<C: AppContext>(&self, cx: &C) -> Result<Entity<V>, WindowError> {
        cx.read_app(|cx| {
            cx.windows
                .get(&self.id)
                .and_then(Option::as_ref)
                .and_then(|window| window.root.clone())
                .and_then(|root| root.downcast::<V>().ok())
        })
        .ok_or_else(WindowError::closed)
    }
}

impl<V> From<WindowHandle<V>> for AnyWindowHandle {
    fn from(h: WindowHandle<V>) -> AnyWindowHandle {
        AnyWindowHandle { id: h.id }
    }
}

#[derive(Debug)]
pub struct WindowError(pub String);

impl std::fmt::Display for WindowError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for WindowError {}

impl WindowError {
    fn closed() -> WindowError {
        WindowError("the window is closed".into())
    }
}

pub fn open_window<V: Render>(
    options: WindowOptions,
    cx: &mut App,
    build: impl FnOnce(&mut Window, &mut App) -> Entity<V>,
) -> Result<(AnyWindowHandle, Entity<V>), WindowError> {
    let mut built = None;
    let handle = cx.open_window(options, |window, cx| {
        let view = build(window, cx);
        built = Some(view.clone());
        view
    })?;
    let view = built.ok_or_else(|| WindowError("the window built no view".into()))?;
    Ok((handle.into(), view))
}

impl App {
    pub fn open_window<V: Render>(
        &mut self,
        options: WindowOptions,
        build: impl FnOnce(&mut Window, &mut App) -> Entity<V>,
    ) -> Result<WindowHandle<V>, WindowError> {
        let id = WindowId(self.next_window);
        self.next_window += 1;
        let mut window = Box::new(Window::new(
            id,
            &options,
            &self.focus_counts,
            self.text_system.clone(),
        ));
        window.visible |= self.dispatcher().is_test();
        self.notified.insert(id, HashSet::new());
        let root = build(&mut window, self);
        window.set_root(root.into());
        self.windows.insert(id, Some(window));
        Ok(WindowHandle {
            id,
            kind: PhantomData,
        })
    }

    pub fn draw_window(&mut self, id: WindowId) -> Option<DrawnFrame> {
        self.update_window(id, |window, cx| window.run_next_frame(cx));
        self.update_window(id, |window, cx| {
            let notified = cx.take_notified(id);
            window.invalidate(&notified);
            cx.give_back_notified(id, notified);
            let armed = std::mem::take(&mut window.next_frame);
            let drawn = window.draw(cx);
            window.next_frame.splice(0..0, armed);
            drawn
        })
        .flatten()
    }

    pub fn window_needs_draw(&mut self, id: WindowId) -> bool {
        self.update_window(id, |window, cx| {
            let notified = cx.take_notified(id);
            window.invalidate(&notified);
            cx.give_back_notified(id, notified);
            window.is_dirty()
        })
        .unwrap_or(false)
    }
}
