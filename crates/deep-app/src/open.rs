//! Issue #1460: the one `open`. A row's click, ⌘K, a notification, a `deepbuild://` link, `deep open`, a pop-out and the
//! replica's `open` all come here with an [`Address`], and this is the only place that selects the page shown,
//! presents an ask's card or moves the history. It opens and nothing else: it never answers, arms, confirms or
//! changes the record. What is open lives in one [`Selection`], a global, never a thread local.

use std::rc::Rc;

use deep_shell::ui::*;

use crate::address::{Address, Place};
use crate::views::{self, Kind, Regions, Shipped, Slot};
use crate::{copy, record, states};

/// How many opened addresses back and forward walk.
pub const HISTORY: usize = 50;

/// Mounts an installed view's page by its registered name, at a value of its parameter: the app's and the replica's.
pub type Mount = Rc<dyn Fn(&str, Option<&str>, &mut Window, &mut App) -> Option<AnyView>>;

/// What is open: the address shown, the ones opened before and after it, the page popped out and where pages go.
#[derive(Default)]
pub struct Selection {
    regions: Option<WeakEntity<Regions>>,
    window: Option<AnyWindowHandle>,
    opened: Vec<Address>,
    at: usize,
    popped: Option<(Address, Kind, AnyWindowHandle)>,
    pending: Option<AnyView>,
    mount: Option<Mount>,
    shown: Shown,
    shows: u64,
    /// Whether the window still opens where it opens (#1461): the first open ask, else the latest project, else the
    /// box alone. A layout that shows another page first doesn't.
    opens: bool,
    /// When the address shown was opened, by the views' clock.
    opened_at: u64,
    held: Option<Address>,
    clicked: Option<String>,
    found_lines: std::collections::HashMap<String, String>,
}

impl Global for Selection {}

fn selection(cx: &mut App) -> &mut Selection {
    cx.default_global::<Selection>()
}

/// The address the window shows, once one was opened.
pub fn current(cx: &App) -> Option<Address> {
    cx.try_global::<Selection>()?.shown.address.clone()
}

/// The session the page and the line draw, when a session's address is open.
pub fn opened_session(cx: &App) -> Option<String> {
    current(cx)
        .filter(|address| address.place == Place::Session)
        .map(|address| address.id)
}

/// Whether `window` is the one you're at: the key window, or a replica's, which stands for one (#1461).
fn key(window: &Window) -> bool {
    window.is_window_active() || crate::shown::forced().is_some()
}

/// The session whose page is open in the key window, which the notifier posts nothing for (#326) and the window
/// says instead (#3232): none when the window isn't key or shows another page.
pub fn looking_at(cx: &mut App) -> Option<String> {
    opened_session(cx).filter(|_| is_key(cx))
}

/// Whether the shell's window is the key one.
pub fn is_key(cx: &mut App) -> bool {
    let window = selection(cx).window;
    window.is_some_and(|window| {
        window
            .update(cx, |_, window, _| key(window))
            .unwrap_or(false)
    })
}

/// The shell's window, which the menu bar's items and the table's keys act in (#1462).
pub fn window(cx: &App) -> Option<AnyWindowHandle> {
    cx.try_global::<Selection>()?.window
}

/// Where the page region draws, once an address was opened (#1462).
pub fn shown_region(cx: &App) -> Option<Region> {
    cx.try_global::<Selection>()?.shown.region
}

pub fn shows(cx: &App) -> u64 {
    cx.try_global::<Selection>()
        .map_or(0, |selection| selection.shows)
}

/// The shipped page popped out into a window of its own.
pub fn popped(cx: &App) -> Option<Kind> {
    cx.try_global::<Selection>()?
        .popped
        .as_ref()
        .map(|(_, kind, _)| *kind)
}

/// The shell's regions and window, which pages open in.
pub fn set_shell(regions: &Entity<Regions>, window: AnyWindowHandle, cx: &mut App) {
    let selection = selection(cx);
    selection.regions = Some(regions.downgrade());
    selection.window = Some(window);
    selection.shown = Shown::default();
    selection.shows += 1;
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Door {
    Count,
    Dock,
    Launch,
}

impl Door {
    pub fn name(self) -> &'static str {
        match self {
            Door::Count => "count",
            Door::Dock => "dock",
            Door::Launch => "launch",
        }
    }
}

pub fn window_open(cx: &App) -> bool {
    window(cx).is_some_and(|window| cx.windows().contains(&window))
}

