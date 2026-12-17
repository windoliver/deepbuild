//! Issue #358, behind the `panel-check` feature so the shipping app carries no test support: the app's side of an
//! agent-built panel. `panel-check` runs the panel in the app's process, lays out each tree it makes in a headless window,
//! with the question card up if asked, and fails a panel any of whose nodes leaves its area or touches the card.
//! `panel-bench` times an invalidation to a tree the app holds.

use std::{
    cell::RefCell,
    io::{BufRead as _, Write as _},
    path::PathBuf,
    rc::Rc,
    sync::{mpsc, Arc},
    time::Instant,
};

use deep_shell::ui::{test::TestWindowExt as _, *};
use serde_json::{json, Value};

use crate::hosted::{click_handler, element, stale_mark, unknown_element, Drawn, Rect};
use crate::panel_guest::{fault_text, Ask, Guest, Told};
use crate::panel_panes::{Panes, Relabeled};
use crate::panel_tree::{at_mut, refused_op, to_json, unmark, Mark, Node};
use deep_panel_runtime::{Fault, Limits, Panel};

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
    clipped: bool,
}

impl Render for Window358 {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let [x, y, w, h] = self.area.map(|value| px(value as f32));
        let mut panel = div().absolute().left(x).top(y).w(w).h(h);
        if self.clipped {
            panel = panel.overflow_hidden();
        }
        if let (Some(panes), Some(tree)) = (&self.panes, &self.tree) {
            panel = panel.child(panes.element(tree));
        } else if let Some(tree) = &self.tree {
            let mut slots = self.bounds.borrow_mut();
            slots.clear();
            slots.resize(tree.count(), None);
            drop(slots);
            let drawn = Drawn {
                bounds: &self.bounds,
                press: None,
                inputs: None,
                stops: None,
            };
            panel = panel.child(element(tree, &drawn, &mut 0));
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
            .and_then(|tree| at_mut(tree, key))
            .filter(|node| node.kind == "text");
        let Some(node) = node else {
            return Some(refused_op(op));
        };
        if planted == Some("drops_op") {
            return None;
        }
        node.text = Some(text.to_owned());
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
    unclipped: bool,
    held: bool,
}

impl Check {
    pub(crate) fn open(args: &[String]) -> Result<Self, String> {
        let area = rect(&flag(args, "--panel-area").ok_or("--panel-area x,y,w,h")?)?;
        let card = flag(args, "--card").map(|text| rect(&text)).transpose()?;
        let question = flag(args, "--question");
        let unclipped = flag(args, "--planted").as_deref() == Some(UNCLIPPED);
        let dark = match flag(args, "--theme").as_deref() {
            None => None,
            Some("dark") => Some(true),
            Some("light") => Some(false),
            Some(other) => return Err(format!("--theme light|dark, not {other}")),
        };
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
            deep_shell::ui::platform::current_platform(true).text_system(),
            Arc::new(()),
            deep_shell::ui::platform::current_headless_renderer,
        );
        cx.update(crate::init);
        if let Some(record) = flag(args, "--record") {
            let text = std::fs::read_to_string(&record)
                .map_err(|error| format!("--record {record}: {error}"))?;
            let events = text
                .lines()
                .filter(|line| !line.trim().is_empty())
                .map(|line| {
                    let row: Value = serde_json::from_str(line).ok()?;
                    let mut event = row.get("event")?.clone();
                    event["session"] = row.get("session_id")?.clone();
                    Some(event)
                })
                .collect::<Option<Vec<Value>>>()
                .ok_or(format!(
                    "--record {record}: a line isn't {{session_id, event}}"
                ))?;
            crate::record::install_local(events);
        }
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
                        clipped: !unclipped,
                    })
                })
            })
            .map_err(|error| error.to_string())?;
        let root = cx
            .update(|cx| opened.entity(cx))
            .map_err(|error| error.to_string())?;
        let window: AnyWindowHandle = opened.into();
        if let Some(scale) = flag(args, "--scale") {
            let scale = scale
                .parse::<f32>()
                .ok()
                .filter(|scale| scale.is_finite() && *scale > 0.)
                .ok_or("--scale N, over zero")?;
            cx.simulate_scale_factor_change(window, scale);
        }
        if dark.is_some() {
            crate::chrome::force_dark(dark);
            cx.update_window(window, |_, window, cx| crate::chrome::follow(window, cx))
                .map_err(|error| error.to_string())?;
        }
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
            unclipped,
            held: true,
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
            })
            .map_err(|error| error.to_string())?;
        Ok(bounds)
    }

    fn apply(&mut self, op: &Value, planted: Option<&str>) -> Option<String> {
        let root = self.root.clone();
        self.cx
            .update(|cx| root.update(cx, |root, cx| root.apply(op, planted, cx)))
    }

    fn apply_drawn(&mut self, op: &Value, planted: Option<&str>) -> Result<Option<String>, String> {
        if let Some(refused) = self.apply(op, planted) {
            return Ok(Some(refused));
        }
        self.cx
            .update_window(self.window, |_, window, cx| window.render_frame(cx))
            .map_err(|error| error.to_string())?;
        Ok(None)
    }

    fn applied_frame(&mut self, op: &Value, planted: Option<&str>) -> Result<Value, String> {
        let root = self.root.clone();
        self.cx
            .update_window(self.window, |_, window, cx| {
                if let Some(refused) = root.update(cx, |root, cx| root.apply(op, planted, cx)) {
                    return Err(refused);
                }
                drop(deep_shell::ui::frame_counts::take_frame_counts());
                let (cpu, started) = (cpu_ns(), Instant::now());
                window.render_frame(cx);
                let frame_ns = started.elapsed().as_nanos() as u64;
                let cpu_ns = cpu_ns() - cpu;
                let drawn = deep_shell::ui::frame_counts::take_frame_counts();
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
            tree.map_or(Value::Null, |tree| to_json(&tree, &bounds)),
            stale,
        ))
    }

    fn png(&mut self, path: &str) -> Result<(), String> {
        let image = self
            .cx
            .capture_screenshot(self.window)
            .map_err(|error| error.to_string())?;
        let (width, height) = image.dimensions();
        image::RgbaImage::from_raw(width, height, image.into_raw())
            .ok_or("the screenshot's size doesn't match its pixels")?
            .save(path)
            .map_err(|error| error.to_string())
    }
}

