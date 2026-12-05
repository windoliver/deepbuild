use std::{
    cell::RefCell,
    collections::{HashMap, VecDeque},
    path::{Path, PathBuf},
    rc::Rc,
    sync::Arc,
    time::{Duration, Instant},
};

use deep_panel_runtime::{Answer, Fault, Limits, Move, Panel, Serial};
use gpui_kit::base::input::{Input, InputEvent, InputState};
use gpui_kit::*;
use serde_json::json;

use crate::panel_tree::{color, number, text, Node, Value};

pub(crate) type Rect = [f64; 4];

const TICK: Duration = Duration::from_millis(20);

pub(crate) type Press = Rc<dyn Fn(u32, serde_json::Value, bool, &mut Window, &mut App)>;

pub(crate) struct Drawn<'a> {
    pub(crate) bounds: &'a Rc<RefCell<Vec<Option<Rect>>>>,
    pub(crate) press: Option<&'a Press>,
    pub(crate) inputs: Option<&'a HashMap<u32, Entity<InputState>>>,
    pub(crate) stops: Option<&'a HashMap<u32, FocusHandle>>,
}

pub(crate) fn element(node: &Node, drawn: &Drawn, at: &mut usize) -> AnyElement {
    let index = *at;
    *at += 1;
    let text = text_of(node);
    let mut children: Vec<AnyElement> = Vec::new();
    if let Some(text) = &text {
        children.push(text.clone().into_any_element());
    }
    for child in &node.children {
        children.push(element(child, drawn, at));
    }
    children.push(measured(text, index, drawn.bounds));
    match node.kind {
        "Button" => button(node, index, children, drawn.press),
        "Badge" => interactive(node, index, badge(node).children(children), drawn),
        "Canvas" => {
            styled(node)
                .relative()
                .child(canvas_of(node).absolute().top_0().left_0().size_full())
                .children(children)
                .into_any_element()
        }
        "Input" => {
            let field = node
                .op("input")
                .and_then(number)
                .and_then(|id| drawn.inputs?.get(&(id as u32)));
            let mut el = styled(node);
            if let Some(field) = field {
                el = el.child(Input::new(field));
            }
            interactive(node, index, el.children(children), drawn)
        }
        _ => interactive(node, index, styled(node).children(children), drawn),
    }
}

fn badge(node: &Node) -> Div {
    let chrome = crate::chrome::chrome(false);
    let space = |step| crate::chrome::sizes().space(step);
    let pill = div()
        .flex()
        .items_center()
        .justify_center()
        .rounded_full()
        .bg(node.op("color").and_then(color).map_or(chrome.accent, |shade| rgb(shade).into()))
        .text_color(chrome.ground)
        .text_xs(); // size-literal-exception: a badge's count, at the smallest type size (#4375); review 2027-04-30
    let count = node.op("count").and_then(number).filter(|_| node.op("dot").is_none());
    let max = node.op("max").and_then(number);
    let shown = match (count, max) {
        (Some(count), Some(max)) if count > max => Some(format!("{max:.0}+")),
        (Some(count), _) => Some(format!("{count:.0}")),
        (None, _) => None,
    };
    let mark = match shown {
        Some(shown) => pill.min_w(space(3)).h(space(3)).px(space(0)).child(shown),
        None => pill.size(space(1)),
    };
    style(div().relative().flex().items_center().gap(space(0)), node).child(mark)
}

fn base(node: &Node) -> Div {
    match node.kind {
        "v_flex" => div().flex().flex_col(),
        "h_flex" => div().flex().flex_row().items_center(),
        _ => div(),
    }
}

pub(crate) fn text_of(node: &Node) -> Option<String> {
    (node.kind == "text").then(|| node.text.clone().unwrap_or_default())
}

fn canvas_of(node: &Node) -> Canvas<()> {
    let items: serde_json::Map<String, serde_json::Value> = text(node, "items")
        .and_then(|items| serde_json::from_str(items).ok())
        .unwrap_or_default();
    let ink = node
        .op("color")
        .and_then(color)
        .map(|shade| rgb(shade).into())
        .unwrap_or(crate::chrome::chrome(false).session_line);
    let (id, values) = items
        .into_iter()
        .next()
        .map(|(id, values)| {
            let values = values
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(serde_json::Value::as_f64)
                .collect();
            (id, values)
        })
        .unwrap_or_default();
    crate::canvas::line(&id, values, ink)
}

fn length(value: &Value) -> Option<Length> {
    match value {
        Value::Text(text) => text
            .strip_suffix('%')
            .and_then(|percent| percent.trim().parse::<f32>().ok())
            .filter(|percent| percent.is_finite())
            .map(|percent| relative(percent / 100.).into()),
        value => number(value).map(|value| px(value).into()),
    }
}

fn definite(value: &Value) -> Option<DefiniteLength> {
    match value {
        Value::Text(text) => text
            .strip_suffix('%')
            .and_then(|percent| percent.trim().parse::<f32>().ok())
            .filter(|percent| percent.is_finite())
            .map(|percent| relative(percent / 100.)),
        value => number(value).map(|value| px(value).into()),
    }
}

pub(crate) fn styled(node: &Node) -> Div {
    style(base(node), node)
}

