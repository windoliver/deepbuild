use std::cell::Cell;
use std::rc::Rc;
use std::sync::mpsc;
use std::time::{Duration, Instant};

use deep_shell::actions;
use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, point, px, rgb, size, AnyView, App, BackgroundExecutor, Bounds, Context,
    Dispatcher, Entity, ForegroundExecutor, KeyBinding, Modifiers, MouseButton, MouseDownEvent,
    MouseUpEvent, Pixels, Point, Style, Window, WindowBounds, WindowHandle, WindowOptions,
};

const ROW: f32 = 28.;

struct Row {
    index: usize,
}

impl Render for Row {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .id(("row", self.index))
            .w_full()
            .h(px(ROW))
            .hover(|s| s.bg(rgb(0xE6E6E3)))
            .child(format!("Session {}", self.index))
    }
}

struct List {
    rows: Vec<Entity<Row>>,
}

impl Render for List {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .flex()
            .flex_col()
            .size_full()
            .bg(rgb(0xF2F2F0))
            .children(
                self.rows.iter().map(|row| {
                    AnyView::from(row.clone()).cached(Style::default().w_full().h(px(ROW)))
                }),
            )
    }
}

fn window_of<V: Render>(
    cx: &mut App,
    height: f32,
    build: impl FnOnce(&mut App) -> Entity<V>,
) -> WindowHandle<V> {
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(300.), px(height)),
        ))),
        ..WindowOptions::default()
    };
    cx.open_window(options, |_, cx| build(cx))
        .expect("a window")
}

fn row_bounds(index: usize) -> Bounds<Pixels> {
    bounds(
        point(px(0.), px(index as f32 * ROW)),
        size(px(300.), px(ROW)),
    )
}

fn move_to(cx: &mut App, handle: WindowHandle<List>, y: f32) {
    cx.update_window(handle.window_id(), |window, cx| {
        window.simulate_mouse_move(point(px(150.), px(y)), cx)
    });
}

#[test]
fn moving_the_pointer_across_a_thousand_rows_renders_and_damages_only_the_two_rows_whose_hover_changed(
) {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = window_of(cx, 1000. * ROW, |cx| {
        let rows = (0..1000).map(|index| cx.new(|_| Row { index })).collect();
        cx.new(|_| List { rows })
    });
    let id = handle.window_id();
    let first = cx.draw_window(id).expect("the first frame draws");
    assert_eq!(first.views_rendered.len(), 1001);

    move_to(cx, handle, 10. * ROW + 5.);
    cx.draw_window(id).expect("hovering row 10 draws a frame");
    move_to(cx, handle, 11. * ROW + 5.);
    let frame = cx.draw_window(id).expect("moving to row 11 draws a frame");

    let rows = cx
        .update_window(id, |window, cx| {
            let list = window.root_entity_id().expect("a root view");
            let _ = cx;
            frame
                .views_rendered
                .iter()
                .filter(|v| **v != list)
                .copied()
                .collect::<Vec<_>>()
        })
        .expect("the window is open");
    let list = handle.entity(cx).expect("the list view");
    let wanted: Vec<_> = [10, 11]
        .iter()
        .map(|i| list.read(cx).rows[*i].entity_id())
        .collect();
    let mut rendered = rows.clone();
    rendered.sort();
    let mut expected = wanted.clone();
    expected.sort();
    assert_eq!(rendered, expected, "only rows 10 and 11 render again");

    let changed = row_bounds(10).union(&row_bounds(11));
    assert!(
        !frame.damage.is_empty(),
        "the hover change damages the window"
    );
    for rect in &frame.damage {
        assert!(
            changed.covers(rect),
            "damage {rect:?} reaches past rows 10 and 11 ({changed:?})"
        );
    }
}

#[test]
fn a_still_window_draws_no_frame_until_something_it_shows_changes() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = window_of(cx, 10. * ROW, |cx| {
        let rows = (0..10).map(|index| cx.new(|_| Row { index })).collect();
        cx.new(|_| List { rows })
    });
    let id = handle.window_id();
    assert!(cx.draw_window(id).is_some());
    assert!(
        cx.draw_window(id).is_none(),
        "nothing changed, yet a frame drew"
    );
    assert!(!cx.window_needs_draw(id));
    move_to(cx, handle, 5.);
    assert!(cx.window_needs_draw(id), "a hover change asks for a frame");
    assert!(cx.draw_window(id).is_some());
    move_to(cx, handle, 6.);
    assert!(
        !cx.window_needs_draw(id),
        "moving within the same row changes nothing on screen"
    );
}

