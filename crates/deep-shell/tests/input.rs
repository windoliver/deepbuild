use std::cell::RefCell;
use std::rc::Rc;

use deep_shell::ui::input::{Input, InputEvent, InputState, Paste, Textarea, TextareaState};
use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, point, px, size, App, Bounds, Context, Dispatcher, Entity, Focusable, Modifiers,
    Paint, Pixels, Role, Window, WindowBounds, WindowHandle, WindowOptions,
};

type Events = Rc<RefCell<Vec<InputEvent>>>;

struct Form {
    field: Entity<InputState>,
}

impl Render for Form {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .flex()
            .flex_col()
            .size_full()
            .child(div().w(px(200.)).child(Input::new(&self.field)))
    }
}

struct Notes {
    field: Entity<TextareaState>,
}

impl Render for Notes {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().flex().flex_col().size_full().child(
            div()
                .w(px(200.))
                .debug_selector(|| "notes".into())
                .child(Textarea::new(&self.field)),
        )
    }
}

fn options() -> WindowOptions {
    WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(300.), px(200.)),
        ))),
        ..WindowOptions::default()
    }
}

fn recorded<T: deep_shell::ui::EventEmitter<InputEvent>>(
    cx: &mut App,
    field: &Entity<T>,
) -> Events {
    let events: Events = Rc::default();
    let kept = events.clone();
    cx.subscribe(field, move |_, event: &InputEvent, _| {
        kept.borrow_mut().push(event.clone())
    })
    .detach();
    events
}

fn form(
    cx: &mut App,
    placeholder: &str,
    value: &str,
) -> (WindowHandle<Form>, Entity<InputState>, Events) {
    let (placeholder, value) = (placeholder.to_owned(), value.to_owned());
    let handle = cx
        .open_window(options(), move |window, cx| {
            let field = cx.new(|cx| {
                InputState::new(window, cx)
                    .placeholder(placeholder)
                    .default_value(value)
            });
            cx.new(|_| Form { field })
        })
        .expect("a window");
    let field = handle.entity(cx).expect("the form").read(cx).field.clone();
    let events = recorded(cx, &field);
    (handle, field, events)
}

fn focus<V: 'static, T: Focusable>(cx: &mut App, handle: WindowHandle<V>, field: &Entity<T>) {
    let keys = field.read(cx).focus_handle(cx);
    cx.update_window(handle.window_id(), |window, cx| window.focus(&keys, cx));
    cx.draw_window(handle.window_id());
}

fn press<V: 'static>(cx: &mut App, handle: WindowHandle<V>, keys: &str) {
    cx.update_window(handle.window_id(), |window, cx| {
        window.simulate_keystrokes(keys, cx)
    });
    cx.draw_window(handle.window_id());
}

fn glyphs<V: 'static>(cx: &mut App, handle: WindowHandle<V>) -> usize {
    cx.update_window(handle.window_id(), |window, _| {
        window
            .scene()
            .iter()
            .filter(|p| matches!(p.paint, Paint::Glyph { .. }))
            .count()
    })
    .expect("the window is open")
}

fn value(cx: &App, field: &Entity<InputState>) -> String {
    field.read(cx).value().to_string()
}

#[test]
fn typing_into_a_focused_field_changes_its_value_and_emits_change() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (handle, field, events) = form(cx, "", "");
    cx.draw_window(handle.window_id());
    focus(cx, handle, &field);
    press(cx, handle, "h i");
    assert_eq!(value(cx, &field), "hi");
    let changes = events
        .borrow()
        .iter()
        .filter(|e| **e == InputEvent::Change)
        .count();
    assert_eq!(changes, 2);
}

#[test]
fn enter_in_a_field_emits_press_enter_and_keeps_the_value() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (handle, field, events) = form(cx, "", "name");
    cx.draw_window(handle.window_id());
    focus(cx, handle, &field);
    press(cx, handle, "enter");
    assert_eq!(value(cx, &field), "name");
    assert!(events.borrow().contains(&InputEvent::PressEnter {
        secondary: false,
        shift: false
    }));
}

#[test]
fn backspace_deletes_the_selection_and_typing_replaces_it() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (handle, field, _) = form(cx, "", "hello");
    cx.draw_window(handle.window_id());
    focus(cx, handle, &field);
    press(cx, handle, "shift-left shift-left backspace");
    assert_eq!(value(cx, &field), "hel");
    press(cx, handle, "left shift-home x");
    assert_eq!(value(cx, &field), "xl");
}

