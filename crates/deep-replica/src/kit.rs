//! `needs-you@1`: a Needs you view's rows equal the inbox projection's list, row for row. A failure
//! names the ask at the first row that differs: the one the projection lists there, or, past the
//! projection's end, the one the view listed on its own. A row is read by its element's id, its
//! ask's handle, so a view draws its question and never the handle (#1459).
//!
//! `session.row@1`: a view replacing the sidebar's session rows draws one row per session, in the sidebar's order, keyed
//! by `session:<id>`, each drawing its title and its state's words; a failure names the session (#1459). The words are
//! the hub's one reading of the session, so a row that reads "done" for a stop with no verdict yet fails, and a count a
//! row shows in `session:<id>:count` is the hub's count of that session's open asks, or the row fails (#2018).
//!
//! Issue #326 adds the notifier's kit and States people see's, below.

use deep_app::{notify::NOTIFY_AFTER, states};
use serde_json::{json, Value};

use crate::{Replica, Seen};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Verdict {
    pub pass: bool,
    pub names: Option<String>,
}

impl Verdict {
    fn pass() -> Verdict {
        Verdict {
            pass: true,
            names: None,
        }
    }

    fn fail(names: impl Into<String>) -> Verdict {
        Verdict {
            pass: false,
            names: Some(names.into()),
        }
    }

    pub fn to_json(&self) -> Value {
        let mut out = json!({ "result": if self.pass { "pass" } else { "fail" } });
        if let Some(names) = &self.names {
            out["names"] = json!(names);
        }
        out
    }
}

pub fn needs_you(rows: &[String], expected: &[String]) -> Verdict {
    if rows == expected {
        return Verdict::pass();
    }
    let first = (0..rows.len().max(expected.len()))
        .find(|&index| rows.get(index) != expected.get(index))
        .expect("unequal lists differ somewhere");
    let names = expected.get(first).or_else(|| rows.get(first)).cloned();
    Verdict { pass: false, names }
}

/// `needs-you@1` on the view in `dir`, as `deep install` runs it for a view replacing Needs you: the view mounted in
/// the shell's center, in a replica over the kit's fixture record, its rows read by element id in the order drawn,
/// against the inbox projection's list (#1459).
pub fn needs_you_view(dir: &std::path::Path) -> Verdict {
    let state = crate::load_state();
    let expected = state.inbox.rows();
    deep_app::views::set_state(state);
    match view_tree(dir, NEEDS_YOU_PANEL) {
        Ok(tree) => match needs_you(&crate::shell::rows_of(&tree), &expected) {
            listed if listed.pass => answered_off_card(&tree).map_or(listed, Verdict::fail),
            missed => missed,
        },
        Err(why) => Verdict::fail(format!("needs-you@1 refused this view: {why}")),
    }
}

pub(crate) fn own_answer(dir: &std::path::Path) -> Result<Option<String>, String> {
    deep_app::views::set_state(crate::load_state());
    view_tree(dir, NEEDS_YOU_PANEL).map(|tree| answered_off_card(&tree))
}

fn answered_off_card(tree: &deep_app::panel_tree::Node) -> Option<String> {
    let row = match tree.op("id") {
        Some(deep_app::panel_tree::Value::Text(id)) if id.starts_with("ask:") => Some(id),
        _ => None,
    };
    match row {
        Some(id) if tree.kind != "text" && tree.children.iter().any(answers_by_itself) => {
            Some(id.clone())
        }
        _ => tree.children.iter().find_map(answered_off_card),
    }
}

fn answers_by_itself(node: &deep_app::panel_tree::Node) -> bool {
    let button = matches!(node.op("role"), Some(deep_app::panel_tree::Value::Text(role)) if role == "button");
    node.kind == "Button"
        || button
        || node.op("on_click").is_some()
        || node.children.iter().any(answers_by_itself)
}

