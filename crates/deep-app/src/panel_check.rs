//! Issue #358, behind the `panel-check` feature so the shipping app carries no test support: the app's side of an
//! agent-built panel. `panel-check` runs the panel in a panel host, lays out each tree it sends in a headless window,
//! with the question card up if asked, and fails a panel any of whose nodes leaves its area or touches the card.
//! `panel-bench` times an invalidation to a tree the app holds, across the process boundary.

use std::{
    cell::RefCell,
    io::{BufRead as _, Write as _},
    path::PathBuf,
    rc::Rc,
    sync::{mpsc, Arc},
    time::{Duration, Instant},
};

use gpui_kit::{assets::Assets, test::TestWindowExt as _, *};
use serde_json::{json, Value};

use crate::hosted::{click_handler, element, laid_out, stale_mark, unknown_element, Rect};
use crate::panel_host::{Host, STUCK};
use crate::panel_guest::{fault_text, Ask, Guest, Told};
use crate::panel_panes::{Panes, Relabeled};
use crate::panel_tree::{parse, refused_op, Node};

fn flag(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|arg| arg == name)
        .and_then(|at| args.get(at + 1))
        .cloned()
}

fn rect(text: &str) -> Result<Rect, String> {
    let wrong = || format!("{text} isn't x,y,w,h");
    let parts: Vec<f64> = text
        .split(',')
        .map(|part| part.parse().map_err(|_| wrong()))
        .collect::<Result<_, _>>()?;
    <Rect>::try_from(parts)
        .ok()
        .filter(|[x, y, w, h]| x.is_finite() && y.is_finite() && w.is_finite() && h.is_finite())
        .filter(|[_, _, w, h]| *w >= 0. && *h >= 0.)
        .ok_or_else(wrong)
}

/// The app's window for one panel: its area, clipped, so nothing a panel draws reaches past it or onto the card.
struct Window358 {
    area: Rect,
    tree: Option<Node>,
    bounds: Rc<RefCell<Vec<Option<Rect>>>>,
    /// The tree shown is the last good one: the update after it failed.
    stale: bool,
    panes: Option<Panes>,
}

impl Render for Window358 {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let [x, y, w, h] = self.area.map(|value| px(value as f32));
        let mut panel = div().absolute().left(x).top(y).w(w).h(h).overflow_hidden();
        if let (Some(panes), Some(tree)) = (&self.panes, &self.tree) {
            panel = panel.child(panes.element(tree));
        } else if let Some(tree) = &self.tree {
            let mut slots = self.bounds.borrow_mut();
            slots.clear();
            slots.resize(tree.count(), None);
            drop(slots);
            panel = panel.child(element(tree, &self.bounds, &mut 0, None));
        }
        if self.stale {
            panel = panel.child(stale_mark());
        }
        div()
            .size_full()
            .bg(crate::chrome::chrome(false).ground)
            .child(panel)
    }
}

impl Window358 {
    fn apply(
        &mut self,
        op: &Value,
        planted: Option<&str>,
        cx: &mut Context<Self>,
    ) -> Option<String> {
        let (Some("text"), Some(key), Some(text)) = (
            op["prop"].as_str(),
            op["key"].as_str(),
            op["value"].as_str(),
        ) else {
            return Some(refused_op(op));
        };
        let node = self
            .tree
            .as_mut()
            .and_then(|tree| tree.at_mut(key))
            .filter(|node| node.kind == "text");
        let Some(node) = node else {
            return Some(refused_op(op));
        };
        if planted == Some("drops_op") {
            return None;
        }
        node.label = Some(text.to_owned());
        let relabeled = match (&self.panes, &self.tree) {
            (Some(panes), Some(tree)) => panes.relabel(tree, key, text, cx),
            _ => Relabeled::Resized,
        };
        match relabeled {
            Relabeled::InPane if planted != Some("rebuilds_native_tree") => {}
            Relabeled::Uncut => cx.notify(),
            _ => {
                self.panes = None;
                cx.notify();
            }
        }
        None
    }
}

fn cpu_ns() -> u64 {
    let mut t = libc::timespec {
        tv_sec: 0,
        tv_nsec: 0,
    };
    unsafe { libc::clock_gettime(libc::CLOCK_THREAD_CPUTIME_ID, &mut t) };
    t.tv_sec as u64 * 1_000_000_000 + t.tv_nsec as u64
}

const EPSILON: f64 = 0.5;

fn inside([x, y, w, h]: Rect, [ax, ay, aw, ah]: Rect) -> bool {
    x >= ax - EPSILON
        && y >= ay - EPSILON
        && x + w <= ax + aw + EPSILON
        && y + h <= ay + ah + EPSILON
}

fn intersects([x, y, w, h]: Rect, [ax, ay, aw, ah]: Rect) -> bool {
    x < ax + aw - EPSILON && ax < x + w - EPSILON && y < ay + ah - EPSILON && ay < y + h - EPSILON
}

