use std::cell::Cell;
use std::rc::Rc;
use std::time::Duration;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, deferred, div, paint_order, point, px, rgb, size, App, Context, Dispatcher,
    EventEmitter, FocusHandle, Focusable, Modifiers, Paint, PromptLevel, PromptResponse, Window,
    WindowBounds, WindowOptions,
};

struct Page;

impl Render for Page {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().debug_selector(|| "page".into())
    }
}

struct Card {
    focus: FocusHandle,
    answers: Vec<String>,
}

impl EventEmitter<PromptResponse> for Card {}

impl Focusable for Card {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus.clone()
    }
}

impl Render for Card {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div().size_full().child(
            div()
                .absolute()
                .top(px(50.))
                .left(px(50.))
                .w(px(200.))
                .debug_selector(|| "card".into())
                .children(self.answers.iter().enumerate().map(|(index, _)| {
                    div()
                        .id(("answer", index))
                        .h(px(20.))
                        .on_click(cx.listener(move |_, _, _, cx| cx.emit(PromptResponse(index))))
                })),
        )
    }
}

#[test]
fn a_custom_prompt_shows_its_card_over_the_page_and_answers_with_the_clicked_index_then_closes() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    cx.set_prompt_builder(|_, _, _, answers, handle, window, cx| {
        let answers = answers.iter().map(|a| a.label().to_string()).collect();
        let card = cx.new(|_| Card {
            focus: window.focus_handle(),
            answers,
        });
        handle.with_view(card, window, cx)
    });
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(300.), px(300.)),
        ))),
        ..WindowOptions::default()
    };
    let handle = cx
        .open_window(options, |_, cx| cx.new(|_| Page))
        .expect("a window");
    let id = handle.window_id();
    cx.draw_window(id);

    let mut answer = cx
        .update_window(id, |window, cx| {
            window.prompt(PromptLevel::Info, "Ship it?", None, &["Yes", "No"], cx)
        })
        .expect("the window is open");
    cx.draw_window(id).expect("the prompt draws a frame");
    let card = cx
        .update_window(id, |window, _| window.debug_bounds("card"))
        .flatten();
    assert!(card.is_some(), "the card isn't drawn");

    cx.update_window(id, |window, cx| {
        window.simulate_click(point(px(60.), px(80.)), Modifiers::none(), cx)
    });
    assert_eq!(answer.try_recv().ok().flatten(), Some(1));
    cx.draw_window(id);
    let shown = cx
        .update_window(id, |window, _| {
            (window.debug_bounds("card"), window.has_active_prompt())
        })
        .expect("the window is open");
    assert_eq!(shown, (None, false), "the card stayed after its answer");
}

struct Tip;

impl Render for Tip {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().w(px(40.)).h(px(20.)).bg(rgb(0x202020))
    }
}

struct TippedPage;

impl Render for TippedPage {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().child(
            div()
                .id("tipped")
                .size(px(100.))
                .tooltip(|_, cx| cx.new(|_| Tip).into()),
        )
    }
}

#[test]
fn a_tooltip_showing_when_the_card_opens_is_not_drawn_while_the_card_shows() {
    let dispatcher = Dispatcher::test();
    let app = App::start(dispatcher.clone());
    let id = {
        let cx = &mut *app.borrow_mut();
        cx.set_prompt_builder(|_, _, _, answers, handle, window, cx| {
            let answers = answers.iter().map(|a| a.label().to_string()).collect();
            let card = cx.new(|_| Card {
                focus: window.focus_handle(),
                answers,
            });
            handle.with_view(card, window, cx)
        });
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(bounds(
                point(px(0.), px(0.)),
                size(px(300.), px(300.)),
            ))),
            ..WindowOptions::default()
        };
        let id = cx
            .open_window(options, |_, cx| cx.new(|_| TippedPage))
            .expect("a window")
            .window_id();
        cx.draw_window(id);
        cx.update_window(id, |window, cx| {
            window.simulate_mouse_move(point(px(20.), px(20.)), cx)
        });
        id
    };
    dispatcher.advance_clock(Duration::from_secs(1));
    dispatcher.run_until_parked();
    let tips = |cx: &mut App| {
        cx.draw_window(id);
        cx.update_window(id, |window, _| {
            window
                .scene()
                .iter()
                .filter(|p| {
                    matches!(p.paint, Paint::Quad { background, .. }
                        if background == rgb(0x202020).into())
                })
                .count()
        })
        .expect("the window is open")
    };
    let cx = &mut *app.borrow_mut();
    assert_eq!(tips(cx), 1, "the tooltip didn't show before the card");
    drop(cx.update_window(id, |window, cx| {
        window.prompt(PromptLevel::Info, "Ship it?", None, &["Yes"], cx)
    }));
    assert_eq!(tips(cx), 0, "the tooltip drew while the card showed");
}

struct CoveredPage {
    clicked: Rc<Cell<bool>>,
}

impl Render for CoveredPage {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let clicked = self.clicked.clone();
        div().size_full().child(
            deferred(
                div()
                    .id("over")
                    .absolute()
                    .size(px(300.))
                    .bg(rgb(0x00FF00))
                    .on_click(move |_, _, _| clicked.set(true)),
            )
            .with_priority(999),
        )
    }
}

struct OccludingCard {
    focus: FocusHandle,
}

impl EventEmitter<PromptResponse> for OccludingCard {}

impl Focusable for OccludingCard {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus.clone()
    }
}

impl Render for OccludingCard {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div().size_full().occlude().child(
            div()
                .id("answer")
                .absolute()
                .top(px(50.))
                .left(px(50.))
                .size(px(100.))
                .bg(rgb(0xFF0000))
                .on_click(cx.listener(|_, _, _, cx| cx.emit(PromptResponse(0)))),
        )
    }
}

#[test]
fn the_card_paints_over_and_takes_the_click_from_a_deferred_overlay_of_the_highest_priority() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    cx.set_prompt_builder(|_, _, _, _, handle, window, cx| {
        let card = cx.new(|_| OccludingCard {
            focus: window.focus_handle(),
        });
        handle.with_view(card, window, cx)
    });
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(300.), px(300.)),
        ))),
        ..WindowOptions::default()
    };
    let clicked = Rc::new(Cell::new(false));
    let page_clicked = clicked.clone();
    let id = cx
        .open_window(options, |_, cx| {
            cx.new(|_| CoveredPage {
                clicked: page_clicked,
            })
        })
        .expect("a window")
        .window_id();
    cx.draw_window(id);
    let mut answer = cx
        .update_window(id, |window, cx| {
            window.prompt(PromptLevel::Info, "Ship it?", None, &["Yes"], cx)
        })
        .expect("the window is open");
    cx.draw_window(id);
    let colors = cx
        .update_window(id, |window, _| {
            paint_order(window.scene())
                .iter()
                .filter_map(|p| match p.paint {
                    Paint::Quad { background, .. } => Some(background),
                    _ => None,
                })
                .collect::<Vec<_>>()
        })
        .expect("the window is open");
    let at = |color: u32| colors.iter().rposition(|c| *c == rgb(color).into());
    let (over, card) = (at(0x00FF00), at(0xFF0000));
    assert!(
        over.is_some() && card.is_some(),
        "a layer wasn't drawn: {colors:?}"
    );
    assert!(over < card, "the overlay painted over the card");

    cx.update_window(id, |window, cx| {
        window.simulate_click(point(px(100.), px(100.)), Modifiers::none(), cx)
    });
    assert_eq!(
        answer.try_recv().ok().flatten(),
        Some(0),
        "the card missed the click"
    );
    assert!(!clicked.get(), "the overlay under the card took the click");
}
