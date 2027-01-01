//! The app on gpui-kit. A panel runs in deep-panel-runtime's guest (#4375) and imports only `@deepbuild/panel`, DeepBuild's
//! own module (#1425, [`panel_module`]), which also serves the `deepbuild` module's recorded quotes under the `spike`
//! feature. It has no network, files, programs or storage.
//!
//! Issue #338 adds the app's shell with its shipped views as dock panels ([`views`]), the fixture
//! record and inbox projection they draw ([`events`]), the canvas as a registered component
//! ([`canvas`]), and `needs_you` in the `deepbuild` module, which reads the one record reader (#1459).
//!
//! Issue #1172: the shell is the app's window. #337's spike window is no part of the shipped binary: `spike` is built
//! only for the suites that keep its proof, behind the feature of that name.

// A release build refuses the planted programs' feature (#1408).
#[cfg(all(feature = "env-plants", not(debug_assertions)))]
compile_error!("the env-plants feature is for test builds only, never a release build");

pub mod actions;
pub mod address;
mod agents;
pub mod answer;
pub mod arming;
mod axes;
pub mod bound;
pub mod canvas;
#[cfg(feature = "canvas-fixture")]
pub mod canvas_fixture;
pub mod card;
pub mod cells;
pub mod chrome;
#[cfg(feature = "chrome-fixture")]
pub mod chrome_fixture;
pub mod chrome_fx;
pub mod chrome_gallery;
#[cfg(all(feature = "chrome-fixture", target_os = "macos"))]
pub mod chrome_record;
#[cfg(all(feature = "chrome-fixture", target_os = "macos"))]
pub mod chrome_scene;
pub mod codes;
pub mod commands;
pub mod confirm;
pub mod connect;
#[cfg(all(feature = "contact-sheet", target_os = "macos"))]
pub mod contact_sheet;
/// #2403: the app's own words, one table per language by key.
pub mod copy;
mod decided;
pub mod device;
mod diff;
pub mod doctor;
pub mod empties;
#[cfg(feature = "fixtures")]
pub mod events;
pub mod find;
pub mod footprint;
pub mod frame;
pub mod gpu_view;
mod handed;
#[cfg(all(feature = "hdr-fixture", target_os = "macos"))]
pub mod hdr_fixture;
#[cfg(target_os = "macos")]
pub mod hdr_layer;
pub mod hosted;
pub mod hub;
#[cfg(unix)]
pub mod hub_down;
pub mod icons;
/// #1486: chrome thumbnails through the one image service.
pub mod images;
pub mod installed;
/// #1606: the device key in the OS secret store.
mod keystore;
pub mod kinds;
mod lines;
pub mod list;
pub mod lit_chrome;
#[cfg(all(feature = "chrome-fixture", target_os = "macos"))]
pub mod lit_live;
mod local_time;
pub mod notice;
pub mod notify;
pub mod open;
pub mod opened;
mod pages;
#[cfg(feature = "panel-check")]
pub mod panel_check;
#[cfg(feature = "panel-check")]
mod panel_guest;
#[cfg(feature = "panel-check")]
pub mod panel_keys;
pub mod panel_module;
#[cfg(feature = "panel-check")]
mod panel_panes;
pub mod panel_rules;
pub mod panel_tree;
pub mod panel_values;
pub mod pictures;
pub mod plain;
pub mod question;
mod reached;
pub mod record;
mod rows;
pub mod rules;
/// #3232: the window's one polite live region, and what it says.
pub mod said;
/// #2494: a 3D writer layer in the canvas panel, drawn through a GPU-layer view.
pub mod scene_view;
pub mod script_panel;
// Issue #1498: select and copy the text the window draws.
pub mod select;
pub mod setup;
mod shifts;
mod shipped_views;
pub mod show;
pub mod shown;
pub mod single;
mod sourced;
#[cfg(feature = "spike")]
pub mod spike;
pub mod states;
pub mod text;
pub mod title_bar;
mod viewer;
pub use viewer::code as key_code;
pub mod views;
pub mod welcome;
pub mod words;

use std::{path::Path, rc::Rc, sync::atomic::AtomicU64};

