// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

mod kit;

use std::cell::RefCell;
use std::rc::Rc;

use super::app::{App, AppContext, ClipboardItem};
use super::element::{AnyView, Render};
use super::events::{MouseButton, MouseMoveEvent, PlatformInput};
use super::executor::{BackgroundExecutor, Dispatcher};
use super::geometry::{Pixels, Point};
use super::keys::Modifiers;
use super::observe::WindowVisibility;
use super::window::{AnyWindowHandle, Window, WindowError, WindowHandle, WindowOptions};

pub use super::snapshots::snapshots;
pub use super::test_support::TestSupportExt;
pub use kit::{ElementSnapshot, TestWindowExt};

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

pub(crate) fn update_drawing<R>(
    app: &RefCell<App>,
    f: impl FnOnce(&mut App) -> R,
    draw: bool,
) -> R {
    let mut app = app.borrow_mut();
    let out = f(&mut app);
    if draw {
        for handle in app.windows() {
            app.draw_window(handle.window_id());
        }
    }
    out
}

impl TestAppContext {
    pub fn single() -> TestAppContext {
        TestAppContext::build(TestDispatcher::new(0), None)
    }

    pub fn build(dispatcher: TestDispatcher, _: Option<&'static str>) -> TestAppContext {
        TestAppContext {
            app: App::start(dispatcher.0),
        }
    }

    pub fn update<R>(&self, f: impl FnOnce(&mut App) -> R) -> R {
        update_drawing(&self.app, f, true)
    }

    pub fn read<R>(&self, f: impl FnOnce(&App) -> R) -> R {
        f(&self.app.borrow())
    }

    pub fn add_window<V: Render>(
        &mut self,
        build: impl FnOnce(&mut Window, &mut super::app::Context<V>) -> V,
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
        self.update(|cx| window.update(cx, |_, window, _| window.set_scale_factor(scale)))
            .expect("the test window is open");
    }

    pub fn simulate_window_visibility_change(
        &self,
        window: AnyWindowHandle,
        visibility: WindowVisibility,
    ) {
        self.update(|cx| {
            window.update(cx, |_, window, cx| {
                window.set_visible(visibility.is_visible(), cx)
            })
        })
        .expect("the test window is open");
    }
}

impl AppContext for TestAppContext {
    fn update_app<R>(&mut self, f: impl FnOnce(&mut App) -> R) -> R {
        self.update(f)
    }

    fn read_app<R>(&self, f: impl FnOnce(&App) -> R) -> R {
        self.read(f)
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
        self.update(|window, cx| {
            take_notified(window, cx);
            window.mark_dirty();
            window.draw(cx);
        });
    }

    pub fn run_until_parked(&self) {
        self.cx.run_until_parked();
    }
}

fn take_notified(window: &mut Window, cx: &mut App) {
    let notified = cx.take_notified(window.window_id());
    window.invalidate(&notified);
    cx.give_back_notified(window.window_id(), notified);
}

pub(crate) fn draw_now(window: &mut Window, cx: &mut App) {
    take_notified(window, cx);
    window.refresh();
    window.draw(cx);
}

pub mod frame_counts {
    use std::cell::{Cell, RefCell};
    use std::collections::HashMap;

    use crate::ui::app::EntityId;
    use crate::ui::window::WindowId;

    const KEPT: usize = 4096;

    #[derive(Clone, Debug, PartialEq, Eq)]
    pub struct FrameCounts {
        pub window: WindowId,
        pub notified: Vec<EntityId>,
        pub refreshed: bool,
        pub rendered: Vec<EntityId>,
        pub reused: Vec<EntityId>,
        pub elements: u64,
    }

    #[derive(Default)]
    struct Counts {
        notified: Vec<EntityId>,
        drawing: Option<FrameCounts>,
        drawn: Vec<FrameCounts>,
        views: HashMap<EntityId, (&'static str, Option<EntityId>)>,
        types: HashMap<EntityId, &'static str>,
    }

    thread_local! {
        static COUNTS: RefCell<Counts> = RefCell::new(Counts::default());
        static PLAIN: Cell<bool> = const { Cell::new(false) };
        static RECORDING: Cell<bool> = const { Cell::new(true) };
    }

    pub fn record(on: bool) {
        RECORDING.with(|recording| recording.set(on));
    }

    fn recording() -> bool {
        RECORDING.with(Cell::get)
    }

    pub fn take_frame_counts() -> Vec<FrameCounts> {
        COUNTS.with(|counts| std::mem::take(&mut counts.borrow_mut().drawn))
    }

    pub fn take_notified() -> Vec<EntityId> {
        COUNTS.with(|counts| std::mem::take(&mut counts.borrow_mut().notified))
    }

    pub fn view_of(entity: EntityId) -> Option<(&'static str, Option<EntityId>)> {
        COUNTS.with(|counts| counts.borrow().views.get(&entity).copied())
    }

    pub fn type_of(entity: EntityId) -> Option<&'static str> {
        COUNTS.with(|counts| {
            let counts = counts.borrow();
            let view = counts.views.get(&entity).map(|(name, _)| *name);
            view.or_else(|| counts.types.get(&entity).copied())
        })
    }

    pub fn reuse_plainly(on: bool) {
        PLAIN.with(|plain| plain.set(on));
    }

    pub(crate) fn reuses_plainly() -> bool {
        PLAIN.with(Cell::get)
    }

    pub(crate) fn name_entity(entity: EntityId, name: &'static str) {
        if !recording() {
            return;
        }
        COUNTS.with(|counts| {
            counts.borrow_mut().types.insert(entity, name);
        });
    }

    pub(crate) fn note_notified(entity: EntityId) {
        if !recording() {
            return;
        }
        COUNTS.with(|counts| {
            let mut counts = counts.borrow_mut();
            if !counts.notified.contains(&entity) {
                counts.notified.push(entity);
            }
        });
    }

    pub(crate) fn note_view(entity: EntityId, name: &'static str, parent: Option<EntityId>) {
        if !recording() {
            return;
        }
        COUNTS.with(|counts| {
            counts.borrow_mut().views.insert(entity, (name, parent));
        });
    }

    pub(crate) fn note_reused(entity: EntityId) {
        if !recording() {
            return;
        }
        COUNTS.with(|counts| {
            if let Some(frame) = counts.borrow_mut().drawing.as_mut() {
                frame.reused.push(entity);
            }
        });
    }

    pub(crate) fn begin_frame(window: WindowId, refreshed: bool) {
        if !recording() {
            return;
        }
        COUNTS.with(|counts| {
            let mut counts = counts.borrow_mut();
            let notified = std::mem::take(&mut counts.notified);
            counts.drawing = Some(FrameCounts {
                window,
                notified,
                refreshed,
                rendered: Vec::new(),
                reused: Vec::new(),
                elements: 0,
            });
        });
    }

    pub(crate) fn end_frame(rendered: &[EntityId], elements: u64) {
        if !recording() {
            return;
        }
        COUNTS.with(|counts| {
            let mut counts = counts.borrow_mut();
            if let Some(mut frame) = counts.drawing.take() {
                frame.rendered = rendered.to_vec();
                frame.elements = elements;
                if counts.drawn.len() == KEPT {
                    counts.drawn.remove(0);
                }
                counts.drawn.push(frame);
            }
        });
    }
}