/// What `panel@1`'s rules on reading and reach find in a tree (#3233), each naming its node and, in its words, the
/// colors and the ratio of text under the ink floor.
fn unreadable(update: usize, tree: &Node) -> Vec<Value> {
    crate::panel_rules::findings(tree)
        .into_iter()
        .map(|found| json!({ "kind": found.code, "update": update, "node": found.node, "why": found.text }))
        .collect()
}

/// Each drawn node beyond the panel, or on the card.
fn violations(
    update: usize,
    bounds: &[Option<Rect>],
    area: Rect,
    card: Option<Rect>,
) -> Result<Vec<Value>, String> {
    let mut found = Vec::new();
    for rect in bounds {
        let rect = rect
            .as_ref()
            .ok_or("a node was never measured, so this can't tell")?;
        if rect[2] <= 0. || rect[3] <= 0. {
            continue;
        }
        if !inside(*rect, area) {
            found.push(json!({ "kind": "outside_panel", "update": update, "bounds": rect }));
        }
        if card.is_some_and(|card| intersects(*rect, card)) {
            found.push(json!({ "kind": "over_card", "update": update, "bounds": rect }));
        }
    }
    Ok(found)
}

pub(crate) struct Check {
    cx: HeadlessAppContext,
    window: AnyWindowHandle,
    root: Entity<Window358>,
    bounds: Rc<RefCell<Vec<Option<Rect>>>>,
    area: Rect,
    card: Option<Rect>,
    question: Option<String>,
}

impl Check {
    pub(crate) fn open(args: &[String]) -> Result<Self, String> {
        let area = rect(&flag(args, "--panel-area").ok_or("--panel-area x,y,w,h")?)?;
        let card = flag(args, "--card").map(|text| rect(&text)).transpose()?;
        let question = flag(args, "--question");
        if question.is_some() != card.is_some() {
            return Err(
                "--card and --question go together: a card that isn't drawn can't be checked"
                    .into(),
            );
        }
        let (w, h) = flag(args, "--window")
            .and_then(|size| {
                let (w, h) = size.split_once('x')?;
                Some((w.parse::<f32>().ok()?, h.parse::<f32>().ok()?))
            })
            .filter(|(w, h)| w.is_finite() && h.is_finite() && *w > 0. && *h > 0.)
            .ok_or("--window WxH")?;
        if !inside(area, [0., 0., f64::from(w), f64::from(h)]) {
            return Err("--panel-area isn't inside --window".into());
        }
        let mut cx = HeadlessAppContext::with_platform(
            gpui_kit::platform::current_platform(true).text_system(),
            Arc::new(Assets),
            gpui_kit::platform::current_headless_renderer,
        );
        cx.update(|cx| {
            gpui_kit::init(cx);
            crate::init(cx);
        });
        let bounds: Rc<RefCell<Vec<Option<Rect>>>> = Rc::default();
        let shared = bounds.clone();
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds {
                origin: Point::default(),
                size: size(px(w), px(h)),
            })),
            focus: false,
            show: false,
            ..Default::default()
        };
        // GPUI's own window: gpui-kit's wraps the root in its title bar, which would move the panel off its area.
        let opened = cx
            .update(|cx| {
                cx.open_window(options, |_, cx| {
                    cx.new(|_| Window358 {
                        area,
                        tree: None,
                        bounds: shared,
                        stale: false,
                        panes: None,
                    })
                })
            })
            .map_err(|error| error.to_string())?;
        let root = cx
            .update(|cx| opened.entity(cx))
            .map_err(|error| error.to_string())?;
        let window: AnyWindowHandle = opened.into();
        if let (Some(card), Some(question)) = (card, &question) {
            let [x, y, w, h] = card.map(|value| px(value as f32));
            let at = Bounds {
                origin: point(x, y),
                size: size(w, h),
            };
            cx.update_window(window, |_, window, cx| {
                crate::card::present(at, question, &["Yes", "No"], window, cx)
            })
            .map_err(|error| error.to_string())?;
        }
        Ok(Check {
            cx,
            window,
            root,
            bounds,
            area,
            card,
            question,
        })
    }

    /// Lays out a tree in the window, and answers each node's box.
    pub(crate) fn lay_out(&mut self, tree: Node) -> Result<Vec<Option<Rect>>, String> {
        let root = self.root.clone();
        self.cx.update(|cx| {
            root.update(cx, |root, _| {
                root.tree = Some(tree);
                root.stale = false;
            })
        });
        self.drawn_whole()
    }

    fn drawn_whole(&mut self) -> Result<Vec<Option<Rect>>, String> {
        let root = self.root.clone();
        self.cx.update(|cx| {
            root.update(cx, |root, cx| {
                root.panes = None;
                cx.notify();
            })
        });
        self.cx
            .update_window(self.window, |_, window, cx| window.render_frame(cx))
            .map_err(|error| error.to_string())?;
        let bounds = self.bounds.borrow().clone();
        let root = self.root.clone();
        self.cx.update(|cx| {
            root.update(cx, |root, cx| {
                root.panes = root
                    .tree
                    .as_ref()
                    .and_then(|tree| Panes::of(tree, &bounds, cx));
                cx.notify();
            })
        });
        self.cx
            .update_window(self.window, |_, window, cx| {
                window.render_frame(cx);
                window.draw(cx).clear(cx);
            })
            .map_err(|error| error.to_string())?;
        Ok(bounds)
    }

    fn apply(&mut self, op: &Value, planted: Option<&str>) -> Option<String> {
        let root = self.root.clone();
        self.cx
            .update(|cx| root.update(cx, |root, cx| root.apply(op, planted, cx)))
    }

    fn applied_frame(&mut self, op: &Value, planted: Option<&str>) -> Result<Value, String> {
        let root = self.root.clone();
        self.cx
            .update_window(self.window, |_, window, cx| {
                if let Some(refused) = root.update(cx, |root, cx| root.apply(op, planted, cx)) {
                    return Err(refused);
                }
                drop(gpui_kit::frame_counts::take_frame_counts());
                let (cpu, started) = (cpu_ns(), Instant::now());
                window.draw(cx).clear(cx);
                let frame_ns = started.elapsed().as_nanos() as u64;
                let cpu_ns = cpu_ns() - cpu;
                let drawn = gpui_kit::frame_counts::take_frame_counts();
                Ok(json!({
                    "viewsRendered": drawn.iter().map(|frame| frame.rendered.len()).sum::<usize>(),
                    "elementsBuilt": drawn.iter().map(|frame| frame.elements).sum::<u64>(),
                    "cpuNs": cpu_ns,
                    "frameNs": frame_ns,
                }))
            })
            .map_err(|error| error.to_string())?
    }

    /// An update that failed: the last good tree stays up, marked stale. The planted hosts are the wrong programs, in
    /// the `panel-check` build only: one blanks the panel, one keeps the tree but drops the mark.
    fn failed(&mut self, planted: Option<&str>) -> Result<(), String> {
        let root = self.root.clone();
        self.cx.update(|cx| {
            root.update(cx, |root, cx| {
                match planted {
                    Some("blanks_on_error") => root.tree = None,
                    Some("drops_stale_mark") => {}
                    _ => root.stale = true,
                }
                cx.notify();
            })
        });
        self.cx
            .update_window(self.window, |_, window, cx| window.render_frame(cx))
            .map_err(|error| error.to_string())
    }

    /// What the window shows for the panel now, drawn afresh: its tree with the bounds it was laid out in, or null for
    /// none, and whether it is marked stale. With `png`, the render too.
    fn shown(&mut self, png: Option<&str>) -> Result<(Value, bool), String> {
        self.drawn_whole()?;
        if let Some(png) = png {
            self.png(png)?;
        }
        let root = self.root.clone();
        let (tree, stale) = self.cx.update(|cx| {
            let root = root.read(cx);
            (root.tree.clone(), root.stale)
        });
        let bounds = self.bounds.borrow().clone();
        Ok((
            tree.map_or(Value::Null, |tree| tree.to_json(&bounds)),
            stale,
        ))
    }

    fn png(&mut self, path: &str) -> Result<(), String> {
        let image = self
            .cx
            .capture_screenshot(self.window)
            .map_err(|error| error.to_string())?;
        image.save(path).map_err(|error| error.to_string())
    }
}

