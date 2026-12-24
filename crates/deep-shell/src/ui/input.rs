use std::cell::RefCell;
use std::ops::Range;
use std::rc::Rc;

use accesskit::Role;
use deep_text::unicode::grapheme_starts;
use deep_text::Shaped;

use super::app::{App, ClipboardItem, Context, Entity, EventEmitter};
use super::div::{div, InteractiveElement, StatefulInteractiveElement};
use super::element::{
    Component, Element, ElementId, FluentBuilder, GlobalElementId, InspectorElementId, IntoElement,
    ParentElement, RenderOnce, SharedString,
};
use super::events::{KeyDownEvent, MouseButton};
use super::geometry::{point, px, size, Bounds, Pixels, Point};
use super::layout::{AvailableSpace, LayoutId};
use super::style::{Style, Styled};
use super::text_system::TextBlock;
use super::theme::Theme;
use super::window::{fill, ContentMask, FocusHandle, Focusable, Window};

crate::actions!(input, [Copy, Cut, Paste, SelectAll]);

#[derive(Clone, Debug, PartialEq)]
pub enum InputEvent {
    Change,
    PressEnter { secondary: bool, shift: bool },
    Focus,
    Blur,
}

pub type InputState = FieldState<false>;
pub type TextareaState = FieldState<true>;

pub struct FieldState<const MULTI_LINE: bool> {
    text: String,
    anchor: usize,
    head: usize,
    placeholder: SharedString,
    focus: FocusHandle,
    focused: bool,
    submit_on_enter: bool,
    rows: (usize, usize),
    drawn: Rc<RefCell<Option<Drawn>>>,
}

#[derive(Clone, Copy)]
struct Caret {
    offset: usize,
    x: f32,
    top: f32,
}

struct Drawn {
    origin: Point<Pixels>,
    line: f32,
    carets: Vec<Caret>,
}

impl Drawn {
    fn offset_at(&self, at: Point<Pixels>) -> usize {
        let local = at - self.origin;
        let last = self.carets.iter().map(|c| row(c.top, self.line)).max();
        let wanted = row(local.y.0, self.line).clamp(0, last.unwrap_or(0));
        self.carets
            .iter()
            .filter(|c| row(c.top, self.line) == wanted)
            .min_by(|a, b| (a.x - local.x.0).abs().total_cmp(&(b.x - local.x.0).abs()))
            .map_or(0, |c| c.offset)
    }

    fn caret(&self, offset: usize) -> Caret {
        self.carets
            .iter()
            .rev()
            .find(|c| c.offset <= offset)
            .copied()
            .unwrap_or(Caret {
                offset,
                x: 0.,
                top: 0.,
            })
    }
}

fn row(top: f32, line: f32) -> i64 {
    (top / line).floor() as i64
}

fn carets(text: &str, shaped: &Shaped, line: f32) -> Vec<Caret> {
    let starts = grapheme_starts(text);
    let mut first: Vec<Option<(f32, f32)>> = vec![None; starts.len()];
    let mut end: Vec<Option<(f32, f32)>> = vec![None; starts.len()];
    for glyph in &shaped.glyphs {
        let top = row(glyph.y, line) as f32 * line;
        if let Some(slot) = first.get_mut(glyph.grapheme) {
            slot.get_or_insert((glyph.x, top));
        }
        if let Some(slot) = end.get_mut(glyph.grapheme) {
            let right = glyph.x + glyph.advance;
            if slot.is_none_or(|(x, _)| right > x) {
                *slot = Some((right, top));
            }
        }
    }
    let mut out: Vec<Caret> = Vec::with_capacity(starts.len() + 1);
    for g in 0..=starts.len() {
        let offset = starts.get(g).copied().unwrap_or(text.len());
        let (x, top) = match (first.get(g).copied().flatten(), g.checked_sub(1)) {
            (Some(at), _) => at,
            (None, None) => (0., 0.),
            (None, Some(before)) => {
                let previous = out[before];
                if text[starts[before]..offset].ends_with('\n') {
                    (0., previous.top + line)
                } else {
                    end[before].unwrap_or((previous.x, previous.top))
                }
            }
        };
        out.push(Caret { offset, x, top });
    }
    out
}

impl<const MULTI_LINE: bool> EventEmitter<InputEvent> for FieldState<MULTI_LINE> {}

impl<const MULTI_LINE: bool> Focusable for FieldState<MULTI_LINE> {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus.clone()
    }
}