fn panel_args(args: &[String]) -> Result<PathBuf, String> {
    if flag(args, "--origin").as_deref() != Some("agent_built") {
        return Err(
            "--origin agent_built: a panel of any other origin isn't run through this".into(),
        );
    }
    Ok(flag(args, "--panel").ok_or("--panel DIR")?.into())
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
    let panel = panel_args(args)?;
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
    let write = |result: &str, trees: &[Value], found: &[Value]| {
        let report = json!({
            "result": result, "origin": "agent_built", "runtime": "in_process", "appPid": app_pid,
            "trees": trees, "violations": found, "card": card,
        });
        std::fs::write(&out, report.to_string()).map_err(|error| error.to_string())
    };

    if let Some(dependency) = crate::fetched_dependency(&panel) {
        let found = [json!({ "kind": "git_dependency", "update": 0, "dependency": dependency })];
        if let Some(png) = &png {
            check.png(png)?;
        }
        write("fail", &[], &found)?;
        return Ok(1);
    }
    check.held = crate::panel_rules::held_to(&panel) >= crate::panel_rules::REVISION;
    if let Err(why) = crate::admit(&panel) {
        let found = [json!({ "kind": "refused_at_load", "update": 0, "why": format!("{why:#}") })];
        eprintln!("deep-app panel-check: {why:#}");
        write("fail", &[], &found)?;
        return Ok(1);
    }

    let mut held = Held {
        trees: Vec::new(),
        found: Vec::new(),
    };
    // A check that stops early still says what it found: a panel can't turn a known failure into "couldn't tell".
    let stopped = |error: String, held: &Held| {
        let result = if held.found.is_empty() {
            UNTOLD
        } else {
            "fail"
        };
        write(result, &held.trees, &held.found)?;
        if held.found.is_empty() {
            return Err(error);
        }
        eprintln!("deep-app panel-check: {error}");
        Ok(1)
    };
    let (events, inbox) = mpsc::channel();
    let checked = (|| {
        let files = crate::hosted::scripts_of(&panel)?;
        let mut asked = check
            .cx
            .update(|cx| json!({ "data": crate::hosted::data(cx) }));
        asked["data"]["marks"] = json!(serving);
        let guest = Guest::start(files, asked.clone(), told_as(&events, 0))?;
        if let Some(slot) = flag(args, "--slot") {
            asked["mount"] = json!({ "slot": slot });
            guest.ask(Ask::Asked(asked))?;
            match inbox.recv() {
                Ok(Event::Guest(_, Told::Answered(Ok(_)))) => {}
                Ok(Event::Guest(_, Told::Answered(Err(fault)))) => {
                    let why = format!("--slot {slot}: {fault}");
                    held.found.push(
                        json!({ "kind": "no_slot_view", "update": 0, "slot": slot, "why": why }),
                    );
                    return Err(why);
                }
                _ => return Err(format!("--slot {slot}: the panel's guest didn't answer")),
            }
        }
        let mut last = None;
        for update in 0..updates {
            if update > 0 {
                guest.ask(Ask::Asked(json!({ "advance": FRAME_MS })))?;
                match inbox.recv() {
                    Ok(Event::Guest(_, Told::Answered(Ok(_)))) => {}
                    Ok(Event::Guest(_, Told::Answered(Err(fault)))) => {
                        return Err(fault.to_string())
                    }
                    _ => return Err("the panel's guest didn't answer its timers".to_owned()),
                }
            }
            guest.ask(Ask::Render)?;
            let tree = match inbox.recv() {
                Ok(Event::Guest(_, Told::Tree(Ok(tree)))) => tree,
                Ok(Event::Guest(_, Told::Tree(Err(fault)))) if serving => {
                    eprintln!("deep-app panel-check: {fault}");
                    break;
                }
                Ok(Event::Guest(_, Told::Tree(Err(fault)))) => return Err(fault.to_string()),
                _ => return Err("the panel's guest sent no tree".to_owned()),
            };
            let mut plain = tree.clone();
            unmark(&mut plain);
            let (shown, found) = checked_tree(&mut check, update, &plain)?;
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
        &held.trees,
        &held.found,
    )?;
    if !serving {
        return Ok(i32::from(failed));
    }
    let author = Author::of(args, &panel)?;
    let runs = Runs {
        current: panel.clone(),
        previous: flag(args, "--previous").map(PathBuf::from),
    };
    let served = serve_in_process(
        check,
        guest,
        &runs,
        (events, inbox),
        app_pid,
        &author,
        &mut held,
        |result, held| write(result, &held.trees, &held.found),
    );
    served.or_else(|error| stopped(error, &held))
}

enum Event {
    Command(Value),
    Closed,
    Guest(u64, Told),
    Started(u64, Result<Guest, String>),
}

fn told_as(events: &mpsc::Sender<Event>, run: u64) -> impl Fn(Told) -> bool + Send + 'static {
    let events = events.clone();
    move |told| events.send(Event::Guest(run, told)).is_ok()
}

/// The panel a served check runs, and the version before it that its 3rd crash goes back to.
struct Runs {
    current: PathBuf,
    previous: Option<PathBuf>,
}

fn manifest_of(dir: &std::path::Path) -> Option<Value> {
    ["gpui-shell.json", "package.json"].iter().find_map(|file| {
        let text = std::fs::read_to_string(dir.join(file)).ok()?;
        serde_json::from_str(&text).ok()
    })
}

fn ask_guest(guest: &Option<Guest>, ask: Ask) -> Result<(), String> {
    guest.as_ref().map_or(Ok(()), |guest| guest.ask(ask))
}

fn crash_of(told: &Told) -> Option<&Fault> {
    let fault = match told {
        Told::Tree(Err(fault))
        | Told::Pressed(Err(fault))
        | Told::Answered(Err(fault))
        | Told::Timed(Err(fault))
        | Told::Redrawn(Err(fault)) => fault,
        _ => return None,
    };
    fault.crashed().then_some(fault)
}

/// A served panel's crashes: the runtime stopping its guest, after its first tree. Each loads the panel again from its
/// folder; the 3rd in 10 minutes runs `--previous` once, or leaves a placeholder naming the crash.
struct Breaker {
    run: u64,
    crashes: usize,
    counted: usize,
    loads: usize,
    quarantined: bool,
    running: PathBuf,
}

impl Breaker {
    fn crash(
        &mut self,
        why: &str,
        runs: &Runs,
        name: &str,
        asked: Value,
        check: &mut Check,
        events: &mpsc::Sender<Event>,
    ) -> Result<bool, String> {
        self.run += 1;
        self.crashes += 1;
        if crate::hosted::struck(&runs.current, Instant::now()) {
            let back = runs.previous.clone().filter(|_| !self.quarantined);
            self.quarantined = true;
            let Some(back) = back else {
                self.counted = self.crashes;
                let said = crate::copy::fill("installed.quarantined", &[&name, &why]);
                let text = Node {
                    kind: "text",
                    ops: Vec::new(),
                    children: Vec::new(),
                    text: Some(said),
                };
                check.lay_out(Node {
                    kind: "v_flex",
                    ops: Vec::new(),
                    children: vec![text],
                    text: None,
                })?;
                return Ok(false);
            };
            self.running = back;
        }
        let (dir, events, run) = (self.running.clone(), events.clone(), self.run);
        std::thread::spawn(move || {
            let started = crate::hosted::scripts_of(&dir)
                .and_then(|files| Guest::start(files, asked, told_as(&events, run)));
            let _ = events.send(Event::Started(run, started));
        });
        Ok(true)
    }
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
        return Ok((to_json(tree, &[]), vec![found]));
    }
    let bounds = check.lay_out(tree.clone())?;
    let mut found = if check.unclipped {
        Vec::new()
    } else {
        violations(update, &bounds, check.area, check.card)?
    };
    if check.held {
        found.extend(unreadable(update, tree));
    }
    Ok((to_json(tree, &bounds), found))
}

