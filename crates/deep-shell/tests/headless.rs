use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;

use deep_shell::ui::frame_counts::{take_frame_counts, take_notified, view_of};
use deep_shell::ui::platform::{current_headless_renderer, current_platform};
use deep_shell::ui::prelude::*;
use deep_shell::ui::test::TestWindowExt as _;
use deep_shell::ui::{
    black, div, point, px, size, white, AnyView, AnyWindowHandle, Context, Entity,
    HeadlessAppContext, Style, TestAppContext, TestDispatcher, TestSupportExt as _, Window,
};

struct Word;

impl Render for Word {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .bg(white())
            .p(px(20.))
            .text_color(black())
            .text_size(px(40.))
            .child("W")
    }
}

#[test]
fn a_headless_app_captures_a_glyph_drawn_by_the_real_text_system_at_its_place() {
    let mut cx = HeadlessAppContext::with_platform(
        current_platform(true).text_system(),
        Arc::new(()),
        current_headless_renderer,
    );
    let window = cx
        .open_window(size(px(200.), px(100.)), |_, cx| cx.new(|_| Word))
        .expect("a headless window");
    let shot = cx
        .capture_screenshot(window.into())
        .expect("an offscreen capture");
    let (width, height) = shot.dimensions();
    assert_eq!((width, height), (200, 100));
    let raw = shot.into_raw();
    let pixel = |x: u32, y: u32| {
        let at = ((y * width + x) * 4) as usize;
        [raw[at], raw[at + 1], raw[at + 2], raw[at + 3]]
    };
    assert_eq!(pixel(150, 80), [0xFF, 0xFF, 0xFF, 0xFF], "the white page");
    let ink = (20..70)
        .flat_map(|y| (20..70).map(move |x| (x, y)))
        .filter(|&(x, y)| pixel(x, y)[0] < 0x80)
        .count();
    assert!(ink > 40, "the W left {ink} dark pixels at its place");
}

type Log = Rc<RefCell<Vec<&'static str>>>;

fn button(name: &'static str, log: Log) -> impl IntoElement {
    div()
        .id(name)
        .w(px(80.))
        .h(px(40.))
        .on_click(move |_, _, _| log.borrow_mut().push(name))
        .test_support()
}

struct Pair {
    log: Log,
}

impl Render for Pair {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .flex()
            .size_full()
            .child(button("left", self.log.clone()))
            .child(button("right", self.log.clone()))
    }
}

#[test]
fn a_click_by_element_id_reaches_that_element_and_no_other() {
    let mut cx = TestAppContext::build(TestDispatcher::new(0), None);
    let log = Log::default();
    let kept = log.clone();
    let window = cx.add_window(move |_, _| Pair { log: kept });
    cx.update_window(window.into(), |_, window, cx| {
        window.render_frame(cx);
        assert_eq!(window.find("right").bounds().origin.x, px(80.));
        assert!(window.try_find("middle").is_none());
        window.click("right", cx);
    })
    .unwrap();
    let clicked = window
        .update(&mut cx, |pair, _, _| pair.log.borrow().clone())
        .unwrap();
    assert_eq!(clicked, vec!["right"]);
}

struct Leaf {
    name: &'static str,
}

impl Render for Leaf {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .id(self.name)
            .size_full()
            .child(self.name)
            .test_support()
    }
}

struct Holder {
    a: Entity<Leaf>,
    b: Entity<Leaf>,
}

impl Render for Holder {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let cached = |leaf: &Entity<Leaf>| {
            div()
                .w(px(100.))
                .h(px(40.))
                .child(AnyView::from(leaf.clone()).cached(Style::default().size_full()))
        };
        div().child(cached(&self.a)).child(cached(&self.b))
    }
}

fn holder(
    cx: &mut HeadlessAppContext,
) -> (Entity<Leaf>, Entity<Leaf>, Entity<Holder>, AnyWindowHandle) {
    let a = cx.new(|_| Leaf { name: "a" });
    let b = cx.new(|_| Leaf { name: "b" });
    let (held_a, held_b) = (a.clone(), b.clone());
    let window = cx
        .open_window(size(px(200.), px(100.)), move |_, cx| {
            cx.new(|_| Holder {
                a: held_a,
                b: held_b,
            })
        })
        .expect("a headless window");
    let root = window.entity(cx).expect("the root view");
    (a, b, root, window.into())
}

fn unrendered() -> HeadlessAppContext {
    HeadlessAppContext::with_platform(current_platform(true).text_system(), Arc::new(()), || {
        Ok(None)
    })
}

#[test]
fn an_element_inside_a_cached_view_the_last_frame_reused_is_still_found() {
    let mut cx = unrendered();
    let (a, b, _, window) = holder(&mut cx);
    drop(take_frame_counts());
    cx.update(|cx| b.update(cx, |_, cx| cx.notify()));
    let drawn = take_frame_counts();
    assert_eq!(drawn.len(), 1, "{drawn:?}");
    assert_eq!(drawn[0].reused, vec![a.entity_id()]);
    let found = cx
        .update_window(window, |_, window, _| window.try_find("a").is_some())
        .unwrap();
    assert!(found, "a vanished with its reused view");
}

#[test]
fn take_notified_and_view_of_report_the_notified_view_and_where_it_rendered() {
    let mut cx = unrendered();
    let (a, b, root, window) = holder(&mut cx);
    cx.draw_on_request();
    drop(take_frame_counts());
    drop(take_notified());

    cx.update(|cx| b.update(cx, |_, cx| cx.notify()));
    assert_eq!(take_notified(), vec![b.entity_id()]);

    cx.update(|cx| b.update(cx, |_, cx| cx.notify()));
    assert!(cx.request_frame(window));
    let drawn = take_frame_counts();
    assert_eq!(drawn.len(), 1, "{drawn:?}");
    assert_eq!(drawn[0].window, window.window_id());
    assert_eq!(drawn[0].notified, vec![b.entity_id()]);
    assert_eq!(drawn[0].reused, vec![a.entity_id()]);
    assert_eq!(
        view_of(b.entity_id()),
        Some((std::any::type_name::<Leaf>(), Some(root.entity_id())))
    );
}

struct Inner {
    leaf: Entity<Leaf>,
}

impl Render for Inner {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().child(
            div()
                .w(px(100.))
                .h(px(40.))
                .child(AnyView::from(self.leaf.clone()).cached(Style::default().size_full())),
        )
    }
}

struct Banded {
    inner: Entity<Inner>,
}

impl Render for Banded {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .pt(px(30.))
            .pl(px(20.))
            .child(AnyView::from(self.inner.clone()).cached(Style::default().size_full()))
    }
}

#[test]
fn a_cached_view_inside_a_cached_view_draws_where_it_is_laid_out() {
    let mut cx = TestAppContext::build(TestDispatcher::new(0), None);
    let window = cx.add_window(move |_, cx| {
        let leaf = cx.new(|_| Leaf { name: "a" });
        let inner = cx.new(|_| Inner { leaf });
        Banded { inner }
    });
    cx.update_window(window.into(), |_, window, cx| {
        window.render_frame(cx);
        assert_eq!(window.find("a").bounds().origin, point(px(20.), px(30.)));
    })
    .unwrap();
}