struct Count {
    n: usize,
}

struct Shows {
    count: Entity<Count>,
}

impl Render for Shows {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div().child(format!("{}", self.count.read(cx).n))
    }
}

struct Ignores;

impl Render for Ignores {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().child("fixed")
    }
}

struct Pair {
    shows: Entity<Shows>,
    ignores: Entity<Ignores>,
}

impl Render for Pair {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .flex_col()
            .child(AnyView::from(self.shows.clone()).cached(Style::default().w_full().h(px(20.))))
            .child(AnyView::from(self.ignores.clone()).cached(Style::default().w_full().h(px(20.))))
    }
}

#[test]
fn notifying_a_model_renders_again_only_the_views_that_read_it() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let count = cx.new(|_| Count { n: 0 });
    let handle = window_of(cx, 100., |cx| {
        let shows = cx.new(|_| Shows {
            count: count.clone(),
        });
        let ignores = cx.new(|_| Ignores);
        cx.new(|_| Pair { shows, ignores })
    });
    let id = handle.window_id();
    cx.draw_window(id).expect("the first frame");
    count.update(cx, |c, cx| {
        c.n = 1;
        cx.notify();
    });
    let frame = cx.draw_window(id).expect("the reader renders again");
    let pair = handle.entity(cx).expect("the root");
    let shows = pair.read(cx).shows.entity_id();
    let ignores = pair.read(cx).ignores.entity_id();
    assert!(frame.views_rendered.contains(&shows));
    assert!(
        !frame.views_rendered.contains(&ignores),
        "a view that never read the count rendered again"
    );
}

struct Stack {
    top_occludes: bool,
    clicked: Rc<Cell<(u32, u32)>>,
}

impl Render for Stack {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let (under, over) = (self.clicked.clone(), self.clicked.clone());
        let top = div()
            .id("over")
            .absolute()
            .top_0()
            .left_0()
            .size(px(100.))
            .on_click(move |_, _, _| over.set((over.get().0, over.get().1 + 1)));
        div()
            .size_full()
            .child(
                div()
                    .id("under")
                    .absolute()
                    .top_0()
                    .left_0()
                    .size(px(100.))
                    .on_click(move |_, _, _| under.set((under.get().0 + 1, under.get().1))),
            )
            .child(if self.top_occludes {
                top.occlude()
            } else {
                top
            })
    }
}

fn clicks(top_occludes: bool) -> (u32, u32) {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let clicked = Rc::new(Cell::new((0, 0)));
    let kept = clicked.clone();
    let handle = window_of(cx, 200., move |cx| {
        cx.new(|_| Stack {
            top_occludes,
            clicked: kept,
        })
    });
    let id = handle.window_id();
    cx.draw_window(id);
    cx.update_window(id, |window, cx| {
        window.simulate_click(point(px(50.), px(50.)), Modifiers::none(), cx)
    });
    cx.update_window(id, |window, cx| {
        window.simulate_click(point(px(150.), px(150.)), Modifiers::none(), cx)
    });
    clicked.get()
}

#[test]
fn a_click_reaches_every_element_under_the_pointer_unless_the_top_one_occludes() {
    assert_eq!(clicks(false), (1, 1));
    assert_eq!(clicks(true), (0, 1));
}

fn access_press_on_the_node_under(top_occludes: bool) -> (u32, u32, bool) {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let clicked = Rc::new(Cell::new((0, 0)));
    let kept = clicked.clone();
    let keyboard = Rc::new(Cell::new(false));
    let named = keyboard.clone();
    let handle = window_of(cx, 200., move |cx| {
        cx.new(|_| Overlap {
            top_occludes,
            clicked: kept,
            named,
        })
    });
    let id = handle.window_id();
    cx.draw_window(id);
    cx.update_window(id, |window, cx| {
        let under = window
            .access_nodes()
            .iter()
            .find(|node| node.label.as_deref() == Some("Under"))
            .cloned()
            .expect("the node named Under");
        window.press_access_node(&under, cx)
    });
    let (under, over) = clicked.get();
    (under, over, keyboard.get())
}

struct Overlap {
    top_occludes: bool,
    clicked: Rc<Cell<(u32, u32)>>,
    named: Rc<Cell<bool>>,
}

