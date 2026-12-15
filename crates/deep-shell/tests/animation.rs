use std::time::Duration;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, point, px, size, Animation, AnimationExt, App, Context, Dispatcher, Pixels,
    Window, WindowBounds, WindowId, WindowOptions,
};

const GROW: Duration = Duration::from_millis(200);

struct Bar;

impl Render for Bar {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().child(
            div()
                .debug_selector(|| "bar".into())
                .h(px(10.))
                .with_animation("grow", Animation::new(GROW), |bar, t| bar.w(px(100. * t))),
        )
    }
}

fn bar_window(cx: &mut App) -> WindowId {
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(200.), px(50.)),
        ))),
        ..WindowOptions::default()
    };
    cx.open_window(options, |_, cx| cx.new(|_| Bar))
        .expect("a window")
        .window_id()
}

fn bar_width(cx: &mut App, id: WindowId) -> Pixels {
    cx.update_window(id, |window, _| window.debug_bounds("bar"))
        .flatten()
        .expect("the bar was painted")
        .size
        .width
}

#[test]
fn an_animation_drives_its_value_to_half_at_half_its_duration() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = bar_window(cx);
    cx.draw_window(id);
    assert_eq!(bar_width(cx, id), px(0.));
    cx.dispatcher().clone().advance_clock(GROW / 2);
    assert!(
        cx.draw_window(id).is_some(),
        "a running animation drew no frame"
    );
    assert_eq!(bar_width(cx, id), px(50.));
}

#[test]
fn a_finished_animation_asks_for_no_more_frames() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let id = bar_window(cx);
    cx.draw_window(id);
    cx.dispatcher().clone().advance_clock(GROW);
    assert!(
        cx.window_needs_draw(id),
        "the animation stopped before its end"
    );
    cx.draw_window(id);
    assert_eq!(bar_width(cx, id), px(100.));
    assert!(
        !cx.window_needs_draw(id),
        "a finished animation still asks for frames"
    );
}
