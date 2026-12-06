use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, point, px, size, App, Context, Dispatcher, EventEmitter, FocusHandle, Focusable,
    Modifiers, PromptLevel, PromptResponse, Window, WindowBounds, WindowOptions,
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