fn panel_args(args: &[String]) -> Result<(Option<PathBuf>, PathBuf), String> {
    if flag(args, "--origin").as_deref() != Some("agent_built") {
        return Err(
            "--origin agent_built: a panel of any other origin isn't run through this".into(),
        );
    }
    Ok((
        flag(args, "--host").map(PathBuf::from),
        flag(args, "--panel").ok_or("--panel DIR")?.into(),
    ))
}

/// `deep-app panel-check`: exits 0 on pass, 1 on fail, and 2 when it couldn't tell.
pub fn check(args: &[String]) -> i32 {
    match run_check(args) {
        Ok(code) => code,
        Err(error) => {
            eprintln!("deep-app panel-check: {error}");
            2
        }
    }
}

fn run_check(args: &[String]) -> Result<i32, String> {
    let (host_path, panel) = panel_args(args)?;
    let out = flag(args, "--out").ok_or("--out FILE")?;
    // An earlier run's verdict must not stand beside this run's exit.
    let _ = std::fs::remove_file(&out);
    let png = flag(args, "--png");
    if let Some(png) = &png {
        let _ = std::fs::remove_file(png);
    }
    let updates: usize = flag(args, "--updates")
        .and_then(|n| n.parse().ok())
        .filter(|n| *n > 0)
        .ok_or("--updates N, at least one: no tree checked is no pass")?;
    let serving = args.iter().any(|arg| arg == "--serve");
    let mut check = Check::open(args)?;
    let app_pid = std::process::id();
    let card = check
        .question
        .clone()
        .map(|question| json!({ "question": question }));
    let runtime = if host_path.is_some() {
        "panel_host"
    } else {
        "in_process"
    };
    let write = |result: &str, host: Option<u32>, trees: &[Value], found: &[Value]| {
        let report = json!({
            "result": result, "origin": "agent_built", "runtime": runtime, "appPid": app_pid, "hostPid": host,
            "trees": trees, "violations": found, "card": card,
        });
        std::fs::write(&out, report.to_string()).map_err(|error| error.to_string())
    };

    // Refused before anything could fetch it: the host never starts.
    if let Some(dependency) = crate::fetched_dependency(&panel) {
        let found = [json!({ "kind": "git_dependency", "update": 0, "dependency": dependency })];
        if let Some(png) = &png {
            check.png(png)?;
        }
        write("fail", None, &[], &found)?;
        return Ok(1);
    }

    let mut held = Held {
        trees: Vec::new(),
        found: Vec::new(),
    };
    let host_pid = std::cell::Cell::new(None);
    // A check that stops early still says what it found: a panel can't turn a known failure into "couldn't tell".
    let stopped = |error: String, held: &Held| {
        let result = if held.found.is_empty() {
            UNTOLD
        } else {
            "fail"
        };
        write(result, host_pid.get(), &held.trees, &held.found)?;
        if held.found.is_empty() {
            return Err(error);
        }
        eprintln!("deep-app panel-check: {error}");
        Ok(1)
    };
    let Some(host_path) = host_path else {
        let (events, inbox) = mpsc::channel();
        let checked = (|| {
            let source = std::fs::read_to_string(panel.join("main.js"))
                .map_err(|error| format!("{}/main.js: {error}", panel.display()))?;
            let to_check = events.clone();
            let guest = Guest::start(source, move |told| {
                to_check.send(Event::Guest(told)).is_ok()
            })?;
            let mut last = None;
            for update in 0..updates {
                guest.ask(Ask::Render)?;
                let tree = match inbox.recv() {
                    Ok(Event::Guest(Told::Tree(tree))) => {
                        tree.map_err(|fault| fault.to_string())?
                    }
                    _ => return Err("the panel's guest sent no tree".to_owned()),
                };
                let (shown, found) = checked_tree(&mut check, update, &laid_out(&tree))?;
                held.found.extend(found);
                held.trees.push(shown);
                last = Some(tree);
            }
            if let Some(png) = &png {
                check.png(png)?;
            }
            Ok::<_, String>((guest, last))
        })();
        let guest = match checked {
            Ok(guest) => guest,
            Err(error) => return stopped(error, &held),
        };
        let failed = !held.found.is_empty();
        write(
            if failed { "fail" } else { "pass" },
            None,
            &held.trees,
            &held.found,
        )?;
        if !serving {
            return Ok(i32::from(failed));
        }
        let author = Author::of(args, &panel)?;
        let served = serve_in_process(
            check,
            guest,
            (events, inbox),
            app_pid,
            &author,
            &mut held,
            |result, held| write(result, None, &held.trees, &held.found),
        );
        return served.or_else(|error| stopped(error, &held));
    };
    let checked = (|| {
        let mut host = Host::start(&host_path, &panel, serving, None)?;
        host_pid.set(Some(host.pid));
        for update in 0..updates {
            let (tree, _) = host.update()?;
            let (shown, found) = checked_tree(&mut check, update, &tree)?;
            held.found.extend(found);
            held.trees.push(shown);
        }
        if let Some(png) = &png {
            check.png(png)?;
        }
        Ok::<_, String>(host)
    })();
    let host = match checked {
        Ok(host) => host,
        Err(error) => return stopped(error, &held),
    };
    let failed = !held.found.is_empty();
    write(
        if failed { "fail" } else { "pass" },
        host_pid.get(),
        &held.trees,
        &held.found,
    )?;
    if serving {
        let author = Author::of(args, &panel)?;
        let served = serve(check, host, app_pid, &author, &mut held, |result, held| {
            write(result, host_pid.get(), &held.trees, &held.found)
        });
        return served.or_else(|error| stopped(error, &held));
    }
    Ok(i32::from(failed))
}

