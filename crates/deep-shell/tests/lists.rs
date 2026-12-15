use std::cell::RefCell;
use std::ops::Range;
use std::rc::Rc;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, deferred, div, paint_order, point, px, rgb, size, uniform_list, App, Context,
    Dispatcher, Hsla, Modifiers, Paint, PlatformInput, ScrollDelta, ScrollEvent, TouchPhase,
    Window, WindowBounds, WindowHandle, WindowId, WindowOptions,
};

struct Rows {
    asked: Rc<RefCell<Vec<Range<usize>>>>,
    picked: Option<usize>,
}

impl Render for Rows {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let asked = self.asked.clone();
        uniform_list(
            "rows",
            1000,
            cx.processor(move |this, range: Range<usize>, _, _| {
                asked.borrow_mut().push(range.clone());
                range
                    .map(|n| {
                        let shade = if this.picked == Some(n) {
                            0x0000FF
                        } else {
                            0x101010 + n as u32
                        };
                        div().h(px(20.)).w_full().bg(rgb(shade))
                    })
                    .collect()
            }),
        )
        .h_full()
    }
}

fn open<V: Render>(
    cx: &mut App,
    height: f32,
    build: impl FnOnce(&mut App) -> deep_shell::ui::Entity<V>,
) -> WindowHandle<V> {
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(100.), px(height)),
        ))),
        ..WindowOptions::default()
    };
    cx.open_window(options, |_, cx| build(cx))
        .expect("a window")
}

fn quads(cx: &mut App, id: WindowId) -> Vec<(Hsla, f32)> {
    cx.update_window(id, |window, _| {
        paint_order(window.scene())
            .into_iter()
            .filter_map(|p| match p.paint {
                Paint::Quad { background, .. } => Some((background, p.bounds.origin.y.0)),
                _ => None,
            })
            .collect()
    })
    .expect("the window is open")
}

#[test]
fn a_uniform_list_renders_only_the_rows_in_view_and_a_wheel_brings_later_rows_in() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let asked = Rc::new(RefCell::new(Vec::new()));
    let kept = asked.clone();
    let handle = open(cx, 100., move |cx| {
        cx.new(|_| Rows {
            asked: kept,
            picked: Some(7),
        })
    });
    let id = handle.window_id();
    cx.draw_window(id).expect("the first frame");
    assert_eq!(asked.borrow().last(), Some(&(0..5)));
    assert_eq!(quads(cx, id).len(), 5);

    cx.update_window(id, |window, cx| {
        window.dispatch_event(
            PlatformInput::ScrollWheel(ScrollEvent {
                position: point(px(50.), px(50.)),
                delta: ScrollDelta::Pixels(point(px(0.), px(-110.))),
                modifiers: Modifiers::none(),
                touch_phase: TouchPhase::Moved,
            }),
            cx,
        )
    });
    cx.draw_window(id).expect("the wheel draws a frame");
    assert_eq!(asked.borrow().last(), Some(&(5..11)));
    let blue: Hsla = rgb(0x0000FF).into();
    let picked: Vec<f32> = quads(cx, id)
        .into_iter()
        .filter(|(c, _)| *c == blue)
        .map(|(_, y)| y)
        .collect();
    assert_eq!(picked, vec![20. * 7. - 110.]);
}

struct Layered {
    defer: bool,
}

impl Render for Layered {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let red = div()
            .absolute()
            .top_0()
            .left_0()
            .size(px(50.))
            .bg(rgb(0xFF0000));
        div()
            .size_full()
            .child(div().size(px(10.)).overflow_hidden().child(if self.defer {
                deferred(red).into_any_element()
            } else {
                red.into_any_element()
            }))
            .child(
                div()
                    .absolute()
                    .top_0()
                    .left_0()
                    .size(px(50.))
                    .bg(rgb(0x0000FF)),
            )
    }
}

fn drawn_quads(defer: bool) -> Vec<(Hsla, f32)> {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = open(cx, 100., move |cx| cx.new(|_| Layered { defer }));
    cx.draw_window(handle.window_id()).expect("the first frame");
    quads(cx, handle.window_id())
}

#[test]
fn a_deferred_child_paints_over_later_siblings_and_outside_its_parents_clip() {
    let (red, blue): (Hsla, Hsla) = (rgb(0xFF0000).into(), rgb(0x0000FF).into());
    let plain: Vec<Hsla> = drawn_quads(false).into_iter().map(|(c, _)| c).collect();
    assert_eq!(plain, vec![red, blue]);
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = open(cx, 100., |cx| cx.new(|_| Layered { defer: true }));
    let id = handle.window_id();
    cx.draw_window(id).expect("the first frame");
    let order: Vec<Hsla> = quads(cx, id).into_iter().map(|(c, _)| c).collect();
    assert_eq!(order, vec![blue, red]);
    let clip = cx
        .update_window(id, |window, _| {
            window
                .scene()
                .iter()
                .find(|p| matches!(p.paint, Paint::Quad { background, .. } if background == red))
                .map(|p| p.clip)
        })
        .flatten()
        .expect("the red box is drawn");
    assert!(
        clip.size.width >= px(50.),
        "the deferred box kept its parent's clip: {clip:?}"
    );
}