pub fn through(door: Door, reopen: &dyn Fn(&mut App), cx: &mut App) {
    if crate::plain::planted("stays-windowless") && !window_open(cx) {
        return;
    }
    cx.activate(true);
    let shown = window(cx).is_some_and(|window| {
        window
            .update(cx, |_, window, _| window.activate_window())
            .is_ok()
    });
    if !shown {
        reopen(cx);
    }
    if door == Door::Count && !crate::setup::needed() {
        let first = asked_first();
        if current(cx) != first {
            open_first_of(first, cx);
        }
    }
}

/// How an installed view's page mounts.
pub fn set_mount(mount: Mount, cx: &mut App) {
    selection(cx).mount = Some(mount);
}

/// Hands the next layout that names the extension slot its view.
pub fn place_extension(view: AnyView, cx: &mut App) {
    selection(cx).pending = Some(view);
}

/// The view the extension slot the layout makes now holds, and that slot as the one pages fill.
pub(crate) fn take_pending(cx: &mut App) -> Option<AnyView> {
    selection(cx).pending.take()
}

/// Whether `slot` is the one pages fill.
pub(crate) fn is_page_slot(slot: &Entity<Slot>, cx: &App) -> bool {
    cx.try_global::<Selection>()
        .and_then(|selection| selection.regions.as_ref()?.upgrade())
        .is_some_and(|regions| regions.read(cx).is_page(slot))
}

fn regions(cx: &mut App) -> Option<Entity<Regions>> {
    selection(cx)
        .regions
        .clone()
        .and_then(|regions| regions.upgrade())
}

/// Where a page draws: a shipped page's panel, the extension slot, or an ask's page with its card (#1461).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Region {
    Shipped(Kind),
    Slot,
    Ask,
}

/// The page region as it stands: where it draws, the address it shows, and what became of an address that showed
/// nothing of its own.
#[derive(Clone, Debug, Default)]
struct Shown {
    region: Option<Region>,
    address: Option<Address>,
    notice: Option<String>,
}

/// What the page `region` draws besides its own page, while it is the page region.
pub struct Page {
    /// The address it shows: its node's `id`, never drawn or spoken.
    pub address: Option<String>,
    /// What became of the address last asked for, when it showed nothing of its own.
    pub notice: Option<String>,
    /// The claim a session's page is at.
    pub claim: Option<String>,
    pub message: Option<(String, String)>,
}

pub fn found(handle: &str, line: &str, cx: &mut App) {
    selection(cx)
        .found_lines
        .insert(handle.to_owned(), line.to_owned());
}

pub(crate) fn at_labels(
    notice: Option<String>,
    claim: Option<String>,
    message: Option<(String, String)>,
) -> Div {
    let s = crate::chrome::sizes();
    let notice = notice.map(|notice| views::whole("open-notice", notice).py(s.space(0)));
    let claim = claim.map(|claim| {
        let id = ElementId::Name(format!("claim:{claim}").into());
        views::label(id, copy::fill("views.claim", &[&claim]))
    });
    let message = message.map(|(handle, line)| views::whole(ElementId::Name(handle.into()), line));
    div().w_full().flex_none().px(s.space(4)).child(
        div()
            .w_full()
            .max_w(s.lane)
            .mx_auto()
            .children(notice)
            .children(claim)
            .children(message),
    )
}

/// What `region` draws as the page region; none while another region is.
pub fn page_of(region: Region, cx: &App) -> Option<Page> {
    let selection = cx.try_global::<Selection>()?;
    let shown = &selection.shown;
    let at = shown
        .address
        .as_ref()
        .filter(|address| address.place == Place::Session)
        .and_then(|session| Some((session, session.parameter.clone()?)));
    let (claim, message) = match at {
        Some((_, claim)) if crate::address::ulid(&claim) => (Some(claim), None),
        Some((session, message)) => {
            let letters: String = session
                .id
                .chars()
                .filter(char::is_ascii_alphanumeric)
                .collect();
            let handle = format!("session:{letters}#{message}");
            let line = selection
                .found_lines
                .get(&handle)
                .cloned()
                .unwrap_or_else(|| copy::fill("open.message", &[&message]));
            (None, Some((handle, line)))
        }
        None => (None, None),
    };
    (shown.region == Some(region)).then(|| Page {
        address: shown.address.as_ref().map(Address::to_string),
        notice: shown.notice.clone(),
        claim,
        message,
    })
}

