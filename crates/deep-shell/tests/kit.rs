use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::sync::Arc;

use deep_shell::ui::dock::{register_panel, Panel, PanelRegistry, PanelView};
use deep_shell::ui::input::{Input, InputState};
use deep_shell::ui::prelude::*;
use deep_shell::ui::test::TestWindowExt as _;
use deep_shell::ui::{
    bounds, div, hsla, point, px, size, App, Button, Context, Dispatcher, Entity, FocusHandle,
    Focusable, GlobalState, Hsla, KeyDownEvent, KeyUpEvent, Modifiers, ModifiersChangedEvent,
    Paint, TestSupportExt, Theme, ThemeAppearance, Window, WindowBounds, WindowHandle,
    WindowOptions,
};

fn options() -> WindowOptions {
    WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(300.), px(200.)),
        ))),
        ..WindowOptions::default()
    }
}

struct Blank;

impl Render for Blank {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
    }
}

struct Probe {
    focus: FocusHandle,
}

impl Panel for Probe {
    fn panel_name(&self) -> &'static str {
        "probe"
    }
}

impl Focusable for Probe {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus.clone()
    }
}

impl Render for Probe {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
    }
}

#[test]
fn the_registry_builds_a_registered_panel_by_name_and_its_view_reports_its_name() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    register_panel(cx, "probe", |window, cx| -> Arc<dyn PanelView> {
        let focus = window.focus_handle();
        Arc::new(cx.new(|_| Probe { focus }))
    });
    let handle = cx
        .open_window(options(), |_, cx| cx.new(|_| Blank))
        .expect("a window");
    let (missing, panel) = cx
        .update_window(handle.window_id(), |window, cx| {
            let missing = PanelRegistry::build_panel("absent", window, cx);
            let panel = PanelRegistry::build_panel("probe", window, cx);
            (missing, panel.expect("the registered panel"))
        })
        .expect("the window is open");
    assert!(missing.is_none());
    assert_eq!(panel.panel_name(cx), "probe");
    assert!(panel.as_any().is::<Entity<Probe>>());
}

struct Form {
    field: Entity<InputState>,
}

impl Render for Form {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .child(div().w(px(200.)).child(Input::new(&self.field)))
    }
}

fn glyph_colors<V: 'static>(cx: &mut App, handle: WindowHandle<V>) -> Vec<Hsla> {
    cx.draw_window(handle.window_id());
    cx.update_window(handle.window_id(), |window, _| {
        window
            .scene()
            .iter()
            .filter_map(|p| match p.paint {
                Paint::Glyph { color, .. } => Some(color),
                _ => None,
            })
            .collect()
    })
    .expect("the window is open")
}

#[test]
fn an_input_paints_its_placeholder_and_its_text_in_the_themes_colors() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let (ink, hint) = (hsla(0.6, 0.5, 0.4, 1.), hsla(0.3, 0.5, 0.5, 1.));
    let theme = Theme::global_mut(cx);
    theme.appearance = ThemeAppearance::Dark;
    theme.tokens.colors.foreground = ink;
    theme.tokens.colors.muted_foreground = hint;
    assert_eq!(Theme::global(cx).appearance, ThemeAppearance::Dark);
    assert_eq!(Theme::global(cx).tokens.colors.foreground, ink);
    let handle = cx
        .open_window(options(), |window, cx| {
            let field = cx.new(|cx| InputState::new(window, cx).placeholder("Find"));
            cx.new(|_| Form { field })
        })
        .expect("a window");
    let placeholder = glyph_colors(cx, handle);
    assert_eq!(placeholder, vec![hint; 4]);
    let field = handle.entity(cx).expect("the form").read(cx).field.clone();
    cx.update_window(handle.window_id(), |window, cx| {
        field.update(cx, |field, cx| field.set_value("ab", window, cx))
    });
    assert_eq!(glyph_colors(cx, handle), vec![ink; 2]);
}