impl FieldState<false> {
    pub fn new(window: &mut Window, _: &mut Context<Self>) -> Self {
        Self::made(window)
    }
}

impl FieldState<true> {
    pub fn new(window: &mut Window, _: &mut Context<Self>) -> Self {
        Self::made(window)
    }

    pub fn auto_grow(mut self, min_rows: usize, max_rows: usize) -> Self {
        self.rows = (min_rows, max_rows);
        self
    }

    pub fn submit_on_enter(mut self, submit: bool) -> Self {
        self.submit_on_enter = submit;
        self
    }
}

impl<const MULTI_LINE: bool> FieldState<MULTI_LINE> {
    fn made(window: &mut Window) -> Self {
        FieldState {
            text: String::new(),
            anchor: 0,
            head: 0,
            placeholder: SharedString::default(),
            focus: window.focus_handle().tab_stop(true),
            focused: false,
            submit_on_enter: false,
            rows: (2, 2),
            drawn: Rc::default(),
        }
    }

    pub fn placeholder(mut self, placeholder: impl Into<SharedString>) -> Self {
        self.placeholder = placeholder.into();
        self
    }

    pub fn default_value(mut self, value: impl Into<SharedString>) -> Self {
        self.put(value.into().as_str());
        self
    }

    pub fn value(&self) -> SharedString {
        self.text.clone().into()
    }

    pub fn set_value(
        &mut self,
        value: impl Into<SharedString>,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.put(value.into().as_str());
        cx.notify();
    }

    pub fn insert(
        &mut self,
        text: impl Into<SharedString>,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.replace(text.into().as_str(), cx);
    }

    pub fn select_all(&mut self, _: &mut Window, cx: &mut Context<Self>) {
        self.select_everything(cx);
    }

    pub fn move_to_start(&mut self, cx: &mut Context<Self>) {
        self.move_to(0, false, cx);
    }

    pub fn focus(&self, window: &mut Window, cx: &mut Context<Self>) {
        window.focus(&self.focus, cx);
    }

    fn select_everything(&mut self, cx: &mut Context<Self>) {
        self.move_to(0, false, cx);
        self.move_to(self.text.len(), true, cx);
    }

    fn put(&mut self, value: &str) {
        self.text = self.fit(value);
        self.head = self.text.len();
        self.anchor = self.head;
    }

    fn fit(&self, text: &str) -> String {
        if MULTI_LINE {
            text.to_owned()
        } else {
            text.replace(['\n', '\r'], "")
        }
    }

    fn selection(&self) -> Range<usize> {
        self.anchor.min(self.head)..self.anchor.max(self.head)
    }

    fn replace(&mut self, text: &str, cx: &mut Context<Self>) {
        let range = self.selection();
        let text = self.fit(text);
        if range.is_empty() && text.is_empty() {
            return;
        }
        self.text.replace_range(range.clone(), &text);
        self.head = range.start + text.len();
        self.anchor = self.head;
        cx.emit(InputEvent::Change);
        cx.notify();
    }

    fn move_to(&mut self, offset: usize, extend: bool, cx: &mut Context<Self>) {
        self.head = offset;
        if !extend {
            self.anchor = offset;
        }
        cx.notify();
    }

    fn previous(&self, offset: usize) -> usize {
        grapheme_starts(&self.text)
            .into_iter()
            .rfind(|&s| s < offset)
            .unwrap_or(0)
    }

    fn next(&self, offset: usize) -> usize {
        grapheme_starts(&self.text)
            .into_iter()
            .find(|&s| s > offset)
            .unwrap_or(self.text.len())
    }

    fn line_start(&self, offset: usize) -> usize {
        self.text[..offset].rfind('\n').map_or(0, |at| at + 1)
    }

    fn line_end(&self, offset: usize) -> usize {
        self.text[offset..]
            .find('\n')
            .map_or(self.text.len(), |at| offset + at)
    }

    fn copy(&mut self, cx: &mut Context<Self>) {
        let range = self.selection();
        if !range.is_empty() {
            cx.write_to_clipboard(ClipboardItem::new_string(self.text[range].to_owned()));
        }
    }

    fn cut(&mut self, cx: &mut Context<Self>) {
        self.copy(cx);
        self.replace("", cx);
    }

    fn paste(&mut self, cx: &mut Context<Self>) {
        if let Some(text) = cx.read_from_clipboard().and_then(|item| item.text()) {
            self.replace(&text, cx);
        }
    }

