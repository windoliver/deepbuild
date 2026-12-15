use std::cell::Cell;
use std::rc::Rc;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    div, px, AnyView, App, Context, Dispatcher, Entity, Style, Window, WindowOptions,
};

struct Counted {
    renders: Rc<Cell<u32>>,
}

impl Render for Counted {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        self.renders.set(self.renders.get() + 1);
        div().size_full()
    }
}

struct Holder {
    counted: Entity<Counted>,
}

impl Render for Holder {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .w(px(100.))
            .h(px(40.))
            .child(AnyView::from(self.counted.clone()).cached(Style::default().size_full()))
    }
}

#[test]
fn a_cached_view_a_next_frame_callback_notifies_renders_in_that_same_frame() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let renders = Rc::new(Cell::new(0));
    let counted = cx.new(|_| Counted {
        renders: renders.clone(),
    });
    let view = counted.entity_id();
    let id = cx
        .open_window(WindowOptions::default(), |_, cx| {
            cx.new(|_| Holder { counted })
        })
        .expect("a window")
        .window_id();
    cx.draw_window(id);
    cx.update_window(id, |window, _| window.refresh());
    cx.draw_window(id);
    let before = renders.get();
    cx.update_window(id, |window, _| {
        window.on_next_frame(move |_, cx| cx.notify(view))
    });
    cx.draw_window(id);
    assert_eq!(
        renders.get(),
        before + 1,
        "the notified view waited a frame to render"
    );
}

struct Still;

impl Render for Still {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full()
    }
}

struct Lit;

impl Render for Lit {
    fn render(&mut self, window: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let shade = if window.is_window_active() { 0.9 } else { 0.4 };
        div()
            .size_full()
            .bg(deep_shell::ui::hsla(0., 0., shade, 1.))
    }
}

fn drawn_then_deactivated<V: Render>(view: impl FnOnce() -> V + 'static) -> bool {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = cx
        .open_window(WindowOptions::default(), move |_, cx| cx.new(|_| view()))
        .expect("a window")
        .window_id();
    cx.update_window(id, |window, cx| window.set_active(true, cx));
    cx.draw_window(id);
    cx.update_window(id, |window, cx| window.set_active(false, cx));
    cx.window_needs_draw(id)
}

#[test]
fn a_window_whose_frame_never_read_its_activation_needs_no_frame_when_it_loses_focus() {
    assert!(
        !drawn_then_deactivated(|| Still),
        "losing focus redrew a frame that doesn't depend on it"
    );
}

#[test]
fn a_window_whose_frame_read_its_activation_redraws_when_it_loses_focus() {
    assert!(
        drawn_then_deactivated(|| Lit),
        "a frame shaded by the window's activation kept its stale shade"
    );
}