/// What an address opens on today's shell.
enum Target {
    /// A shipped page, by its kind.
    Shipped(Kind),
    /// An open ask: Needs you, with its card.
    Ask(String),
    /// An installed view's page.
    Page(AnyView),
    /// A project's page (#1461).
    Project,
    /// An ask that closed: the page shown, saying what closed it.
    Closed(String),
    /// Nothing the address names: what the window says instead.
    Gone(String),
}

fn no_match(text: &str) -> String {
    copy::fill("open.no_match", &[&text])
}

/// The pages an address can name by a shipped name: every shipped page but the list, its first section, the line and
/// a session's page, which have addresses of their own.
fn shipped(name: &str) -> Option<Kind> {
    Kind::every().find(|kind| {
        !matches!(
            kind,
            Kind::Sidebar | Kind::Line | Kind::Session | Kind::NeedsYou | Kind::Home
        ) && kind.name().strip_prefix("deepbuild/") == Some(name)
    })
}

/// What the window opens on (#1461): the first open ask, else the project with the latest activity. `None` before
/// the record is read, or with nothing in it.
pub fn opening() -> Option<Address> {
    opens_on(true)
}

fn opens_on(asks: bool) -> Option<Address> {
    let now = views::now();
    record::with_view(|view| {
        let (open, sessions) = crate::list::read(view, now);
        let open = if asks { open } else { Vec::new() };
        crate::list::opens_on(&open, &sessions)
    })
    .flatten()
}

fn waiting() -> Vec<crate::list::Ask> {
    let mut asks = crate::list::read_now(views::now()).0.clone();
    asks.retain(|ask| !matches!(ask.status.as_str(), "answered" | "closed"));
    asks
}

fn asked_first() -> Option<Address> {
    let first = waiting().into_iter().next();
    first.map(|ask| Address::ask(&ask.handle)).or_else(opening)
}

fn opens_first(address: &Address) -> bool {
    let named = matches!(address.id.as_str(), "needs-you" | "home");
    address.place == Place::Page && address.parameter.is_none() && named
}

pub(crate) fn first_of(address: &Address) -> Option<Address> {
    match address.id.as_str() {
        "needs-you" if opens_first(address) => asked_first(),
        "home" if opens_first(address) => opening(),
        _ => None,
    }
}

pub fn beside_asks(window: &mut Window, cx: &mut App) {
    open_or_home(opens_on(false), window, cx);
}

fn open_or_home(first: Option<Address>, window: &mut Window, cx: &mut App) {
    match first {
        Some(first) => {
            let _ = open(&first, window, cx);
        }
        None => show_page(Kind::Home, "home", window, cx),
    }
}

/// The session `id` names: that ID, or the one session whose ID starts with it, as a receipt shortens it (#1460).
fn session_of(id: &str) -> Option<String> {
    record::with_view(|view| {
        let sessions = view.table().sessions().to_vec();
        if sessions.iter().any(|s| s == id) {
            return Some(id.to_owned());
        }
        let mut starting = sessions
            .into_iter()
            .filter(|s| id.len() >= 8 && s.starts_with(id));
        match (starting.next(), starting.next()) {
            (Some(one), None) => Some(one),
            _ => None,
        }
    })
    .flatten()
}

/// Whether the record removed the session: its `session.archived`.
fn archived(id: &str) -> bool {
    let subject = format!("session:{id}");
    record::history()
        .iter()
        .any(|event| event["kind"] == "session.archived" && event["subject"] == subject.as_str())
}

/// What closed the ask, in words: the question, how it closed and to what, when and through what.
fn closed(events: &[serde_json::Value], handle: &str) -> Option<String> {
    let question = events
        .iter()
        .find(|event| event["kind"] == "ask.created" && states::handle(event) == handle)?["data"]
        ["question"]
        .as_str()
        .unwrap_or_default();
    if let Some(handed) = crate::handed::page(events, handle, question) {
        return Some(handed);
    }
    let [how, answer, at, through, receipt] = how_closed(events, handle)?;
    Some(copy::fill(
        "open.closed",
        &[&question, &how, &answer, &at, &through, &receipt],
    ))
}