enum Event {
    Command(Value),
    Closed,
    HostLine(String),
    HostGone,
    Guest(Told),
}

fn read_commands(events: mpsc::Sender<Event>) {
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines().map_while(Result::ok) {
            if let Ok(value) = serde_json::from_str(&line) {
                let _ = events.send(Event::Command(value));
            }
        }
        let _ = events.send(Event::Closed);
    });
}

fn say(value: Value) {
    let mut stdout = std::io::stdout().lock();
    let _ = writeln!(stdout, "{value}").and_then(|()| stdout.flush());
}

fn checked_tree(
    check: &mut Check,
    update: usize,
    tree: &Node,
) -> Result<(Value, Vec<Value>), String> {
    if let Some(kind) = unknown_element(tree) {
        let found = json!({ "kind": "unknown_element", "update": update, "element": kind });
        return Ok((tree.to_json(&[]), vec![found]));
    }
    let bounds = check.lay_out(tree.clone())?;
    let mut found = violations(update, &bounds, check.area, check.card)?;
    found.extend(unreadable(update, tree));
    Ok((tree.to_json(&bounds), found))
}

/// A report's result when a served tree couldn't be checked.
const UNTOLD: &str = "inconclusive";

/// What the report holds, which a served tree can still turn to a failure.
struct Held {
    trees: Vec<Value>,
    found: Vec<Value>,
}

/// Where a served panel's errors go, and which wrong host, if any, this check plays.
struct Author {
    /// The panel's id, from its manifest.
    panel: String,
    /// The panel's author's page: one JSON line per error sent there.
    page: Option<PathBuf>,
    planted: Option<String>,
}