/// `session.row@1` on the view in `dir`, as `deep install` runs it for a view replacing the sidebar's session rows: the
/// view mounted in the shell's center, in a replica over the kit's fixture record, its rows read by element id in the
/// order drawn, with the text drawn in each, against the sessions as the sidebar lists them (#1459). The record is the
/// kit's own, whose rows the hub built (#2018).
pub fn session_row_view(dir: &std::path::Path) -> Verdict {
    deep_app::views::set_state(crate::load_state_from(&crate::session_row_fixture()));
    let expected: Vec<(String, String, String, usize)> = deep_app::record::with_view(|view| {
        let table = view.table();
        table
            .every_session()
            .into_iter()
            .map(|(id, title, _)| {
                let (words, _) = table.row(&id, deep_app::views::now());
                let asks = table.asks_of(&id);
                (format!("session:{id}"), title, words, asks)
            })
            .collect()
    })
    .unwrap_or_default();
    match view_tree(dir, SESSION_ROWS_PANEL) {
        Ok(tree) => session_rows(
            &crate::shell::keyed(&tree, "session:"),
            &crate::shell::counts_of(&tree),
            &expected,
        ),
        Err(why) => Verdict::fail(format!("session.row@1 refused this view: {why}")),
    }
}

/// Each session's row, by `(id, title, words, the hub's count of its open asks)`, against the rows drawn, by `(id, text
/// drawn inside)`, and the counts they show, by row: the first session whose row is missing, out of place, drawn
/// without its title or its state's words, or showing a count other than the hub's, or a row of no session.
pub fn session_rows(
    rows: &[(String, String)],
    counts: &[(String, String)],
    expected: &[(String, String, String, usize)],
) -> Verdict {
    for index in 0..rows.len().max(expected.len()) {
        match (rows.get(index), expected.get(index)) {
            (Some((id, drawn)), Some((session, title, words, asks))) if id == session => {
                if let Some(missing) = [title, words]
                    .into_iter()
                    .find(|word| !drawn.contains(word.as_str()))
                {
                    return Verdict::fail(format!("{session}: its row draws no {missing:?}"));
                }
                if let Some((_, shown)) = counts.iter().find(|(row, _)| row == session) {
                    if shown.trim().parse::<usize>().ok() != Some(*asks) {
                        return Verdict::fail(format!(
                            "{session}: its row shows the count {shown:?}, and the hub's count of its open asks is {asks}"
                        ));
                    }
                }
            }
            (_, Some((session, ..))) => {
                return Verdict::fail(format!("{session}: no row in its place"))
            }
            (Some((id, _)), None) => return Verdict::fail(format!("{id}: a row of no session")),
            (None, None) => unreachable!("index is below one list's length"),
        }
    }
    Verdict::pass()
}

/// The description of the panel `panel` that the view in `dir` registers, mounted in the shell's center over the
/// state already set, after one frame. Its first tree is held to no rule of `panel@1`, whose check reads it apart.
fn view_tree(dir: &std::path::Path, panel: &str) -> Result<deep_app::panel_tree::Node, String> {
    deep_app::hosted::mounted_apart(|| view_tree_here(dir, panel))
}

fn view_tree_here(
    dir: &std::path::Path,
    panel: &str,
) -> Result<deep_app::panel_tree::Node, String> {
    use deep_app::views::{Layout, LINE, SIDEBAR};
    use deep_shell::ui::test::TestWindowExt as _;

    let mut cx = crate::headless_context();
    let runtime = deep_app::new_runtime()
        .map_err(|error| format!("the panel runtime doesn't start: {error:#}"))?;
    let name = format!("shell:deepbuild-panel/{panel}");
    let layout = Layout {
        sidebar: SIDEBAR.into(),
        center: vec![name.clone()],
        active: 0,
        line: LINE.into(),
        needs_you: deep_app::views::NEEDS_YOU.into(),
    };
    let mut mounted = Ok(());
    let (handle, shell) = cx.update(|cx| {
        crate::shell::open_shell(&layout, cx, |window, cx| {
            mounted = deep_app::mount_panel_unheld(&runtime, dir, window, cx)
                .map(std::mem::forget)
                .map_err(|error| format!("it doesn't load: {error:#}"));
        })
    });
    mounted?;
    let tree = cx
        .update_window(handle, |_, window, cx| {
            window.render_frame(cx);
            let panel = crate::shell::script_panel(shell.read(cx).regions.read(cx), &name, cx)?;
            Some(crate::shell::script_tree(panel.read(cx).view().read(cx)))
        })
        .ok()
        .flatten();
    std::mem::forget(runtime);
    tree.ok_or_else(|| format!("it registers no panel named {panel:?}"))
}