    fn key_down(&mut self, event: &KeyDownEvent, cx: &mut Context<Self>) -> bool {
        let stroke = &event.keystroke;
        let m = stroke.modifiers;
        let selection = self.selection();
        if m.secondary() && !m.alt {
            match stroke.key.as_str() {
                "a" => self.select_everything(cx),
                "c" => self.copy(cx),
                "x" => self.cut(cx),
                "v" => self.paste(cx),
                "enter" => {
                    cx.emit(InputEvent::PressEnter {
                        secondary: true,
                        shift: m.shift,
                    });
                    return false;
                }
                _ => return false,
            }
            return true;
        }
        match stroke.key.as_str() {
            "enter" if MULTI_LINE && (!self.submit_on_enter || m.shift) => self.replace("\n", cx),
            "enter" => {
                cx.emit(InputEvent::PressEnter {
                    secondary: false,
                    shift: m.shift,
                });
                return false;
            }
            "backspace" => {
                if selection.is_empty() {
                    self.anchor = self.previous(self.head);
                }
                self.replace("", cx);
            }
            "delete" => {
                if selection.is_empty() {
                    self.anchor = self.next(self.head);
                }
                self.replace("", cx);
            }
            "left" if !m.shift && !selection.is_empty() => self.move_to(selection.start, false, cx),
            "right" if !m.shift && !selection.is_empty() => self.move_to(selection.end, false, cx),
            "left" => self.move_to(self.previous(self.head), m.shift, cx),
            "right" => self.move_to(self.next(self.head), m.shift, cx),
            "home" => self.move_to(self.line_start(self.head), m.shift, cx),
            "end" => self.move_to(self.line_end(self.head), m.shift, cx),
            _ => match &stroke.key_char {
                Some(typed) if !m.control && !m.platform => self.replace(typed, cx),
                _ => return false,
            },
        }
        true
    }

    fn press(
        &mut self,
        at: Point<Pixels>,
        extend: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        window.focus(&self.focus, cx);
        let offset = self
            .drawn
            .borrow()
            .as_ref()
            .map_or(self.text.len(), |drawn| drawn.offset_at(at));
        self.move_to(offset, extend, cx);
    }
}

pub struct Input {
    state: Entity<InputState>,
}

impl Input {
    pub fn new(state: &Entity<InputState>) -> Self {
        Input {
            state: state.clone(),
        }
    }
}

impl RenderOnce for Input {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        field(self.state, window, cx)
    }
}

impl IntoElement for Input {
    type Element = Component<Input>;
    fn into_element(self) -> Component<Input> {
        Component::new(self)
    }
}

pub struct Textarea {
    state: Entity<TextareaState>,
}

impl Textarea {
    pub fn new(state: &Entity<TextareaState>) -> Self {
        Textarea {
            state: state.clone(),
        }
    }
}

impl RenderOnce for Textarea {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        field(self.state, window, cx)
    }
}

impl IntoElement for Textarea {
    type Element = Component<Textarea>;
    fn into_element(self) -> Component<Textarea> {
        Component::new(self)
    }
}

fn field<const MULTI_LINE: bool>(
    state: Entity<FieldState<MULTI_LINE>>,
    window: &mut Window,
    cx: &mut App,
) -> impl IntoElement {
    if let Some(view) = window.current_view() {
        window
            .pending_access
            .entry(view)
            .or_default()
            .insert(state.entity_id());
    }
    let this = state.read(cx);
    let role = if MULTI_LINE {
        Role::MultilineTextInput
    } else {
        Role::TextInput
    };
    let mut el = div()
        .id(("input", state.entity_id().as_u64()))
        .key_context("Input")
        .track_focus(&this.focus)
        .role(role)
        .aria_value(this.text.clone())
        .w_full()
        .cursor_text()
        .when(!MULTI_LINE, |el| el.min_h_full().flex().items_center());
    if !this.placeholder.is_empty() {
        el = el.aria_placeholder(this.placeholder.clone());
    }
    let (keys, copy, cut, paste, all, press) = (
        state.clone(),
        state.clone(),
        state.clone(),
        state.clone(),
        state.clone(),
        state.clone(),
    );
    el.on_key_down(move |event, _, cx| {
        if keys.update(cx, |s, cx| s.key_down(event, cx)) {
            cx.stop_propagation();
        }
    })
    .on_action(move |_: &Copy, _, cx| copy.update(cx, |s, cx| s.copy(cx)))
    .on_action(move |_: &Cut, _, cx| cut.update(cx, |s, cx| s.cut(cx)))
    .on_action(move |_: &Paste, _, cx| paste.update(cx, |s, cx| s.paste(cx)))
    .on_action(move |_: &SelectAll, window, cx| all.update(cx, |s, cx| s.select_all(window, cx)))
    .on_mouse_down(MouseButton::Left, move |event, window, cx| {
        press.update(cx, |s, cx| {
            s.press(event.position, event.modifiers.shift, window, cx)
        })
    })
    .child(Field { state })
}