impl Author {
    fn of(args: &[String], dir: &std::path::Path) -> Result<Self, String> {
        let planted = flag(args, "--planted");
        if let Some(name) = planted.as_deref() {
            if !["blanks_on_error", "drops_stale_mark", "drops_op"].contains(&name) {
                return Err(format!("no planted host {name}"));
            }
        }
        let panel = std::fs::read_to_string(dir.join("gpui-shell.json"))
            .ok()
            .and_then(|text| serde_json::from_str::<Value>(&text).ok())
            .and_then(|manifest| manifest["id"].as_str().map(str::to_owned))
            .unwrap_or_else(|| dir.display().to_string());
        Ok(Author {
            panel,
            page: flag(args, "--author-page").map(PathBuf::from),
            planted,
        })
    }

    /// Sends one failed update's error to the panel's author: once per failed update.
    fn tell(&self, error: &Value) -> Result<(), String> {
        let error = error
            .as_str()
            .map_or_else(|| error.to_string(), str::to_owned);
        self.page(json!({ "panel": self.panel, "error": error }))
    }

    fn tell_unbound(&self, unbound: &Value) -> Result<(), String> {
        let line =
            json!({ "panel": self.panel, "node": unbound["node"], "error": unbound["error"] });
        self.page(line)
    }

    fn page(&self, line: Value) -> Result<(), String> {
        let Some(page) = &self.page else {
            return Ok(());
        };
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(page)
            .map_err(|error| error.to_string())?;
        writeln!(file, "{line}").map_err(|error| error.to_string())
    }
}