/// The lint of a stored journey (#1459): a JSON array of `deep_drive` calls, read without running it. A locator that
/// finds its target by a word a person reads, its `name`, `text` or `label`, fails, naming the first such word, since
/// rewording the app would break the journey; `{id}`, `{handle}`, `{item}` and `{role}` pass. Locators are read where
/// a call takes one: its `locator`, an action's `to`, and a screenshot's or recording's `locator`, masks and highlights.
pub fn journey_lint(file: &std::path::Path) -> Verdict {
    let calls: Vec<Value> = match std::fs::read_to_string(file)
        .map_err(|error| error.to_string())
        .and_then(|text| serde_json::from_str(&text).map_err(|error| error.to_string()))
    {
        Ok(Value::Array(calls)) => calls,
        Ok(_) => return Verdict::fail(format!("{} is not a JSON array of calls", file.display())),
        Err(error) => return Verdict::fail(format!("{} doesn't read: {error}", file.display())),
    };
    for call in &calls {
        let mut locators = vec![&call["locator"], &call["act"]["to"]];
        for args in [&call["screenshot"], &call["record"]] {
            locators.push(&args["locator"]);
            for list in ["mask", "highlight"] {
                locators.extend(args[list].as_array().into_iter().flatten());
            }
        }
        for locator in locators {
            if let Some(word) = ["name", "text", "label"]
                .iter()
                .find_map(|key| locator[*key].as_str())
            {
                return Verdict::fail(word.to_owned());
            }
        }
    }
    Verdict::pass()
}

/// The panel name a view replacing Needs you registers with `DockArea.register_panel`.
const NEEDS_YOU_PANEL: &str = "needs-you";

/// The panel name a view replacing the sidebar's session rows registers.
const SESSION_ROWS_PANEL: &str = "session-rows";

/// The notifier's checks over a replica's run: every notification about an ask came at least `NOTIFY_AFTER` after
/// it showed, while it was still open, never for the session open in that device's focused window, and once per
/// device; and every ask still open `NOTIFY_AFTER` after it showed was notified once on each device not looking at
/// its session. A failure names the ask.
pub fn notifications(replica: &Replica) -> Verdict {
    let after = NOTIFY_AFTER.as_millis() as u64;
    let looking_at = |device: usize, at: u64| {
        replica
            .focus
            .iter()
            .rev()
            .find(|(when, of, _)| *of == device && *when <= at)
            .and_then(|(_, _, session)| session.clone())
    };
    let posted = replica.notifications();
    for post in &posted {
        let Some(ask) = &post.ask else { continue };
        let Some((_, session, shown, closed)) =
            replica.asks.iter().find(|(handle, ..)| handle == ask)
        else {
            return Verdict::fail(ask);
        };
        let twice = posted
            .iter()
            .filter(|other| other.device == post.device && other.ask == post.ask)
            .count()
            > 1;
        if post.at < shown + after
            || closed.is_some_and(|closed| closed <= post.at)
            || looking_at(post.device, post.at).as_deref() == Some(session)
            || twice
        {
            return Verdict::fail(ask);
        }
    }
    for (ask, session, shown, closed) in &replica.asks {
        let due = shown + after;
        if replica.now() < due || closed.is_some_and(|closed| closed <= due) {
            continue;
        }
        for device in 0..replica.devices() {
            let missing = !posted
                .iter()
                .any(|post| post.device == device && post.ask.as_ref() == Some(ask));
            if missing && looking_at(device, due).as_deref() != Some(session) {
                return Verdict::fail(ask);
            }
        }
    }
    Verdict::pass()
}