pub(crate) fn how_closed(events: &[serde_json::Value], handle: &str) -> Option<[String; 5]> {
    let ask = events
        .iter()
        .find(|event| event["kind"] == "ask.created" && states::handle(event) == handle)?;
    let end = events
        .iter()
        .rev()
        .find(|event| states::closes(event, handle))?;
    let kind = end["kind"].as_str().unwrap_or_default();
    // The machine's word for how it closed is the core's text; the outcome it names has words of its own (#2029).
    let how = match kind {
        "decision.applied" => "decided",
        other => other.strip_prefix("ask.").unwrap_or(other),
    };
    let outcome = if kind == "decision.applied" {
        "decided_for_you"
    } else {
        how
    };
    let answer = crate::decided::answer(events, ask, end).map(|label| format!(" \"{label}\""));
    let at = end["ts"]
        .as_u64()
        .and_then(crate::states::clock_at)
        .map(|at| copy::fill("open.at", &[&at]))
        .unwrap_or_default()
        + &crate::reached::answered_by(events, handle)
            .map_or_else(String::new, |by| copy::fill("open.by", &[&by]));
    // A taste call answered where none of the pictures it judges was drawn says so (#3234); #3234's planted page reads it
    // as an answer from the card.
    let unseen = end["data"]["pictures"].as_array().is_some_and(|pictures| {
        !pictures.is_empty() && pictures.iter().all(|picture| picture["shown"] != true)
    }) && !crate::plain::planted("unseen-reads-as-card");
    let through = match (end["data"]["via"].as_str(), unseen) {
        (Some("card"), false) => copy::text("open.in_the_app").to_owned(),
        (Some("card"), true) => copy::text("open.in_the_app_unseen").to_owned(),
        (Some("inbox"), false) => copy::text("open.from_inbox").to_owned(),
        (Some("inbox"), true) => copy::text("open.from_inbox_unseen").to_owned(),
        (Some(via), false) => copy::fill("open.through", &[&via]),
        (Some(via), true) => copy::fill("open.through_unseen", &[&via]),
        (None, _) => String::new(),
    };
    // What the approved step did once it ran, from its call's own records (#2029).
    let receipt = crate::codes::receipt(events, handle)
        .map(|receipt| copy::fill("open.receipt", &[&receipt]))
        .unwrap_or_default();
    Some([
        crate::codes::outcome(outcome, &capital(how)),
        answer.unwrap_or_default(),
        at,
        through,
        receipt,
    ])
}