impl Render for Overlap {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let (under, over, named) = (
            self.clicked.clone(),
            self.clicked.clone(),
            self.named.clone(),
        );
        let top = div()
            .id("over")
            .absolute()
            .top_0()
            .left_0()
            .size(px(100.))
            .on_click(move |_, _, _| over.set((over.get().0, over.get().1 + 1)));
        div()
            .size_full()
            .child(
                div()
                    .id("under")
                    .role(deep_shell::ui::Role::Button)
                    .aria_label("Under")
                    .absolute()
                    .top_0()
                    .left_0()
                    .size(px(100.))
                    .on_click(move |_, window, _| {
                        named.set(window.pressed_by_name());
                        under.set((under.get().0 + 1, under.get().1))
                    }),
            )
            .child(if self.top_occludes {
                top.occlude()
            } else {
                top
            })
    }
}

#[test]
fn an_accessibility_press_clicks_the_node_it_names_and_nothing_laid_over_it() {
    assert_eq!(access_press_on_the_node_under(false), (1, 0, true));
    assert_eq!(access_press_on_the_node_under(true), (0, 0, false));
}

actions!(test, [Toggle]);

struct Panel {
    focus: deep_shell::ui::FocusHandle,
    context: &'static str,
    toggled: Rc<Cell<u32>>,
}

impl Render for Panel {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let toggled = self.toggled.clone();
        div()
            .key_context(self.context)
            .track_focus(&self.focus)
            .size_full()
            .on_action(move |_: &Toggle, _, _| toggled.set(toggled.get() + 1))
    }
}

fn toggles(context: &'static str, focused: bool) -> u32 {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    cx.bind_keys([KeyBinding::new("cmd-k", Toggle, Some("Panel && !Input"))]);
    let toggled = Rc::new(Cell::new(0));
    let kept = toggled.clone();
    let handle = cx
        .open_window(WindowOptions::default(), move |window, cx| {
            let focus = window.focus_handle();
            if focused {
                window.focus(&focus, cx);
            }
            cx.new(|_| Panel {
                focus,
                context,
                toggled: kept,
            })
        })
        .expect("a window");
    let id = handle.window_id();
    cx.draw_window(id);
    cx.update_window(id, |window, cx| window.simulate_keystrokes("cmd-k", cx));
    toggled.get()
}

#[test]
fn a_bound_key_runs_its_action_only_where_the_context_predicate_holds() {
    assert_eq!(toggles("Panel", true), 1);
    assert_eq!(toggles("Panel Input", true), 0);
    assert_eq!(toggles("Sidebar", true), 0);
}

#[test]
fn a_timer_on_the_test_clock_fires_when_the_clock_reaches_it_and_not_before() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let fired = Rc::new(Cell::new(false));
    let kept = fired.clone();
    let timer = cx.background_executor().timer(Duration::from_millis(250));
    cx.foreground_executor()
        .spawn(async move {
            timer.await;
            kept.set(true);
        })
        .detach();
    let dispatcher = cx.dispatcher().clone();
    dispatcher.run_until_parked();
    assert!(!fired.get());
    dispatcher.advance_clock(Duration::from_millis(249));
    assert!(!fired.get(), "the timer fired 1 ms early");
    dispatcher.advance_clock(Duration::from_millis(1));
    assert!(fired.get(), "the timer did not fire at 250 ms");
}

#[test]
fn a_timer_a_background_thread_sets_while_the_main_loop_waits_with_none_due_wakes_it_and_fires() {
    let dispatcher = Dispatcher::real(1);
    let (wake, woken) = mpsc::channel();
    dispatcher.set_wake(move || {
        let _ = wake.send(());
    });
    let background = BackgroundExecutor::new(dispatcher.clone());
    let (open, gate) = mpsc::channel::<()>();
    background
        .spawn(async move {
            let _ = gate.recv();
        })
        .detach();
    let timer = background.timer(Duration::from_millis(20));
    let fired = Rc::new(Cell::new(false));
    let kept = fired.clone();
    ForegroundExecutor::new(dispatcher.clone())
        .spawn(async move {
            timer.await;
            kept.set(true);
        })
        .detach();
    while woken.try_recv().is_ok() {}
    let given_up = Instant::now() + Duration::from_secs(2);
    while Instant::now() < given_up {
        dispatcher.run_foreground();
        if fired.get() {
            break;
        }
        let wait = dispatcher.next_timer().map_or_else(
            || given_up.saturating_duration_since(Instant::now()),
            |due| due.saturating_sub(dispatcher.now()),
        );
        let _ = open.send(());
        let _ = woken.recv_timeout(wait);
    }
    dispatcher.stop();
    assert!(
        fired.get(),
        "a 20 ms timer set while the main loop waited with no timer due never fired in 2 s"
    );
}