const FRAME_MS: f64 = 16.;

const UNCLIPPED: &str = "unclipped";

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
            if !SERVED_PLANTS.contains(&name) {
                return Err(format!("no planted host {name}"));
            }
        }
        let panel = manifest_of(dir)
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

const SERVED_PLANTS: [&str; 7] = [
    "blanks_on_error",
    "drops_stale_mark",
    "drops_op",
    "renders_on_write",
    "sends_every_write",
    "unbound_read_silent",
    "redraw_every_render",
];

fn hash_of(tree: &Value) -> String {
    use std::hash::{Hash as _, Hasher as _};
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    tree.to_string().hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

/// What the served check knows of the panel's last render: its tree with each bound text known by key, the hash the
/// next render is compared with, and how many renders and frames it has counted.
struct Served {
    tree: Option<Node>,
    marked: Vec<(String, Mark)>,
    told: std::collections::HashSet<usize>,
    hash: Option<String>,
    renders: u64,
    frames: u64,
    since_invalidate: u64,
}

impl Served {
    fn rendered(&mut self, mut tree: Node, author: &Author) -> Result<Node, String> {
        self.renders += 1;
        self.marked = unmark(&mut tree);
        if author.planted.as_deref() != Some("unbound_read_silent") {
            for (key, mark) in &self.marked {
                let Mark::Read(signal) = mark else { continue };
                if self.told.insert(*signal) {
                    author.tell_unbound(&json!({
                        "node": key,
                        "error": format!(
                            "signal {signal} is read by .value inside render, so node {key} isn't bound to it and each write renders the panel again: pass the signal itself, .child(signal)" // copy-exception: the author's page line, read by the panel's author, not drawn
                        ),
                    }))?;
                }
            }
        }
        self.tree = Some(tree.clone());
        Ok(tree)
    }

    /// A render nobody asked for, by the panel's own timer: a frame line only when its tree's hash moved.
    fn looked(&mut self, tree: &Node, author: &Author) -> Option<Value> {
        let shown = to_json(tree, &[]);
        let hash = hash_of(&shown);
        let changed = self.hash.as_ref() != Some(&hash);
        self.hash = Some(hash.clone());
        if !changed && author.planted.as_deref() != Some("redraw_every_render") {
            return None;
        }
        self.frames += 1;
        self.since_invalidate += 1;
        Some(json!({ "frame": { "panel": author.panel, "hash": hash, "tree": shown } }))
    }

    fn ops(&mut self, signal: usize, text: &str, every: bool) -> Vec<Value> {
        let Some(tree) = self.tree.as_mut() else {
            return Vec::new();
        };
        let mut ops = Vec::new();
        for (key, mark) in &self.marked {
            if *mark != Mark::Bound(signal) {
                continue;
            }
            let Some(node) = at_mut(tree, key) else {
                continue;
            };
            if !every && node.text.as_deref() == Some(text) {
                continue;
            }
            node.text = Some(text.to_owned());
            ops.push(json!({ "key": key, "prop": "text", "value": text }));
        }
        if !ops.is_empty() {
            self.hash = Some(hash_of(&to_json(tree, &[])));
        }
        ops
    }
}

enum Waiting {
    Invalidate,
    Press,
    Write(usize),
    Rerender,
    Load,
}

/// The check held open, on JSON lines. The app owns the gesture serials: it mints one per press, and grants a focus
/// move only on the newest serial, once, and only until that press has been answered. A tree served later is checked
/// like the first ones: a failure, or a tree that couldn't be checked, goes in the report and the exit code, which
/// comes once stdin has closed and everything sent before that is answered.
#[allow(clippy::too_many_arguments)]
fn serve_in_process(
    mut check: Check,
    (guest, last): (Guest, Option<deep_panel_runtime::Node>),
    runs: &Runs,
    (events, inbox): (mpsc::Sender<Event>, mpsc::Receiver<Event>),
    app_pid: u32,
    author: &Author,
    held: &mut Held,
    report: impl Fn(&str, &Held) -> Result<(), String>,
) -> Result<i32, String> {
    read_commands(events.clone());
    let planted = author.planted.as_deref();
    let mut guest = Some(guest);
    let mut breaker = Breaker {
        run: 0,
        crashes: 0,
        counted: 0,
        loads: 1,
        quarantined: false,
        running: runs.current.clone(),
    };
    let mut served = Served {
        tree: None,
        marked: Vec::new(),
        told: Default::default(),
        hash: None,
        renders: 0,
        frames: 0,
        since_invalidate: 0,
    };
    if let Some(tree) = last {
        let tree = served.rendered(tree, author)?;
        check.lay_out(tree)?;
        served.hash = served
            .tree
            .as_ref()
            .map(|tree| hash_of(&to_json(tree, &[])));
    }
    let mut ready = json!({ "ready": true, "appPid": app_pid, "hostPid": null });
    if let Some(planted) = planted {
        ready["planted"] = json!(planted);
    }
    say(ready);
    if let Some(guest) = &guest {
        guest.ask(Ask::Tick)?;
    }
    let mut untold = false;
    let mut closed = false;
    let mut newest: u64 = 0;
    let mut owner = false;
    let mut moves: Vec<Value> = Vec::new();
    let mut waiting: Option<Waiting> = None;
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
            let cmd = command["cmd"].as_str().unwrap_or_default();
            if guest.is_none() && matches!(cmd, "write" | "invalidate" | "press") {
                say(json!({ "error": "quarantined" }));
                continue;
            }
            let ask = |asked: Ask| ask_guest(&guest, asked);
            match cmd {
                "focus_owner" => say(json!({ "owner": if owner { "panel" } else { "app" } })),
                "focus_log" => say(json!({ "moves": moves })),
                "shown" => say(match check.shown(command["png"].as_str()) {
                    Ok((tree, stale)) => {
                        json!({ "panel": author.panel, "stale": stale, "tree": tree })
                    }
                    Err(error) => json!({ "error": error }),
                }),
                "stats" => say(json!({
                    "panel": author.panel, "renders": served.renders, "frames": served.frames, "hash": served.hash,
                })),
                "verdict" => {
                    let max = command["max_frames"].as_u64().unwrap_or(0);
                    let frames = served.since_invalidate;
                    say(json!({
                        "status": if frames > max { "FAIL" } else { "PASS" },
                        "panel": author.panel,
                        "frames": frames,
                        "reason": format!(
                            "panel {} drew {frames} frames since its last invalidation against {max} allowed", // copy-exception: a check's verdict, read by the test, not drawn
                            author.panel
                        ),
                    }));
                }
                "op" => say(match check.apply(&command["op"], planted) {
                    None => json!({ "applied": true }),
                    Some(refused) => {
                        check.failed(planted)?;
                        author.tell(&json!(refused))?;
                        json!({ "applied": false, "error": refused })
                    }
                }),
                "write" => match command["signal"].as_u64() {
                    Some(signal) => {
                        let asked =
                            json!({ "write": { "signal": signal, "value": command["value"] } });
                        ask(Ask::Asked(asked))?;
                        waiting = Some(Waiting::Write(signal as usize));
                    }
                    None => say(
                        json!({ "written": false, "error": "a write names its signal by number" }), // copy-exception: a protocol error, read by the test, not drawn
                    ),
                },
                "invalidate" => {
                    ask(Ask::Render)?;
                    waiting = Some(Waiting::Invalidate);
                }
                "press" => {
                    newest += 1;
                    let id = command["id"].as_str().unwrap_or_default();
                    match served
                        .tree
                        .as_ref()
                        .and_then(|tree| click_handler(tree, id))
                    {
                        Some(handler) => {
                            ask(Ask::Press(handler, deep_panel_runtime::Serial(newest)))?;
                            waiting = Some(Waiting::Press);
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
        let event = match inbox.recv() {
            Ok(Event::Guest(run, _) | Event::Started(run, _)) if run != breaker.run => continue,
            event => event,
        };
        let crashed = match &event {
            Ok(Event::Guest(_, told)) => crash_of(told).filter(|_| served.tree.is_some()),
            _ => None,
        };
        if let Some(fault) = crashed {
            let error = fault_text(fault);
            untold = true;
            settle(held)?;
            check.failed(planted)?;
            author.tell(&json!(fault.to_string()))?;
            match waiting.take() {
                Some(Waiting::Press) => say(json!({ "error": error })),
                Some(Waiting::Invalidate) => say(json!({ "error": error, "stale": true })),
                Some(Waiting::Write(_) | Waiting::Rerender) => {
                    say(json!({ "written": false, "error": error }))
                }
                Some(Waiting::Load) | None => {}
            }
            guest = None;
            let mut asked = check
                .cx
                .update(|cx| json!({ "data": crate::hosted::data(cx) }));
            asked["data"]["marks"] = json!(true);
            let why = fault.to_string();
            if breaker.crash(&why, runs, &author.panel, asked, &mut check, &events)? {
                waiting = Some(Waiting::Load);
            } else {
                served.tree = None;
            }
            continue;
        }
        match event {
            Ok(Event::Command(command)) if command["cmd"] == "ping" => {
                say(json!({ "pong": command["seq"] }))
            }
            Ok(Event::Command(command)) if command["cmd"] == "panel_state" => say(json!({
                "state": if breaker.quarantined { "quarantined" } else { "live" },
                "crashes": breaker.counted,
                "version": manifest_of(&breaker.running).and_then(|manifest| manifest["version"].as_str().map(str::to_owned)),
                "loads": breaker.loads,
                "hostPid": null,
            })),
            Ok(Event::Command(command)) => queue.push_back(command),
            Ok(Event::Closed) => closed = true,
            Ok(Event::Started(_, Ok(fresh))) => {
                breaker.counted = breaker.crashes;
                breaker.loads += 1;
                fresh.ask(Ask::Tick)?;
                fresh.ask(Ask::Render)?;
                guest = Some(fresh);
            }
            Ok(Event::Started(_, Err(why))) => {
                eprintln!("deep-app panel-check: {why}");
                breaker.counted = breaker.crashes;
                waiting = None;
                served.tree = None;
            }
            Ok(Event::Guest(_, Told::Tree(Ok(tree)))) if matches!(waiting, Some(Waiting::Load)) => {
                waiting = None;
                let tree = served.rendered(tree, author)?;
                check.lay_out(tree)?;
                served.hash = served
                    .tree
                    .as_ref()
                    .map(|tree| hash_of(&to_json(tree, &[])));
            }
            Ok(Event::Guest(_, Told::Tree(Err(fault))))
                if matches!(waiting, Some(Waiting::Load)) =>
            {
                waiting = None;
                author.tell(&json!(fault.to_string()))?;
            }
            Ok(Event::Guest(_, Told::Tree(Ok(tree)))) => {
                let rerender = matches!(waiting, Some(Waiting::Rerender));
                waiting = None;
                let tree = served.rendered(tree, author)?;
                if rerender {
                    check.lay_out(tree)?;
                    served.frames += 1;
                    say(json!({ "written": true }));
                    continue;
                }
                let update = held.trees.len();
                let (shown, found) = checked_tree(&mut check, update, &tree)?;
                held.trees.push(shown.clone());
                if !found.is_empty() {
                    held.found.extend(found.iter().cloned());
                    settle(held)?;
                }
                let hash = hash_of(&to_json(&tree, &[]));
                served.hash = Some(hash.clone());
                served.since_invalidate = 0;
                say(json!({ "tree": shown, "violations": found, "hash": hash }));
            }
            Ok(Event::Guest(_, Told::Tree(Err(fault)))) => {
                let rerender = matches!(waiting, Some(Waiting::Rerender));
                waiting = None;
                untold = true;
                settle(held)?;
                check.failed(planted)?;
                author.tell(&json!(fault.to_string()))?;
                if rerender {
                    say(json!({ "written": false, "error": fault_text(&fault) }));
                } else {
                    say(json!({ "error": fault_text(&fault), "stale": true }));
                }
            }
            Ok(Event::Guest(_, Told::Answered(answered))) => {
                let Some(Waiting::Write(signal)) = waiting.take() else {
                    continue;
                };
                let answer = match answered {
                    Ok(answer) => answer,
                    Err(fault) => {
                        say(json!({ "written": false, "error": fault_text(&fault) }));
                        continue;
                    }
                };
                let read = answer.value["read"] == true
                    || served
                        .marked
                        .iter()
                        .any(|(_, mark)| *mark == Mark::Read(signal));
                if read {
                    if answer.value["changed"] != true || planted == Some("unbound_read_silent") {
                        say(json!({ "written": true, "ops": [] }));
                        continue;
                    }
                    ask_guest(&guest, Ask::Render)?;
                    waiting = Some(Waiting::Rerender);
                    continue;
                }
                let text = answer.value["text"].as_str().unwrap_or_default().to_owned();
                let ops = served.ops(signal, &text, planted == Some("sends_every_write"));
                if !ops.is_empty() {
                    served.frames += 1;
                }
                let mut refusal = None;
                for op in &ops {
                    if let Some(refused) = check.apply_drawn(op, planted)? {
                        refusal = Some(refused);
                    }
                }
                if let Some(refused) = refusal {
                    check.failed(planted)?;
                    author.tell(&json!(refused))?;
                }
                if planted == Some("renders_on_write") {
                    ask_guest(&guest, Ask::Render)?;
                    match inbox.recv() {
                        Ok(Event::Guest(_, Told::Tree(Ok(_)))) => served.renders += 1,
                        Ok(Event::Guest(_, Told::Tree(Err(fault)))) => {
                            say(json!({ "written": false, "error": fault_text(&fault) }));
                            continue;
                        }
                        _ => return Err("the panel's guest sent no tree".to_owned()),
                    }
                }
                say(json!({ "written": true, "ops": ops }));
            }
            Ok(Event::Guest(_, Told::Redrawn(redrawn))) => match redrawn {
                Ok(tree) => {
                    let tree = served.rendered(tree, author)?;
                    if let Some(frame) = served.looked(&tree, author) {
                        check.lay_out(tree)?;
                        say(frame);
                    }
                }
                Err(fault) => {
                    untold = true;
                    settle(held)?;
                    check.failed(planted)?;
                    author.tell(&json!(fault.to_string()))?;
                }
            },
            Ok(Event::Guest(_, Told::Pressed(pressed))) => {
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
            Ok(Event::Guest(_, Told::Timed(timed))) => {
                let serial = if newest == 0 {
                    Value::Null
                } else {
                    json!(newest)
                };
                for _ in timed.unwrap_or_default() {
                    refused(&mut moves, &mut owner, serial.clone());
                }
            }
            Err(_) => return Err("the check's own channel closed".to_owned()),
        }
    }
}

/// `deep-app panel-bench`: each run a fresh panel, warmed up and then timed update by update.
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

pub(crate) fn loaded(dir: &std::path::Path, marks: bool) -> Result<Panel, String> {
    let mut panel = Panel::load_files(
        "main.js",
        &crate::hosted::scripts_of(dir)?,
        Limits::default(),
    )
    .map_err(|fault| fault.to_string())?;
    let mut data = crate::record_for_host();
    data["marks"] = json!(marks);
    panel
        .ask(&json!({ "data": data }))
        .map_err(|fault| fault.to_string())?;
    Ok(panel)
}

fn run_bench(args: &[String]) -> Result<(), String> {
    let panel = panel_args(args)?;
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
        let mut guest = loaded(&panel, false)?;
        for _ in 0..WARMUP {
            guest.render().map_err(|fault| fault.to_string())?;
        }
        let (mut script, mut total) = (Vec::new(), Vec::new());
        // What the three rules of #3233 take on each update's tree, here in the app.
        let mut rules = Vec::new();
        for _ in 0..updates {
            let started = Instant::now();
            let held = guest.render().map_err(|fault| fault.to_string())?;
            let elapsed = started.elapsed().as_nanos() as u64;
            script.push(elapsed);
            total.push(elapsed);
            let reading = Instant::now();
            std::hint::black_box(crate::panel_rules::findings(&held));
            rules.push(reading.elapsed().as_nanos() as u64);
            last = Some(held);
        }
        reports.push(
            json!({ "warmup": WARMUP, "scriptNs": script, "totalNs": total, "rulesNs": rules }),
        );
    }
    let tree = last.ok_or("--runs is 0")?;
    let mut report = json!({
        "runs": reports, "appPid": std::process::id(), "tree": to_json(&tree, &[]),
    });
    if let Some(writes) = flag(args, "--writes") {
        let writes = writes.parse().map_err(|_| "--writes N")?;
        let planted = flag(args, "--planted");
        if planted
            .as_deref()
            .is_some_and(|name| !["rebuilds_native_tree", "sends_whole_tree"].contains(&name))
        {
            return Err(format!("no planted bench {}", planted.unwrap_or_default()));
        }
        let (nodes, tree_bytes, written) = bench_writes(&panel, writes, planted.as_deref())?;
        report["nodes"] = json!(nodes);
        report["treeBytes"] = json!(tree_bytes);
        report["writes"] = written;
    }
    std::fs::write(out, report.to_string()).map_err(|error| error.to_string())
}

/// A panel's tree with each text bound to a signal known by its node's key, so a write is an op on that node.
pub(crate) struct Bound {
    pub(crate) panel: Panel,
    pub(crate) tree: Node,
    pub(crate) marked: Vec<(String, Mark)>,
}

impl Bound {
    pub(crate) fn render(&mut self) -> Result<(), Fault> {
        let mut tree = self.panel.render()?;
        self.marked = unmark(&mut tree);
        self.tree = tree;
        Ok(())
    }

    /// The ops a write makes: one per node bound to the signal whose text changed, or each bound node when `every`.
    pub(crate) fn write(
        &mut self,
        signal: usize,
        value: Value,
        every: bool,
    ) -> Result<Written, Fault> {
        let answer = self
            .panel
            .ask(&json!({ "write": { "signal": signal, "value": value } }))?;
        let text = answer.value["text"].as_str().unwrap_or_default().to_owned();
        let mut ops = Vec::new();
        for (key, mark) in &self.marked {
            if *mark != Mark::Bound(signal) {
                continue;
            }
            let Some(node) = at_mut(&mut self.tree, key) else {
                continue;
            };
            if !every && node.text.as_deref() == Some(text.as_str()) {
                continue;
            }
            node.text = Some(text.clone());
            ops.push(json!({ "key": key, "prop": "text", "value": text }));
        }
        Ok(Written { ops })
    }
}

pub(crate) struct Written {
    pub(crate) ops: Vec<Value>,
}

fn bench_writes(
    panel: &std::path::Path,
    writes: usize,
    planted: Option<&str>,
) -> Result<(usize, usize, Value), String> {
    let window = ["--window", "1512x982", "--panel-area", "40,40,1400,900"]; // copy-exception: the bench's own window
    let mut check = Check::open(&window.map(str::to_owned))?;
    let mut bound = Bound {
        panel: loaded(panel, true)?,
        tree: Node {
            kind: "div",
            ops: Vec::new(),
            children: Vec::new(),
            text: None,
        },
        marked: Vec::new(),
    };
    bound.render().map_err(|fault| fault.to_string())?;
    let nodes = bound.tree.count();
    let tree_bytes = bound.panel.bytes.len();
    check.lay_out(bound.tree.clone())?;
    let (mut bytes, mut boundary, mut frames) = (Vec::new(), Vec::new(), Vec::new());
    for write in 0..writes {
        let started = Instant::now();
        let written = bound
            .write(0, json!(format!("w{write}")), false)
            .map_err(|fault| fault.to_string())?;
        let op = written
            .ops
            .into_iter()
            .next()
            .ok_or_else(|| format!("write {write} made no op"))?;
        boundary.push(started.elapsed().as_nanos() as u64);
        let whole = if planted == Some("sends_whole_tree") {
            tree_bytes
        } else {
            0
        };
        bytes.push(op.to_string().len() + whole);
        frames.push(check.applied_frame(&op, planted)?);
    }
    let written = json!({ "opBytes": bytes, "boundaryNs": boundary, "frames": frames });
    Ok((nodes, tree_bytes, written))
}