struct Pressable {
    disabled: bool,
    clicks: Rc<Cell<usize>>,
}

impl Render for Pressable {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let clicks = self.clicks.clone();
        div().size_full().child(
            Button::new("go")
                .disabled(self.disabled)
                .w(px(100.))
                .h(px(40.))
                .on_click(move |_, _, _| clicks.set(clicks.get() + 1))
                .child("Go"),
        )
    }
}

fn clicks_on_a_button(disabled: bool) -> usize {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let clicks = Rc::new(Cell::new(0));
    let kept = clicks.clone();
    let handle = cx
        .open_window(options(), move |_, cx| {
            cx.new(|_| Pressable {
                disabled,
                clicks: kept,
            })
        })
        .expect("a window");
    cx.draw_window(handle.window_id());
    cx.update_window(handle.window_id(), |window, cx| {
        window.simulate_click(point(px(50.), px(20.)), Modifiers::none(), cx)
    });
    clicks.get()
}

#[test]
fn a_click_on_a_button_runs_its_handler_unless_it_is_disabled() {
    assert_eq!(clicks_on_a_button(false), 1);
    assert_eq!(clicks_on_a_button(true), 0);
}

struct Marked;

impl Render for Marked {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .flex()
            .flex_col()
            .child(div().h(px(30.)))
            .child(div().id("mark").test_support().w(px(20.)).h(px(10.)))
    }
}

#[test]
fn an_element_with_test_support_is_found_by_its_id() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = cx
        .open_window(options(), |_, cx| cx.new(|_| Marked))
        .expect("a window");
    cx.draw_window(handle.window_id());
    let found = cx
        .update_window(handle.window_id(), |window, _| window.debug_bounds("mark"))
        .flatten();
    assert_eq!(
        found,
        Some(bounds(point(px(0.), px(30.)), size(px(20.), px(10.))))
    );
}

#[test]
fn suppressed_text_selection_holds_until_it_is_reset() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    assert!(!GlobalState::is_text_selection_suppressed(cx));
    GlobalState::suppress_text_selection(cx);
    assert!(GlobalState::is_text_selection_suppressed(cx));
    GlobalState::reset_text_selection_suppression(cx);
    assert!(!GlobalState::is_text_selection_suppressed(cx));
}

struct Keyed {
    focus: FocusHandle,
    heard: Rc<RefCell<Vec<String>>>,
}

impl Render for Keyed {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let (down, up, shifts) = (self.heard.clone(), self.heard.clone(), self.heard.clone());
        div()
            .size_full()
            .track_focus(&self.focus)
            .on_key_down(move |e: &KeyDownEvent, _, _| {
                down.borrow_mut().push(format!("down {}", e.keystroke.key))
            })
            .on_key_up(move |e: &KeyUpEvent, _, _| {
                up.borrow_mut().push(format!("up {}", e.keystroke.key))
            })
            .on_modifiers_changed(move |e: &ModifiersChangedEvent, _, _| {
                let held = format!("shifts left {} right {}", e.shifts.left, e.shifts.right);
                shifts.borrow_mut().push(held)
            })
    }
}

#[test]
fn a_kit_press_of_a_shift_stroke_holds_left_shift_around_its_key() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let heard = Rc::new(RefCell::new(Vec::new()));
    let kept = heard.clone();
    let handle = cx
        .open_window(options(), move |window, cx| {
            let focus = window.focus_handle();
            cx.new(|_| Keyed { focus, heard: kept })
        })
        .expect("a window");
    let focus = handle.entity(cx).expect("the view").read(cx).focus.clone();
    cx.update_window(handle.window_id(), |window, cx| {
        focus.focus(window, cx);
        window.press("shift-j", cx);
    });
    let held = [
        "shifts left true right false",
        "down j",
        "up j",
        "shifts left false right false",
    ];
    assert_eq!(
        *heard.borrow(),
        held,
        "a press of shift-j holds left Shift around J"
    );
}