#[test]
fn a_line_of_text_gives_its_box_the_width_and_height_deep_text_shapes() {
    struct Word;
    impl Render for Word {
        fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
            div()
                .flex()
                .child(div().debug_selector(|| "word".into()).child("Hello"))
        }
    }
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = window_of(cx, 100., |cx| cx.new(|_| Word));
    cx.draw_window(handle.window_id());
    let word = cx
        .update_window(handle.window_id(), |window, _| window.debug_bounds("word"))
        .flatten()
        .expect("the word's box was painted");
    assert!(
        word.size.width > px(20.) && word.size.width < px(60.),
        "{word:?}"
    );
    assert!(
        word.size.height > px(12.) && word.size.height < px(30.),
        "{word:?}"
    );
}

struct Pressable {
    clicked: Rc<Cell<u32>>,
}

impl Render for Pressable {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let clicked = self.clicked.clone();
        div().size_full().child(
            div()
                .id("pressable")
                .size(px(100.))
                .on_mouse_down(MouseButton::Left, |_, window, _| window.refresh())
                .on_click(move |_, _, _| clicked.set(clicked.get() + 1)),
        )
    }
}

#[test]
fn a_click_lands_when_a_frame_is_drawn_between_its_press_and_its_release() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let clicked = Rc::new(Cell::new(0));
    let kept = clicked.clone();
    let handle = window_of(cx, 200., move |cx| cx.new(|_| Pressable { clicked: kept }));
    let id = handle.window_id();
    cx.draw_window(id);
    let at = point(px(50.), px(50.));
    cx.update_window(id, |window, cx| {
        window.dispatch_event(
            MouseDownEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::none(),
                click_count: 1,
                first_mouse: false,
            }
            .into(),
            cx,
        )
    });
    assert!(cx.draw_window(id).is_some(), "the press redraws the window");
    cx.update_window(id, |window, cx| {
        window.dispatch_event(
            MouseUpEvent {
                button: MouseButton::Left,
                position: at,
                modifiers: Modifiers::none(),
                click_count: 1,
            }
            .into(),
            cx,
        )
    });
    assert_eq!(clicked.get(), 1);
}

struct Tip;

impl Render for Tip {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().w(px(40.)).h(px(20.)).bg(rgb(0x202020))
    }
}

struct Tipped;

impl Render for Tipped {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().child(
            div()
                .id("tipped")
                .size(px(100.))
                .tooltip(|_, cx| cx.new(|_| Tip).into())
                .tooltip_show_delay(Duration::from_millis(300)),
        )
    }
}

fn tip_bounds(cx: &mut App, id: deep_shell::ui::WindowId) -> Vec<Bounds<Pixels>> {
    cx.draw_window(id);
    cx.update_window(id, |window, _| {
        window
            .scene()
            .iter()
            .filter(|p| {
                matches!(p.paint, deep_shell::ui::Paint::Quad { background, .. }
                    if background == rgb(0x202020).into())
            })
            .map(|p| p.bounds)
            .collect()
    })
    .expect("the window is open")
}

#[test]
fn a_tooltip_shows_by_the_pointer_after_its_delay_and_goes_once_the_pointer_leaves() {
    let dispatcher = Dispatcher::test();
    let app = App::start(dispatcher.clone());
    let handle = {
        let cx = &mut *app.borrow_mut();
        window_of(cx, 200., |cx| cx.new(|_| Tipped))
    };
    let id = handle.window_id();
    let hover = |at: Point<Pixels>| {
        let cx = &mut *app.borrow_mut();
        cx.draw_window(id);
        cx.update_window(id, |window, cx| window.simulate_mouse_move(at, cx));
    };
    hover(point(px(50.), px(50.)));
    dispatcher.advance_clock(Duration::from_millis(200));
    dispatcher.run_until_parked();
    assert!(
        tip_bounds(&mut app.borrow_mut(), id).is_empty(),
        "shown before its delay"
    );
    dispatcher.advance_clock(Duration::from_millis(200));
    dispatcher.run_until_parked();
    assert_eq!(
        tip_bounds(&mut app.borrow_mut(), id),
        vec![bounds(point(px(51.), px(51.)), size(px(40.), px(20.)))]
    );
    hover(point(px(150.), px(150.)));
    assert!(
        tip_bounds(&mut app.borrow_mut(), id).is_empty(),
        "kept after the pointer left"
    );
}
