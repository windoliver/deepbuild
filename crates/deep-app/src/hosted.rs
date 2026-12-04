use std::{
    cell::RefCell,
    path::Path,
    rc::Rc,
    time::Duration,
};

use deep_panel_runtime::{Answer, Fault, Limits, Move, Panel, Serial, Value};
use gpui_kit::*;
use serde_json::json;

use crate::panel_tree::{color, number, text_arg, Node, Op};

pub(crate) type Rect = [f64; 4];

const TICK: Duration = Duration::from_millis(20);

pub(crate) type Press = Rc<dyn Fn(&str, &mut Window, &mut App)>;

pub(crate) fn element(
    node: &Node,
    bounds: &Rc<RefCell<Vec<Option<Rect>>>>,
    at: &mut usize,
    press: Option<&Press>,
) -> AnyElement {
    let index = *at;
    *at += 1;
    let mut el = styled(node);
    let text = text_of(node);
    if let Some(text) = &text {
        el = el.child(text.clone());
    }
    for child in &node.children {
        el = el.child(element(child, bounds, at, press));
    }
    interactive(node, index, measured(el, text, index, bounds), press)
}

pub(crate) fn text_of(node: &Node) -> Option<String> {
    (node.kind == "text").then(|| node.label.clone().unwrap_or_default())
}

pub(crate) fn styled(node: &Node) -> Div {
    let mut el = match node.kind.as_str() {
        "v_flex" => div().flex().flex_col(),
        "h_flex" => div().flex().flex_row().items_center(),
        _ => div(),
    };
    for op in &node.ops {
        let value = number(&op.args).map(px);
        let shade = color(&op.args);
        el = match (op.name.as_str(), value, shade) {
            ("flex", ..) => el.flex(),
            ("flex_col", ..) => el.flex_col(),
            ("flex_row", ..) => el.flex_row(),
            ("items_center", ..) => el.items_center(),
            ("justify_center", ..) => el.justify_center(),
            ("justify_between", ..) => el.justify_between(),
            ("size_full", ..) => el.size_full(),
            ("absolute", ..) => el.absolute(),
            ("relative", ..) => el.relative(),
            ("text_sm", ..) => el.text_sm(), // size-literal-exception: replays the layout a panel host sent (#358); review 2027-04-30
            ("flex_1", ..) => el.flex_1(),
            ("text_right", ..) => el.text_right(),
            ("font_semibold", ..) => el.font_weight(FontWeight::SEMIBOLD),
            ("font_bold", ..) => el.font_weight(FontWeight::BOLD),
            ("text_size", Some(v), _) => el.text_size(v),
            ("min_h", Some(v), _) => el.min_h(v),
            ("border", Some(v), _) => bordered(el, v),
            ("border_color", _, Some(c)) => el.border_color(rgb(c)),
            ("opacity", ..) => match number(&op.args) {
                Some(v) => el.opacity(v),
                None => el,
            },
            ("left", Some(v), _) => el.left(v),
            ("top", Some(v), _) => el.top(v),
            ("w", Some(v), _) => el.w(v),
            ("h", Some(v), _) => el.h(v),
            ("p", Some(v), _) => el.p(v),
            ("px", Some(v), _) => el.px(v),
            ("py", Some(v), _) => el.py(v),
            ("gap", Some(v), _) => el.gap(v),
            ("rounded", Some(v), _) => el.rounded(v),
            ("bg", _, Some(c)) => el.bg(rgb(c)),
            ("text_color", _, Some(c)) => el.text_color(rgb(c)),
            _ => el,
        };
    }
    el
}

pub(crate) fn measured(
    el: Div,
    text: Option<String>,
    index: usize,
    bounds: &Rc<RefCell<Vec<Option<Rect>>>>,
) -> Div {
    let sink = bounds.clone();
    el.child(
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
        .size_full(),
    )
}

fn bordered(mut el: Div, width: Pixels) -> Div {
    let width = AbsoluteLength::from(width);
    let edges = &mut el.style().border_widths;
    edges.top = Some(width);
    edges.right = Some(width);
    edges.bottom = Some(width);
    edges.left = Some(width);
    el
}

