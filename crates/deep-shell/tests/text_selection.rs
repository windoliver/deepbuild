use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, div, fill, point, px, rgb, size, AnyView, App, Bounds, Context, Dispatcher, ElementId,
    GlobalElementId, Hitbox, HitboxBehavior, Hsla, InspectorElementId, LayoutId, Modifiers,
    MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, Paint, Pixels, Point, Style,
    StyledText, TextLayout, TextSelection, TextSelectionHandle, TextSelectionRegistration,
    TextSelectionRun, Window, WindowBounds, WindowId, WindowOptions,
};

const TOP: &str = "alpha beta";
const BOTTOM: &str = "gamma delta";

thread_local! {
    static LAYOUTS: std::cell::RefCell<std::collections::HashMap<&'static str, TextLayout>> =
        Default::default();
}

fn at(id: &'static str, index: usize, dx: f32) -> Point<Pixels> {
    LAYOUTS.with(|layouts| {
        let layout = layouts.borrow()[id].clone();
        let position = layout.position_for_index(index).expect("a laid-out index");
        point(position.x + px(dx), position.y + layout.line_height() / 2.)
    })
}

fn line(id: &'static str, from: usize, to: usize) -> Bounds<Pixels> {
    LAYOUTS.with(|layouts| {
        let layout = layouts.borrow()[id].clone();
        let start = layout.position_for_index(from).expect("a start");
        let end = layout.position_for_index(to).expect("an end");
        Bounds::from_corners(start, point(end.x, end.y + layout.line_height()))
    })
}

fn highlight() -> Hsla {
    rgb(0x3366FF).into()
}

struct Selectable {
    id: &'static str,
    text: &'static str,
    styled: StyledText,
}

fn selectable(id: &'static str, text: &'static str) -> Selectable {
    Selectable {
        id,
        text,
        styled: StyledText::new(text),
    }
}

impl Element for Selectable {
    type RequestLayoutState = TextSelectionHandle;
    type PrepaintState = Hitbox;

    fn id(&self) -> Option<ElementId> {
        Some(self.id.into())
    }

    fn request_layout(
        &mut self,
        id: Option<&GlobalElementId>,
        inspector: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, TextSelectionHandle) {
        let handle = window.with_element_state(
            id.expect("an id"),
            |kept: Option<TextSelectionHandle>, _| {
                let handle = kept.unwrap_or_else(|| TextSelectionHandle::new(self.text, cx));
                (handle.clone(), handle)
            },
        );
        let (layout, ()) = self.styled.request_layout(id, inspector, window, cx);
        (layout, handle)
    }

    fn prepaint(
        &mut self,
        id: Option<&GlobalElementId>,
        inspector: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        handle: &mut TextSelectionHandle,
        window: &mut Window,
        cx: &mut App,
    ) -> Hitbox {
        self.styled
            .prepaint(id, inspector, bounds, &mut (), window, cx);
        let hitbox = window.insert_hitbox(bounds, HitboxBehavior::Normal);
        let registration = TextSelectionRegistration::new(hitbox.clone(), bounds)
            .with_text_bounds(vec![bounds])
            .with_rendered_element(handle, window, cx);
        handle.register(registration, window, cx);
        hitbox
    }

    fn paint(
        &mut self,
        id: Option<&GlobalElementId>,
        inspector: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        handle: &mut TextSelectionHandle,
        _: &mut Hitbox,
        window: &mut Window,
        cx: &mut App,
    ) {
        let layout = self.styled.layout().clone();
        LAYOUTS.with(|layouts| layouts.borrow_mut().insert(self.id, layout.clone()));
        let projection = handle.update_runs(
            &[TextSelectionRun::new(self.text, layout.clone(), bounds)],
            cx,
        );
        for range in projection.ranges().iter().flatten() {
            window.paint_quad(fill(line(self.id, range.start, range.end), highlight()));
        }
        self.styled
            .paint(id, inspector, bounds, &mut (), &mut (), window, cx);
    }
}

struct Pane {
    id: &'static str,
    text: &'static str,
}

impl Render for Pane {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .w(px(300.))
            .h(px(40.))
            .child(selectable(self.id, self.text))
    }
}

struct TwoRuns {
    top: Option<deep_shell::ui::Entity<Pane>>,
    bottom: Option<deep_shell::ui::Entity<Pane>>,
}