fn style<E: Styled>(mut el: E, node: &Node) -> E {
    for (name, value) in &node.ops {
        let size = length(value);
        let room = definite(value);
        let shade = color(value);
        let on = !matches!(value, Value::Flag(false));
        el = match (*name, size, room, shade) {
            (_, ..) if !on => el,
            ("flex", ..) => el.flex(),
            ("flex_col", ..) => el.flex_col(),
            ("flex_row", ..) => el.flex_row(),
            ("flex_wrap", ..) => el.flex_wrap(),
            ("flex_1", ..) => el.flex_1(),
            ("flex_shrink_0", ..) => el.flex_shrink_0(),
            ("items_center", ..) => el.items_center(),
            ("items_start", ..) => el.items_start(),
            ("items_end", ..) => el.items_end(),
            ("justify_center", ..) => el.justify_center(),
            ("justify_between", ..) => el.justify_between(),
            ("justify_start", ..) => el.justify_start(),
            ("justify_end", ..) => el.justify_end(),
            ("size_full", ..) => el.size_full(),
            ("w_full", ..) => el.w_full(),
            ("h_full", ..) => el.h_full(),
            ("absolute", ..) => el.absolute(),
            ("relative", ..) => el.relative(),
            ("overflow_hidden", ..) => el.overflow_hidden(),
            ("text_xs", ..) => el.text_xs(), // size-literal-exception: draws the type size a panel's tree names (#4375); review 2027-04-30
            ("text_sm", ..) => el.text_sm(), // size-literal-exception: draws the type size a panel's tree names (#4375); review 2027-04-30
            ("text_lg", ..) => el.text_lg(), // size-literal-exception: draws the type size a panel's tree names (#4375); review 2027-04-30
            ("text_right", ..) => el.text_right(),
            ("text_center", ..) => el.text_center(),
            ("font_semibold", ..) => el.font_weight(FontWeight::SEMIBOLD),
            ("font_bold", ..) => el.font_weight(FontWeight::BOLD),
            ("text_size", _, _, _) => match number(value) {
                Some(v) => el.text_size(px(v)),
                None => el,
            },
            ("border", _, _, _) => match number(value) {
                Some(v) => bordered(el, px(v)),
                None => el,
            },
            ("opacity", ..) => match number(value) {
                Some(v) => el.opacity(v),
                None => el,
            },
            ("rounded", _, _, _) => match number(value) {
                Some(v) => el.rounded(px(v)),
                None => el,
            },
            ("border_color", _, _, Some(c)) => el.border_color(rgb(c)),
            ("bg", _, _, Some(c)) => el.bg(rgb(c)),
            ("text_color", _, _, Some(c)) => el.text_color(rgb(c)),
            ("w", Some(v), ..) => el.w(v),
            ("h", Some(v), ..) => el.h(v),
            ("size", Some(v), ..) => el.size(v),
            ("min_w", Some(v), ..) => el.min_w(v),
            ("min_h", Some(v), ..) => el.min_h(v),
            ("max_w", Some(v), ..) => el.max_w(v),
            ("max_h", Some(v), ..) => el.max_h(v),
            ("m", Some(v), ..) => el.m(v),
            ("mx", Some(v), ..) => el.mx(v),
            ("my", Some(v), ..) => el.my(v),
            ("left", Some(v), ..) => el.left(v),
            ("top", Some(v), ..) => el.top(v),
            ("right", Some(v), ..) => el.right(v),
            ("bottom", Some(v), ..) => el.bottom(v),
            ("inset", Some(v), ..) => el.inset(v),
            ("p", _, Some(v), _) => el.p(v),
            ("px", _, Some(v), _) => el.px(v),
            ("py", _, Some(v), _) => el.py(v),
            ("pt", _, Some(v), _) => el.pt(v),
            ("pb", _, Some(v), _) => el.pb(v),
            ("pl", _, Some(v), _) => el.pl(v),
            ("pr", _, Some(v), _) => el.pr(v),
            ("gap", _, Some(v), _) => el.gap(v),
            _ => el,
        };
    }
    el
}

pub(crate) fn measured(
    text: Option<String>,
    index: usize,
    bounds: &Rc<RefCell<Vec<Option<Rect>>>>,
) -> AnyElement {
    let sink = bounds.clone();
    canvas(
        move |frame, window, _| {
            let size = match &text {
                Some(text) => text_extent(text, frame.size, window),
                None => Some(frame.size),
            };
            if let (Some(slot), Some(size)) = (sink.borrow_mut().get_mut(index), size) {
                let origin = frame.origin;
                *slot = Some(
                    [origin.x, origin.y, size.width, size.height]
                        .map(|value| f64::from(f32::from(value))),
                );
            }
        },
        |_, _, _, _| {},
    )
    .absolute()
    .top_0()
    .left_0()
    .size_full()
    .into_any_element()
}

fn bordered<E: Styled>(mut el: E, width: Pixels) -> E {
    let width = AbsoluteLength::from(width);
    let edges = &mut el.style().border_widths;
    edges.top = Some(width);
    edges.right = Some(width);
    edges.bottom = Some(width);
    edges.left = Some(width);
    el
}

fn name_of(node: &Node, index: usize) -> Option<SharedString> {
    let placed = node.op("overflow_y_scroll").is_some()
        || node.op("role").is_some()
        || HANDLERS.iter().any(|name| handler(node, name).is_some());
    match text(node, "id") {
        Some(id) => Some(id.to_owned().into()),
        None if placed => Some(format!("hosted-{index}").into()),
        None => None,
    }
}

fn role(node: &Node) -> Option<Role> {
    match text(node, "role")? {
        "button" => Some(Role::Button),
        "scroll_view" => Some(Role::ScrollView),
        _ => None,
    }
}

const HANDLERS: [&str; 4] = ["on_click", "on_mouse_down", "on_mouse_up", "on_mouse_move"];

fn handler(node: &Node, name: &str) -> Option<u32> {
    match node.op(name) {
        Some(Value::Handler(index)) => Some(*index),
        _ => None,
    }
}

fn button(node: &Node, index: usize, children: Vec<AnyElement>, press: Option<&Press>) -> AnyElement {
    let id = name_of(node, index).unwrap_or_else(|| format!("hosted-{index}").into());
    let mut el = gpui_kit::base::Button::new(ElementId::Name(id));
    if let Some(label) = text(node, "accessibility_label") {
        el = el.accessibility_label(label.to_owned());
    }
    if matches!(node.op("disabled"), Some(Value::Flag(true))) {
        el = el.disabled(true);
    }
    if let (Some(handler), Some(press)) = (handler(node, "on_click"), press) {
        let press = press.clone();
        el = el.on_click(move |_, window, cx| press(handler, json!({}), true, window, cx));
    }
    style(el, node).children(children).into_any_element()
}

fn position(at: Point<Pixels>) -> serde_json::Value {
    json!({ "position": { "x": f32::from(at.x), "y": f32::from(at.y) } })
}

fn interactive(node: &Node, index: usize, mut el: Div, drawn: &Drawn) -> AnyElement {
    let stop = node
        .op("track_focus")
        .and_then(number)
        .and_then(|handle| drawn.stops?.get(&(handle as u32)));
    if let Some(stop) = stop {
        el = el.track_focus(stop);
    }
    let press = drawn.press;
    let Some(name) = name_of(node, index) else {
        return el.into_any_element();
    };
    let mut el = crate::views::observed_as(el, ElementId::Name(name));
    if let Some(role) = role(node) {
        el = el.role(role);
    }
    if let Some(label) = text(node, "accessibility_label") {
        el = el.aria_label(label.to_owned());
    }
    if let Some(value) = text(node, "value") {
        el = el.aria_value(value.to_owned());
    }
    if let Some(placeholder) = text(node, "placeholder") {
        el = el.aria_placeholder(placeholder.to_owned());
    }
    if node.op("overflow_y_scroll").is_some() {
        el = el.overflow_y_scroll();
    }
    let Some(press) = press else {
        return el.into_any_element();
    };
    if let Some(handler) = handler(node, "on_click") {
        let press = press.clone();
        el = el.on_click(move |_, window, cx| press(handler, json!({}), true, window, cx));
    }
    if let Some(handler) = handler(node, "on_mouse_down") {
        let press = press.clone();
        el = el.on_mouse_down(MouseButton::Left, move |event, window, cx| {
            press(handler, position(event.position), true, window, cx)
        });
    }
    if let Some(handler) = handler(node, "on_mouse_up") {
        let press = press.clone();
        el = el.on_mouse_up(MouseButton::Left, move |event, window, cx| {
            press(handler, position(event.position), false, window, cx)
        });
    }
    if let Some(handler) = handler(node, "on_mouse_move") {
        let press = press.clone();
        el = el.on_mouse_move(move |event, window, cx| {
            press(handler, position(event.position), false, window, cx)
        });
    }
    el.into_any_element()
}