pub(crate) fn interactive(node: &Node, index: usize, el: Div, press: Option<&Press>) -> AnyElement {
    let named = node
        .ops
        .iter()
        .find(|op| op.name == "id")
        .and_then(|op| text_arg(&op.args))
        .or_else(|| node.label.clone().filter(|_| node.kind == "Button"));
    let scroll = node.ops.iter().find_map(|op| match op.name.as_str() {
        "overflow_scroll" => Some((true, true)),
        "overflow_x_scroll" => Some((true, false)),
        "overflow_y_scroll" => Some((false, true)),
        _ => None,
    });
    if named.is_none() && scroll.is_none() {
        return el.into_any_element();
    }
    let mut el = el.id(ElementId::Name(
        named
            .clone()
            .unwrap_or_else(|| format!("hosted-{index}"))
            .into(),
    ));
    match scroll {
        Some((true, true)) => el = el.overflow_scroll(),
        Some((true, false)) => el = el.overflow_x_scroll(),
        Some((false, _)) => el = el.overflow_y_scroll(),
        None => {}
    }
    let clicks = node.kind == "Button" || node.ops.iter().any(|op| op.name == "on_click");
    if let (Some(id), Some(press), true) = (named, press, clicks) {
        let press = press.clone();
        el = el.on_click(move |_, window, cx| press(&id, window, cx));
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

fn behavior(op: &crate::panel_tree::Op) -> bool {
    match op.name.as_str() {
        "track_focus" => number(&op.args).is_some(),
        "tab_stop" => true,
        "track_scroll" => false,
        "id" => text_arg(&op.args).is_some(),
        "overflow_scroll" | "overflow_x_scroll" | "overflow_y_scroll" => true,
        "on_action" => false,
        name => name.starts_with("on_") && op.args == "fn" || op.args == "registered",
    }
}

// copy-exception: node kinds a host may send, matched, never drawn
const KINDS: [&str; 5] = ["div", "v_flex", "h_flex", "text", "Button"];

pub(crate) fn unknown_element(node: &Node) -> Option<String> {
    const BARE: [&str; 14] = [
        "flex",
        "flex_col",
        "flex_row",
        "items_center",
        "justify_center",
        "justify_between",
        "size_full",
        "absolute",
        "relative",
        "text_sm",
        "flex_1",
        "text_right",
        "font_semibold",
        "font_bold",
    ];
    const SIZES: [&str; 13] = [
        "left",
        "top",
        "w",
        "h",
        "p",
        "px",
        "py",
        "gap",
        "rounded",
        "text_size",
        "min_h",
        "border",
        "opacity",
    ];
    const COLORS: [&str; 3] = ["bg", "text_color", "border_color"];
    if !KINDS.contains(&node.kind.as_str()) {
        return Some(node.kind.clone());
    }
    let drawable = |op: &&crate::panel_tree::Op| {
        let name = op.name.as_str();
        (!op.style && behavior(op))
            || BARE.contains(&name)
            || (SIZES.contains(&name) && number(&op.args).is_some())
            || (COLORS.contains(&name) && color(&op.args).is_some())
    };
    if let Some(op) = node.ops.iter().find(|op| !drawable(op)) {
        return Some(format!(".{}", op.name));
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
    panel: Panel,
    last: Option<deep_panel_runtime::Node>,
    tree: Option<Node>,
    stale: bool,
    bounds: Rc<RefCell<Vec<Option<Rect>>>>,
    focus: FocusHandle,
    first: Option<FirstCheck>,
    clipboard: bool,
    serial: u64,
    owner: Option<u32>,
    ticking: bool,
    slots: Vec<String>,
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

fn data(cx: &App) -> serde_json::Value {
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

    fn new(
        name: &str,
        panel: Panel,
        first: FirstCheck,
        clipboard: bool,
        cx: &mut Context<Self>,
    ) -> Self {
        Hosted {
            name: name.to_owned(),
            panel,
            last: None,
            tree: None,
            stale: false,
            bounds: Rc::default(),
            focus: cx.focus_handle(),
            first: Some(first),
            clipboard,
            serial: 0,
            owner: None,
            ticking: false,
            slots: Vec::new(),
        }
    }

    fn asked(&mut self, asked: &serde_json::Value, cx: &mut Context<Self>) -> Taken {
        match self.panel.ask(asked) {
            Ok(answer) => {
                if let Some(slots) = answer.value["slots"].as_array() {
                    self.slots = slots.iter().filter_map(|slot| slot.as_str().map(str::to_owned)).collect();
                }
                self.effects(&answer, None, cx);
                self.draw()
            }
            Err(fault) => self.failed(&fault),
        }
    }

    fn draw(&mut self) -> Taken {
        let tree = match self.panel.render() {
            Ok(tree) => tree,
            Err(fault) => return self.failed(&fault),
        };
        let shown = laid_out(&tree);
        let taken = match unknown_element(&shown) {
            None => self.take(Update::Tree(shown)),
            Some(kind) => self.take(Update::Failed(refusal(&kind))),
        };
        self.last = matches!(taken, Taken::Shown).then_some(tree);
        taken
    }

    fn failed(&mut self, fault: &Fault) -> Taken {
        self.last = None;
        self.take(Update::Failed(fault.to_string()))
    }

    fn press(&mut self, id: &str, window: &mut Window, cx: &mut Context<Self>) {
        let Some(handler) = self.last.as_ref().and_then(|tree| click_handler(tree, id)) else {
            return;
        };
        self.serial += 1;
        let answer = self
            .panel
            .press_with(handler, json!({}), Serial(self.serial));
        self.answered(answer, Some(window), cx);
    }

    fn key(&mut self, key: &str, cx: &mut Context<Self>) {
        let Some(handler) = self
            .owner
            .zip(self.last.as_ref())
            .and_then(|(owner, tree)| key_handler(tree, owner))
        else {
            return;
        };
        let answer = self
            .panel
            .ask(&json!({ "press": handler, "event": { "key": key } }));
        self.answered(answer, None, cx);
    }

    fn advance(&mut self, ms: f64, cx: &mut Context<Self>) -> bool {
        let answer = self.panel.advance_with(ms);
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
                    self.draw()
                } else {
                    Taken::Kept
                }
            }
            Err(fault) => self.failed(&fault),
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
            if let (Move::Granted { handle, .. }, Some(window)) = (moved, window.as_deref_mut()) {
                self.owner = Some(*handle);
                window.focus(&self.focus, cx);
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
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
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
        if let Some(tree) = &self.tree {
            let mut slots = self.bounds.borrow_mut();
            slots.clear();
            slots.resize(tree.count(), None);
            drop(slots);
            let shown = cx.entity().downgrade();
            let press: Press = Rc::new(move |id, window, cx| {
                let _ = shown.update(cx, |view, cx| view.press(id, window, cx));
            });
            panel = panel.child(element(tree, &self.bounds, &mut 0, Some(&press)));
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

fn behavior_name(name: &str) -> bool {
    matches!(name, "id" | "track_focus" | "tab_stop")
        || name.starts_with("on_")
        || (name.starts_with("overflow_") && name.ends_with("scroll"))
}

pub(crate) fn laid_out(node: &deep_panel_runtime::Node) -> Node {
    let ops = node
        .ops
        .iter()
        .filter_map(|(name, value)| {
            let args = match value {
                Value::Number(number) => format!("Number({number:?})"),
                Value::Text(text) => format!("Str({text:?})"),
                Value::Flag(true) => String::new(),
                Value::Flag(false) => return None,
                Value::Handler(_) => "fn".to_owned(),
            };
            Some(Op {
                style: !behavior_name(name),
                name: (*name).to_owned(),
                args,
            })
        })
        .collect();
    Node {
        kind: node.kind.to_owned(),
        label: node.text.clone(),
        ops,
        children: node.children.iter().map(laid_out).collect(),
    }
}

pub(crate) fn click_handler(node: &deep_panel_runtime::Node, id: &str) -> Option<u32> {
    let named = matches!(node.op("id"), Some(Value::Text(text)) if text == id);
    match node.op("on_click") {
        Some(Value::Handler(index)) if named => Some(*index),
        _ => node
            .children
            .iter()
            .find_map(|child| click_handler(child, id)),
    }
}

fn key_handler(node: &deep_panel_runtime::Node, handle: u32) -> Option<u32> {
    let tracks = matches!(node.op("track_focus"), Some(Value::Number(at)) if *at == f64::from(handle));
    match node.op("on_key_down") {
        Some(Value::Handler(index)) if tracks => Some(*index),
        _ => node
            .children
            .iter()
            .find_map(|child| key_handler(child, handle)),
    }
}

fn scripts_of(dir: &Path) -> Result<Vec<(String, String)>, String> {
    crate::panel_module::scripts(dir)?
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
        .collect()
}

pub fn mount(
    name: &str,
    dir: &Path,
    page: Option<&serde_json::Value>,
    first: FirstCheck,
    cx: &mut App,
) -> Result<Entity<Hosted>, String> {
    let mut asked = json!({ "data": data(cx) });
    if let Some(page) = page {
        asked["mount"] = json!({ "props": { "page": page } });
    }
    let view = shown(name, dir, None, &asked, first, cx)?;
    if page.is_none() {
        let slots = view.read(cx).slots.clone();
        crate::script_panel::register(dir.to_path_buf(), &slots, first, cx);
    }
    Ok(view)
}

/// Mounts the view a panel's `init` registered for `slot`, in a guest of its own.
pub fn mount_slot(
    name: &str,
    dir: &Path,
    slot: &str,
    first: FirstCheck,
    cx: &mut App,
) -> Result<Entity<Hosted>, String> {
    let asked = json!({ "data": data(cx), "mount": { "slot": slot } });
    shown(name, dir, Some(json!({ "data": data(cx) })), &asked, first, cx)
}

fn shown(
    name: &str,
    dir: &Path,
    before: Option<serde_json::Value>,
    asked: &serde_json::Value,
    first: FirstCheck,
    cx: &mut App,
) -> Result<Entity<Hosted>, String> {
    let mut panel = Panel::load_files("main.js", &scripts_of(dir)?, Limits::default())
        .map_err(|fault| fault.to_string())?;
    if let Some(before) = before {
        panel.ask(&before).map_err(|fault| fault.to_string())?;
    }
    let clipboard =
        CLIPBOARD_AS_DECLARED.with(std::cell::Cell::get) && declares_clipboard_write(dir);
    let mut taken = Taken::Kept;
    let view = cx.new(|cx| {
        let mut view = Hosted::new(name, panel, first, clipboard, cx);
        taken = view.asked(asked, cx);
        view
    });
    match taken {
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
    use crate::panel_tree::{parse, Node};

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
        let view = cx.update(|cx| mount(name, &dir, page.as_ref(), passes, cx))?;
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
                found.extend(node.label.clone());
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

    fn shown(cx: &mut TestAppContext, tree: &str) -> WindowHandle<Hosted> {
        let tree = parse(tree).unwrap();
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
        let keyed = parse("v_flex .size_full :id[Str(\"board\")]\n  text \"alpha\"\n").unwrap();
        assert_eq!(unknown_element(&keyed), None);
    }

    #[test]
    fn an_id_that_is_not_a_string_is_refused() {
        let odd = parse("v_flex :id[Number(1.0)]\n").unwrap();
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
        let rows: String = (0..10)
            .map(|_| "    div .h[Number(50.0)] .min_h[Number(50.0)]\n")
            .collect();
        let tree = format!("v_flex .size_full\n  v_flex .h[Number(100.0)] :id[Str(\"rows\")] :overflow_y_scroll[]\n{rows}");
        let window = shown(cx, &tree);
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
        let mounted = cx.update(|cx| mount("held", &dir, None, held, cx).map(drop));
        assert_eq!(mounted, Err("held".to_owned()));
    }

    #[gpui_kit::test]
    fn a_panel_using_a_component_outside_the_hosted_set_is_refused_by_name(
        cx: &mut TestAppContext,
    ) {
        let source = r#"import { View, v_flex, Input } from "@deepbuild/panel";
export default class Field extends View { render() { return v_flex().size_full().child(Input.new()); } }
"#;
        let refused = mounted(cx, "input", source, None).map(drop);
        assert_eq!(refused, Err("unknown_element Input".to_owned()));
        let scrolled = parse("v_flex .size_full :id[Str(\"rows\")] :track_scroll(registered)\n").unwrap();
        assert_eq!(unknown_element(&scrolled), Some(".track_scroll".to_owned()));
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
        let tree = "v_flex .size_full\n  div .border[Number(6.0)] .border_color[Str(\"#336699\")] .min_h[Number(70.0)]\n    div .w[Number(10.0)] .h[Number(10.0)]\n  text \"x\" .flex_1 .text_right .opacity[Number(0.5)] .font_semibold .font_bold .text_size[Number(20.0)]\n";
        let window = shown(cx, tree);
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
            let view = cx.update(|cx| mount("copies", &dir, None, passes, cx)).unwrap();
            let window = window_of(cx, view);
            let at = center(bounds(cx, window)[2]);
            VisualTestContext::from_window(window.into(), cx).simulate_click(at, Modifiers::none());
            cx.read_from_clipboard().and_then(|item| item.text())
        };
        assert_eq!(click(cx), None);
        super::grant_declared_clipboard();
        assert_eq!(click(cx), Some("copied".to_owned()));
    }
}