struct Field<const MULTI_LINE: bool> {
    state: Entity<FieldState<MULTI_LINE>>,
}

impl<const MULTI_LINE: bool> Element for Field<MULTI_LINE> {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        let this = self.state.read(cx);
        let (text, rows) = (this.text.clone(), this.rows);
        let style = window.text_style();
        let rem = window.rem_size();
        let line = window.line_height();
        let layout = window.request_measured_layout(
            Style::default().w_full(),
            move |known, available, window, _| {
                let width = known.width.or(match available.width {
                    AvailableSpace::Definite(w) => Some(w),
                    _ => None,
                });
                let lines = if MULTI_LINE {
                    let shaped = window.text.shape(&TextBlock {
                        text: &text,
                        style: &style,
                        width,
                        rem,
                    });
                    let ends_bare = text.ends_with('\n') as usize;
                    (shaped.lines.max(1) + ends_bare).clamp(rows.0, rows.1.max(rows.0))
                } else {
                    1
                };
                size(
                    known.width.or(width).unwrap_or(px(0.)),
                    known.height.unwrap_or(line * lines as f32),
                )
            },
        );
        (layout, ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut Window,
        _: &mut App,
    ) {
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        let focused = self.state.read(cx).focus.is_focused(window);
        if self.state.read(cx).focused != focused {
            self.state.update(cx, |s, cx| {
                s.focused = focused;
                cx.emit(if focused {
                    InputEvent::Focus
                } else {
                    InputEvent::Blur
                });
            });
        }
        let this = self.state.read(cx);
        let empty = this.text.is_empty();
        let shown = if empty {
            this.placeholder.as_str()
        } else {
            this.text.as_str()
        };
        let style = window.text_style();
        let rem = window.rem_size();
        let shaped = window.text.shape(&TextBlock {
            text: shown,
            style: &style,
            width: MULTI_LINE.then_some(bounds.size.width),
            rem,
        });
        let line = window.line_height().0;
        let mut drawn = Drawn {
            origin: bounds.origin,
            line,
            carets: carets(if empty { "" } else { shown }, &shaped, line),
        };
        let selection = this.selection();
        let head = drawn.caret(this.head);
        let scroll = if MULTI_LINE {
            point(0., (head.top + line - bounds.size.height.0).max(0.))
        } else {
            point((head.x + 1. - bounds.size.width.0).max(0.), 0.)
        };
        drawn.origin = bounds.origin - point(px(scroll.x), px(scroll.y));
        let origin = drawn.origin;
        let at = |x: f32, top: f32| origin + point(px(x), px(top));
        let colors = Theme::global(cx).tokens.colors;
        let color = colors.foreground;
        let mut marks = Vec::new();
        if !selection.is_empty() {
            let (from, to) = (drawn.caret(selection.start), drawn.caret(selection.end));
            let mut top = from.top;
            while top <= to.top {
                let left = if top == from.top { from.x } else { 0. };
                let right = if top == to.top {
                    to.x
                } else {
                    bounds.size.width.0 + scroll.x
                };
                marks.push(fill(
                    Bounds::new(at(left, top), size(px(right - left), px(line))),
                    colors.accent.alpha(0.4),
                ));
                top += line;
            }
        }
        let caret = focused.then(|| {
            fill(
                Bounds::new(at(head.x, head.top), size(px(1.), px(line))),
                color,
            )
        });
        *this.drawn.borrow_mut() = Some(drawn);
        window.with_content_mask(Some(ContentMask { bounds }), |window| {
            for mark in marks {
                window.paint_quad(mark);
            }
            super::glyph_tiles::note(window, &shaped, origin, &style);
            window.paint_text(
                &shaped,
                origin,
                if empty {
                    colors.muted_foreground
                } else {
                    color
                },
            );
            if let Some(caret) = caret {
                window.paint_quad(caret);
            }
        });
    }
}