fn text_extent(text: &str, frame: Size<Pixels>, window: &Window) -> Option<Size<Pixels>> {
    let style = window.text_style();
    let wrap = (frame.width > px(0.)).then_some(frame.width + px(1.)); // size-literal-exception: replays the layout a panel host sent (#358); review 2027-04-30
    let lines = window
        .text_system()
        .shape_text(
            text.to_owned().into(),
            style.font_size.to_pixels(window.rem_size()),
            &[style.to_run(text.len())],
            wrap,
            None,
        )
        .ok()?;
    let mut extent = frame;
    let mut height = px(0.);
    for line in &lines {
        let size = line.size(window.line_height());
        extent.width = extent.width.max(size.width);
        height += size.height;
    }
    extent.height = extent.height.max(height);
    Some(extent)
}

// copy-exception: node kinds a panel's tree may hold, matched, never drawn
const KINDS: [&str; 10] = ["div", "v_flex", "h_flex", "text", "svg", "Button", "Input", "Label", "Badge", "Canvas"];
// copy-exception: op names a panel's tree may hold, matched, never drawn
const BARE: [&str; 26] = [
    "flex", "flex_col", "flex_row", "flex_wrap", "flex_1", "flex_shrink_0", "items_center", "items_start",
    "items_end", "justify_center", "justify_between", "justify_start", "justify_end", "size_full", "w_full",
    "h_full", "absolute", "relative", "overflow_hidden", "text_xs", "text_sm", "text_lg", "text_right",
    "text_center", "font_semibold", "font_bold",
];
// copy-exception: op names a panel's tree may hold, matched, never drawn
const SIZES: [&str; 25] = [
    "w", "h", "size", "min_w", "min_h", "max_w", "max_h", "m", "mx", "my", "left", "top", "right", "bottom",
    "inset", "p", "px", "py", "pt", "pb", "pl", "pr", "gap", "rounded", "text_size",
];
// copy-exception: op names a panel's tree may hold, matched, never drawn
const COLORS: [&str; 4] = ["bg", "text_color", "border_color", "color"];
// copy-exception: op names a panel's tree may hold, matched, never drawn
const TEXTS: [&str; 7] = ["id", "accessibility_label", "placeholder", "value", "items", "path", "role"];
// copy-exception: op names a panel's tree may hold, matched, never drawn
const KEPT: [&str; 6] = ["transition", "spring", "hover", "tab_stop", "tab_index", "disabled"];

fn drawable(kind: &str, name: &str, value: &Value) -> bool {
    match (name, value) {
        (_, Value::Flag(false)) => true,
        ("on_key_down" | "on_click" | "on_mouse_down" | "on_mouse_up" | "on_mouse_move", value) => {
            matches!(value, Value::Handler(_))
        }
        ("track_focus" | "input" | "opacity" | "border", value) => number(value).is_some(),
        ("items", Value::Text(_)) => kind == "Canvas",
        ("count" | "max", value) => kind == "Badge" && number(value).is_some(),
        ("dot", Value::Flag(true)) => kind == "Badge",
        ("role", Value::Text(role)) => matches!(role.as_str(), "button" | "scroll_view"),
        ("overflow_y_scroll", Value::Flag(true)) => true,
        (name, Value::Text(_)) if TEXTS.contains(&name) => true,
        (name, value) if SIZES.contains(&name) => {
            length(value).is_some() && (number(value).is_some() || !matches!(name, "rounded" | "text_size"))
        }
        (name, value) if COLORS.contains(&name) => color(value).is_some(),
        (name, _) => BARE.contains(&name) || KEPT.contains(&name),
    }
}

pub(crate) fn unknown_element(node: &Node) -> Option<String> {
    if !KINDS.contains(&node.kind) {
        return Some(node.kind.to_owned());
    }
    if let Some((name, _)) = node
        .ops
        .iter()
        .find(|(name, value)| !drawable(node.kind, name, value))
    {
        return Some(format!(".{name}"));
    }
    node.children.iter().find_map(unknown_element)
}

pub(crate) fn stale_mark() -> Div {
    div()
        .absolute()
        .top_0()
        .left_0()
        .size_full()
        .border(crate::chrome::sizes().space(0))
        .border_color(crate::chrome::chrome(false).accent)
}

pub type FirstCheck = fn(&Node) -> Result<(), String>;

pub struct Hosted {
    name: String,
    dir: PathBuf,
    asks: Asks,
    fallback: Option<Fallback>,
    quarantined: Option<String>,
    panel: Option<Panel>,
    tree: Option<Node>,
    stale: bool,
    bounds: Rc<RefCell<Vec<Option<Rect>>>>,
    focus: FocusHandle,
    first: Option<FirstCheck>,
    clipboard: bool,
    serial: u64,
    owner: Option<u32>,
    moved_unasked: bool,
    ticking: bool,
    slots: Vec<String>,
    inputs: HashMap<u32, Entity<InputState>>,
    stops: HashMap<u32, FocusHandle>,
    typed: Vec<Subscription>,
}