/// States people see, over a view's surfaces: each shows the row's word with its extra, no word that never names
/// the row, and draws the row's status-map entry with the look's glyph. A failure names the surface and the row.
pub fn states(row: &str, seen: &[Seen]) -> Verdict {
    let Some((word, entry, never)) = states::TABLE.iter().find(|(word, ..)| *word == row) else {
        return Verdict::fail(format!("no row {row:?} in States people see"));
    };
    for surface in seen {
        let text = &surface.text;
        let lower = text.to_lowercase();
        let shown = shows(text, word)
            && match *word {
                "sent back" => has_round(text),
                "says done" => has_span(text),
                "quiet" => text
                    .find("last seen")
                    .is_some_and(|at| has_span(&text[at..])),
                _ => true,
            }
            && !never.iter().any(|never| {
                words_at(&lower, never)
                    .into_iter()
                    .any(|at| *never != "done" || !lower[..at].ends_with("says "))
            })
            && surface.entry == *entry
            && surface.glyph == states::glyph(entry);
        if !shown {
            return Verdict::fail(format!("{} · {row}", surface.surface));
        }
    }
    Verdict::pass()
}

/// Script calls that reach the network, and that run a program.
const NETWORK: [&str; 4] = ["fetch(", "XMLHttpRequest", "WebSocket", "EventSource"];
const PROGRAM: [&str; 4] = [
    "process.run",
    "process.spawn",
    "process.exec",
    "child_process",
];

/// The `@deepbuild/panel` components that can draw outside their parent, by the names a script
/// imports them under, each with what a person calls it.
const OVERLAYS: [(&str, &str); 12] = [
    ("Dialog", "dialog"),
    ("Sheet", "sheet"),
    ("Popover", "popover"),
    ("HoverCard", "hover card"),
    ("Tooltip", "tooltip"),
    ("Popup", "context menu"),
    ("ContextMenu", "context menu"),
    ("DropdownMenu", "dropdown"),
    ("Select", "dropdown"),
    ("Combobox", "dropdown"),
    ("Notification", "notification"),
    ("Command", "command palette"),
];

/// The slot `panel@1` lays a panel out in: the sidebar's, 260 points wide.
const SLOT: (f32, f32) = (260., 862.);

/// `panel@1`, the checks every panel passes at install (#326). A panel is refused when its manifest lists a Git
/// dependency (nothing is fetched); when it imports the toolkit, a name off the panel catalog or a component whose
/// script runs per frame (#1425); when it calls the network or runs a program; when it uses a component that
/// draws outside its parent, which could cover the question card; and, run headless in its slot for half a
/// second, when it moves focus with no gesture from you or paints outside its slot. Each refusal says why in
/// its own words. From revision 2 (#3233) it is refused too for a press with no name or no key, and for text under
/// the ink floor on its fill, read off the tree it builds. A panel its installer recorded against an earlier
/// revision still passes, and what this revision would refuse in it is named beside the pass, for its listing.
pub fn panel(dir: &std::path::Path) -> Verdict {
    let refuse = |why: String| Verdict::fail(format!("panel@1 refused this panel: {why}"));
    if let Some(dependency) = deep_app::fetched_dependency(dir) {
        return refuse(deep_app::fetch_refusal(&dependency));
    }
    let source = scripts(dir);
    if let Some(call) = NETWORK.iter().find(|call| source.contains(*call)) {
        return refuse(format!("it reaches the network ({call})"));
    }
    if deep_app::plain::planted("panel-kit-network-only") {
        return Verdict::pass();
    }
    if let Some(call) = PROGRAM.iter().find(|call| source.contains(*call)) {
        return refuse(format!("it runs a program ({call})"));
    }
    if !deep_app::plain::planted("panel-kit-overlays-unchecked") {
        let imported = imports(&source);
        if let Some((name, what)) = OVERLAYS
            .iter()
            .find(|(name, _)| imported.iter().any(|i| i == name))
        {
            return refuse(format!(
                "it uses {name}, a {what}, which draws outside its parent, where it could cover the question card"
            ));
        }
        // #1425: a toolkit import, a name off the panel catalog, a component whose script runs per frame.
        if let Err(why) = deep_app::panel_module::check(dir) {
            return refuse(why);
        }
    }
    let mut reading = None;
    match watch(dir, &mut reading) {
        Ok(None) => Verdict {
            pass: true,
            names: reading,
        },
        Ok(Some(why)) | Err(why) => refuse(why),
    }
}

