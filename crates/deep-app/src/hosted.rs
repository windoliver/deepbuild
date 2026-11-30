use std::{
    cell::RefCell,
    io::{BufRead as _, BufReader, Read as _, Write as _},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    rc::Rc,
    sync::mpsc,
    time::Duration,
};

use gpui_kit::*;
use serde_json::{json, Value};

use crate::panel_tree::{color, number, parse, Node};

pub(crate) type Rect = [f64; 4];

pub(crate) const MAX_LINE: u64 = 32 << 20;
pub(crate) const STUCK: Duration = Duration::from_secs(60);

pub(crate) struct Host {
    pub(crate) child: Child,
    pub(crate) stdin: ChildStdin,
    pub(crate) lines: mpsc::Receiver<String>,
    #[cfg(feature = "panel-check")]
    pub(crate) pid: u32,
    #[cfg(feature = "panel-check")]
    pub(crate) moves: Vec<Value>,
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
        if let Some(home) = std::env::var_os("HOME") {
            command.env("HOME", home);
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
            stdin,
            lines,
            #[cfg(feature = "panel-check")]
            moves: Vec::new(),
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
        writeln!(self.stdin, "{command}")
            .and_then(|()| self.stdin.flush())
            .map_err(|_| "host_gone".to_owned())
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

    fn wait(&mut self) -> Result<Option<Value>, String> {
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
            } else if reply["released"].is_null() && reply["frame"].is_null() {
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

impl Drop for Host {
    fn drop(&mut self) {
        let _ = self.child.kill();
        // blocking call: reaps the panel host it just killed, which exits at once on SIGKILL.
        let _ = self.child.wait();
    }
}

pub(crate) fn element(node: &Node, bounds: &Rc<RefCell<Vec<Option<Rect>>>>, at: &mut usize) -> AnyElement {
    let index = *at;
    *at += 1;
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
    let text = (node.kind == "text").then(|| node.label.clone().unwrap_or_default());
    if let Some(text) = &text {
        el = el.child(text.clone());
    }
    for child in &node.children {
        el = el.child(element(child, bounds, at));
    }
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
    .into_any_element()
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
        "id" => crate::panel_tree::text_arg(&op.args).is_some(),
        "on_action" => false,
        name => name.starts_with("on_") && op.args == "fn" || op.args == "registered",
    }
}

pub(crate) fn unknown_element(node: &Node) -> Option<String> {
    // copy-exception: node kinds a host may send, matched, never drawn
    const KINDS: [&str; 5] = ["div", "v_flex", "h_flex", "text", "Button"];
    const BARE: [&str; 10] = [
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
    ];
    const SIZES: [&str; 9] = ["left", "top", "w", "h", "p", "px", "py", "gap", "rounded"];
    const COLORS: [&str; 2] = ["bg", "text_color"];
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
        .border_4()
        .border_color(crate::chrome::chrome(false).accent)
}

pub struct Hosted {
    tree: Option<Node>,
    stale: bool,
    bounds: Rc<RefCell<Vec<Option<Rect>>>>,
}

impl Render for Hosted {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let mut panel = div().relative().size_full().overflow_hidden();
        if let Some(tree) = &self.tree {
            let mut slots = self.bounds.borrow_mut();
            slots.clear();
            slots.resize(tree.count(), None);
            drop(slots);
            panel = panel.child(element(tree, &self.bounds, &mut 0));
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

fn update_of(reply: &Value) -> Option<Update> {
    let sent = if reply["frame"].is_null() {
        reply
    } else {
        &reply["frame"]
    };
    if let Some(text) = sent["tree"].as_str() {
        return Some(match parse(text) {
            Ok(tree) => match unknown_element(&tree) {
                None => Update::Tree(tree),
                // copy-exception: a refusal's code and the node it names, the reason the table's sentence quotes
                Some(kind) => Update::Failed(format!("unknown_element {kind}")),
            },
            Err(error) => Update::Failed(error),
        });
    }
    sent.get("error").map(|error| {
        Update::Failed(error.as_str().map_or_else(|| error.to_string(), str::to_owned))
    })
}

fn host_path() -> Result<PathBuf, String> {
    let beside = std::env::current_exe()
        .map_err(|error| error.to_string())?
        .with_file_name("deep-panel-host");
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
            .join("debug/deep-panel-host");
        if built.exists() {
            return Ok(built);
        }
    }
    Err(format!("no panel host at {}", beside.display()))
}

pub fn mount(
    name: &str,
    dir: &Path,
    page: Option<&Value>,
    first: fn(&Node) -> Result<(), String>,
    cx: &mut App,
) -> Result<Entity<Hosted>, String> {
    let path = host_path()?;
    let view = cx.new(|_| Hosted {
        tree: None,
        stale: false,
        bounds: Rc::default(),
    });
    let (name, dir, page) = (name.to_owned(), dir.to_owned(), page.cloned());
    let shown = view.downgrade();
    cx.spawn(async move |cx| {
        let started = cx
            .background_spawn(async move {
                let mut host = Host::start(&path, &dir, true, page.as_ref())?;
                host.send(json!({ "cmd": "invalidate" }))?;
                Ok::<_, String>(host)
            })
            .await;
        let mut host = match started {
            Ok(host) => host,
            Err(why) => {
                cx.update(|cx| crate::installed::failed(&name, &why, cx));
                return;
            }
        };
        let mut judged = false;
        loop {
            let (back, next) = cx
                .background_spawn(async move {
                    let next = host.wait();
                    (host, next)
                })
                .await;
            host = back;
            let ended = next.is_err();
            let reply = match next {
                Ok(Some(reply)) => reply,
                Ok(None) if shown.upgrade().is_some() => continue,
                Ok(None) => break,
                Err(error) => json!({ "error": error }),
            };
            if !reply["move"].is_null() {
                let _ = host.send(json!({ "granted": false }));
                continue;
            }
            let Some(update) = update_of(&reply) else {
                continue;
            };
            if let (false, Update::Tree(tree)) = (judged, &update) {
                judged = true;
                if let Err(why) = first(tree) {
                    cx.update(|cx| crate::installed::failed(&name, &why, cx));
                    return;
                }
            }
            let gone = shown
                .update(cx, |view, cx| {
                    match update {
                        Update::Tree(tree) => {
                            view.tree = Some(tree);
                            view.stale = false;
                        }
                        Update::Failed(error) if !view.stale => {
                            view.stale = true;
                            eprintln!("deep-app: {name}: {error}");
                            crate::notice::show(
                                crate::copy::fill("installed.update_failed", &[&name, &error]),
                                cx,
                            );
                        }
                        Update::Failed(_) => {}
                    }
                    cx.notify();
                })
                .is_err();
            if gone || ended {
                break;
            }
        }
    })
    .detach();
    Ok(view)
}

#[cfg(test)]
mod tests {
    use super::unknown_element;
    use crate::panel_tree::parse;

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
}