thread_local! {
    static LIVE: RefCell<Vec<WeakEntity<Hosted>>> = const { RefCell::new(Vec::new()) };
    static CLIPBOARD_AS_DECLARED: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

pub fn grant_declared_clipboard() {
    CLIPBOARD_AS_DECLARED.with(|granted| granted.set(true));
}

fn declares_clipboard_write(dir: &Path) -> bool {
    ["gpui-shell.json", "package.json"].iter().any(|file| {
        std::fs::read_to_string(dir.join(file))
            .ok()
            .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
            .is_some_and(|manifest| manifest["capabilities"]["clipboard"]["write"] == true)
    })
}

pub(crate) fn data(cx: &App) -> serde_json::Value {
    let mut data = crate::record_for_host();
    data["theme"] = crate::chrome::panel_colors(cx);
    data
}

pub fn refresh(cx: &mut App) {
    let live: Vec<Entity<Hosted>> = LIVE.with(|live| {
        let mut live = live.borrow_mut();
        live.retain(|view| view.upgrade().is_some());
        live.iter().filter_map(WeakEntity::upgrade).collect()
    });
    if live.is_empty() {
        return;
    }
    let asked = json!({ "data": data(cx) });
    for view in live {
        view.update(cx, |view, cx| {
            let taken = view.asked(&asked, cx);
            view.report(taken, cx);
            cx.notify();
        });
    }
}

enum Taken {
    Shown,
    Refused(String),
    Kept,
}

impl Hosted {
    pub fn tree(&self) -> Option<&Node> {
        self.tree.as_ref()
    }

    pub fn slots(&self) -> &[String] {
        &self.slots
    }

    pub fn moved_unasked(&self) -> bool {
        self.moved_unasked
    }

    pub fn laid_out(&self) -> Vec<Option<Rect>> {
        self.bounds.borrow().clone()
    }

    fn new(
        name: &str,
        dir: &Path,
        asks: Asks,
        fallback: Option<Fallback>,
        first: FirstCheck,
        cx: &mut Context<Self>,
    ) -> Self {
        let clipboard =
            CLIPBOARD_AS_DECLARED.with(std::cell::Cell::get) && declares_clipboard_write(dir);
        Hosted {
            name: name.to_owned(),
            dir: dir.to_owned(),
            asks,
            fallback,
            quarantined: None,
            panel: None,
            tree: None,
            stale: false,
            bounds: Rc::default(),
            focus: cx.focus_handle(),
            first: Some(first),
            clipboard,
            serial: 0,
            owner: None,
            moved_unasked: false,
            ticking: false,
            slots: Vec::new(),
            inputs: HashMap::new(),
            stops: HashMap::new(),
            typed: Vec::new(),
        }
    }

    fn load(&mut self, cx: &mut Context<Self>) -> Result<Taken, String> {
        let mut panel = Panel::load_files("main.js", &scripts_of(&self.dir)?, Limits::default())
            .map_err(|fault| fault.to_string())?;
        let (before, asked) = self.asks.of(cx);
        if let Some(before) = before {
            panel.ask(&before).map_err(|fault| fault.to_string())?;
        }
        self.panel = Some(panel);
        Ok(self.asked(&asked, cx))
    }

    fn asked(&mut self, asked: &serde_json::Value, cx: &mut Context<Self>) -> Taken {
        let Some(panel) = self.panel.as_mut() else {
            return Taken::Kept;
        };
        match panel.ask(asked) {
            Ok(answer) => {
                if let Some(slots) = answer.value["slots"].as_array() {
                    self.slots = slots.iter().filter_map(|slot| slot.as_str().map(str::to_owned)).collect();
                }
                self.effects(&answer, None, cx);
                self.draw(cx)
            }
            Err(fault) => self.failed(&fault, cx),
        }
    }

    fn draw(&mut self, cx: &mut Context<Self>) -> Taken {
        let Some(panel) = self.panel.as_mut() else {
            return Taken::Kept;
        };
        let tree = match panel.render() {
            Ok(tree) => tree,
            Err(fault) => return self.failed(&fault, cx),
        };
        match unknown_element(&tree) {
            None => self.take(Update::Tree(tree)),
            Some(kind) => self.take(Update::Failed(refusal(&kind))),
        }
    }

    fn failed(&mut self, fault: &Fault, cx: &mut Context<Self>) -> Taken {
        if fault.crashed() && self.tree.is_some() {
            return self.crashed(fault.to_string(), cx);
        }
        self.take(Update::Failed(fault.to_string()))
    }

    fn crashed(&mut self, why: String, cx: &mut Context<Self>) -> Taken {
        self.panel = None;
        self.ticking = false;
        if !struck(&self.dir, Instant::now()) {
            return self.load(cx).unwrap_or_else(|why| self.take(Update::Failed(why)));
        }
        let (name, dir, fallback) = (self.name.clone(), self.dir.clone(), self.fallback.clone());
        cx.spawn(async move |this, cx| {
            let said = why.clone();
            let back = match fallback {
                Some(back) => cx.background_spawn(async move { back(&said) }).await,
                None => Err(String::new()),
            };
            match back {
                Ok(()) => {
                    quarantine(&dir, None);
                    let _ = this.update(cx, |view, cx| {
                        let taken = view.load(cx).unwrap_or_else(|why| view.take(Update::Failed(why)));
                        view.report(taken, cx);
                        cx.notify();
                    });
                    cx.update(|cx| {
                        crate::notice::show(
                            crate::copy::fill("installed.rolled_back", &[&name, &why]),
                            cx,
                        )
                    });
                }
                Err(reason) => {
                    let why = if reason.is_empty() { why } else { format!("{why}; {reason}") };
                    let said = crate::copy::fill("installed.quarantined", &[&name, &why]);
                    quarantine(&dir, Some(said.clone()));
                    let _ = this.update(cx, |view, cx| {
                        view.quarantined = Some(said.clone());
                        cx.notify();
                    });
                    cx.update(|cx| crate::notice::show(said, cx));
                }
            }
        })
        .detach();
        Taken::Kept
    }

    fn press(
        &mut self,
        handler: u32,
        event: serde_json::Value,
        grants: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(panel) = self.panel.as_mut().filter(|_| !self.stale && self.tree.is_some()) else {
            return;
        };
        if grants {
            self.serial += 1;
            let answer = panel.press_with(handler, event, Serial(self.serial));
            self.answered(answer, Some(window), cx);
        } else {
            let answer = panel.ask(&json!({ "press": handler, "event": event }));
            self.answered(answer, None, cx);
        }
    }

    fn key(&mut self, key: &str, cx: &mut Context<Self>) {
        let Some(handler) = self
            .owner
            .zip(self.tree.as_ref().filter(|_| !self.stale))
            .and_then(|(owner, tree)| key_handler(tree, owner))
        else {
            return;
        };
        let Some(panel) = self.panel.as_mut() else {
            return;
        };
        let answer = panel.ask(&json!({ "press": handler, "event": { "key": key } }));
        self.answered(answer, None, cx);
    }

    fn typed(&mut self, input: u32, text: &str, cx: &mut Context<Self>) {
        let Some(panel) = self.panel.as_mut() else {
            return;
        };
        let answer = panel.ask(&json!({ "type": { "input": input, "text": text } }));
        self.answered(answer, None, cx);
    }

    fn fields(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let mut wanted = Vec::new();
        let mut stops = Vec::new();
        if let Some(tree) = &self.tree {
            fields_of(tree, &mut wanted);
            stops_of(tree, &mut stops);
        }
        for (handle, stop) in stops {
            self.stops
                .entry(handle)
                .or_insert_with(|| cx.focus_handle().tab_stop(stop));
        }
        for (input, placeholder, value) in wanted {
            if self.inputs.contains_key(&input) {
                continue;
            }
            let state = cx.new(|cx| {
                let mut state = InputState::new(window, cx).placeholder(placeholder);
                if !value.is_empty() {
                    state.set_value(value, window, cx);
                }
                state
            });
            self.typed.push(cx.subscribe(&state, move |view, state, event: &InputEvent, cx| {
                if matches!(event, InputEvent::Change) {
                    let text = state.read(cx).value();
                    view.typed(input, &text, cx);
                }
            }));
            self.inputs.insert(input, state);
        }
    }

    fn advance(&mut self, ms: f64, cx: &mut Context<Self>) -> bool {
        let Some(panel) = self.panel.as_mut() else {
            return false;
        };
        let answer = panel.advance_with(ms);
        self.ticking = matches!(&answer, Ok(answer) if answer.timers);
        self.answered(answer, None, cx);
        self.ticking
    }

    fn answered(
        &mut self,
        answer: Result<Answer, Fault>,
        window: Option<&mut Window>,
        cx: &mut Context<Self>,
    ) {
        let taken = match answer {
            Ok(answer) => {
                self.effects(&answer, window, cx);
                if answer.notified {
                    self.draw(cx)
                } else {
                    Taken::Kept
                }
            }
            Err(fault) => self.failed(&fault, cx),
        };
        self.report(taken, cx);
        cx.notify();
    }

    fn effects(&mut self, answer: &Answer, mut window: Option<&mut Window>, cx: &mut Context<Self>) {
        for effect in &answer.effects {
            if let (Some(text), true) = (effect["clipboard"].as_str(), self.clipboard) {
                cx.write_to_clipboard(ClipboardItem::new_string(text.to_owned()));
            }
            if let (true, Some(window)) = (effect["activate"] == true, window.as_deref_mut()) {
                window.activate_window();
            }
        }
        for moved in &answer.moves {
            match (moved, window.as_deref_mut()) {
                (Move::Granted { handle, .. }, Some(window)) => {
                    self.owner = Some(*handle);
                    window.focus(&self.focus, cx);
                }
                (Move::Refused { .. }, _) => self.moved_unasked = true,
                _ => {}
            }
        }
        if answer.timers && !self.ticking {
            self.ticking = true;
            cx.spawn(async move |this, cx| {
                let mut since = cx.background_executor().now();
                loop {
                    cx.background_executor().timer(TICK).await;
                    let now = cx.background_executor().now();
                    let ms = (now - since).as_secs_f64() * 1e3;
                    since = now;
                    if !matches!(this.update(cx, |view, cx| view.advance(ms, cx)), Ok(true)) {
                        return;
                    }
                }
            })
            .detach();
        }
    }

    fn report(&self, taken: Taken, cx: &mut App) {
        if let Taken::Refused(why) = taken {
            eprintln!("deep-app: {}: {why}", self.name);
            crate::notice::show(
                crate::copy::fill("installed.update_failed", &[&self.name, &why]),
                cx,
            );
        }
    }

    fn take(&mut self, update: Update) -> Taken {
        match update {
            Update::Tree(tree) => {
                let first = self.first.take();
                if let Some(Err(why)) = first.map(|first| first(&tree)) {
                    return Taken::Refused(why);
                }
                self.tree = Some(tree);
                self.stale = false;
                Taken::Shown
            }
            Update::Failed(error) if !self.stale => {
                self.stale = true;
                Taken::Refused(error)
            }
            Update::Failed(_) => Taken::Kept,
        }
    }
}

impl Render for Hosted {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.fields(window, cx);
        let mut panel = div()
            .relative()
            .size_full()
            .overflow_hidden()
            .track_focus(&self.focus)
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|view, _, window, cx| window.focus(&view.focus, cx)),
            )
            .on_key_down(cx.listener(|view, event: &KeyDownEvent, _, cx| {
                view.key(&event.keystroke.key, cx);
            }));
        if let Some(why) = &self.quarantined {
            return panel.child(
                div()
                    .size_full()
                    .p(crate::chrome::sizes().space(2))
                    .child(why.clone()),
            );
        }
        if let Some(tree) = &self.tree {
            let mut slots = self.bounds.borrow_mut();
            slots.clear();
            slots.resize(tree.count(), None);
            drop(slots);
            let shown = cx.entity().downgrade();
            let press: Press = Rc::new(move |handler, event, grants, window, cx| {
                let _ = shown.update(cx, |view, cx| view.press(handler, event, grants, window, cx));
            });
            let drawn = Drawn {
                bounds: &self.bounds,
                press: Some(&press),
                inputs: Some(&self.inputs),
                stops: Some(&self.stops),
            };
            panel = panel.child(element(tree, &drawn, &mut 0));
        }
        if self.stale {
            panel = panel.child(stale_mark());
        }
        panel
    }
}