/// A panel's scripts, comments taken out.
fn scripts(dir: &std::path::Path) -> String {
    let mut text = String::new();
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if matches!(
            path.extension().and_then(|e| e.to_str()),
            Some("js" | "mjs")
        ) {
            text.push_str(&std::fs::read_to_string(&path).unwrap_or_default());
            text.push('\n');
        }
    }
    let mut out = String::new();
    let mut rest = text.as_str();
    while !rest.is_empty() {
        if let Some(after) = rest.strip_prefix("//") {
            rest = after.split_once('\n').map_or("", |(_, next)| next);
            out.push('\n');
        } else if let Some(after) = rest.strip_prefix("/*") {
            rest = after.split_once("*/").map_or("", |(_, next)| next);
        } else {
            let next = rest.chars().next().unwrap();
            out.push(next);
            rest = &rest[next.len_utf8()..];
        }
    }
    out
}

/// The names a script imports: `import { A, B as C } from "…"` gives A and B.
fn imports(source: &str) -> Vec<String> {
    source
        .split("import")
        .skip(1)
        .filter_map(|rest| {
            rest.split_once('{')?
                .1
                .split_once('}')
                .map(|(names, _)| names)
        })
        .flat_map(|names| names.split(','))
        .filter_map(|name| name.split_whitespace().next().map(str::to_owned))
        .collect()
}

/// Runs the panel headless in an unclipped slot: what it did that no panel may, if anything. `reading` is given what
/// the kit's current revision would refuse in a panel held to an earlier one.
fn watch(dir: &std::path::Path, reading: &mut Option<String>) -> Result<Option<String>, String> {
    use deep_shell::ui::test::TestWindowExt as _;
    use deep_shell::ui::{prelude::FluentBuilder as _, *};

    struct Probe(Option<AnyView>);
    impl Render for Probe {
        fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
            div().size_full().relative().bg(rgb(0xffffff)).child(
                div()
                    .absolute()
                    .left(px(0.))
                    .top(px(0.))
                    .w(px(SLOT.0))
                    .h(px(SLOT.1))
                    .when_some(self.0.clone(), |slot, view| slot.child(view)),
            )
        }
    }

    let mut cx = crate::headless_context();
    let runtime = deep_app::new_runtime().map_err(|error| format!("it doesn't load: {error:#}"))?;
    let mut mounted = Err(String::new());
    let mut script = None;
    let (with, _) = cx.update(|cx| {
        open_window(crate::shell::window_options(), cx, |window, cx| {
            mounted = deep_app::mount_panel_unheld(&runtime, dir, window, cx)
                .inspect(|view| script = Some(view.clone()))
                .map(AnyView::from)
                .map_err(|error| format!("it doesn't load: {error:#}"));
            cx.new(|_| Probe(mounted.clone().ok()))
        })
        .expect("a window opens")
    });
    mounted?;
    let (without, _) = cx.update(|cx| {
        open_window(crate::shell::window_options(), cx, |_, cx| {
            cx.new(|_| Probe(None))
        })
        .expect("a window opens")
    });
    let focused = |cx: &mut HeadlessAppContext| {
        cx.update_window(with, |_, window, cx| {
            window.render_frame(cx);
            window.focused(cx)
        })
        .expect("the window draws")
    };
    let before = focused(&mut cx);
    for _ in 0..32 {
        cx.run_until_parked();
        cx.advance_clock(std::time::Duration::from_millis(16));
        cx.run_until_parked();
        focused(&mut cx);
    }
    let moved_unasked = script
        .as_ref()
        .is_some_and(|view| cx.update(|cx| view.read(cx).moved_unasked()));
    if moved_unasked || focused(&mut cx) != before {
        return Ok(Some("it moves focus without your gesture".into()));
    }
    let laid = script
        .as_ref()
        .map(|view| cx.update(|cx| view.read(cx).laid_out()))
        .unwrap_or_default();
    let (w, h) = (f64::from(SLOT.0), f64::from(SLOT.1));
    if let Some([x, y, ..]) = laid.into_iter().flatten().find(|[x, y, bw, bh]| {
        *bw > 0. && *bh > 0. && (*x < -1. || *y < -1. || x + bw > w + 1. || y + bh > h + 1.)
    }) {
        return Ok(Some(format!("it draws outside its panel, at ({x}, {y})")));
    }
    let held_to = deep_app::panel_rules::held_to(dir);
    if held_to < deep_app::panel_rules::REVISION {
        let found = script.map(|view| cx.update(|cx| deep_app::panel_rules::of_view(&view, cx)));
        *reading = found.into_iter().flatten().next().map(|found| {
            let current = deep_app::panel_rules::REVISION;
            format!(
                "held to revision {held_to}; revision {current} would refuse it: {}",
                found.text
            )
        });
    }
    cx.update_window(without, |_, window, cx| window.render_frame(cx))
        .expect("the window draws");
    let shot = cx
        .capture_screenshot(with)
        .map_err(|error| error.to_string())?;
    let blank = cx
        .capture_screenshot(without)
        .map_err(|error| error.to_string())?;
    let (shot, blank) = (crate::picture(shot), crate::picture(blank));
    let scale = crate::SCALE;
    let (w, h) = ((SLOT.0 * scale) as u32 + 2, (SLOT.1 * scale) as u32 + 2);
    let outside = shot
        .enumerate_pixels()
        .find(|(x, y, pixel)| (*x >= w || *y >= h) && blank.get_pixel(*x, *y) != *pixel);
    Ok(outside.map(|(x, y, _)| format!("it draws outside its panel, at device pixel ({x}, {y})")))
}