use deep_shell::ui::*;

pub mod trusted_input;
pub mod unread;
pub mod update;

pub mod capture;

/// Issue #498: the camera and microphone, live, through the OS permission and the held control.
#[cfg(target_os = "macos")]
pub mod devices;

#[cfg(target_os = "macos")]
pub mod color;

#[cfg(target_os = "macos")]
pub mod pads;

pub mod brand;

#[cfg(feature = "spike")]
pub use spike::{
    menu_bar_title, report_html, sessions, waiting_count, write_report, Session, SessionState,
    Spike, SESSION_COUNT,
};

/// #337's recording. Issue #1454: it left the shipped module with the spike; the panel check and the replica keep it (#4375).
#[cfg(any(feature = "spike", feature = "panel-check", feature = "fixtures"))]
const QUOTES: &str = include_str!("../fixtures/quotes.json");

/// One recorded stock: its symbol, name and prices, one per tick.
#[cfg(any(feature = "spike", feature = "panel-check", feature = "fixtures"))]
#[derive(Clone, Debug, PartialEq)]
pub struct Stock {
    pub symbol: String,
    pub name: String,
    pub prices: Vec<f64>,
}

/// The recording grouped by symbol, in the order the symbols first appear.
#[cfg(any(feature = "spike", feature = "panel-check", feature = "fixtures"))]
pub fn stocks() -> Vec<Stock> {
    let raw: serde_json::Value =
        serde_json::from_str(QUOTES).expect("the recorded quotes are valid JSON");
    let mut stocks: Vec<Stock> = Vec::new();
    for row in raw["quotes"].as_array().expect("a quotes array") {
        let symbol = row["symbol"].as_str().expect("a symbol");
        let price = row["price"].as_f64().expect("a price");
        match stocks.iter_mut().find(|stock| stock.symbol == symbol) {
            Some(stock) => stock.prices.push(price),
            None => stocks.push(Stock {
                symbol: symbol.to_owned(),
                name: row["name"].as_str().unwrap_or(symbol).to_owned(),
                prices: vec![price],
            }),
        }
    }
    stocks
}

/// What the menu bar says, its item's name and tooltip: while setup hasn't finished, that it didn't, never a number
/// (#1002); then what the app can't reach (#994), the hub with since when, as the list says it (#2026), and before the
/// hub has answered, that it isn't answering; else the one count sentence (#1455).
pub fn menu_bar_line() -> String {
    menu_bar().line
}

#[derive(Clone, Debug, PartialEq)]
pub struct MenuBar {
    pub line: String,
    pub number: Option<usize>,
    pub answering: bool,
}

impl MenuBar {
    pub fn drawn(&self) -> String {
        if plain::planted("menu-bar-draws-sentence") {
            return self.line.clone();
        }
        self.number.map(count_drawn).unwrap_or_default()
    }
}

fn count_drawn(count: usize) -> String {
    if count > 99 {
        copy::text("lib.over_99").to_owned()
    } else {
        count.to_string()
    }
}

pub fn menu_bar() -> MenuBar {
    let reach = notify::reach();
    let answering = record::connected() && !reach.hub_down;
    let says = |line: String| MenuBar {
        line,
        number: None,
        answering,
    };
    let counts = |count: usize| MenuBar {
        line: views::asks_need_you(count),
        number: Some(count),
        answering,
    };
    // #2026's planted menu bar keeps the last count it read while the hub isn't answering, as if live.
    if reach.hub_down && setup::count().is_none() && !plain::planted("hub-down-keeps-count") {
        return says(empties::Empty::Unreachable { since: reach.since }.words("", views::now()));
    }
    match setup::count() {
        Some(line) => says(line.to_owned()),
        None if plain::planted("count-carries-instruction") && reach.notice().is_some() => {
            MenuBar {
                line: format!(
                    "{} · {}",
                    views::asks_need_you(views::count()),
                    reach.notice().unwrap_or_default()
                ),
                ..counts(views::count())
            }
        }
        None if plain::planted("count-gives-way-to-notice") && reach.notice().is_some() => says(
            reach
                .notice()
                .unwrap_or_default()
                .split(':')
                .next()
                .unwrap_or_default()
                .to_owned(),
        ),
        None if record::older().is_some() => says(copy::text("lib.hub_older").to_owned()),
        None if !record::connected() && !reach.hub_down => {
            says(copy::text("notify.hub_down").to_owned())
        }
        // #2026's planted menu bar counts sessions, not asks.
        None if plain::planted("menu-bar-counts-sessions") => {
            counts(record::with_view(|view| view.table().every_session().len()).unwrap_or(0))
        }
        // #2028's planted menu bar adds the list's unread rows to the asks.
        None if plain::planted("menu-bar-adds-unread") => {
            counts(views::count() + list::unread_rows())
        }
        None => counts(views::count()),
    }
}

