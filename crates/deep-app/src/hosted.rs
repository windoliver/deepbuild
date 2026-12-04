use std::{
    cell::RefCell,
    io::{BufRead as _, BufReader, Read as _, Write as _},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    rc::{Rc, Weak},
    sync::{atomic::AtomicU64, mpsc, Arc, Mutex},
    time::{Duration, Instant},
};

use gpui_kit::*;
use serde_json::{json, Value};

use crate::panel_tree::{color, number, parse, text_arg, Node};

pub(crate) type Rect = [f64; 4];

pub(crate) const MAX_LINE: u64 = 32 << 20;
pub(crate) const STUCK: Duration = Duration::from_secs(60);

pub(crate) struct Host {
    pub(crate) child: Child,
    pub(crate) stdin: Arc<Mutex<ChildStdin>>,
    pub(crate) lines: mpsc::Receiver<String>,
    #[cfg(feature = "panel-check")]
    pub(crate) pid: u32,
    #[cfg(feature = "panel-check")]
    pub(crate) moves: Vec<Value>,
    #[cfg(feature = "panel-check")]
    pub(crate) unbound: Vec<Value>,
}

impl Host {
    pub(crate) fn start(
        path: &Path,
        panel: &Path,
        draw: bool,
        page: Option<&Value>,
    ) -> Result<Self, String> {
        let mut command = Command::new(path);
        command.env_clear().args(["serve", "--panel"]).arg(panel);
        if let Some(page) = page {
            command.arg("--page").arg(page.to_string());
        }
        let env = ["HOME", "USERPROFILE", "SystemRoot"]; // copy-exception: the variables the panel host keeps
        for kept in env {
            if let Some(value) = std::env::var_os(kept) {
                command.env(kept, value);
            }
        }
        if draw {
            command.arg("--draw");
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|error| format!("the panel host didn't start: {error}"))?;
        let stdin = child.stdin.take().expect("piped");
        let stdout = child.stdout.take().expect("piped");
        let (send, lines) = mpsc::channel();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            loop {
                let mut line = String::new();
                let read = (&mut reader).take(MAX_LINE).read_line(&mut line);
                if !matches!(read, Ok(n) if n > 0) || !line.ends_with('\n') {
                    break;
                }
                line.pop();
                if send.send(line).is_err() {
                    break;
                }
            }
        });
        let mut host = Host {
            #[cfg(feature = "panel-check")]
            pid: child.id(),
            child,
            stdin: Arc::new(Mutex::new(stdin)),
            lines,
            #[cfg(feature = "panel-check")]
            moves: Vec::new(),
            #[cfg(feature = "panel-check")]
            unbound: Vec::new(),
        };
        let ready = host
            .next()
            .map_err(|_| "the panel host died before it was ready".to_owned())?;
        if ready["ready"] != true {
            return Err(format!("the panel host said {ready}"));
        }
        Ok(host)
    }

    #[cfg(feature = "panel-check")]
    pub(crate) fn pid(&self) -> u32 {
        self.pid
    }

    #[cfg(feature = "panel-check")]
    pub(crate) fn gone(&mut self) -> bool {
        !matches!(self.child.try_wait(), Ok(None))
    }

    pub(crate) fn send(&mut self, command: Value) -> Result<(), String> {
        write(&self.stdin, &command)
    }

    fn next(&mut self) -> Result<Value, String> {
        let line = self
            .lines
            .recv_timeout(STUCK)
            .map_err(|error| match error {
                mpsc::RecvTimeoutError::Timeout => "host_stuck".to_owned(),
                mpsc::RecvTimeoutError::Disconnected => "host_gone".to_owned(),
            })?;
        serde_json::from_str(&line).map_err(|_| format!("the panel host wrote {line:?}"))
    }

    fn next_reply(&mut self) -> Result<Option<Value>, String> {
        let line = match self.lines.recv_timeout(Duration::from_secs(1)) {
            Ok(line) => line,
            Err(mpsc::RecvTimeoutError::Timeout) => return Ok(None),
            Err(mpsc::RecvTimeoutError::Disconnected) => return Err("host_gone".to_owned()),
        };
        serde_json::from_str(&line)
            .map(Some)
            .map_err(|_| format!("the panel host wrote {line:?}"))
    }

    #[cfg(feature = "panel-check")]
    pub(crate) fn reply(&mut self) -> Result<Value, String> {
        loop {
            let reply = self.next()?;
            if !reply["move"].is_null() {
                self.moves
                    .push(json!({ "serial": reply["move"]["serial"], "result": "refused" }));
                self.send(json!({ "granted": false }))?;
            } else if reply["released"].is_null()
                && reply["frame"].is_null()
                && reply["op"].is_null()
            {
                if let Some(unbound) = reply["unbound"].as_array() {
                    self.unbound.extend(unbound.iter().cloned());
                }
                return Ok(reply);
            }
        }
    }

    #[cfg(feature = "panel-check")]
    pub(crate) fn update(&mut self) -> Result<(Node, u64), String> {
        let (tree, nanos) = self.tree("invalidate")?;
        Ok((
            tree,
            nanos.ok_or("the panel host sent a tree with no scriptNs")?,
        ))
    }

    #[cfg(feature = "panel-check")]
    pub(crate) fn tree(&mut self, cmd: &str) -> Result<(Node, Option<u64>), String> {
        self.send(json!({ "cmd": cmd }))?;
        let reply = self.reply()?;
        match reply["tree"].as_str() {
            Some(text) => Ok((parse(text)?, reply["scriptNs"].as_u64())),
            None => Err(format!("the panel failed: {}", reply["error"])),
        }
    }
}

