use std::cell::Cell;
use std::rc::Rc;
use std::time::Duration;

use deep_shell::actions;
use deep_shell::ui::frame_counts::take_frame_counts;
use deep_shell::ui::prelude::*;
use deep_shell::ui::test::TestWindowExt as _;
use deep_shell::ui::{
    div, point, px, AnyView, Context, Entity, KeyBinding, Modifiers, ScrollDelta, ScrollWheelEvent,
    Style, TestAppContext, TestDispatcher, VisualTestContext, Window,
};

fn context() -> TestAppContext {
    TestAppContext::build(TestDispatcher::new(0), None)
}

actions!(harness, [Toggle]);

struct Focused {
    toggled: Rc<Cell<u32>>,
    focus: deep_shell::ui::FocusHandle,
}

impl Render for Focused {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let toggled = self.toggled.clone();
        div()
            .key_context("Focused")
            .track_focus(&self.focus)
            .size_full()
            .on_action(move |_: &Toggle, _, _| toggled.set(toggled.get() + 1))
    }
}

#[test]
fn a_keystroke_through_the_visual_context_runs_the_focused_views_action() {
    let mut cx = context();
    cx.update(|cx| cx.bind_keys([KeyBinding::new("cmd-k", Toggle, Some("Focused"))]));
    let toggled = Rc::new(Cell::new(0));
    let kept = toggled.clone();
    let window = cx.add_window(move |window, _| {
        let focus = window.focus_handle();
        window.focus(&focus);
        Focused {
            toggled: kept,
            focus,
        }
    });
    VisualTestContext::from_window(window.into(), &cx).simulate_keystrokes("cmd-k");
    assert_eq!(toggled.get(), 1);
}

struct Halves {
    clicked: Tally,
    scrolled: Tally,
}

type Tally = Rc<Cell<(u32, u32)>>;

fn half(name: &'static str, left: bool, clicked: Tally, scrolled: Tally) -> impl IntoElement {
    let bump = move |cell: &Cell<(u32, u32)>| {
        let (l, r) = cell.get();
        cell.set(if left { (l + 1, r) } else { (l, r + 1) });
    };
    div()
        .id(name)
        .w(px(100.))
        .h(px(100.))
        .on_click(move |_, _, _| bump(&clicked))
        .on_scroll_wheel(move |_, _, _| bump(&scrolled))
}

impl Render for Halves {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .flex()
            .size_full()
            .child(half(
                "left",
                true,
                self.clicked.clone(),
                self.scrolled.clone(),
            ))
            .child(half(
                "right",
                false,
                self.clicked.clone(),
                self.scrolled.clone(),
            ))
    }
}

#[test]
fn a_simulated_click_and_scroll_reach_only_the_element_under_the_pointer() {
    let mut cx = context();
    let clicked = Rc::new(Cell::new((0, 0)));
    let scrolled = Rc::new(Cell::new((0, 0)));
    let (c, s) = (clicked.clone(), scrolled.clone());
    let window = cx.add_window(move |_, _| Halves {
        clicked: c,
        scrolled: s,
    });
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    visual.simulate_click(point(px(50.), px(50.)), Modifiers::none());
    let over_right = point(px(150.), px(50.));
    visual.simulate_mouse_move(over_right, None, Modifiers::none());
    visual.simulate_event(ScrollWheelEvent {
        position: over_right,
        delta: ScrollDelta::Pixels(point(px(0.), px(-20.))),
        ..Default::default()
    });
    assert_eq!(clicked.get(), (1, 0));
    assert_eq!(scrolled.get(), (0, 1));
}

#[test]
fn run_until_parked_runs_a_spawned_task() {
    let cx = context();
    let ran = Rc::new(Cell::new(false));
    let kept = ran.clone();
    cx.update(|cx| cx.spawn(move |_| async move { kept.set(true) }).detach());
    assert!(!ran.get(), "the task ran before the context parked");
    cx.run_until_parked();
    assert!(ran.get());
}

#[test]
fn advance_clock_fires_a_timer_when_the_clock_reaches_it_and_not_before() {
    let cx = context();
    let fired = Rc::new(Cell::new(false));
    let kept = fired.clone();
    let timer = cx.executor().timer(Duration::from_millis(250));
    cx.update(|cx| {
        cx.spawn(move |_| async move {
            timer.await;
            kept.set(true);
        })
        .detach()
    });
    cx.executor().advance_clock(Duration::from_millis(249));
    assert!(!fired.get(), "the timer fired 1 ms early");
    cx.executor().advance_clock(Duration::from_millis(1));
    assert!(fired.get());
}

struct Leaf;

impl Render for Leaf {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().child("leaf")
    }
}

struct Holder {
    leaf: Entity<Leaf>,
}

impl Render for Holder {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .child(AnyView::from(self.leaf.clone()).cached(Style::default().size_full()))
    }
}

#[test]
fn take_frame_counts_reports_one_frame_per_draw_with_the_views_it_rendered() {
    let mut cx = context();
    let leaf = cx.new(|_| Leaf);
    let held = leaf.clone();
    let window = cx.add_window(move |_, _| Holder { leaf: held });
    let holder = cx
        .update(|cx| window.entity(cx))
        .expect("the root view")
        .entity_id();
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    drop(take_frame_counts());

    visual.draw();
    let drawn = take_frame_counts();
    assert_eq!(drawn.len(), 1, "{drawn:?}");
    assert_eq!(drawn[0].rendered, vec![holder]);
    assert!(drawn[0].elements > 0);

    cx.update_window(window.into(), |_, window, cx| window.render_frame(cx))
        .unwrap();
    assert_eq!(take_frame_counts().len(), 1);

    cx.update(|cx| leaf.update(cx, |_, cx| cx.notify()));
    let drawn = take_frame_counts();
    assert_eq!(drawn.len(), 1, "{drawn:?}");
    assert!(drawn[0].rendered.contains(&leaf.entity_id()));
}