/// The check held open, on JSON lines. The app owns the gesture serials: it mints one per press, and grants a focus
/// move only on the newest serial, once, and only until that press has been answered. A tree served later is checked
/// like the first ones: a failure, or a tree that couldn't be checked, goes in the report and the exit code, which
/// comes once stdin has closed and everything sent before that is answered.
fn serve(
    mut check: Check,
    mut host: Host,
    app_pid: u32,
    author: &Author,
    held: &mut Held,
    report: impl Fn(&str, &Held) -> Result<(), String>,
) -> Result<i32, String> {
    let (events, inbox) = mpsc::channel();
    read_commands(events.clone());
    let host_lines = std::mem::replace(&mut host.lines, mpsc::channel().1);
    std::thread::spawn(move || {
        while let Ok(line) = host_lines.recv() {
            let _ = events.send(Event::HostLine(line));
        }
        let _ = events.send(Event::HostGone);
    });
    let mut ready = json!({ "ready": true, "appPid": app_pid, "hostPid": host.pid });
    if let Some(planted) = &author.planted {
        ready["planted"] = json!(planted);
    }
    say(ready);
    for unbound in std::mem::take(&mut host.unbound) {
        author.tell_unbound(&unbound)?;
    }

    let mut gone = false;
    let mut untold = false;
    let mut closed = false;
    let mut newest: u64 = 0;
    let mut spent = true;
    let mut owner = false;
    let mut moves = std::mem::take(&mut host.moves);
    // The command waiting on the host; others wait behind it.
    let mut waiting: Option<Value> = None;
    let mut since = Instant::now();
    let mut queue: std::collections::VecDeque<Value> = Default::default();
    let settle = |held: &Held| {
        report(
            if held.found.is_empty() {
                UNTOLD
            } else {
                "fail"
            },
            held,
        )
    };
    // Every exit writes the report once more, for the trees served since it was last written.
    let finish = |held: &Held, untold: bool| match (held.found.is_empty(), untold) {
        (false, _) => report("fail", held).map(|()| 1),
        (true, true) => report(UNTOLD, held).map(|()| 2),
        (true, false) => report("pass", held).map(|()| 0),
    };
    loop {
        if waiting.is_none() {
            while let Some(command) = queue.pop_front() {
                let message = match command["cmd"].as_str().unwrap_or_default() {
                    "focus_owner" => {
                        say(json!({ "owner": if owner { "panel" } else { "app" } }));
                        None
                    }
                    "shown" => {
                        say(match check.shown(command["png"].as_str()) {
                            Ok((tree, stale)) => {
                                json!({ "panel": author.panel, "stale": stale, "tree": tree })
                            }
                            Err(error) => json!({ "error": error }),
                        });
                        None
                    }
                    "focus_log" => {
                        say(json!({ "moves": moves }));
                        None
                    }
                    "op" => {
                        say(
                            match check.apply(&command["op"], author.planted.as_deref()) {
                                None => json!({ "applied": true }),
                                Some(refused) => {
                                    check.failed(author.planted.as_deref())?;
                                    author.tell(&json!(refused))?;
                                    json!({ "applied": false, "error": refused })
                                }
                            },
                        );
                        None
                    }
                    "write" if !gone => Some(
                        json!({ "cmd": "write", "signal": command["signal"], "value": command["value"] }),
                    ),
                    "invalidate" if !gone => Some(json!({ "cmd": "invalidate" })),
                    "press" if !gone => {
                        newest += 1;
                        spent = false;
                        Some(json!({ "cmd": "press", "id": command["id"], "serial": newest }))
                    }
                    "blur" if !gone => {
                        owner = false;
                        Some(json!({ "cmd": "blur" }))
                    }
                    "invalidate" | "press" | "blur" | "write" => {
                        say(json!({ "error": "host_gone" }));
                        None
                    }
                    other => {
                        say(json!({ "error": format!("no command {other}") }));
                        None
                    }
                };
                let Some(message) = message else { continue };
                if host.send(message).is_ok() {
                    waiting = Some(command);
                    since = Instant::now();
                    break;
                }
                gone = true;
                untold = true;
                settle(held)?;
                say(json!({ "error": "host_gone" }));
            }
        }
        if closed && waiting.is_none() && queue.is_empty() {
            return finish(held, untold);
        }
        match inbox.recv_timeout(Duration::from_millis(20)) {
            // Liveness is the app's own, so a ping passes whatever waits on the host.
            Ok(Event::Command(command)) if command["cmd"] == "ping" => {
                say(json!({ "pong": command["seq"] }))
            }
            Ok(Event::Command(command)) => queue.push_back(command),
            Ok(Event::Closed) => closed = true,
            Ok(Event::HostGone) => {
                gone = true;
                untold = true;
                settle(held)?;
                if waiting.take().is_some() {
                    say(json!({ "error": "host_gone" }));
                }
            }
            Ok(Event::HostLine(line)) => {
                let reply: Value = serde_json::from_str(&line)
                    .map_err(|_| format!("the panel host wrote {line:?}"))?;
                if !reply["move"].is_null() {
                    let serial = reply["move"]["serial"].clone();
                    let granted = serial.as_u64() == Some(newest) && !spent;
                    if granted {
                        spent = true;
                        owner = true;
                    } else {
                        // A refusal blurs the panel, whatever it held.
                        owner = false;
                    }
                    moves.push(json!({ "serial": serial, "result": if granted { "moved" } else { "refused" } }));
                    let _ = host.send(json!({ "granted": granted }));
                    continue;
                }
                if !reply["released"].is_null() {
                    owner = false;
                    continue;
                }
                // A frame request (#1492) answers no command; this check draws nothing of its own.
                if !reply["frame"].is_null() {
                    continue;
                }
                if !reply["op"].is_null() {
                    if let Some(refused) = check.apply(&reply["op"], author.planted.as_deref()) {
                        check.failed(author.planted.as_deref())?;
                        author.tell(&json!(refused))?;
                    }
                    continue;
                }
                for unbound in reply["unbound"].as_array().into_iter().flatten() {
                    author.tell_unbound(unbound)?;
                }
                let cmd = waiting
                    .take()
                    .and_then(|command| command["cmd"].as_str().map(str::to_owned));
                if cmd.as_deref() == Some("write") {
                    if let Some(Ok(tree)) = reply["tree"].as_str().map(parse) {
                        check.lay_out(tree)?;
                    }
                    say(match reply["written"].as_bool() {
                        Some(true) => json!({ "written": true }),
                        _ => json!({ "written": false, "error": reply["error"] }),
                    });
                    continue;
                }
                match cmd.as_deref() {
                    Some("invalidate") => match reply["tree"].as_str().map(parse) {
                        Some(Ok(tree)) => {
                            let update = held.trees.len();
                            match unknown_element(&tree) {
                                Some(kind) => {
                                    held.trees.push(tree.to_json(&[]));
                                    held.found.push(json!({ "kind": "unknown_element", "update": update, "element": kind }));
                                    settle(held)?;
                                    say(json!({ "error": format!("unknown_element {kind}") }));
                                }
                                None => {
                                    let bounds = check.lay_out(tree.clone())?;
                                    let mut found =
                                        violations(update, &bounds, check.area, check.card)?;
                                    found.extend(unreadable(update, &tree));
                                    held.trees.push(tree.to_json(&bounds));
                                    if !found.is_empty() {
                                        held.found.extend(found.iter().cloned());
                                        settle(held)?;
                                    }
                                    say(
                                        json!({ "tree": tree.to_json(&bounds), "violations": found }),
                                    );
                                }
                            }
                        }
                        // An update that failed leaves the last good tree up, marked stale, and its error goes to the
                        // panel's author once.
                        Some(Err(error)) => {
                            untold = true;
                            settle(held)?;
                            check.failed(author.planted.as_deref())?;
                            author.tell(&json!(error))?;
                            say(json!({ "error": error, "stale": true }));
                        }
                        None => {
                            untold = true;
                            settle(held)?;
                            check.failed(author.planted.as_deref())?;
                            author.tell(&reply["error"])?;
                            say(json!({ "error": reply["error"], "stale": true }));
                        }
                    },
                    Some("press") => {
                        spent = true;
                        say(if reply["pressed"] == true {
                            json!({ "serial": newest })
                        } else {
                            json!({ "error": reply["error"] })
                        });
                    }
                    Some("blur") => say(json!({})),
                    _ => {}
                }
            }
            Ok(Event::Guest(_)) => {}
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if waiting.is_some() && since.elapsed() > STUCK {
                    let _ = host.child.kill();
                    gone = true;
                    untold = true;
                    waiting = None;
                    settle(held)?;
                    say(json!({ "error": "host_stuck" }));
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => return finish(held, untold),
        }
    }
}

fn serve_in_process(
    mut check: Check,
    (guest, mut last): (Guest, Option<deep_panel_runtime::Node>),
    (events, inbox): (mpsc::Sender<Event>, mpsc::Receiver<Event>),
    app_pid: u32,
    author: &Author,
    held: &mut Held,
    report: impl Fn(&str, &Held) -> Result<(), String>,
) -> Result<i32, String> {
    read_commands(events);
    let mut ready = json!({ "ready": true, "appPid": app_pid, "hostPid": null });
    if let Some(planted) = &author.planted {
        ready["planted"] = json!(planted);
    }
    say(ready);
    guest.ask(Ask::Tick)?;
    let mut untold = false;
    let mut closed = false;
    let mut newest: u64 = 0;
    let mut owner = false;
    let mut moves: Vec<Value> = Vec::new();
    let mut waiting: Option<String> = None;
    let mut queue: std::collections::VecDeque<Value> = Default::default();
    let settle = |held: &Held| {
        report(
            if held.found.is_empty() {
                UNTOLD
            } else {
                "fail"
            },
            held,
        )
    };
    let refused = |moves: &mut Vec<Value>, owner: &mut bool, serial: Value| {
        *owner = false;
        moves.push(json!({ "serial": serial, "result": "refused" }));
    };
    loop {
        while waiting.is_none() {
            let Some(command) = queue.pop_front() else {
                break;
            };
            match command["cmd"].as_str().unwrap_or_default() {
                "focus_owner" => say(json!({ "owner": if owner { "panel" } else { "app" } })),
                "focus_log" => say(json!({ "moves": moves })),
                "shown" => say(match check.shown(command["png"].as_str()) {
                    Ok((tree, stale)) => {
                        json!({ "panel": author.panel, "stale": stale, "tree": tree })
                    }
                    Err(error) => json!({ "error": error }),
                }),
                "invalidate" => {
                    guest.ask(Ask::Render)?;
                    waiting = Some("invalidate".to_owned());
                }
                "press" => {
                    newest += 1;
                    let id = command["id"].as_str().unwrap_or_default();
                    match last.as_ref().and_then(|tree| click_handler(tree, id)) {
                        Some(handler) => {
                            guest.ask(Ask::Press(handler, deep_panel_runtime::Serial(newest)))?;
                            waiting = Some("press".to_owned());
                        }
                        None => say(
                            json!({ "error": format!("no button {id} with a click on the last tree") }),
                        ),
                    }
                }
                "blur" => {
                    owner = false;
                    say(json!({}));
                }
                other => say(json!({ "error": format!("no command {other}") })),
            }
        }
        if closed && waiting.is_none() && queue.is_empty() {
            return match (held.found.is_empty(), untold) {
                (false, _) => report("fail", held).map(|()| 1),
                (true, true) => report(UNTOLD, held).map(|()| 2),
                (true, false) => report("pass", held).map(|()| 0),
            };
        }
        match inbox.recv() {
            Ok(Event::Command(command)) if command["cmd"] == "ping" => {
                say(json!({ "pong": command["seq"] }))
            }
            Ok(Event::Command(command)) => queue.push_back(command),
            Ok(Event::Closed) => closed = true,
            Ok(Event::Guest(Told::Tree(Ok(tree)))) => {
                waiting = None;
                let update = held.trees.len();
                let (shown, found) = checked_tree(&mut check, update, &laid_out(&tree))?;
                held.trees.push(shown.clone());
                if !found.is_empty() {
                    held.found.extend(found.iter().cloned());
                    settle(held)?;
                }
                last = Some(tree);
                say(json!({ "tree": shown, "violations": found }));
            }
            Ok(Event::Guest(Told::Tree(Err(fault)))) => {
                waiting = None;
                untold = true;
                settle(held)?;
                check.failed(author.planted.as_deref())?;
                author.tell(&json!(fault.to_string()))?;
                say(json!({ "error": fault_text(&fault), "stale": true }));
            }
            Ok(Event::Guest(Told::Pressed(pressed))) => {
                waiting = None;
                match pressed {
                    Ok(pressed) => {
                        for moved in pressed {
                            match moved {
                                deep_panel_runtime::Move::Granted { serial, .. } => {
                                    owner = true;
                                    moves.push(json!({ "serial": serial.0, "result": "moved" }));
                                }
                                deep_panel_runtime::Move::Refused { .. } => {
                                    refused(&mut moves, &mut owner, json!(newest))
                                }
                            }
                        }
                        say(json!({ "serial": newest }));
                    }
                    Err(fault) => say(json!({ "error": fault_text(&fault) })),
                }
            }
            Ok(Event::Guest(Told::Timed(timed))) => {
                let serial = if newest == 0 {
                    Value::Null
                } else {
                    json!(newest)
                };
                for _ in timed.unwrap_or_default() {
                    refused(&mut moves, &mut owner, serial.clone());
                }
            }
            Ok(Event::HostLine(_) | Event::HostGone) => {}
            Err(_) => return Err("the check's own channel closed".to_owned()),
        }
    }
}

/// `deep-app panel-bench`: each run a fresh host, warmed up and then timed update by update.
pub fn bench(args: &[String]) -> i32 {
    match run_bench(args) {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("deep-app panel-bench: {error}");
            2
        }
    }
}