enum Update {
    Tree(Node),
    Failed(String),
}

fn refusal(kind: &str) -> String {
    // copy-exception: a refusal's code and the node it names, the reason the table's sentence quotes
    format!("unknown_element {kind}")
}

fn fields_of(node: &Node, found: &mut Vec<(u32, String, String)>) {
    if let (Some(input), "Input") = (node.op("input").and_then(number), node.kind) {
        let placeholder = text(node, "placeholder").unwrap_or_default().to_owned();
        let value = text(node, "value").unwrap_or_default().to_owned();
        found.push((input as u32, placeholder, value));
    }
    for child in &node.children {
        fields_of(child, found);
    }
}

fn stops_of(node: &Node, found: &mut Vec<(u32, bool)>) {
    if let Some(handle) = node.op("track_focus").and_then(number) {
        found.push((handle as u32, node.op("tab_stop") != Some(&Value::Flag(false))));
    }
    for child in &node.children {
        stops_of(child, found);
    }
}

pub(crate) fn click_handler(node: &Node, id: &str) -> Option<u32> {
    let named = text(node, "id") == Some(id);
    match node.op("on_click") {
        Some(Value::Handler(index)) if named => Some(*index),
        _ => node
            .children
            .iter()
            .find_map(|child| click_handler(child, id)),
    }
}

fn key_handler(node: &Node, handle: u32) -> Option<u32> {
    let tracks = matches!(node.op("track_focus"), Some(Value::Number(at)) if *at == f64::from(handle));
    match node.op("on_key_down") {
        Some(Value::Handler(index)) if tracks => Some(*index),
        _ => node
            .children
            .iter()
            .find_map(|child| key_handler(child, handle)),
    }
}

pub(crate) fn scripts_of(dir: &Path) -> Result<Vec<(String, String)>, String> {
    let files: Vec<(String, String)> = crate::panel_module::scripts(dir)?
        .into_iter()
        .map(|path| {
            let name = path
                .strip_prefix(dir)
                .unwrap_or(&path)
                .to_string_lossy()
                .into_owned();
            std::fs::read_to_string(&path)
                .map(|source| (name.clone(), source))
                .map_err(|error| format!("{name}: {error}"))
        })
        .collect::<Result<_, _>>()?;
    Ok(crate::panel_module::as_loaded(files))
}

pub type Fallback = Arc<dyn Fn(&str) -> Result<(), String> + Send + Sync>;

pub(crate) const STRIKES: usize = 3;
pub(crate) const STRIKE_WINDOW: Duration = Duration::from_secs(600);

#[derive(Default)]
struct Strikes {
    at: VecDeque<Instant>,
    quarantined: Option<String>,
}

thread_local! {
    static STRUCK: RefCell<HashMap<PathBuf, Strikes>> = RefCell::default();
}

pub(crate) fn struck(dir: &Path, now: Instant) -> bool {
    STRUCK.with(|struck| {
        let mut struck = struck.borrow_mut();
        let at = &mut struck.entry(dir.to_owned()).or_default().at;
        while at
            .front()
            .is_some_and(|first| now.duration_since(*first) > STRIKE_WINDOW)
        {
            at.pop_front();
        }
        at.push_back(now);
        at.len() >= STRIKES
    })
}

