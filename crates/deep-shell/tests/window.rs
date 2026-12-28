use std::cell::Cell;
use std::rc::Rc;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    div, AnyView, App, Context, Dispatcher, Entity, Style, Window, WindowAppearance, WindowId,
    WindowOptions,
};

struct Blank;

impl Render for Blank {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
    }
}

#[test]
fn an_appearance_observer_runs_on_each_change_and_stops_once_its_subscription_drops() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = cx
        .open_window(WindowOptions::default(), |_, cx| cx.new(|_| Blank))
        .expect("a window");
    let id = handle.window_id();
    let seen = Rc::new(Cell::new(0));
    let kept = seen.clone();
    let subscription = cx
        .update_window(id, |window, _| {
            window.observe_window_appearance(move |window, _| {
                assert_eq!(window.appearance(), WindowAppearance::Dark);
                kept.set(kept.get() + 1);
            })
        })
        .expect("the window is open");

    cx.update_window(id, |window, cx| {
        window.set_appearance(WindowAppearance::Dark, cx)
    });
    cx.update_window(id, |window, cx| {
        window.set_appearance(WindowAppearance::Dark, cx)
    });
    assert_eq!(seen.get(), 1, "the same appearance twice is one change");

    drop(subscription);
    cx.update_window(id, |window, cx| {
        window.set_appearance(WindowAppearance::Light, cx)
    });
    assert_eq!(seen.get(), 1, "a dropped subscription still ran");
}

struct Page {
    list: Entity<Blank>,
    asks_as_it_renders: bool,
}

impl Render for Page {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if self.asks_as_it_renders {
            cx.refresh_windows();
        }
        div().child(AnyView::from(self.list.clone()).cached(Style::default()))
    }
}

fn page(cx: &mut App, asks_as_it_renders: bool) -> WindowId {
    let window = cx.open_window(WindowOptions::default(), |_, cx| {
        let list = cx.new(|_| Blank);
        cx.new(|_| Page {
            list,
            asks_as_it_renders,
        })
    });
    let id = window.expect("a window").window_id();
    cx.draw_window(id).expect("the first frame");
    id
}

#[test]
fn a_refresh_asked_for_in_a_windows_own_event_draws_every_view_of_it_once() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (here, beside) = (page(cx, false), page(cx, false));
    cx.update_window(here, |_, cx| cx.refresh_windows());
    for window in [here, beside] {
        let drawn = cx.draw_window(window).map(|f| f.views_rendered.len());
        assert_eq!(drawn, Some(2), "the page and its cached list draw again");
        assert!(cx.draw_window(window).is_none(), "one request, one frame");
    }
}

#[test]
fn a_refresh_asked_for_while_a_window_draws_asks_that_window_for_no_frame() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = page(cx, true);
    assert!(
        !cx.window_needs_draw(id),
        "the first frame asked for another"
    );
    cx.update_window(id, |_, cx| cx.refresh_windows());
    assert!(cx.draw_window(id).is_some());
    assert!(!cx.window_needs_draw(id), "the frame asked for another");
}
