// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::RefCell;
use std::rc::Rc;

use super::app::{App, ClipboardItem, Context, Entity};
use super::element::{AnyView, Render};
use super::events::{MouseButton, MouseMoveEvent, PlatformInput};
use super::executor::{BackgroundExecutor, Dispatcher};
use super::geometry::{Pixels, Point};
use super::keys::Modifiers;
use super::window::{AnyWindowHandle, Window, WindowError, WindowHandle, WindowOptions};

pub struct TestDispatcher(Dispatcher);

impl TestDispatcher {
    pub fn new(_: u64) -> TestDispatcher {
        TestDispatcher(Dispatcher::test())
    }
}

#[derive(Clone)]
pub struct TestAppContext {
    app: Rc<RefCell<App>>,
}

impl TestAppContext {
    pub fn build(dispatcher: TestDispatcher, _: Option<&'static str>) -> TestAppContext {
        TestAppContext {
            app: App::start(dispatcher.0),
        }
    }

    pub fn update<R>(&self, f: impl FnOnce(&mut App) -> R) -> R {
        let mut app = self.app.borrow_mut();
        let out = f(&mut app);
        for id in app.windows() {
            app.draw_window(id);
        }
        out
    }

    pub fn read<R>(&self, f: impl FnOnce(&App) -> R) -> R {
        f(&self.app.borrow())
    }

    #[allow(clippy::new_ret_no_self)]
    pub fn new<T: 'static>(&mut self, build: impl FnOnce(&mut Context<T>) -> T) -> Entity<T> {
        self.update(|cx| cx.new(build))
    }

    pub fn add_window<V: Render>(
        &mut self,
        build: impl FnOnce(&mut Window, &mut Context<V>) -> V,
    ) -> WindowHandle<V> {
        self.update(|cx| {
            cx.open_window(WindowOptions::default(), |window, cx| {
                cx.new(|cx| build(window, cx))
            })
        })
        .expect("a test window opens")
    }

    pub fn update_window<R>(
        &mut self,
        window: AnyWindowHandle,
        f: impl FnOnce(AnyView, &mut Window, &mut App) -> R,
    ) -> Result<R, WindowError> {
        self.update(|cx| window.update(cx, f))
            .ok_or_else(|| WindowError("the window is closed".into()))
    }

    pub fn run_until_parked(&self) {
        let dispatcher = self.app.borrow().dispatcher().clone();
        dispatcher.run_until_parked();
        self.update(|_| ());
    }

    pub fn executor(&self) -> BackgroundExecutor {
        self.app.borrow().background_executor().clone()
    }

    pub fn opened_url(&self) -> Option<String> {
        self.read(|cx| cx.opened_urls().last().cloned())
    }

    pub fn read_from_clipboard(&self) -> Option<ClipboardItem> {
        self.read(|cx| cx.read_from_clipboard())
    }

    pub fn simulate_window_scale_factor_change(&self, window: AnyWindowHandle, scale: f32) {
        self.update(|cx| window.update(cx, |_, window, _| window.set_scale_factor(scale)));
    }
}

pub struct VisualTestContext {
    cx: TestAppContext,
    window: AnyWindowHandle,
}

impl VisualTestContext {
    pub fn from_window(window: AnyWindowHandle, cx: &TestAppContext) -> VisualTestContext {
        VisualTestContext {
            cx: cx.clone(),
            window,
        }
    }

    pub fn update<R>(&mut self, f: impl FnOnce(&mut Window, &mut App) -> R) -> R {
        self.cx
            .update_window(self.window, |_, window, cx| f(window, cx))
            .expect("the test window is open")
    }

    pub fn simulate_event<E: Into<PlatformInput>>(&mut self, event: E) {
        let event = event.into();
        self.update(|window, cx| window.dispatch_event(event, cx));
        self.cx.run_until_parked();
    }

    pub fn simulate_keystrokes(&mut self, keystrokes: &str) {
        self.update(|window, cx| window.simulate_keystrokes(keystrokes, cx));
        self.cx.run_until_parked();
    }

    pub fn simulate_mouse_move(
        &mut self,
        position: Point<Pixels>,
        button: impl Into<Option<MouseButton>>,
        modifiers: Modifiers,
    ) {
        self.simulate_event(MouseMoveEvent {
            position,
            pressed_button: button.into(),
            modifiers,
        });
    }

    pub fn simulate_click(&mut self, position: Point<Pixels>, modifiers: Modifiers) {
        self.update(|window, cx| window.simulate_click(position, modifiers, cx));
        self.cx.run_until_parked();
    }

    pub fn draw(&mut self) {
        self.update(draw_now);
    }
}

pub trait TestWindowExt {
    fn render_frame(&mut self, cx: &mut App);
}

impl TestWindowExt for Window {
    fn render_frame(&mut self, cx: &mut App) {
        draw_now(self, cx);
    }
}

fn draw_now(window: &mut Window, cx: &mut App) {
    let notified = cx
        .notified
        .get_mut(&window.window_id())
        .map(std::mem::take)
        .unwrap_or_default();
    window.invalidate(&notified);
    window.refresh();
    window.draw(cx);
}

pub mod frame_counts {
    use std::cell::RefCell;

    use crate::ui::app::EntityId;

    const KEPT: usize = 4096;

    #[derive(Clone, Debug, PartialEq, Eq)]
    pub struct FrameCounts {
        pub rendered: Vec<EntityId>,
        pub elements: u64,
    }

    thread_local! {
        static DRAWN: RefCell<Vec<FrameCounts>> = const { RefCell::new(Vec::new()) };
    }

    pub fn take_frame_counts() -> Vec<FrameCounts> {
        DRAWN.with(|drawn| std::mem::take(&mut *drawn.borrow_mut()))
    }

    pub(crate) fn note_drawn(rendered: Vec<EntityId>, elements: u64) {
        DRAWN.with(|drawn| {
            let mut drawn = drawn.borrow_mut();
            if drawn.len() == KEPT {
                drawn.remove(0);
            }
            drawn.push(FrameCounts { rendered, elements });
        });
    }
}