pub(crate) fn quarantine(dir: &Path, why: Option<String>) {
    STRUCK.with(|struck| {
        let mut struck = struck.borrow_mut();
        let strikes = struck.entry(dir.to_owned()).or_default();
        strikes.at.clear();
        strikes.quarantined = why;
    });
}

fn quarantined(dir: &Path) -> Option<String> {
    STRUCK.with(|struck| struck.borrow().get(dir)?.quarantined.clone())
}

struct Asks {
    slot: Option<String>,
    page: Option<serde_json::Value>,
}

impl Asks {
    fn of(&self, cx: &App) -> (Option<serde_json::Value>, serde_json::Value) {
        let data = data(cx);
        match (&self.slot, &self.page) {
            (Some(slot), _) => (
                Some(json!({ "data": data })),
                json!({ "data": data, "mount": { "slot": slot } }),
            ),
            (None, Some(page)) => (
                None,
                json!({ "data": data, "mount": { "props": { "page": page } } }),
            ),
            (None, None) => (None, json!({ "data": data })),
        }
    }
}

pub fn mount(
    name: &str,
    dir: &Path,
    page: Option<&serde_json::Value>,
    first: FirstCheck,
    fallback: Option<Fallback>,
    cx: &mut App,
) -> Result<Entity<Hosted>, String> {
    let asks = Asks { slot: None, page: page.cloned() };
    let view = shown(name, dir, asks, first, fallback.clone(), cx)?;
    if page.is_none() {
        let slots = view.read(cx).slots.clone();
        crate::script_panel::register(dir.to_path_buf(), &slots, first, fallback, cx);
    }
    Ok(view)
}

/// Mounts the view a panel's `init` registered for `slot`, in a guest of its own.
pub fn mount_slot(
    name: &str,
    dir: &Path,
    slot: &str,
    first: FirstCheck,
    fallback: Option<Fallback>,
    cx: &mut App,
) -> Result<Entity<Hosted>, String> {
    let asks = Asks { slot: Some(slot.to_owned()), page: None };
    shown(name, dir, asks, first, fallback, cx)
}