fn capital(word: &str) -> String {
    let mut chars = word.chars();
    chars
        .next()
        .map(|first| first.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

/// What `address` opens, and the address in full: a session's shortened ID is its whole ID.
fn resolve(address: &Address, window: &mut Window, cx: &mut App) -> (Target, Address) {
    let text = address.to_string();
    let mut full = address.clone();
    let target = match address.place {
        Place::Session => match session_of(&address.id) {
            Some(id) if archived(&id) => Target::Gone(copy::fill("open.archived", &[&text])),
            Some(id) => {
                full.id = id;
                Target::Shipped(Kind::Session)
            }
            None => Target::Gone(no_match(&text)),
        },
        Place::Ask => {
            let handle = format!("ask:{}", address.id);
            let events = record::history();
            let asked = events
                .iter()
                .any(|event| event["kind"] == "ask.created" && states::handle(event) == handle);
            if !asked {
                Target::Gone(no_match(&text))
            } else if states::is_open(&events, &handle)
                || matches!(
                    crate::kinds::hold(&events, &handle),
                    Some(crate::kinds::Hold::Waiting(_))
                )
                || crate::question::by_default(&events, &handle)
            {
                // An answered yes the hub still holds shows its card's receipt, counting down with Undo (#1101).
                Target::Ask(handle)
            } else {
                closed(&events, &handle)
                    .map_or_else(|| Target::Gone(no_match(&text)), Target::Closed)
            }
        }
        // Needs you and home are where the window opens (#1461): the first open ask, else the latest project.
        Place::Page if opens_first(address) => match first_of(address) {
            Some(first) => return resolve(&first, window, cx),
            None => Target::Shipped(Kind::Home),
        },
        Place::Page => match shipped(&address.id) {
            Some(kind) if address.parameter.is_none() => Target::Shipped(kind),
            _ if address.parameter.is_none() && views::page_named(&address.id).is_some() => {
                Target::Page(views::page_named(&address.id).expect("named just now"))
            }
            _ => {
                let mount = selection(cx).mount.clone();
                mount
                    .and_then(|mount| mount(&address.id, address.parameter.as_deref(), window, cx))
                    .map_or_else(|| Target::Gone(no_match(&text)), Target::Page)
            }
        },
        // A project's page, whatever it holds now: one with no session says so on its page (#1461).
        Place::Project => Target::Project,
    };
    (target, full)
}

/// Shows the shipped page `kind` in the page region, making it the first time.
fn select(kind: Kind, cx: &mut App) {
    if let Some(regions) = regions(cx) {
        regions.update(cx, |regions, cx| regions.show_kind(kind, cx));
    }
}

/// Shows the ask's page in the page region, making it the first time (#1461).
fn select_ask(cx: &mut App) {
    let Some(regions) = regions(cx) else {
        return;
    };
    regions.update(cx, |regions, cx| {
        if !regions.show_named(crate::card::ASK_PAGE, cx) {
            let page = cx.new(crate::card::AskPage::new);
            regions.add(std::sync::Arc::new(page), cx);
        }
    });
}

/// An installed view's page in the page region.
fn page(view: AnyView, cx: &mut App) {
    if let Some(regions) = regions(cx) {
        regions.update(cx, |regions, cx| regions.fill_page(view, cx));
    }
}

/// What the window says of an address that shows nothing of its own, on the page it shows, or on the home page when
/// it shows none yet. The history stays as it was.
fn say(words: String, window: &mut Window, cx: &mut App) -> Result<Address, String> {
    if selection(cx).shown.region.is_none() {
        select(Kind::Home, cx);
        selection(cx).shown.region = Some(Region::Shipped(Kind::Home));
        selection(cx).shows += 1;
    }
    selection(cx).shown.notice = Some(words.clone());
    window.refresh();
    cx.refresh_windows();
    Err(words)
}

/// Shows `address` without touching the history: the address in full, or what the window says instead.
fn show(address: &Address, window: &mut Window, cx: &mut App) -> Result<Address, String> {
    if let Some((popped, _, handle)) = &selection(cx).popped {
        if popped == address {
            let handle = *handle;
            let _ = handle.update(cx, |_, window, _| window.activate_window());
            return Ok(address.clone());
        }
    }
    let (target, full) = resolve(address, window, cx);
    // An address the window already shows changes nothing: no page selected again, no refresh (#1482).
    if let Target::Shipped(kind) = &target {
        let shown = &selection(cx).shown;
        if shown.address.as_ref() == Some(&full)
            && shown.region == Some(Region::Shipped(*kind))
            && shown.notice.is_none()
        {
            // #1482's planted setter notifies what the window shows without comparing it first.
            if crate::plain::planted("setter-skips-compare") {
                views::notify_session_page(cx);
            }
            return Ok(full);
        }
    }
    let (region, notice) = match target {
        Target::Shipped(kind) => {
            select(kind, cx);
            (Region::Shipped(kind), None)
        }
        Target::Ask(handle) => {
            select_ask(cx);
            crate::card::present_ask(&handle, window, cx);
            #[cfg(feature = "plant-open-writes-event")]
            plant_write(cx);
            (Region::Ask, None)
        }
        Target::Project => {
            select(Kind::Home, cx);
            (Region::Shipped(Kind::Home), None)
        }
        Target::Page(view) => {
            page(view, cx);
            (Region::Slot, None)
        }
        Target::Closed(words) => {
            select(Kind::Home, cx);
            (Region::Shipped(Kind::Home), Some(words))
        }
        Target::Gone(words) => return say(words, window, cx),
    };
    if selection(cx).shown.region != Some(region) {
        hand_keys(region, window, cx);
    }
    let changed = selection(cx).shown.address.as_ref() != Some(&full);
    selection(cx).shows += 1;
    selection(cx).shown = Shown {
        region: Some(region),
        address: Some(full.clone()),
        notice,
    };
    if changed {
        crate::find::close(window, cx);
        selection(cx).opened_at = views::now();
    }
    window.refresh();
    cx.refresh_windows();
    Ok(full)
}

/// The page region now draws `region`: what had the keyboard on the page it left, such as that ask's card, is drawn no
/// more, so a shipped page takes it, as F6 gives it the page, and ⌘[ and ⌘] reach it (#1460). The list and the box
/// keep it, since every page draws them, and an ask's card takes it at its next frame (#1462).
fn hand_keys(region: Region, window: &mut Window, cx: &mut App) {
    let Region::Shipped(kind) = region else {
        return;
    };
    // A narrow window hides the list behind the page it opened, so the list's keys go to the page (#1808).
    if (views::list_has_keys(window) && !views::narrow()) || crate::words::focused(window) {
        return;
    }
    let Some(regions) = regions(cx) else {
        return;
    };
    let keys = regions
        .read(cx)
        .page_named(kind.name(), cx)
        .map(|page| page.focus_handle(cx));
    if let Some(keys) = keys {
        window.focus(&keys, cx);
    }
}

/// Makes `address` the last address you opened, with nothing forward of it.
fn push(address: Address, cx: &mut App) {
    let selection = selection(cx);
    if selection.opened.get(selection.at) == Some(&address) {
        return;
    }
    if !selection.opened.is_empty() {
        selection.opened.truncate(selection.at + 1);
    }
    selection.opened.push(address);
    if selection.opened.len() > HISTORY {
        selection.opened.remove(0);
    }
    selection.at = selection.opened.len() - 1;
}

/// Opens `address`: shows its page, and it becomes the last address you opened. What the window shows: the address in
/// full, or what became of the one asked for.
pub fn open(address: &Address, window: &mut Window, cx: &mut App) -> Result<String, String> {
    let first = first_of(address);
    let ask = first.as_ref().unwrap_or(address).place == Place::Ask;
    let held = ask && !record::folded();
    selection(cx).clicked = None;
    selection(cx).held = held.then(|| address.clone());
    if held {
        return Ok(address.to_string());
    }
    // Something was opened: the window no longer opens on its own (#1461). What you open shows in a narrow window,
    // where the list hides behind the page; what the window opens on by itself leaves it showing what it showed (#1808).
    let yours = !std::mem::replace(&mut selection(cx).opens, false);
    if yours {
        views::show_page_region(true, cx);
    }
    let full = show(address, window, cx)?;
    push(full.clone(), cx);
    Ok(full.to_string())
}

/// Text from outside the window (a notification, a link, `deep open`, the replica): opened in the shell's window, or
/// refused whole when it is no address.
pub fn arrive(text: &str, cx: &mut App) -> Result<String, String> {
    let Some(window) = selection(cx).window else {
        return Err("No window is open".to_owned());
    };
    let text = text.trim().to_owned();
    window
        .update(cx, |_, window, cx| {
            window.activate_window();
            match text.parse::<Address>() {
                Ok(address) => open(&address, window, cx),
                Err(()) => say(no_match(&text), window, cx).map(|address| address.to_string()),
            }
        })
        .unwrap_or_else(|_| Err("No window is open".to_owned()))
}

/// A `deepbuild://` link, as the OS hands it to the app.
pub fn link(url: &str, cx: &mut App) -> Result<String, String> {
    if !url.starts_with(crate::address::SCHEME) {
        return Err(no_match(url));
    }
    let recorded = |address: Address| {
        matches!(address.place, Place::Ask | Place::Session) || opens_first(&address)
    };
    if !record_is_read() && url.trim().parse().is_ok_and(recorded) {
        click(url, cx);
        return Ok(url.to_owned());
    }
    arrive(url, cx)
}

pub fn clicked_link(url: &str, reopen: &dyn Fn(&mut App), cx: &mut App) {
    through(Door::Launch, reopen, cx);
    let _ = link(url, cx);
}

pub fn notification(tag: &str, reopen: &dyn Fn(&mut App), cx: &mut App) {
    through(Door::Launch, reopen, cx);
    click(tag, cx);
    open_clicked(cx);
}

fn click(what: &str, cx: &mut App) {
    selection(cx).held = None;
    selection(cx).clicked = Some(what.to_owned());
}

fn record_is_read() -> bool {
    record::read_yet() && record::folded()
}

fn open_clicked(cx: &mut App) {
    if !record_is_read() {
        return;
    }
    let Some(tag) = selection(cx).clicked.take() else {
        return;
    };
    if tag.starts_with(crate::address::SCHEME) {
        let _ = arrive(&tag, cx);
        return;
    }
    let of_it = |ask: &str| crate::actions::ask_session(ask) == tag;
    let mut delivered = crate::notify::reach().delivered.into_iter();
    let asked = delivered.find(|ask| of_it(ask)).or_else(|| {
        let asks = waiting().into_iter().filter(|ask| of_it(&ask.handle));
        asks.max_by_key(|ask| (ask.status != "later", ask.handle.clone()))
            .map(|ask| ask.handle)
    });
    let address = match asked {
        Some(ask) => Address::ask(&ask),
        None if tag.starts_with("ask:") => Address::page("home"),
        None => Address::session(&tag),
    };
    let _ = arrive(&address.to_string(), cx);
}

/// The planted row click (#1460): its session's page shown by setting the selection, without `open`.
#[cfg(feature = "plant-row-skips-open")]
pub fn skip_open(session: &str, window: &mut Window, cx: &mut App) {
    select(Kind::Session, cx);
    let address = Address::session(session);
    let selection = selection(cx);
    match selection.opened.get_mut(selection.at) {
        Some(here) => *here = address.clone(),
        None => selection.opened.push(address.clone()),
    }
    selection.shows += 1;
    selection.shown = Shown {
        region: Some(Region::Shipped(Kind::Session)),
        address: Some(address),
        notice: None,
    };
    window.refresh();
}

/// The planted `open` (#1460): through the app's hub connection it pastes one small PNG, which the hub keeps.
#[cfg(feature = "plant-open-writes-event")]
fn plant_write(cx: &mut App) {
    const PNG: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="; // copy-exception: a picture's bytes
    cx.background_spawn(async {
        let pasted = crate::hub::HubClient::app().and_then(|mut hub| {
            hub.call(
                "evidence.paste",
                serde_json::json!({ "bytes": PNG, "type": "png" }),
            )
        });
        if let Err(error) = pasted {
            eprintln!("deep-app: the planted paste didn't reach the hub: {error:?}");
        }
    })
    .detach();
}

/// Whether `address` still opens: a session the record removed leaves the history.
fn resolves(address: &Address) -> bool {
    match address.place {
        Place::Session => session_of(&address.id).is_some_and(|id| !archived(&id)),
        _ => true,
    }
}

/// ⌘[ and ⌘]: the address opened before or after this one, among those that still resolve; the rest leave.
pub fn walk(back: bool, window: &mut Window, cx: &mut App) {
    let selection = selection(cx);
    let (mut kept, mut before, mut here) = (Vec::new(), 0, false);
    for (index, address) in selection.opened.iter().enumerate() {
        if !resolves(address) {
            continue;
        }
        before += usize::from(index < selection.at);
        here |= index == selection.at;
        kept.push(address.clone());
    }
    let to = if back {
        before.checked_sub(1)
    } else {
        Some(before + usize::from(here)).filter(|to| *to < kept.len())
    };
    selection.opened = kept;
    selection.at = if here {
        before
    } else {
        before.saturating_sub(1)
    };
    let Some(to) = to else {
        return;
    };
    selection.at = to;
    let address = selection.opened[to].clone();
    views::show_page_region(true, cx);
    let _ = show(&address, window, cx);
}

/// Pops the shipped page at `address` out into a window of its own: its panel in the shell gives up its place, and
/// takes it back when that window closes. Opening the address again focuses that window.
pub fn pop_out(address: Address, kind: Kind, cx: &mut App) {
    let options = WindowOptions {
        // A square as tall as the window the app opens at (#1458).
        window_bounds: Some(WindowBounds::centered(
            None,
            size(
                crate::chrome::sizes().window.1,
                crate::chrome::sizes().window.1,
            ),
            cx,
        )),
        ..Default::default()
    };
    let opened = deep_shell::ui::open_window(options, cx, move |window, cx| {
        window.on_window_should_close(cx, |_, cx| {
            selection(cx).popped = None;
            selection(cx).shows += 1;
            cx.refresh_windows();
            true
        });
        cx.new(|cx| Shipped::popped(kind, cx))
    });
    if let Ok((handle, _)) = opened {
        selection(cx).popped = Some((address, kind, handle));
        selection(cx).shows += 1;
    }
    cx.refresh_windows();
}

/// Whether the window opens where it opens, as its layout says (#1461).
pub fn set_opens(opens: bool, cx: &mut App) {
    selection(cx).opens = opens;
}

/// Opens what the window opens on (#1461), once setup finished and the record is read, if the window still does: the
/// first open ask, else the latest project, else the page that is the box alone, its box focused.
pub fn open_first(window: &mut Window, cx: &mut App) {
    if !selection(cx).opens {
        return;
    }
    // First launch is its own page until Set up finishes; before the record is read, the home page says so.
    // #1100's planted app stays on the first-launch page after a Set up that works.
    if crate::setup::needed() || crate::plain::planted("stays-on-first-launch") {
        return show_page(Kind::Welcome, "welcome", window, cx);
    }
    let waits = selection(cx).clicked.is_some() || selection(cx).held.is_some();
    if !record::read_yet() || waits {
        return show_page(Kind::Home, "home", window, cx);
    }
    match opening() {
        Some(opening) => {
            let _ = open(&opening, window, cx);
        }
        None => {
            selection(cx).opens = false;
            show_page(Kind::Home, "home", window, cx);
            views::focus_box_next();
        }
    }
}

/// Shows the shipped page `kind` at `page/<name>`, without touching the history.
fn show_page(kind: Kind, name: &str, window: &mut Window, cx: &mut App) {
    let address = Address::page(name);
    if selection(cx).shown.address.as_ref() == Some(&address) {
        return;
    }
    select(kind, cx);
    selection(cx).shows += 1;
    selection(cx).shown = Shown {
        region: Some(Region::Shipped(kind)),
        address: Some(address),
        notice: None,
    };
    window.refresh();
}

/// The ask shown closed (#1461): the next open ask opens, else what the window opens on, and no row moves.
pub fn next(cx: &mut App) {
    open_first_of(opening(), cx);
}

fn open_first_of(first: Option<Address>, cx: &mut App) {
    let Some(window) = selection(cx).window else {
        return;
    };
    let _ = window.update(cx, |_, window, cx| open_or_home(first, window, cx));
}

pub fn focus_list(cx: &mut App) {
    let Some(window) = selection(cx).window else {
        return;
    };
    let _ = window.update(cx, |_, window, cx| views::focus_list(window, cx));
}

thread_local! {
    /// The unread row whose page is open, by the one unread rule (#1461).
    static READER: std::cell::RefCell<crate::unread::Reader> = std::cell::RefCell::default();
    /// #1461's planted app that reads a row drawn in the list: when each unread row was first drawn.
    // cache: entries one per unread row in the list, bytes those rows' IDs and first-drawn times
    static DRAWN: std::cell::RefCell<std::collections::HashMap<String, u64>> = std::cell::RefCell::default();
}

/// Time passed (#1461): the window opens where it opens once the record is read, or once Set up finished; and the row
/// whose page has been open a second while you're present reads as read.
pub fn tick(now: u64, cx: &mut App) {
    open_clicked(cx);
    let Some(window) = selection(cx).window else {
        return;
    };
    let _ = window.update(cx, |_, window, cx| {
        if let Some(held) = selection(cx).held.take() {
            let _ = open(&held, window, cx);
        }
        open_first(window, cx);
        let opened_at = selection(cx).opened_at;
        let unread = |row: &str| {
            record::with_view(|view| {
                view.table()
                    .row_of(row)
                    .filter(|r| r["unread"].as_bool() == Some(true))
                    .map(|r| r["since"].as_u64().unwrap_or(0))
            })
            .flatten()
        };
        let row = current(cx)
            .filter(|address| address.place == Place::Session)
            .map(|address| format!("session:{}", address.id))
            // #1461's planted app reads a change only on a page opened after it.
            .filter(|row| {
                unread(row).is_some_and(|since| {
                    !crate::plain::planted("read-needs-reopen") || since < opened_at
                })
            });
        let seen = crate::shown::seen(window);
        crate::card::look(window, seen, cx);
        let present = crate::unread::present(key(window), seen, views::last_input(), now);
        let due = READER.with(|reader| reader.borrow_mut().due(row.as_deref(), present, now));
        if let Some(row) = due {
            record::mark_read(&row);
        }
        crate::said::tick(now, key(window), cx);
        // #1461's planted app reads every row drawn in the list a second while you're present.
        if crate::plain::planted("read-when-drawn") {
            let drawn: Vec<String> = record::with_view(|view| {
                view.table()
                    .list()
                    .into_iter()
                    .filter(|r| r["unread"].as_bool() == Some(true))
                    .filter_map(|r| r["id"].as_str().map(str::to_owned))
                    .collect()
            })
            .unwrap_or_default();
            let due: Vec<String> = DRAWN.with(|seen| {
                let mut seen = seen.borrow_mut();
                seen.retain(|id, _| drawn.contains(id));
                drawn
                    .iter()
                    .filter(|id| {
                        let first = *seen.entry((*id).clone()).or_insert(now);
                        present && now >= first + crate::unread::READ_AFTER
                    })
                    .cloned()
                    .collect()
            });
            for row in due {
                record::mark_read(&row);
            }
        }
    });
}