fn write(stdin: &Mutex<ChildStdin>, command: &Value) -> Result<(), String> {
    let mut stdin = stdin.lock().map_err(|_| "host_gone".to_owned())?;
    writeln!(stdin, "{command}")
        .and_then(|()| stdin.flush())
        .map_err(|_| "host_gone".to_owned())
}

impl Drop for Host {
    fn drop(&mut self) {
        let _ = self.child.kill();
        // blocking call: reaps the panel host it just killed, which exits at once on SIGKILL.
        let _ = self.child.wait();
    }
}

pub(crate) type Press = Rc<dyn Fn(&str, &mut App)>;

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
        el = el.on_click(move |_, _, cx| press(&id, cx));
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

fn unknown_kind(text: &str) -> Option<&str> {
    text.lines()
        .filter_map(|line| line.split_whitespace().next())
        .find(|kind| !KINDS.contains(kind))
}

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

pub(crate) type ToHost = Rc<dyn Fn(Value)>;
type FirstCheck = fn(&Node) -> Result<(), String>;
type LiveHosts = RefCell<Vec<Weak<dyn Fn(Value)>>>;

pub struct Hosted {
    tree: Option<Node>,
    stale: bool,
    bounds: Rc<RefCell<Vec<Option<Rect>>>>,
    focus: FocusHandle,
    to_host: Option<ToHost>,
    first: Option<FirstCheck>,
    serial: u64,
    pressed: u64,
    open: std::collections::VecDeque<(u64, Instant)>,
    answered: u64,
    quarantined: Option<String>,
}

thread_local! {
    static LIVE: LiveHosts = const { RefCell::new(Vec::new()) };
}

pub fn refresh() {
    let live: Vec<ToHost> = LIVE.with(|live| {
        let mut live = live.borrow_mut();
        live.retain(|to_host| to_host.upgrade().is_some());
        live.iter().filter_map(Weak::upgrade).collect()
    });
    if live.is_empty() {
        return;
    }
    let command = json!({ "cmd": "invalidate", "record": crate::record_for_host() });
    for to_host in live {
        to_host(command.clone());
    }
}

enum Taken {
    Shown { first: bool },
    Refused(String),
    Kept,
}

impl Hosted {
    fn new(first: FirstCheck, cx: &mut Context<Self>) -> Self {
        Hosted {
            tree: None,
            stale: false,
            bounds: Rc::default(),
            focus: cx.focus_handle(),
            to_host: None,
            first: Some(first),
            serial: 0,
            pressed: 0,
            open: std::collections::VecDeque::new(),
            answered: 0,
            quarantined: None,
        }
    }

    fn connect(&mut self, to_host: ToHost) {
        LIVE.with(|live| live.borrow_mut().push(Rc::downgrade(&to_host)));
        self.open.clear();
        self.to_host = Some(to_host);
    }