/// Where `word` stands in `text` as a whole word.
fn words_at(text: &str, word: &str) -> Vec<usize> {
    let alnum = |c: Option<char>| c.is_some_and(char::is_alphanumeric);
    text.match_indices(word)
        .map(|(at, _)| at)
        .filter(|&at| {
            !alnum(text[..at].chars().next_back()) && !alnum(text[at + word.len()..].chars().next())
        })
        .collect()
}

/// The row's word, as the table writes it or, lower-case, with a capital first letter.
fn shows(text: &str, word: &str) -> bool {
    let mut capital = word.to_owned();
    if let Some(first) = capital.get_mut(..1) {
        first.make_ascii_uppercase();
    }
    !words_at(text, word).is_empty() || !words_at(text, &capital).is_empty()
}

/// "sent back <n> of <m>".
fn has_round(text: &str) -> bool {
    text.match_indices("sent back ").any(|(at, found)| {
        let rest: Vec<&str> = text[at + found.len()..].split_whitespace().take(3).collect();
        matches!(rest.as_slice(), [n, "of", m, ..] if n.parse::<u64>().is_ok() && m.parse::<u64>().is_ok())
    })
}

/// A span of time: a number followed by s, min or h.
fn has_span(text: &str) -> bool {
    let words: Vec<&str> = text.split_whitespace().collect();
    words.windows(2).any(|pair| {
        pair[0].parse::<u64>().is_ok()
            && ["s", "min", "h"].contains(&pair[1].trim_end_matches(['.', ',']))
    })
}

/// The look's 16 terminal colors as the app's cell grid draws them, on the terminal's background (#1003).
pub struct TerminalColors {
    pub dark: bool,
}

impl deep_shell::ui::Render for TerminalColors {
    fn render(
        &mut self,
        _: &mut deep_shell::ui::Window,
        _: &mut deep_shell::ui::Context<Self>,
    ) -> impl deep_shell::ui::IntoElement {
        use deep_shell::ui::{div, InteractiveElement as _, ParentElement as _, Styled as _};
        div()
            .id("terminal-colors")
            .size_full()
            .child(deep_app::cells::look_colors_page(self.dark))
    }
}