/// The rebuilds this process's panels have taken.
pub static REBUILDS: AtomicU64 = AtomicU64::new(0);

/// The inbox projection's list for Needs you, as any panel reads it: the rows oldest first, each open ask's handle and
/// question in that order (so a view keys a row by its ask and draws its question, never the handle, #1459), which of
/// them are folded or in Later, and the asks that left the list. It reads the one record reader, which holds the hub's
/// record in the app and the fixture's in a replica, so a panel gets the same answer in both (#1459).
fn needs_you() -> Result<serde_json::Value, String> {
    if let Some(pushed) = pushed("needs_you") {
        return pushed;
    }
    // The rows are those Needs you draws: an ask waiting for its batch isn't one (#22).
    let (log_pos, inbox, open) = record::with_view(|view| {
        let open: Vec<serde_json::Value> = view.panel_asks().into_iter().cloned().collect();
        (view.log_pos, view.inbox.clone(), open)
    })
    .ok_or_else(|| crate::copy::text("panels.unread").to_owned())?;
    let text =
        |row: &serde_json::Value, key: &str| row[key].as_str().unwrap_or_default().to_owned();
    // Needs you's order (#1462): open asks oldest first, those put off with Later after them until they come back.
    let now = views::now();
    let later = |row: &serde_json::Value| {
        row["status"] == "later" && row["until"].as_u64().is_none_or(|until| until > now)
    };
    let mut open = open;
    open.sort_by_key(|row| later(row));
    let handles = |rows: &[serde_json::Value], keep: &dyn Fn(&serde_json::Value) -> bool| {
        rows.iter()
            .filter(|row| keep(row))
            .map(|row| serde_json::Value::String(text(row, "ask")))
            .collect::<Vec<_>>()
    };
    let asks: Vec<serde_json::Value> = open
        .iter()
        .map(|row| serde_json::json!({ "handle": text(row, "ask"), "question": text(row, "question") }))
        .collect();
    Ok(serde_json::json!({
        "now": views::now(),
        "log_pos": log_pos,
        "rows": handles(&open, &|_| true),
        "asks": asks,
        "folded": handles(&open, &|row| row["status"] == "folded"),
        "later": handles(&open, &|row| row["status"] == "later"),
        "superseded": handles(&inbox, &|row| row["outcome"] == "superseded"),
        "moot": handles(&inbox, &|row| row["outcome"] == "moot"),
        // The hub records no event for a hold yet, so only a replica's fixture names one (#1454), and the shipped
        // app, which has no fixture (#1457), names none.
        "held": held(),
    }))
}

/// The ask a replica's fixture holds, since the record has no event for a hold yet (#1457): none in a shipped build.
#[cfg(feature = "fixtures")]
pub(crate) fn held() -> Option<String> {
    views::current_state().and_then(|state| state.held.clone())
}

#[cfg(not(feature = "fixtures"))]
pub(crate) fn held() -> Option<String> {
    None
}

/// The sessions as the sidebar lists them, in its order, for a view replacing its rows (`session.row@1`): each one's
/// ID, which keys its row as `session:<id>`, its title, its state's words and status-map entry, and `asks`, the hub's
/// count of its open asks (#2018), from the one record reader (#1459).
fn sidebar_sessions() -> Result<serde_json::Value, String> {
    if let Some(pushed) = pushed("sessions") {
        return pushed;
    }
    record::with_view(|view| {
        let table = view.table();
        table
            .every_session()
            .into_iter()
            .map(|(id, title, _)| {
                let (words, entry) = table.row(&id, views::now());
                let asks = table.asks_of(&id);
                serde_json::json!({ "asks": asks, "id": id, "title": title, "words": words, "entry": entry })
            })
            .collect()
    })
    .ok_or_else(|| crate::copy::text("panels.unread").to_owned())
}