    fn input(&mut self, mut command: Value) {
        let Some(to_host) = &self.to_host else {
            return;
        };
        self.serial += 1;
        if command["cmd"] == "press" {
            self.pressed = self.serial;
            self.open.push_back((self.serial, Instant::now()));
        }
        command["serial"] = json!(self.serial);
        to_host(command);
    }

    fn press_done(&mut self) {
        if let Some((serial, _)) = self.open.pop_front() {
            self.answered = self.answered.max(serial);
        }
    }

    fn waiting(&self) -> Option<Instant> {
        self.open.front().map(|(_, since)| *since)
    }

    fn grants(&mut self, serial: &Value) -> bool {
        match serial.as_u64() {
            Some(serial) if serial == self.pressed && serial > self.answered => {
                self.answered = serial;
                true
            }
            _ => false,
        }
    }

    fn apply(&mut self, op: &Value) -> Taken {
        let applied = match (
            op["prop"].as_str(),
            op["value"].as_str(),
            op["key"].as_str(),
        ) {
            (Some("text"), Some(text), Some(key)) => self
                .tree
                .as_mut()
                .and_then(|tree| tree.at_mut(key))
                .filter(|node| node.kind == "text")
                .map(|node| node.label = Some(text.to_owned()))
                .is_some(),
            _ => false,
        };
        match applied {
            true => Taken::Kept,
            false => self.take(Update::Failed(crate::panel_tree::refused_op(op))),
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
                Taken::Shown {
                    first: first.is_some(),
                }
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
                let key = event.keystroke.unparse(cx.platform_info().os);
                view.input(json!({ "cmd": "key", "key": key }));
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
            let press: Press = Rc::new(move |id, cx| {
                let _ = shown.update(cx, |view, _| {
                    view.input(json!({ "cmd": "press", "id": id }))
                });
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

fn update_of(reply: &Value) -> Option<Update> {
    if reply.get("pressed").is_some() || reply.get("keyed").is_some() {
        return None;
    }
    let sent = if reply["frame"].is_null() {
        reply
    } else {
        &reply["frame"]
    };
    if let Some(text) = sent["tree"].as_str() {
        return Some(match parse(text) {
            Ok(tree) => match unknown_element(&tree) {
                None => Update::Tree(tree),
                Some(kind) => Update::Failed(refusal(&kind)),
            },
            Err(error) => Update::Failed(unknown_kind(text).map_or(error, refusal)),
        });
    }
    sent.get("error").map(|error| {
        Update::Failed(
            error
                .as_str()
                .map_or_else(|| error.to_string(), str::to_owned),
        )
    })
}

fn host_path() -> Result<PathBuf, String> {
    let beside = std::env::current_exe()
        .map_err(|error| error.to_string())?
        .with_file_name(format!("deep-panel-host{}", std::env::consts::EXE_SUFFIX));
    if beside.exists() {
        return Ok(beside);
    }
    #[cfg(debug_assertions)]
    {
        let built = option_env!("CARGO_TARGET_DIR")
            .map_or_else(
                || Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target"),
                PathBuf::from,
            )
            .join(format!(
                "debug/deep-panel-host{}",
                std::env::consts::EXE_SUFFIX
            ));
        if built.exists() {
            return Ok(built);
        }
    }
    Err(format!("no panel host at {}", beside.display()))
}

struct PageCopy(PathBuf);

impl Drop for PageCopy {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn page_copy(dir: &Path) -> Result<PageCopy, String> {
    static PAGES: AtomicU64 = AtomicU64::new(0);
    let name = dir
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_default();
    let n = PAGES.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let copy = PageCopy(dir.with_file_name(format!("{name}.page-{n}")));
    crate::installed::copy_folder(dir, &copy.0).map_err(|error| error.to_string())?;
    Ok(copy)
}

pub type Shown = Box<dyn FnOnce(Result<Entity<Hosted>, String>, &mut App)>;

pub type Fallback = Arc<dyn Fn(&str) -> Result<(), String> + Send + Sync>;

pub(crate) const STRIKES: usize = 3;
pub(crate) const STRIKE_WINDOW: Duration = Duration::from_secs(600);

#[derive(Default)]
struct Strikes {
    at: std::collections::VecDeque<Instant>,
    quarantined: Option<String>,
}

thread_local! {
    static STRUCK: RefCell<std::collections::HashMap<PathBuf, Strikes>> = RefCell::default();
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

fn quarantine(dir: &Path, why: Option<String>) {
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

#[allow(clippy::too_many_arguments)]
pub fn mount(
    name: &str,
    dir: &Path,
    page: Option<&Value>,
    first: FirstCheck,
    shown: Shown,
    fallback: Fallback,
    cx: &mut App,
) -> Result<Entity<Hosted>, String> {
    Ok(mount_with(
        host_path()?,
        name,
        dir,
        page,
        first,
        shown,
        fallback,
        cx,
    ))
}

enum Ended {
    Closed,
    Crashed(String),
}

#[allow(clippy::too_many_arguments)]
fn mount_with(
    path: PathBuf,
    name: &str,
    dir: &Path,
    page: Option<&Value>,
    first: FirstCheck,
    shown: Shown,
    fallback: Fallback,
    cx: &mut App,
) -> Entity<Hosted> {
    let view = cx.new(|cx| Hosted::new(first, cx));
    if let Some(why) = quarantined(dir) {
        view.update(cx, |view, _| view.quarantined = Some(why));
        shown(Ok(view.clone()), cx);
        return view;
    }
    let (name, dir, page) = (name.to_owned(), dir.to_owned(), page.cloned());
    let weak = view.downgrade();
    let mut kept = Some(view.clone());
    let mut shown = Some(shown);
    cx.spawn(async move |cx| loop {
        let ended = 'host: {
            let record = crate::record_for_host();
            let (at, page, path) = (dir.clone(), page.clone(), path.clone());
            let started = cx
                .background_spawn(async move {
                    let copy = page.as_ref().map(|_| page_copy(&at)).transpose()?;
                    let at = copy.as_ref().map_or(at.as_path(), |copy| copy.0.as_path());
                    let mut host = Host::start(&path, at, true, page.as_ref())?;
                    host.send(json!({ "cmd": "invalidate", "record": record }))?;
                    Ok::<_, String>((host, copy))
                })
                .await;
            let (host, copy) = match started {
                Ok(started) => started,
                Err(why) => match shown.take() {
                    Some(shown) => {
                        cx.update(|cx| shown(Err(why), cx));
                        break 'host Ended::Closed;
                    }
                    None => break 'host Ended::Crashed(why),
                },
            };
            let _copy = copy;
            let mut host = host;
            let stdin = host.stdin.clone();
            let to_host: ToHost = Rc::new(move |command| {
                let _ = write(&stdin, &command);
            });
            if weak
                .update(cx, |view, _| view.connect(to_host.clone()))
                .is_err()
            {
                break 'host Ended::Closed;
            }
            loop {
                let (back, next) = cx
                    .background_spawn(async move {
                        let next = host.next_reply();
                        (host, next)
                    })
                    .await;
                host = back;
                let stuck = weak
                    .update(cx, |view, _| {
                        view.waiting().is_some_and(|since| since.elapsed() > STUCK)
                    })
                    .unwrap_or(false);
                let next = match next {
                    Ok(None) if stuck => {
                        let _ = host.child.kill();
                        Err("host_stuck".to_owned())
                    }
                    next => next,
                };
                let crashed = next.as_ref().err().cloned();
                let reply = match next {
                    Ok(Some(reply)) => reply,
                    Ok(None) if weak.upgrade().is_some() => continue,
                    Ok(None) => break 'host Ended::Closed,
                    Err(error) => json!({ "error": error }),
                };
                if reply.get("pressed").is_some() {
                    let _ = weak.update(cx, |view, _| view.press_done());
                    continue;
                }
                if !reply["move"].is_null() {
                    let granted = weak
                        .update(cx, |view, _| view.grants(&reply["move"]["serial"]))
                        .unwrap_or(false);
                    let _ = host.send(json!({ "granted": granted }));
                    continue;
                }
                let op = reply.get("op").cloned();
                let update = update_of(&reply);
                if op.is_none() && update.is_none() {
                    continue;
                }
                let Ok(taken) = weak.update(cx, |view, cx| {
                    let taken = match (op, update) {
                        (Some(op), _) => view.apply(&op),
                        (None, Some(update)) => view.take(update),
                        (None, None) => Taken::Kept,
                    };
                    cx.notify();
                    taken
                }) else {
                    break 'host Ended::Closed;
                };
                match taken {
                    Taken::Shown { first: true } => {
                        if let (Some(shown), Some(view)) = (shown.take(), kept.take()) {
                            cx.update(|cx| shown(Ok(view), cx));
                        }
                    }
                    Taken::Refused(why) => match shown.take() {
                        Some(shown) => {
                            cx.update(|cx| shown(Err(why), cx));
                            break 'host Ended::Closed;
                        }
                        None => {
                            eprintln!("deep-app: {name}: {why}");
                            cx.update(|cx| {
                                crate::notice::show(
                                    crate::copy::fill("installed.update_failed", &[&name, &why]),
                                    cx,
                                );
                            });
                        }
                    },
                    Taken::Shown { first: false } | Taken::Kept => {}
                }
                if let Some(why) = crashed {
                    break 'host match shown {
                        Some(_) => Ended::Closed,
                        None => Ended::Crashed(why),
                    };
                }
            }
        };
        let Ended::Crashed(why) = ended else {
            return;
        };
        if weak.upgrade().is_none() {
            return;
        }
        if !struck(&dir, Instant::now()) {
            continue;
        }
        let (back, said) = (fallback.clone(), why.clone());
        match cx.background_spawn(async move { back(&said) }).await {
            Ok(()) => {
                quarantine(&dir, None);
                cx.update(|cx| {
                    crate::notice::show(
                        crate::copy::fill("installed.rolled_back", &[&name, &why]),
                        cx,
                    )
                });
            }
            Err(reason) => {
                let said = crate::copy::fill(
                    "installed.quarantined",
                    &[&name, &format!("{why}; {reason}")],
                );
                quarantine(&dir, Some(said.clone()));
                let _ = weak.update(cx, |view, cx| {
                    view.quarantined = Some(said.clone());
                    cx.notify();
                });
                cx.update(|cx| crate::notice::show(said, cx));
                return;
            }
        }
    })
    .detach();
    view
}

#[cfg(test)]
mod tests {
    use std::{cell::RefCell, rc::Rc};

    use gpui_kit::{
        point, px, test::TestWindowExt as _, AppContext as _, Modifiers, Pixels, Point,
        ScrollDelta, ScrollEvent, TestAppContext, VisualTestContext, WindowHandle,
    };
    use serde_json::{json, Value};

    use super::{mount_with, unknown_element, update_of, Hosted, Taken, Update};
    use crate::panel_tree::{parse, Node};

    const BUTTON: &str =
        "v_flex .size_full\n  Button \"go\" .w[Number(100.0)] .h[Number(40.0)] :on_click(fn)\n";

    fn passes(_: &Node) -> Result<(), String> {
        Ok(())
    }

    fn held(_: &Node) -> Result<(), String> {
        Err("held".to_owned())
    }

    fn shown(
        cx: &mut TestAppContext,
        tree: &str,
    ) -> (WindowHandle<Hosted>, Rc<RefCell<Vec<Value>>>) {
        let tree = parse(tree).unwrap();
        assert_eq!(unknown_element(&tree), None);
        let sent = Rc::new(RefCell::new(Vec::new()));
        let sink = sent.clone();
        let window = cx.add_window(move |_, cx| {
            let mut view = Hosted::new(passes, cx);
            view.connect(Rc::new(move |command| sink.borrow_mut().push(command)));
            assert!(matches!(
                view.take(Update::Tree(tree)),
                Taken::Shown { first: true }
            ));
            view
        });
        cx.update_window(window.into(), |_, window, cx| window.render_frame(cx))
            .unwrap();
        (window, sent)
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
    fn a_click_on_a_panel_button_reaches_its_host_as_a_press(cx: &mut TestAppContext) {
        let (window, sent) = shown(cx, BUTTON);
        click_go(cx, window);
        assert_eq!(
            *sent.borrow(),
            vec![json!({ "cmd": "press", "id": "go", "serial": 1 })]
        );
    }

    #[gpui_kit::test]
    fn a_key_typed_while_the_panel_has_focus_reaches_its_host(cx: &mut TestAppContext) {
        let (window, sent) = shown(cx, BUTTON);
        click_go(cx, window).simulate_keystrokes("x");
        assert_eq!(
            sent.borrow().last(),
            Some(&json!({ "cmd": "key", "key": "x", "serial": 2 }))
        );
    }

    #[gpui_kit::test]
    fn a_scrolled_region_moves_its_rows_in_the_app(cx: &mut TestAppContext) {
        let rows: String = (0..10)
            .map(|_| "    div .h[Number(50.0)] .min_h[Number(50.0)]\n")
            .collect();
        let tree = format!("v_flex .size_full\n  v_flex .h[Number(100.0)] :id[Str(\"rows\")] :overflow_y_scroll[]\n{rows}");
        let (window, _) = shown(cx, &tree);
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
    fn only_the_newest_press_may_move_focus_once_while_it_runs(cx: &mut TestAppContext) {
        let (window, _) = shown(cx, BUTTON);
        window
            .update(cx, |view, _, _| {
                view.input(json!({ "cmd": "press", "id": "go" }));
                view.input(json!({ "cmd": "press", "id": "go" }));
                view.input(json!({ "cmd": "key", "key": "x" }));
                assert!(!view.grants(&json!(1)));
                assert!(!view.grants(&json!(3)));
                assert!(view.grants(&json!(2)));
                assert!(!view.grants(&json!(2)));
                assert!(!view.grants(&Value::Null));
                view.input(json!({ "cmd": "press", "id": "go" }));
                view.press_done();
                view.press_done();
                view.press_done();
                assert!(!view.grants(&json!(4)));
            })
            .unwrap();
    }

    #[test]
    fn a_press_or_key_reply_is_never_taken_for_a_tree_or_a_failure() {
        assert!(update_of(&json!({ "pressed": false, "error": "no element" })).is_none());
        assert!(update_of(&json!({ "keyed": false, "error": "invalid keystroke" })).is_none());
        assert!(update_of(&json!({ "pressed": true })).is_none());
    }

    #[gpui_kit::test]
    fn a_record_move_asks_every_live_host_to_draw_again_with_the_record(cx: &mut TestAppContext) {
        let (_window, sent) = shown(cx, BUTTON);
        cx.update(crate::refresh_panels);
        let last = sent.borrow().last().cloned().unwrap();
        assert_eq!(last["cmd"], "invalidate");
        assert!(
            ["needs_you", "sessions"]
                .iter()
                .all(|name| last["record"].get(name).is_some()),
            "{last}"
        );
    }

    #[gpui_kit::test]
    fn a_first_tree_the_rules_refuse_is_never_shown(cx: &mut TestAppContext) {
        let window = cx.add_window(|_, cx| Hosted::new(held, cx));
        window
            .update(cx, |view, _, _| {
                let taken = view.take(Update::Tree(parse("div\n").unwrap()));
                assert!(matches!(taken, Taken::Refused(why) if why == "held"));
                assert!(view.tree.is_none());
            })
            .unwrap();
    }

    #[gpui_kit::test]
    fn a_panel_using_a_component_outside_the_hosted_set_is_refused_by_name(
        cx: &mut TestAppContext,
    ) {
        for (tree, named) in [
            ("v_flex .size_full\n  Input #3\n", "Input"),
            (
                "v_flex .size_full\n  VirtualList \"rows\" \u{d7}12\n",
                "VirtualList",
            ),
            (
                "v_flex .size_full :id[Str(\"rows\")] :track_scroll(registered)\n",
                ".track_scroll",
            ),
        ] {
            let update = update_of(&json!({ "tree": tree })).unwrap();
            let window = cx.add_window(|_, cx| Hosted::new(passes, cx));
            window
                .update(cx, |view, _, _| {
                    let taken = view.take(update);
                    assert!(matches!(&taken, Taken::Refused(why) if why == &format!("unknown_element {named}")), "{tree}");
                    assert!(view.tree.is_none());
                })
                .unwrap();
        }
    }

    #[gpui_kit::test]
    fn a_panel_that_fails_before_its_first_tree_is_never_shown(cx: &mut TestAppContext) {
        let window = cx.add_window(|_, cx| Hosted::new(passes, cx));
        window
            .update(cx, |view, _, _| {
                assert!(matches!(
                    view.take(Update::Failed("thrown".to_owned())),
                    Taken::Refused(_)
                ));
                assert!(view.tree.is_none());
            })
            .unwrap();
    }

    #[gpui_kit::test]
    fn the_styles_installed_panels_use_are_drawn(cx: &mut TestAppContext) {
        let tree = "v_flex .size_full\n  div .border[Number(6.0)] .border_color[Str(\"#336699\")] .min_h[Number(70.0)]\n    div .w[Number(10.0)] .h[Number(10.0)]\n  text \"x\" .flex_1 .text_right .opacity[Number(0.5)] .font_semibold .font_bold .text_size[Number(20.0)]\n";
        let (window, _) = shown(cx, tree);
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

    fn fake_host(name: &str) -> (std::path::PathBuf, std::path::PathBuf, std::path::PathBuf) {
        use std::os::unix::fs::PermissionsExt as _;
        let root = std::env::temp_dir().join(format!("deep-hosted-{name}-{}", std::process::id()));
        let panel = root.join("board");
        std::fs::create_dir_all(&panel).unwrap();
        std::fs::write(panel.join("main.js"), "export default 1;\n").unwrap();
        let log = root.join("started");
        let host = root.join("host");
        let script = format!(
            "#!/bin/sh\nprintf '%s\\n' \"$3\" >> '{}'\n[ -f \"$3/main.js\" ] || exit 1\nprintf '%s\\n' '{{\"ready\":true}}'\nwhile read line; do printf '%s\\n' '{{\"tree\":\"div .size_full\\n\"}}'; done\n",
            log.display()
        );
        std::fs::write(&host, script).unwrap();
        std::fs::set_permissions(&host, std::fs::Permissions::from_mode(0o755)).unwrap();
        (host, panel, log)
    }

    #[gpui_kit::test]
    fn an_installed_view_whose_first_tree_passes_is_placed_though_no_one_holds_it(
        cx: &mut TestAppContext,
    ) {
        let (host, panel, _) = fake_host("placed");
        let placed = Rc::new(RefCell::new(Vec::new()));
        let sink = placed.clone();
        cx.update(|cx| {
            drop(mount_with(
                host,
                "board",
                &panel,
                None,
                passes,
                Box::new(move |shown, _| sink.borrow_mut().push(shown.is_ok())),
                std::sync::Arc::new(|_| Ok(())),
                cx,
            ));
        });
        cx.run_until_parked();
        assert_eq!(*placed.borrow(), vec![true]);
    }

    #[gpui_kit::test]
    fn an_installed_view_whose_first_tree_is_refused_is_never_placed(cx: &mut TestAppContext) {
        let (host, panel, _) = fake_host("refused");
        let placed = Rc::new(RefCell::new(Vec::new()));
        let sink = placed.clone();
        cx.update(|cx| {
            drop(mount_with(
                host,
                "board",
                &panel,
                None,
                held,
                Box::new(move |shown, _| sink.borrow_mut().push(shown.err())),
                std::sync::Arc::new(|_| Ok(())),
                cx,
            ));
        });
        cx.run_until_parked();
        assert_eq!(*placed.borrow(), vec![Some("held".to_owned())]);
    }

    fn crashing_host(name: &str) -> (std::path::PathBuf, std::path::PathBuf, std::path::PathBuf) {
        use std::os::unix::fs::PermissionsExt as _;
        let (host, panel, log) = fake_host(name);
        std::fs::write(panel.join("crashes"), "").unwrap();
        let script = format!(
            "#!/bin/sh\nprintf '%s\\n' \"$3\" >> '{}'\nprintf '%s\\n' '{{\"ready\":true}}'\nread line\nprintf '%s\\n' '{{\"tree\":\"div .size_full\\n\"}}'\n[ -f \"$3/crashes\" ] && exit 3\nwhile read line; do :; done\n",
            log.display()
        );
        std::fs::write(&host, script).unwrap();
        std::fs::set_permissions(&host, std::fs::Permissions::from_mode(0o755)).unwrap();
        (host, panel, log)
    }

    fn mounted_with(
        cx: &mut TestAppContext,
        host: std::path::PathBuf,
        panel: &std::path::Path,
        fallback: super::Fallback,
    ) -> gpui_kit::Entity<Hosted> {
        cx.update(|cx| {
            mount_with(
                host,
                "board",
                panel,
                None,
                passes,
                Box::new(|_, _| {}),
                fallback,
                cx,
            )
        })
    }

    fn until(cx: &mut TestAppContext, done: impl Fn(&mut TestAppContext) -> bool) -> bool {
        for _ in 0..1000 {
            if done(cx) {
                return true;
            }
            if !cx.executor().tick() {
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
        }
        done(cx)
    }

    fn starts(panel: &std::path::Path) -> usize {
        std::fs::read_to_string(panel.with_file_name("started"))
            .map(|log| log.lines().count())
            .unwrap_or(0)
    }

    #[gpui_kit::test]
    fn a_panel_whose_host_crashes_three_times_is_quarantined_with_why(cx: &mut TestAppContext) {
        let (host, panel, _) = crashing_host("quarantined");
        let view = mounted_with(
            cx,
            host.clone(),
            &panel,
            std::sync::Arc::new(|_| Err("no earlier version".to_owned())),
        );
        until(cx, |cx| {
            view.read_with(cx, |view, _| view.quarantined.is_some())
        });
        cx.run_until_parked();
        assert_eq!(
            starts(&panel),
            3,
            "the host started again after its third crash"
        );
        let why = view.read_with(cx, |view, _| view.quarantined.clone());
        assert!(
            why.as_deref()
                .is_some_and(|why| why.contains("host_gone") && why.contains("no earlier version")),
            "{why:?}"
        );
        let again = mounted_with(cx, host, &panel, std::sync::Arc::new(|_| Ok(())));
        cx.run_until_parked();
        assert_eq!(
            starts(&panel),
            3,
            "a quarantined panel's page started a host"
        );
        assert!(again.read_with(cx, |view, _| view.quarantined.is_some()));
    }

    #[gpui_kit::test]
    fn a_panel_whose_host_crashes_three_times_runs_its_earlier_version_when_there_is_one(
        cx: &mut TestAppContext,
    ) {
        let (host, panel, _) = crashing_host("rolled-back");
        let earlier = panel.clone();
        let view = mounted_with(
            cx,
            host,
            &panel,
            std::sync::Arc::new(move |_| {
                std::fs::remove_file(earlier.join("crashes")).map_err(|e| e.to_string())
            }),
        );
        let ran = until(cx, |cx| {
            starts(&panel) == 4 && view.read_with(cx, |view, _| view.tree.is_some() && !view.stale)
        });
        assert!(ran, "starts: {}", starts(&panel));
        view.read_with(cx, |view, _| assert_eq!(view.quarantined, None));
        drop(view);
        cx.run_until_parked();
        assert_eq!(starts(&panel), 4);
    }

    #[gpui_kit::test]
    fn each_page_host_runs_from_a_copy_of_its_own_that_goes_with_it(cx: &mut TestAppContext) {
        let (host, panel, log) = fake_host("pages");
        let page = json!({ "name": "board", "params": { "id": "a" } });
        cx.update(|cx| {
            for _ in 0..2 {
                drop(mount_with(
                    host.clone(),
                    "board",
                    &panel,
                    Some(&page),
                    passes,
                    Box::new(|_, _| {}),
                    std::sync::Arc::new(|_| Ok(())),
                    cx,
                ));
            }
        });
        cx.run_until_parked();
        let started = std::fs::read_to_string(log).unwrap();
        let folders: Vec<&str> = started.lines().collect();
        assert_eq!(folders.len(), 2, "{started}");
        assert_ne!(folders[0], folders[1]);
        assert!(
            folders
                .iter()
                .all(|folder| std::path::Path::new(folder) != panel),
            "{started}"
        );
        assert!(
            folders
                .iter()
                .all(|folder| !std::path::Path::new(folder).exists()),
            "{started}"
        );
    }
}