const WARMUP: usize = 64;

fn run_bench(args: &[String]) -> Result<(), String> {
    let (host_path, panel) = panel_args(args)?;
    let host_path = host_path.ok_or("--host PATH")?;
    let runs: usize = flag(args, "--runs")
        .and_then(|n| n.parse().ok())
        .ok_or("--runs N")?;
    let updates: usize = flag(args, "--updates")
        .and_then(|n| n.parse().ok())
        .filter(|n| *n > 0)
        .ok_or("--updates N, at least one")?;
    let out = flag(args, "--out").ok_or("--out FILE")?;
    let mut reports = Vec::new();
    let mut last = None;
    for _ in 0..runs {
        let mut host = Host::start(&host_path, &panel, false, None)?;
        for _ in 0..WARMUP {
            host.update()?;
        }
        let (mut script, mut ipc, mut total) = (Vec::new(), Vec::new(), Vec::new());
        // What the three rules of #3233 take on each update's tree, here in the app.
        let mut rules = Vec::new();
        let mut tree = None;
        for _ in 0..updates {
            let started = Instant::now();
            let (held, nanos) = host.update()?;
            let elapsed = started.elapsed().as_nanos() as u64;
            script.push(nanos);
            ipc.push(elapsed.saturating_sub(nanos));
            total.push(elapsed);
            let reading = Instant::now();
            std::hint::black_box(crate::panel_rules::findings(&held));
            rules.push(reading.elapsed().as_nanos() as u64);
            tree = Some(held);
        }
        reports
            .push(json!({ "warmup": WARMUP, "scriptNs": script, "ipcNs": ipc, "totalNs": total, "rulesNs": rules }));
        host.send(json!({ "cmd": "jit" }))?;
        let jit = host.reply()?;
        last = Some((jit, host.pid, tree));
    }
    let (jit, host_pid, tree) = last.ok_or("--runs is 0")?;
    let mut report = json!({
        "runs": reports, "jit": jit, "hostPid": host_pid, "appPid": std::process::id(),
        "tree": tree.map(|tree| tree.to_json(&[])),
    });
    if let Some(writes) = flag(args, "--writes") {
        let writes = writes.parse().map_err(|_| "--writes N")?;
        let planted = flag(args, "--planted");
        if planted
            .as_deref()
            .is_some_and(|name| name != "rebuilds_native_tree")
        {
            return Err(format!("no planted bench {}", planted.unwrap_or_default()));
        }
        let (nodes, tree_bytes, written) =
            bench_writes(&host_path, &panel, writes, planted.as_deref())?;
        report["nodes"] = json!(nodes);
        report["treeBytes"] = json!(tree_bytes);
        report["writes"] = written;
    }
    std::fs::write(out, report.to_string()).map_err(|error| error.to_string())
}