fn shown(
    name: &str,
    dir: &Path,
    asks: Asks,
    first: FirstCheck,
    fallback: Option<Fallback>,
    cx: &mut App,
) -> Result<Entity<Hosted>, String> {
    let mut loaded = Ok(Taken::Kept);
    let view = cx.new(|cx| {
        let mut view = Hosted::new(name, dir, asks, fallback, first, cx);
        match quarantined(dir) {
            Some(why) => view.quarantined = Some(why),
            None => loaded = view.load(cx),
        }
        view
    });
    match loaded? {
        Taken::Refused(why) => Err(why),
        Taken::Shown | Taken::Kept => {
            LIVE.with(|live| live.borrow_mut().push(view.downgrade()));
            Ok(view)
        }
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use gpui_kit::{
        point, px, test::TestWindowExt as _, AppContext as _, Entity, Modifiers, Pixels, Point,
        ScrollDelta, ScrollEvent, TestAppContext, VisualTestContext, WindowHandle,
    };
    use serde_json::json;

    use super::{mount, unknown_element, Hosted, Taken, Update};
    use crate::panel_tree::{Node, Value};

    const BLANK: &str = r#"import { View, div } from "@deepbuild/panel";
export default class Blank extends View { render() { return div(); } }
"#;

    const COUNTER: &str = r#"import { View, v_flex, Button } from "@deepbuild/panel";
export default class Counter extends View {
  init(_props, cx) { this.n = 0; this.handle = cx.focus_handle(); this.key = ""; }
  render() {
    return v_flex().size_full().track_focus(this.handle).on_key_down((event, cx) => { this.key = event.key; cx.notify(); })
      .child(Button.new("go").w(100).h(40).on_click((_e, cx) => { this.n += 1; this.handle.focus(); cx.notify(); }).child("Go"))
      .child(`pressed ${this.n} ${this.key}`);
  }
}
"#;

    fn passes(_: &Node) -> Result<(), String> {
        Ok(())
    }

    fn held(_: &Node) -> Result<(), String> {
        Err("held".to_owned())
    }

    fn panel(name: &str, source: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "deep-hosted-{name}-{}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("main.js"), source).unwrap();
        dir
    }

    fn mounted(
        cx: &mut TestAppContext,
        name: &str,
        source: &str,
        page: Option<serde_json::Value>,
    ) -> Result<WindowHandle<Hosted>, String> {
        let dir = panel(name, source);
        let view = cx.update(|cx| mount(name, &dir, page.as_ref(), passes, None, cx))?;
        Ok(window_of(cx, view))
    }

    fn window_of(cx: &mut TestAppContext, view: Entity<Hosted>) -> WindowHandle<Hosted> {
        let window = cx.update(|cx| {
            cx.open_window(Default::default(), |_, _| view)
                .unwrap()
        });
        cx.update_window(window.into(), |_, window, cx| window.render_frame(cx))
            .unwrap();
        window
    }

    fn texts(cx: &mut TestAppContext, window: WindowHandle<Hosted>) -> Vec<String> {
        fn walk(node: &Node, found: &mut Vec<String>) {
            if node.kind == "text" {
                found.extend(node.text.clone());
            }
            for child in &node.children {
                walk(child, found);
            }
        }
        window
            .update(cx, |view, _, _| {
                let mut found = Vec::new();
                if let Some(tree) = &view.tree {
                    walk(tree, &mut found);
                }
                found
            })
            .unwrap()
    }

    fn node(kind: &'static str, ops: Vec<(&'static str, Value)>, children: Vec<Node>) -> Node {
        Node { kind, ops, children, text: None }
    }

    fn leaf(text: &str) -> Node {
        Node { kind: "text", ops: Vec::new(), children: Vec::new(), text: Some(text.to_owned()) }
    }

    fn shown(cx: &mut TestAppContext, tree: Node) -> WindowHandle<Hosted> {
        assert_eq!(unknown_element(&tree), None);
        let window = mounted(cx, "shown", BLANK, None).unwrap();
        window
            .update(cx, |view, _, _| {
                view.stale = false;
                view.tree = None;
                view.first = Some(passes);
                assert!(matches!(view.take(Update::Tree(tree)), Taken::Shown));
            })
            .unwrap();
        cx.update_window(window.into(), |_, window, cx| window.render_frame(cx))
            .unwrap();
        window
    }

    fn bounds(cx: &mut TestAppContext, window: WindowHandle<Hosted>) -> Vec<[f64; 4]> {
        cx.update_window(window.into(), |_, window, cx| window.render_frame(cx))
            .unwrap();
        window
            .update(cx, |view, _, _| {
                view.bounds
                    .borrow()
                    .iter()
                    .map(|slot| slot.unwrap())
                    .collect()
            })
            .unwrap()
    }

    fn center(laid: [f64; 4]) -> Point<Pixels> {
        point(
            px((laid[0] + laid[2] / 2.) as f32), // size-literal-exception: a test's pointer, at the laid node's center, in no shipped build; review 2027-06-01
            px((laid[1] + laid[3] / 2.) as f32), // size-literal-exception: a test's pointer, at the laid node's center, in no shipped build; review 2027-06-01
        )
    }

    fn click_go(cx: &mut TestAppContext, window: WindowHandle<Hosted>) -> VisualTestContext {
        let at = center(bounds(cx, window)[1]);
        let mut visual = VisualTestContext::from_window(window.into(), cx);
        visual.simulate_click(at, Modifiers::none());
        visual
    }

    #[test]
    fn a_hosted_tree_may_key_its_elements_by_id() {
        let keyed = node(
            "v_flex",
            vec![("size_full", Value::Flag(true)), ("id", Value::Text("board".to_owned()))],
            vec![leaf("alpha")],
        );
        assert_eq!(unknown_element(&keyed), None);
    }

    #[test]
    fn an_id_that_is_not_a_string_is_refused() {
        let odd = node("v_flex", vec![("id", Value::Number(1.))], Vec::new());
        assert_eq!(unknown_element(&odd), Some(".id".to_owned()));
    }

    #[gpui_kit::test]
    fn a_click_on_a_panel_button_runs_its_press_in_the_panel(cx: &mut TestAppContext) {
        let window = mounted(cx, "click", COUNTER, None).unwrap();
        assert!(texts(cx, window).contains(&"pressed 0 ".to_owned()));
        click_go(cx, window);
        assert!(texts(cx, window).contains(&"pressed 1 ".to_owned()), "{:?}", texts(cx, window));
    }

    #[gpui_kit::test]
    fn a_key_typed_after_a_press_focused_the_panel_reaches_its_handler(cx: &mut TestAppContext) {
        let window = mounted(cx, "key", COUNTER, None).unwrap();
        click_go(cx, window).simulate_keystrokes("x");
        assert!(texts(cx, window).contains(&"pressed 1 x".to_owned()), "{:?}", texts(cx, window));
    }

    #[gpui_kit::test]
    fn a_key_with_no_focus_granted_reaches_no_handler(cx: &mut TestAppContext) {
        let window = mounted(cx, "unkeyed", COUNTER, None).unwrap();
        window
            .update(cx, |view, window, cx| window.focus(&view.focus, cx))
            .unwrap();
        VisualTestContext::from_window(window.into(), cx).simulate_keystrokes("x");
        assert!(texts(cx, window).contains(&"pressed 0 ".to_owned()), "{:?}", texts(cx, window));
    }

    #[gpui_kit::test]
    fn a_timer_runs_in_the_panel_and_its_focus_move_is_refused(cx: &mut TestAppContext) {
        let source = r#"import { View, div } from "@deepbuild/panel";
export default class Ticks extends View {
  init(_props, cx) { this.n = 0; this.handle = cx.focus_handle(); cx.timer.every(100, () => { this.n += 1; this.handle.focus(); cx.notify(); }); }
  render() { return div().track_focus(this.handle).child(`ticks ${this.n}`); }
}
"#;
        let window = mounted(cx, "ticks", source, None).unwrap();
        cx.executor().advance_clock(std::time::Duration::from_millis(250));
        cx.run_until_parked();
        let shown = texts(cx, window);
        assert!(shown.iter().any(|text| text != "ticks 0" && text.starts_with("ticks ")), "{shown:?}");
        window
            .update(cx, |view, window, _| {
                assert_eq!(view.owner, None);
                assert!(!view.focus.is_focused(window));
            })
            .unwrap();
    }

    #[gpui_kit::test]
    fn a_scrolled_region_moves_its_rows_in_the_app(cx: &mut TestAppContext) {
        let rows = (0..10)
            .map(|_| node("div", vec![("h", Value::Number(50.)), ("min_h", Value::Number(50.))], Vec::new()))
            .collect();
        let region = node(
            "v_flex",
            vec![
                ("h", Value::Number(100.)),
                ("id", Value::Text("rows".to_owned())),
                ("overflow_y_scroll", Value::Flag(true)),
            ],
            rows,
        );
        let window = shown(cx, node("v_flex", vec![("size_full", Value::Flag(true))], vec![region]));
        let laid = bounds(cx, window);
        let (before, at) = (laid[2][1], center(laid[1]));
        let mut visual = VisualTestContext::from_window(window.into(), cx);
        visual.simulate_mouse_move(at, None::<gpui_kit::MouseButton>, Modifiers::none());
        visual.simulate_event(ScrollEvent {
            position: at,
            delta: ScrollDelta::Pixels(point(px(0.), px(-60.))), // size-literal-exception: a test's scroll, in no shipped build; review 2027-06-01
            ..Default::default()
        });
        let after = bounds(cx, window)[2][1];
        assert!(
            after < before,
            "the first row stayed at {before} after a scroll"
        );
    }

    #[gpui_kit::test]
    fn a_record_move_draws_every_live_panel_again_with_the_record(cx: &mut TestAppContext) {
        let source = r#"import { View, div, sessions } from "@deepbuild/panel";
export default class Count extends View { render() { return div().child(`sessions ${sessions().length}`); } }
"#;
        crate::push_record(json!({ "needs_you": {}, "sessions": [] }));
        let window = mounted(cx, "record", source, None).unwrap();
        assert_eq!(texts(cx, window), vec!["sessions 0".to_owned()]);
        crate::push_record(json!({ "needs_you": {}, "sessions": [{}, {}] }));
        cx.update(crate::refresh_panels);
        assert_eq!(texts(cx, window), vec!["sessions 2".to_owned()]);
    }

    #[gpui_kit::test]
    fn a_first_tree_the_rules_refuse_is_never_shown(cx: &mut TestAppContext) {
        let dir = panel("held", BLANK);
        let mounted = cx.update(|cx| mount("held", &dir, None, held, None, cx).map(drop));
        assert_eq!(mounted, Err("held".to_owned()));
    }

    #[gpui_kit::test]
    fn a_panel_using_a_component_outside_the_hosted_set_is_refused_by_name(
        cx: &mut TestAppContext,
    ) {
        let source = r#"import { View, v_flex, DataTable } from "@deepbuild/panel";
export default class Table extends View { render() { return v_flex().size_full().child(DataTable.new("rows")); } }
"#;
        let refused = mounted(cx, "table", source, None).map(drop);
        assert_eq!(refused, Err("unknown_element DataTable".to_owned()));
        let odd = node("v_flex", vec![("role", Value::Text("slider".to_owned()))], Vec::new());
        assert_eq!(unknown_element(&odd), Some(".role".to_owned()));
    }

    #[gpui_kit::test]
    fn a_panel_that_fails_before_its_first_tree_is_never_shown(cx: &mut TestAppContext) {
        let source = r#"import { View } from "@deepbuild/panel";
export default class Throws extends View { render() { throw new Error("thrown"); } }
"#;
        let failed = mounted(cx, "throws", source, None).map(drop).unwrap_err();
        assert!(failed.contains("thrown"), "{failed}");
    }

    #[gpui_kit::test]
    fn a_panel_that_runs_forever_is_stopped_and_never_shown(cx: &mut TestAppContext) {
        let source = r#"import { View } from "@deepbuild/panel";
export default class Spins extends View { render() { for (;;) {} } }
"#;
        let failed = mounted(cx, "spins", source, None).map(drop).unwrap_err();
        assert!(failed.contains("fuel"), "{failed}");
    }

    #[gpui_kit::test]
    fn a_failed_update_keeps_the_last_good_tree_marked_stale(cx: &mut TestAppContext) {
        let source = r#"import { View, div, Button } from "@deepbuild/panel";
export default class Breaks extends View {
  init() { this.broken = false; }
  render() {
    if (this.broken) throw new Error("broke");
    return div().size_full().child(div()).child(Button.new("go").w(100).h(40).on_click((_e, cx) => { this.broken = true; cx.notify(); }).child("Go"));
  }
}
"#;
        let window = mounted(cx, "breaks", source, None).unwrap();
        let at = center(bounds(cx, window)[2]);
        VisualTestContext::from_window(window.into(), cx).simulate_click(at, Modifiers::none());
        window
            .update(cx, |view, _, _| {
                assert!(view.stale);
                assert!(view.tree.is_some());
            })
            .unwrap();
    }

    #[gpui_kit::test]
    fn the_styles_installed_panels_use_are_drawn(cx: &mut TestAppContext) {
        let inner = node("div", vec![("w", Value::Number(10.)), ("h", Value::Number(10.))], Vec::new());
        let boxed = node(
            "div",
            vec![
                ("border", Value::Number(6.)),
                ("border_color", Value::Text("#336699".to_owned())),
                ("min_h", Value::Number(70.)),
            ],
            vec![inner],
        );
        let grows = node(
            "div",
            vec![
                ("flex_1", Value::Flag(true)),
                ("text_right", Value::Flag(true)),
                ("opacity", Value::Number(0.5)),
                ("font_semibold", Value::Flag(true)),
                ("font_bold", Value::Flag(true)),
                ("text_size", Value::Number(20.)),
            ],
            vec![leaf("x")],
        );
        let window = shown(cx, node("v_flex", vec![("size_full", Value::Flag(true))], vec![boxed, grows]));
        let laid = bounds(cx, window);
        assert_eq!(
            laid[2][0] - laid[0][0],
            6.0,
            "the border moved nothing: {laid:?}"
        );
        assert!(
            laid[1][3] >= 58.0,
            "the box ignored its minimum height: {laid:?}"
        );
        assert!(
            laid[3][3] > laid[1][3],
            "the text didn't grow into the space left: {laid:?}"
        );
    }

    #[gpui_kit::test]
    fn each_page_runs_with_its_own_props(cx: &mut TestAppContext) {
        let source = r#"import { View, div } from "@deepbuild/panel";
export default class Board extends View { init(props) { this.id = props.page.params.id; } render() { return div().child(`board ${this.id}`); } }
"#;
        let a = mounted(cx, "pages", source, Some(json!({ "name": "board", "params": { "id": "a" } }))).unwrap();
        let b = mounted(cx, "pages", source, Some(json!({ "name": "board", "params": { "id": "b" } }))).unwrap();
        assert_eq!(texts(cx, a), vec!["board a".to_owned()]);
        assert_eq!(texts(cx, b), vec!["board b".to_owned()]);
    }

    #[gpui_kit::test]
    fn a_press_writes_the_clipboard_only_when_granted_as_declared(cx: &mut TestAppContext) {
        let source = r#"import { View, div, Button } from "@deepbuild/panel";
export default class Copies extends View {
  render() { return div().size_full().child(div()).child(Button.new("go").w(100).h(40).on_click((_e, cx) => cx.write_to_clipboard("copied")).child("Go")); }
}
"#;
        let dir = panel("copies", source);
        std::fs::write(
            dir.join("gpui-shell.json"),
            r#"{"capabilities":{"clipboard":{"write":true}}}"#,
        )
        .unwrap();
        let click = |cx: &mut TestAppContext| {
            let view = cx.update(|cx| mount("copies", &dir, None, passes, None, cx)).unwrap();
            let window = window_of(cx, view);
            let at = center(bounds(cx, window)[2]);
            VisualTestContext::from_window(window.into(), cx).simulate_click(at, Modifiers::none());
            cx.read_from_clipboard().and_then(|item| item.text())
        };
        assert_eq!(click(cx), None);
        super::grant_declared_clipboard();
        assert_eq!(click(cx), Some("copied".to_owned()));
    }

    const CRASHES: &str = r#"import { View, div, Button } from "@deepbuild/panel";
export default class Board extends View {
  render() { return div().size_full().child(Button.new("go").w(100).h(40).on_click((_e, _cx) => { for (;;) {} }).child("Go")).child("board 2"); }
}
"#;

    fn crashed_three_times(
        cx: &mut TestAppContext,
        name: &str,
        fallback: super::Fallback,
    ) -> (PathBuf, WindowHandle<Hosted>) {
        let dir = panel(name, CRASHES);
        let view = cx.update(|cx| mount(name, &dir, None, passes, Some(fallback), cx)).unwrap();
        let window = window_of(cx, view);
        for crash in 1..=3 {
            click_go(cx, window).run_until_parked();
            if crash < 3 {
                assert_eq!(texts(cx, window), vec!["Go".to_owned(), "board 2".to_owned()], "crash {crash}");
            }
        }
        (dir, window)
    }

    #[gpui_kit::test]
    fn a_panel_that_crashes_three_times_is_quarantined_with_why(cx: &mut TestAppContext) {
        let (dir, window) = crashed_three_times(
            cx,
            "quarantined",
            std::sync::Arc::new(|_| Err("no earlier version".to_owned())),
        );
        let why = window.update(cx, |view, _, _| view.quarantined.clone()).unwrap();
        assert!(
            why.as_deref()
                .is_some_and(|why| why.contains("fuel") && why.contains("no earlier version")),
            "{why:?}"
        );
        let again = cx.update(|cx| mount("quarantined", &dir, None, passes, None, cx)).unwrap();
        again.read_with(cx, |view, _| {
            assert!(view.quarantined.is_some() && view.panel.is_none(), "a quarantined panel loaded again");
        });
    }

    #[gpui_kit::test]
    fn a_panel_that_crashes_three_times_runs_its_earlier_version_when_there_is_one(
        cx: &mut TestAppContext,
    ) {
        let earlier = panel("rolled-back", CRASHES);
        let (_, window) = crashed_three_times(
            cx,
            "rolled-back",
            std::sync::Arc::new(move |_| {
                std::fs::write(earlier.join("main.js"), BLANK.replace("div()", "div().child(\"board 1\")"))
                    .map_err(|e| e.to_string())
            }),
        );
        cx.run_until_parked();
        assert_eq!(texts(cx, window), vec!["board 1".to_owned()]);
        window
            .update(cx, |view, _, _| assert_eq!(view.quarantined, None))
            .unwrap();
    }
}