thread_local! {
    static PUSHED: std::cell::RefCell<Option<serde_json::Value>> = const { std::cell::RefCell::new(None) };
}

pub fn push_record(record: serde_json::Value) {
    PUSHED.with(|pushed| *pushed.borrow_mut() = Some(record));
}

/// What a panel reads of the app, sent with every ask: a name the app can't answer yet is null, which the panel's
/// read of it refuses.
pub fn record_for_host() -> serde_json::Value {
    let read = |value: Result<serde_json::Value, String>| value.unwrap_or_default();
    #[cfg_attr(
        not(any(feature = "spike", feature = "panel-check", feature = "fixtures")),
        allow(unused_mut)
    )]
    let mut record =
        serde_json::json!({ "needs_you": read(needs_you()), "sessions": read(sidebar_sessions()) });
    #[cfg(any(feature = "spike", feature = "panel-check", feature = "fixtures"))]
    {
        let interval: serde_json::Value = serde_json::from_str(QUOTES).expect("valid JSON");
        let symbols: Vec<serde_json::Value> = stocks()
            .into_iter()
            .map(|stock| serde_json::json!({ "symbol": stock.symbol, "name": stock.name, "prices": stock.prices }))
            .collect();
        record["quotes"] =
            serde_json::json!({ "interval_s": interval["interval_s"], "symbols": symbols });
    }
    // #358: a panel's script is a function of how many rebuilds it has taken.
    #[cfg(feature = "panel-check")]
    {
        record["rebuild_count"] = REBUILDS.load(std::sync::atomic::Ordering::Relaxed).into();
    }
    record
}

fn pushed(name: &str) -> Option<Result<serde_json::Value, String>> {
    PUSHED.with(|pushed| {
        pushed.borrow().as_ref().map(|record| match &record[name] {
            serde_json::Value::Null => Err(crate::copy::text("panels.unread").to_owned()),
            value => Ok(value.clone()),
        })
    })
}

/// The app's panel runtime. Each panel loads into a guest of its own, so this holds nothing: it stays so a caller
/// names where panels run.
pub struct Runtime;

pub fn new_runtime() -> anyhow::Result<Rc<Runtime>> {
    Ok(Rc::new(Runtime))
}

/// Registers the shipped views and the window's key handling, once: each init binds its keys again, and one Return in the
/// box then sent its words once per binding (#4710).
pub fn init(cx: &mut App) {
    views::register_views(cx);
    card::init();
    commands::init(cx);
    actions::init(cx);
    select::init(cx);
    // Chrome effects hold their still pose under macOS's Reduce Motion (#1436).
    #[cfg(target_os = "macos")]
    cx.set_reduce_motion(
        objc2_app_kit::NSWorkspace::sharedWorkspace().accessibilityDisplayShouldReduceMotion(),
    );
    #[cfg(target_os = "macos")]
    chrome::set_increased(
        objc2_app_kit::NSWorkspace::sharedWorkspace().accessibilityDisplayShouldIncreaseContrast(),
        cx,
    );
    chrome::set_scale(chrome::kept_scale().unwrap_or(chrome::ACTUAL), cx);
    // Tab with nothing focused goes to the window's first tab stop (#3233). The toolkit binds Tab under its root's
    // key context, which a window with no focus never reaches, so no key could reach a panel's press from there.
    cx.intercept_keystrokes(|event, window, cx| {
        let tab = event.keystroke.key == "tab" && !event.keystroke.modifiers.modified();
        if tab && window.focused(cx).is_none() {
            window.focus_next(cx);
            cx.stop_propagation();
        }
    })
    .detach();
}

