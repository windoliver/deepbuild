use std::cell::Cell;
use std::rc::Rc;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{div, App, Context, Dispatcher, Window, WindowAppearance, WindowOptions};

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