fn line_of(host: &Host) -> Result<String, String> {
    host.lines
        .recv_timeout(STUCK)
        .map_err(|_| "the panel host went quiet".to_owned())
}

fn bench_writes(
    host_path: &std::path::Path,
    panel: &std::path::Path,
    writes: usize,
    planted: Option<&str>,
) -> Result<(usize, usize, Value), String> {
    let window = ["--window", "1512x982", "--panel-area", "40,40,1400,900"]; // copy-exception: the bench's own window
    let mut check = Check::open(&window.map(str::to_owned))?;
    let mut host = Host::start(host_path, panel, false, None)?;
    host.send(json!({ "cmd": "invalidate" }))?;
    let line = line_of(&host)?;
    let reply: Value = serde_json::from_str(&line).map_err(|error| error.to_string())?;
    let tree = parse(reply["tree"].as_str().ok_or("the first tree failed")?)?;
    let nodes = tree.count();
    check.lay_out(tree)?;
    let (mut bytes, mut boundary, mut frames) = (Vec::new(), Vec::new(), Vec::new());
    for write in 0..writes {
        let started = Instant::now();
        host.send(json!({ "cmd": "write", "signal": 0, "value": format!("w{write}") }))?;
        let mut op = None;
        loop {
            let line = line_of(&host)?;
            let reply: Value = serde_json::from_str(&line).map_err(|error| error.to_string())?;
            if !reply["op"].is_null() {
                boundary.push(started.elapsed().as_nanos() as u64);
                bytes.push(line.len());
                op = Some(reply["op"].clone());
            } else if !reply["written"].is_null() {
                break;
            }
        }
        let op = op.ok_or_else(|| format!("write {write} sent no op"))?;
        frames.push(check.applied_frame(&op, planted)?);
    }
    let written = json!({ "opBytes": bytes, "boundaryNs": boundary, "frames": frames });
    Ok((nodes, line.len(), written))
}