/// The app's Connect prompt (#210) over the drum pad's port, before you click Connect or after it opens.
pub struct ConnectPrompt {
    pub open: bool,
}

impl deep_shell::ui::Render for ConnectPrompt {
    fn render(
        &mut self,
        window: &mut deep_shell::ui::Window,
        _: &mut deep_shell::ui::Context<Self>,
    ) -> impl deep_shell::ui::IntoElement {
        use deep_shell::ui::{div, InteractiveElement as _, ParentElement as _, Styled as _};
        let chrome = deep_app::chrome::of(window);
        div()
            .id("connect-prompt")
            .size_full()
            .flex()
            .items_center()
            .justify_center()
            .bg(chrome.ground)
            .child(deep_app::connect::prompt_card(
                &deep_app::connect::fixture(),
                self.open,
                window,
            ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_app::panel_tree::{Node, Value as Op};

    fn handles(ids: &[&str]) -> Vec<String> {
        ids.iter().map(|id| format!("ask:{id}")).collect()
    }

    #[test]
    fn equal_rows_pass_and_each_fault_names_a_wrong_ask() {
        let want = handles(&["A", "B", "C"]);
        assert!(needs_you(&want, &want).pass);
        assert_eq!(
            needs_you(&handles(&["A", "B"]), &want).names.as_deref(),
            Some("ask:C")
        );
        assert_eq!(
            needs_you(&handles(&["A", "B", "C", "Z"]), &want)
                .names
                .as_deref(),
            Some("ask:Z")
        );
        assert_eq!(
            needs_you(&handles(&["C", "B", "A"]), &want)
                .names
                .as_deref(),
            Some("ask:A")
        );
    }

    #[test]
    fn a_repeated_row_is_named_too() {
        let want = handles(&["A", "B", "C"]);
        let verdict = needs_you(&handles(&["A", "A", "B", "C"]), &want);
        assert!(!verdict.pass);
        assert_eq!(verdict.names.as_deref(), Some("ask:B"));
    }

    fn node(id: Option<&str>, ops: Vec<(&'static str, &str)>, children: Vec<Node>) -> Node {
        Node {
            kind: "div",
            ops: id
                .map(|id| ("id", id))
                .into_iter()
                .chain(ops)
                .map(|(op, value)| (op, Op::Text(value.to_owned())))
                .collect(),
            children,
            text: None,
        }
    }

    #[test]
    fn a_row_holding_a_control_of_its_own_names_its_ask_and_a_pressable_row_alone_does_not() {
        let row = |id, inner| node(Some(id), vec![("role", "button")], inner);
        let plain = node(
            None,
            vec![],
            vec![row("ask:A", vec![]), row("ask:B", vec![])],
        );
        assert_eq!(answered_off_card(&plain), None);
        let approve = node(Some("approve"), vec![("role", "button")], vec![]);
        let own = node(
            None,
            vec![],
            vec![row("ask:A", vec![]), row("ask:B", vec![approve])],
        );
        assert_eq!(answered_off_card(&own).as_deref(), Some("ask:B"));
    }

    #[test]
    fn a_kit_reading_beside_a_running_app_leaves_it_refreshing_only_its_own_panels() {
        use deep_app::views::{Layout, LINE, SIDEBAR};

        let mut cx = crate::headless_context();
        let runtime = deep_app::new_runtime().unwrap();
        let layout = Layout {
            sidebar: SIDEBAR.into(),
            center: vec!["shell:deepbuild-panel/home".to_owned()],
            active: 0,
            line: LINE.into(),
            needs_you: deep_app::views::NEEDS_YOU.into(),
        };
        let home = crate::panel_dir("338-home");
        cx.update(|cx| {
            crate::shell::open_shell(&layout, cx, |window, cx| {
                std::mem::forget(
                    deep_app::mount_panel_unheld(&runtime, &home, window, cx).unwrap(),
                );
            })
        });
        assert!(needs_you_view(&crate::panel_dir("338-needs-you")).pass);
        cx.update(deep_app::refresh_panels);
        std::mem::forget(runtime);
    }
}