#[test]
fn cut_copy_and_paste_move_text_through_the_app_clipboard() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (handle, field, _) = form(cx, "", "word");
    cx.draw_window(handle.window_id());
    focus(cx, handle, &field);
    press(cx, handle, "secondary-a secondary-c");
    assert_eq!(
        cx.read_from_clipboard().and_then(|c| c.text()).as_deref(),
        Some("word")
    );
    press(cx, handle, "secondary-x");
    assert_eq!(value(cx, &field), "");
    press(cx, handle, "secondary-v");
    cx.update_window(handle.window_id(), |window, cx| {
        window.dispatch_action(Box::new(Paste), cx)
    });
    assert_eq!(value(cx, &field), "wordword");
}

#[test]
fn the_placeholder_paints_only_while_the_field_is_empty() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (handle, field, _) = form(cx, "Search", "");
    cx.draw_window(handle.window_id());
    assert_eq!(glyphs(cx, handle), 6);
    focus(cx, handle, &field);
    press(cx, handle, "a");
    assert_eq!(glyphs(cx, handle), 1);
    let node = cx
        .update_window(handle.window_id(), |window, _| {
            window
                .access_nodes()
                .iter()
                .find(|n| n.role == Some(Role::TextInput))
                .cloned()
        })
        .flatten()
        .expect("the field has a text input node");
    assert_eq!(node.value.as_deref(), Some("a"));
    assert_eq!(node.placeholder.as_deref(), Some("Search"));
    assert!(node.focused);
}

#[test]
fn a_click_focuses_the_field_and_puts_the_caret_where_it_lands() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (handle, field, events) = form(cx, "", "hello");
    cx.draw_window(handle.window_id());
    cx.update_window(handle.window_id(), |window, cx| {
        window.simulate_click(point(px(1.), px(5.)), Modifiers::none(), cx)
    });
    cx.draw_window(handle.window_id());
    press(cx, handle, "x");
    assert_eq!(value(cx, &field), "xhello");
    assert!(events.borrow().contains(&InputEvent::Focus));
}

#[test]
fn moving_focus_away_emits_blur() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (handle, field, events) = form(cx, "", "");
    cx.draw_window(handle.window_id());
    focus(cx, handle, &field);
    assert_eq!(*events.borrow(), vec![InputEvent::Focus]);
    cx.update_window(handle.window_id(), |window, cx| window.blur(cx));
    cx.draw_window(handle.window_id());
    assert_eq!(*events.borrow(), vec![InputEvent::Focus, InputEvent::Blur]);
}

fn notes(cx: &mut App) -> (WindowHandle<Notes>, Entity<TextareaState>, Events) {
    let handle = cx
        .open_window(options(), |window, cx| {
            let field = cx.new(|cx| {
                TextareaState::new(window, cx)
                    .auto_grow(1, 3)
                    .submit_on_enter(true)
            });
            cx.new(|_| Notes { field })
        })
        .expect("a window");
    let field = handle.entity(cx).expect("the notes").read(cx).field.clone();
    let events = recorded(cx, &field);
    cx.draw_window(handle.window_id());
    focus(cx, handle, &field);
    (handle, field, events)
}

fn height(cx: &mut App, handle: WindowHandle<Notes>) -> Pixels {
    let drawn: Option<Bounds<Pixels>> = cx
        .update_window(handle.window_id(), |window, _| window.debug_bounds("notes"))
        .flatten();
    drawn.expect("the notes were painted").size.height
}

#[test]
fn in_a_textarea_that_submits_on_enter_shift_enter_breaks_the_line_and_enter_submits() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (handle, field, events) = notes(cx);
    press(cx, handle, "a shift-enter b enter");
    assert_eq!(field.read(cx).value().to_string(), "a\nb");
    assert_eq!(
        events.borrow().last(),
        Some(&InputEvent::PressEnter {
            secondary: false,
            shift: false
        })
    );
}

#[test]
fn a_textarea_grows_with_its_lines_up_to_its_most_rows() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (handle, _, _) = notes(cx);
    let one = height(cx, handle);
    press(cx, handle, "a shift-enter b");
    assert_eq!(height(cx, handle), one * 2.);
    press(cx, handle, "shift-enter c shift-enter d shift-enter e");
    assert_eq!(height(cx, handle), one * 3.);
}