/// Loads a panel directory's `main.js` and mounts its view. A panel loads nothing from the network: one whose
/// manifest lists a Git dependency is refused before it runs, so nothing is fetched (#326). A panel that imports the
/// toolkit, or a name off the panel catalog, is refused before it loads too (#1425). So is one whose first tree breaks
/// a rule of `panel@1`'s current revision (#3233): a press with no name or no key, or text under the ink floor on its
/// fill. A panel its installer recorded against an earlier revision still loads.
pub fn mount_panel(
    runtime: &Rc<Runtime>,
    dir: &Path,
    window: &mut Window,
    cx: &mut App,
) -> anyhow::Result<Entity<hosted::Hosted>> {
    mounted(runtime, dir, None, panel_rules::first_tree(dir), window, cx)
}

/// The check's load (#358): the panel loaded and mounted as [`mount_panel`] does, its first tree held to no
/// rule. A replica's `launch` loads a panel this way too: the UI check draws a panel to say what is wrong with it, a
/// control with no name among it, so the loader's refusal mustn't come first.
pub fn mount_panel_unheld(
    runtime: &Rc<Runtime>,
    dir: &Path,
    window: &mut Window,
    cx: &mut App,
) -> anyhow::Result<Entity<hosted::Hosted>> {
    mounted(runtime, dir, None, panel_rules::unheld, window, cx)
}

/// Mounts one of a view's pages (#366): the panel in `dir`, its script's `init` given `props.page`.
pub fn mount_page(
    runtime: &Rc<Runtime>,
    dir: &Path,
    page: &serde_json::Value,
    window: &mut Window,
    cx: &mut App,
) -> anyhow::Result<Entity<hosted::Hosted>> {
    mounted(runtime, dir, Some(page), panel_rules::unheld, window, cx)
}

fn mounted(
    _: &Rc<Runtime>,
    dir: &Path,
    page: Option<&serde_json::Value>,
    first: hosted::FirstCheck,
    _: &mut Window,
    cx: &mut App,
) -> anyhow::Result<Entity<hosted::Hosted>> {
    admit(dir)?;
    let name = dir.file_name().unwrap_or_default().to_string_lossy();
    hosted::mount(&name, dir, page, first, None, cx).map_err(anyhow::Error::msg)
}

/// Tells every mounted panel the record moved: each is asked again with the record and draws again.
pub fn refresh_panels(cx: &mut App) {
    hosted::refresh(cx);
}

/// The checks a panel passes before it runs.
pub(crate) fn admit(dir: &Path) -> anyhow::Result<()> {
    if let Some(dependency) = fetched_dependency(dir) {
        anyhow::bail!("{}", fetch_refusal(&dependency));
    }
    // #1425's planted loader skips the module check, as the merge base's did, and so does #326's planted kit.
    if !plain::planted("panel-load-unchecked") && !plain::planted("panel-kit-overlays-unchecked") {
        panel_module::check(dir).map_err(anyhow::Error::msg)?;
    }
    Ok(())
}

/// The first dependency a panel's manifest names. Every form a manifest takes, object or shorthand, fetches from a
/// repository, so any entry counts. A manifest that doesn't parse fetches nothing.
pub fn fetched_dependency(dir: &Path) -> Option<String> {
    // #358: a package's own manifest is read as well; what it asks for is never granted either way.
    ["gpui-shell.json", "package.json"].iter().find_map(|file| {
        let text = std::fs::read_to_string(dir.join(file)).ok()?;
        let manifest: serde_json::Value = serde_json::from_str(&text).ok()?;
        manifest["dependencies"].as_object()?.keys().next().cloned()
    })
}

/// Why a panel whose manifest fetches a dependency is refused.
pub fn fetch_refusal(dependency: &str) -> String {
    // copy-exception: a refusal reason the kit and the loader report, never drawn
    format!("its manifest lists the Git dependency {dependency}; a panel loads nothing from the network")
}

#[cfg(test)]
mod menu_bar_tests {
    #[test]
    fn the_menu_bar_draws_the_count_in_at_most_three_characters() {
        let drawn: Vec<String> = [0, 7, 99, 100, 4321]
            .into_iter()
            .map(super::count_drawn)
            .collect();
        assert_eq!(drawn, ["0", "7", "99", "99+", "99+"]);
    }
}