impl Render for TwoRuns {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let pane = |entity: &Option<deep_shell::ui::Entity<Pane>>, id, text| match entity {
            Some(entity) => AnyView::from(entity.clone())
                .cached(Style::default().w(px(300.)).h(px(40.)))
                .into_any_element(),
            None => div()
                .w(px(300.))
                .h(px(40.))
                .child(selectable(id, text))
                .into_any_element(),
        };
        div()
            .flex()
            .flex_col()
            .size_full()
            .child(pane(&self.top, "top", TOP))
            .child(pane(&self.bottom, "bottom", BOTTOM))
    }
}

struct Opened {
    app: std::rc::Rc<std::cell::RefCell<App>>,
    id: WindowId,
}

fn open(cached: bool) -> Opened {
    let app = App::start(Dispatcher::test());
    let id = {
        let cx = &mut *app.borrow_mut();
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(bounds(
                point(px(0.), px(0.)),
                size(px(300.), px(200.)),
            ))),
            ..WindowOptions::default()
        };
        let handle = cx
            .open_window(options, |_, cx| {
                let pane = |cx: &mut App, id, text| cached.then(|| cx.new(|_| Pane { id, text }));
                let top = pane(cx, "top", TOP);
                let bottom = pane(cx, "bottom", BOTTOM);
                cx.new(|_| TwoRuns { top, bottom })
            })
            .expect("a window");
        cx.draw_window(handle.window_id());
        handle.window_id()
    };
    Opened { app, id }
}

impl Opened {
    fn with<R>(&self, f: impl FnOnce(&mut Window, &mut App) -> R) -> R {
        let cx = &mut *self.app.borrow_mut();
        cx.update_window(self.id, f).expect("the window is open")
    }

    fn draw(&self) {
        let cx = &mut *self.app.borrow_mut();
        cx.draw_window(self.id);
    }

    fn down(&self, at: Point<Pixels>) {
        self.with(|window, cx| {
            window.dispatch_event(
                MouseDownEvent {
                    button: MouseButton::Left,
                    position: at,
                    modifiers: Modifiers::default(),
                    click_count: 1,
                    first_mouse: false,
                }
                .into(),
                cx,
            )
        });
    }

    fn drag_to(&self, at: Point<Pixels>) {
        self.with(|window, cx| {
            window.dispatch_event(
                MouseMoveEvent {
                    position: at,
                    pressed_button: Some(MouseButton::Left),
                    modifiers: Modifiers::default(),
                }
                .into(),
                cx,
            )
        });
    }

    fn up(&self, at: Point<Pixels>) {
        self.with(|window, cx| {
            window.dispatch_event(
                MouseUpEvent {
                    button: MouseButton::Left,
                    position: at,
                    modifiers: Modifiers::default(),
                    click_count: 1,
                }
                .into(),
                cx,
            )
        });
    }

    fn selected(&self) -> String {
        self.with(TextSelection::selected_text)
    }

    fn highlights(&self) -> Vec<Bounds<Pixels>> {
        self.with(|window, _| {
            window
                .scene()
                .iter()
                .filter(|p| matches!(p.paint, Paint::Quad { background, .. } if background == highlight()))
                .map(|p| p.bounds)
                .collect()
        })
    }
}

#[test]
fn a_drag_across_two_registered_runs_selects_the_text_spanning_both_in_reading_order() {
    let opened = open(false);
    assert!(!opened.with(TextSelection::has_selection));
    opened.down(at("top", 6, 1.));
    opened.drag_to(at("bottom", 5, -1.));
    opened.up(at("bottom", 5, -1.));
    opened.draw();
    assert_eq!(opened.selected(), "beta\ngamma");
    assert!(opened.with(TextSelection::has_selection));
}

#[test]
fn ending_the_drag_keeps_its_selection_and_later_moves_no_longer_extend_it() {
    let opened = open(false);
    opened.down(at("top", 0, 1.));
    opened.drag_to(at("top", 5, -1.));
    opened.with(TextSelection::end);
    opened.drag_to(at("bottom", 5, -1.));
    opened.up(at("bottom", 5, -1.));
    opened.draw();
    assert_eq!(opened.selected(), "alpha");
}

#[test]
fn the_highlight_paints_over_the_dragged_glyph_range_of_a_run_in_a_cached_pane() {
    let opened = open(true);
    assert_eq!(opened.highlights(), Vec::new());
    opened.down(at("top", 6, 1.));
    opened.drag_to(at("top", 9, -1.));
    opened.draw();
    assert_eq!(opened.highlights(), vec![line("top", 6, 9)]);
}
