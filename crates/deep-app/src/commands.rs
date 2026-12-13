//! Issue #366: ⌘K, and the pages and commands plug-in views add to it.
//!
//! A view registered with `deep.registerView` brings its pages, each opened with one parameter (a page per stock),
//! and its commands, each running one of its actions. ⌘K lists them by a query. Its order depends only on the query,
//! the entries registered and a recency list, which starts empty in a replica, so the same state ranks the same way
//! every time, and every entry is first for its exact name.

use std::{path::PathBuf, rc::Rc};

use crate::chrome::{sizes, Typed as _};
use deep_shell::ui::input::{Input, InputEvent, InputState};
use deep_shell::ui::prelude::FluentBuilder as _;
use deep_shell::ui::*;
use serde_json::{json, Value};

use crate::address::{Address, Place};
use crate::{chrome, copy};

const LOOKUP_POLL: std::time::Duration = std::time::Duration::from_millis(4);

// The keys that move ⌘K's selection: up and down.
actions!(deepbuild, [SelectUp, SelectDown]);

/// ⌘K's own keys while its query has them (#1462); its keys from the action table bind in [`crate::actions`].
pub fn init(cx: &mut App) {
    cx.bind_keys([
        KeyBinding::new("up", SelectUp, Some("Commands > Input")),
        KeyBinding::new("down", SelectDown, Some("Commands > Input")),
    ]);
}

thread_local! {
    /// The window's ⌘K, which a key or a menu item shows wherever focus is.
    static PALETTE: std::cell::RefCell<Option<WeakEntity<Palette>>> = const { std::cell::RefCell::new(None) };
}

/// Shows ⌘K over the window: on the preference words for ⌘, (#330), else on everything, its first hit selected.
pub fn show(preferences: bool, window: &mut Window, cx: &mut App) {
    let Some(palette) = PALETTE.with(|p| p.borrow().as_ref().and_then(WeakEntity::upgrade)) else {
        return;
    };
    let back = window.focused(cx);
    crate::card::let_go();
    palette.update(cx, |palette, cx| {
        palette.preferences = preferences;
        palette.show(back, window, cx)
    });
}

/// A view as `deep.registerView` gives it: its panel's folder, its pages and its ⌘K commands.
#[derive(Clone, Debug, PartialEq)]
pub struct View {
    pub name: String,
    pub panel: PathBuf,
    pub pages: Vec<Page>,
    pub commands: Vec<Command>,
}

/// A page that takes one parameter, with the values ⌘K offers for it.
#[derive(Clone, Debug, PartialEq)]
pub struct Page {
    pub name: String,
    pub param: String,
    pub values: Vec<String>,
}

/// A command that runs one of the view's actions.
#[derive(Clone, Debug, PartialEq)]
pub struct Command {
    pub name: String,
    pub action: String,
}

impl View {
    /// The view `{ name, pages, commands }` of the panel in `panel`.
    pub fn from_json(panel: PathBuf, view: &Value) -> Result<View, String> {
        let text = |v: &Value, what: &str| {
            v.as_str()
                .filter(|s| !s.is_empty())
                .map(str::to_owned)
                .ok_or_else(|| format!("a view's {what} is a string, not {v}"))
        };
        let list = |key: &str| view[key].as_array().cloned().unwrap_or_default();
        Ok(View {
            name: text(&view["name"], "name")?,
            panel,
            pages: list("pages")
                .iter()
                .map(|p| {
                    Ok(Page {
                        name: text(&p["name"], "page name")?, // copy-exception: a manifest error, for the log
                        param: text(&p["param"], "page param")?, // copy-exception: a manifest error, for the log
                        values: p["values"]
                            .as_array()
                            .map(|vs| {
                                vs.iter()
                                    .filter_map(Value::as_str)
                                    .map(str::to_owned)
                                    .collect()
                            })
                            .unwrap_or_default(),
                    })
                })
                .collect::<Result<_, String>>()?,
            commands: list("commands")
                .iter()
                .map(|c| {
                    Ok(Command {
                        name: text(&c["name"], "command name")?, // copy-exception: a manifest error, for the log
                        action: text(&c["action"], "command action")?, // copy-exception: a manifest error, for the log
                    })
                })
                .collect::<Result<_, String>>()?,
        })
    }
}

/// One thing ⌘K lists: a view's command, or one of its pages at one value of its parameter.
#[derive(Clone, Debug, PartialEq)]
pub enum Entry {
    Command {
        name: String,
        action: String,
    },
    /// A page the app ships or a session, by its address (#1454, #1460).
    Open {
        name: String,
        address: Address,
    },
    Page {
        name: String,
        panel: PathBuf,
        page: String,
        param: String,
        value: String,
    },
    /// A preference ⌘K answers by opening the box with its change drafted (#1998), found by its words too.
    Preference {
        name: String,
        words: &'static [&'static str],
    },
    /// An action of the table, shown with its key (#1462).
    Action {
        name: String,
    },
    Hit(Hit),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Hit {
    pub handle: String,
    pub address: Option<Address>,
    pub names_reference: bool,
    pub name: String,
    pub context: String,
}

fn hits_of(found: &Value) -> Vec<Hit> {
    let references_only = crate::plain::planted("commandk-references-only");
    found["hits"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|hit| !references_only || hit["by"] == "reference")
        .map(|hit| {
            let said = |key: &str| hit[key].as_str().unwrap_or_default().to_owned();
            let state = said("word");
            let about: Vec<String> = [
                said("title"),
                said("agent"),
                said("repo"),
                crate::states::shown(&state).to_owned(),
            ]
            .into_iter()
            .filter(|part| !part.is_empty())
            .collect();
            let context = said("context");
            Hit {
                handle: said("handle"),
                address: hit["address"].as_str().and_then(|a| a.parse().ok()),
                names_reference: hit["by"] == "reference",
                name: if about.is_empty() {
                    context.clone()
                } else {
                    format!("{} — {context}", about.join(" · "))
                },
                context,
            }
        })
        .collect()
}

impl Entry {
    /// What ⌘K shows: a command's name, or `<page>: <value>`.
    pub fn name(&self) -> &str {
        match self {
            Entry::Command { name, .. }
            | Entry::Page { name, .. }
            | Entry::Open { name, .. }
            | Entry::Preference { name, .. } => name,
            // An action's name is its identity; ⌘K shows and matches its words in the language shown (#2403).
            Entry::Action { name } => crate::actions::label(name),
            Entry::Hit(hit) => &hit.name,
        }
    }

    /// A page's `props.page`, as its panel's `init` gets it: `{ name, params: { <param>: <value> } }`.
    pub fn page_props(&self) -> Option<Value> {
        match self {
            Entry::Page {
                page, param, value, ..
            } => Some(json!({"name": page, "params": {param: value}})),
            Entry::Command { .. }
            | Entry::Open { .. }
            | Entry::Preference { .. }
            | Entry::Action { .. }
            | Entry::Hit(_) => None,
        }
    }
}

/// Every entry the views add, in the order they registered: each view's commands, then its pages by value.
pub fn entries(views: &[View]) -> Vec<Entry> {
    let mut out = Vec::new();
    for view in views {
        out.extend(view.commands.iter().map(|c| Entry::Command {
            name: c.name.clone(),
            action: c.action.clone(),
        }));
        for page in &view.pages {
            out.extend(page.values.iter().map(|value| Entry::Page {
                name: format!("{}: {value}", page.name),
                panel: view.panel.clone(),
                page: page.name.clone(),
                param: page.param.clone(),
                value: value.clone(),
            }));
        }
    }
    out
}

/// The entries matching `query`, in ⌘K's order (#1467): the exact name first, then the rest by how their words answer
/// the query's: a word prefix, initials in order, or a few typos, a preference's words counting too (#1998). Nothing
/// else is read, so the same query on the same state gives the same order.
pub fn rank<'a>(query: &str, entries: &'a [Entry], recent: &[String]) -> Vec<&'a Entry> {
    let query = {
        let mut folded = String::new();
        fold(query.trim(), &mut folded);
        folded
    };
    let short = query.chars().count() <= 1;
    let mut asked = Vec::new();
    word_ranges(&query, |from, to| {
        let text = &query[from..to];
        asked.push(Asked {
            text,
            chars: text.chars().collect(),
            spaceless: text.chars().any(spaceless),
        })
    });
    let (mut text, mut words, mut places) = (String::new(), Vec::new(), Vec::new());
    let mut ranked: Vec<_> = entries
        .iter()
        .enumerate()
        .filter_map(|(at, entry)| {
            let used = short
                .then(|| recent.iter().position(|r| r == entry.name()))
                .flatten()
                .unwrap_or(usize::MAX);
            text.clear();
            fold(entry.name(), &mut text);
            if query.is_empty() || text == query {
                return Some(((false, 0, used, 0, 0, at), entry));
            }
            let named = text.len();
            let main = text.rfind(':').map_or(0, |colon| colon + 1);
            if let Entry::Preference { words, .. } = entry {
                for word in *words {
                    text.push(' ');
                    fold(word, &mut text);
                }
            }
            words.clear();
            word_ranges(&text, |from, to| {
                words.push((from, to, from >= main && from < named))
            });
            let score = score(&asked, &text, &words, &mut places)?;
            let main = text[main..named].trim().chars().count();
            let name = text[..named].chars().count();
            Some(((true, -score, used, main, name, at), entry))
        })
        .collect();
    ranked.sort_by_key(|&(key, _)| key);
    ranked.into_iter().map(|(_, entry)| entry).collect()
}

struct Asked<'q> {
    text: &'q str,
    chars: Vec<char>,
    spaceless: bool,
}

fn fold(text: &str, into: &mut String) {
    if text.is_ascii() {
        let from = into.len();
        into.push_str(text);
        into[from..].make_ascii_lowercase();
    } else {
        for c in text.chars() {
            match c {
                'ς' => into.push('σ'),
                c => into.extend(c.to_lowercase()),
            }
        }
    }
}

fn spaceless(c: char) -> bool {
    matches!(c,
        '\u{0E00}'..='\u{0E7F}'
        | '\u{2E80}'..='\u{2FDF}'
        | '\u{3005}'..='\u{3007}'
        | '\u{3021}'..='\u{3029}'
        | '\u{3040}'..='\u{30FF}'
        | '\u{31F0}'..='\u{31FF}'
        | '\u{3400}'..='\u{4DBF}'
        | '\u{4E00}'..='\u{9FFF}'
        | '\u{F900}'..='\u{FAFF}'
        | '\u{FF66}'..='\u{FF9F}'
        | '\u{20000}'..='\u{3134F}')
}

fn word_ranges(text: &str, mut each: impl FnMut(usize, usize)) {
    let mut from = None;
    let mut step = |at: usize, inside: bool| match (inside, from) {
        (true, None) => from = Some(at),
        (false, Some(start)) => {
            each(start, at);
            from = None;
        }
        _ => {}
    };
    if text.is_ascii() {
        for (at, byte) in text.bytes().enumerate() {
            step(at, byte.is_ascii_alphanumeric());
        }
    } else {
        for (at, c) in text.char_indices() {
            step(at, spaceless(c) || c.is_alphanumeric());
        }
    }
    step(text.len(), false);
}

fn score(
    asked: &[Asked],
    text: &str,
    ranges: &[(usize, usize, bool)],
    places: &mut Vec<usize>,
) -> Option<i32> {
    let words = || {
        ranges
            .iter()
            .map(|&(from, to, main)| (&text[from..to], main))
    };
    let mut total = 1000;
    places.clear();
    for wanted in asked {
        let (points, place) = best(wanted, words)?;
        total += points - places.iter().filter(|&&had| had > place).count() as i32;
        places.push(place);
    }
    (!places.is_empty()).then_some(total)
}

fn best<'w, I: Iterator<Item = (&'w str, bool)>>(
    wanted: &Asked,
    words: impl Fn() -> I,
) -> Option<(i32, usize)> {
    let prefixed = words().enumerate().filter_map(|(place, (word, main))| {
        let hit = if wanted.spaceless {
            word.contains(wanted.text)
        } else {
            word.starts_with(wanted.text)
        };
        hit.then_some((if main { 10 } else { 9 }, place))
    });
    if let Some(found) = most(prefixed) {
        return Some(found);
    }
    if wanted.spaceless {
        return None;
    }
    let allowed = wanted.chars.len() / 8 + 1;
    initials(&wanted.chars, words(), true)
        .map(|place| (4, place))
        .or_else(|| initials(&wanted.chars, words(), false).map(|place| (3, place)))
        .or_else(|| {
            most(words().enumerate().filter_map(|(place, (word, _))| {
                typos(&wanted.chars, word, allowed).map(|errors| (3 - errors as i32, place))
            }))
        })
}

fn most(found: impl Iterator<Item = (i32, usize)>) -> Option<(i32, usize)> {
    found.reduce(|had, next| if next.0 > had.0 { next } else { had })
}

fn initials<'w>(
    wanted: &[char],
    words: impl Iterator<Item = (&'w str, bool)>,
    main_only: bool,
) -> Option<usize> {
    let mut first = None;
    let mut left = wanted;
    for (place, (word, main)) in words.enumerate() {
        if let Some((&c, rest)) = left.split_first() {
            if (main || !main_only) && word.starts_with(c) {
                first.get_or_insert(place);
                left = rest;
            }
        }
    }
    first.filter(|_| left.is_empty())
}

fn typos(wanted: &[char], word: &str, allowed: usize) -> Option<usize> {
    if wanted.len() < 2
        || !word.chars().take(2).any(|c| c == wanted[0])
        || word.chars().any(spaceless)
    {
        return None;
    }
    let (mut stack, mut heap) = ([0; 32], Vec::new());
    let column = if wanted.len() < stack.len() {
        &mut stack[..=wanted.len()]
    } else {
        heap.resize(wanted.len() + 1, 0);
        &mut heap[..]
    };
    for (errors, cell) in column.iter_mut().enumerate() {
        *cell = errors;
    }
    let mut least = wanted.len();
    for c in word.chars() {
        let mut diagonal = column[0];
        column[0] += 1;
        for i in 1..=wanted.len() {
            let left = column[i];
            column[i] = (diagonal + usize::from(wanted[i - 1] != c))
                .min(left + 1)
                .min(column[i - 1] + 1);
            diagonal = left;
        }
        least = least.min(column[wanted.len()]);
        if column.iter().all(|&errors| errors > allowed) {
            break;
        }
    }
    (least <= allowed).then_some(least)
}

/// Where the app keeps the names you opened from ⌘K, newest first: `{ "recent": [...] }` under the hub's root.
pub fn recency_file() -> PathBuf {
    crate::hub::root().join("app").join("recency.json")
}

/// The names a recency file holds, newest first; none when it can't be read.
pub fn read_recency(path: &std::path::Path) -> Vec<String> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|v| v["recent"].as_array().cloned())
        .map(|names| {
            names
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default()
}

/// What choosing an entry does: the app runs a command's action, and mounts a page's view, which `open` shows.
pub type Open = Rc<dyn Fn(&Entry, &mut Window, &mut App) -> Option<AnyView>>;

/// ⌘K: a query and the entries it ranks, over the shell.
pub struct Palette {
    entries: Vec<Entry>,
    recent: Vec<String>,
    query: Entity<InputState>,
    shown: bool,
    /// Shown by ⌘,: the preference entries alone while the query is empty (#1462).
    preferences: bool,
    /// The selected hit, by its place among those ranked: the first, until the arrows move it.
    selected: usize,
    /// Where focus goes back to once it hides: what had it before ⌘K.
    back: Option<FocusHandle>,
    open: Open,
    asked: u64,
    asking: String,
    found: Option<Found>,
    _changed: Subscription,
}

#[derive(Default)]
struct Found {
    hits: Vec<Hit>,
    nothing_names: Option<String>,
}

impl Palette {
    pub fn new(
        views: &[View],
        recent: Vec<String>,
        open: Open,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let query =
            cx.new(|cx| InputState::new(window, cx).placeholder(copy::text("commands.search")));
        let changed = cx.subscribe(&query, |this: &mut Self, _, event: &InputEvent, cx| {
            if matches!(event, InputEvent::Change) {
                this.selected = 0;
                this.find(cx);
                cx.notify();
            }
        });
        PALETTE.with(|p| *p.borrow_mut() = Some(cx.entity().downgrade()));
        let palette = Palette {
            entries: entries(views),
            recent,
            query,
            shown: false,
            preferences: false,
            selected: 0,
            back: None,
            open,
            asked: 0,
            asking: String::new(),
            found: None,
            _changed: changed,
        };
        palette.mount(cx);
        palette
    }

    /// What it lists from now on (#1454): the app learns its entries from the hub. Its pages are View's (#1462).
    pub fn set_entries(&mut self, entries: Vec<Entry>, cx: &mut Context<Self>) {
        self.entries = entries;
        self.mount(cx);
        let pages = self
            .entries
            .iter()
            .filter_map(|entry| match entry {
                Entry::Open { name, address } if address.place == Place::Page => {
                    Some((name.clone(), address.to_string()))
                }
                Entry::Page {
                    name, page, value, ..
                } => Some((
                    name.clone(),
                    Address {
                        place: Place::Page,
                        id: page.clone(),
                        parameter: Some(value.clone()),
                    }
                    .to_string(),
                )),
                _ => None,
            })
            .collect();
        crate::actions::set_pages(pages, cx);
        cx.notify();
    }

    /// Its pages are how `open` mounts `page/<name>/<value>` (#1460).
    fn mount(&self, cx: &mut App) {
        let (entries, open) = (self.entries.clone(), self.open.clone());
        crate::open::set_mount(
            Rc::new(move |name, value, window, cx| {
                let entry = entries.iter().find(|entry| {
                    matches!(entry, Entry::Page { page, value: v, .. }
                        if page == name && Some(v.as_str()) == value)
                })?;
                open(entry, window, cx)
            }),
            cx,
        );
    }

    /// What it lists: the entries it was given, the table's actions, each session by its task's title, each open ask
    /// by its question, in the order Needs you draws them (#1462), and each project by its name (#1461).
    fn listed(&self) -> Vec<Entry> {
        let actions = crate::actions::table().iter().map(|action| Entry::Action {
            name: action.name.clone(),
        });
        let sessions = crate::views::sidebar()
            .into_iter()
            .map(|(id, task, _)| Entry::Open {
                name: if task.is_empty() { id.clone() } else { task },
                address: Address::session(&id),
            });
        let asks = crate::views::open_asks()
            .into_iter()
            .map(|(handle, question)| Entry::Open {
                name: question,
                address: Address::ask(&handle),
            });
        let mut projects: Vec<Option<String>> = Vec::new();
        for session in &crate::list::read_now(crate::views::now()).1 {
            if !projects.contains(&session.project) {
                projects.push(session.project.clone());
            }
        }
        let projects = projects.into_iter().map(|project| Entry::Open {
            name: project
                .as_deref()
                .unwrap_or(copy::text(crate::list::NO_PROJECT))
                .to_owned(),
            address: Address::new(Place::Project, &crate::list::project_id(project.as_deref())),
        });
        self.entries
            .iter()
            .cloned()
            .chain(actions)
            .chain(sessions)
            .chain(asks)
            .chain(projects)
            .collect()
    }

    fn find(&mut self, cx: &mut Context<Self>) {
        let query = self.query.read(cx).value().trim().to_owned();
        if query == self.asking {
            return;
        }
        self.asking = query.clone();
        self.asked += 1;
        self.found = None;
        if query.is_empty() {
            return;
        }
        let asked = self.asked;
        let (sent, answer) = std::sync::mpsc::channel();
        if std::thread::Builder::new()
            .spawn(move || {
                let _ = sent.send(crate::hub::call_app("find.read", json!({"query": query})));
            })
            .is_err()
        {
            self.found = Some(Found::default());
            return;
        }
        cx.spawn(async move |palette, cx| {
            let found = loop {
                match answer.try_recv() {
                    Ok(found) => break found.unwrap_or_default(),
                    Err(std::sync::mpsc::TryRecvError::Empty) => {
                        cx.background_executor().timer(LOOKUP_POLL).await
                    }
                    Err(std::sync::mpsc::TryRecvError::Disconnected) => break Value::Null,
                }
            };
            let _ = palette.update(cx, |palette, cx| {
                if asked != palette.asked {
                    return;
                }
                palette.found = Some(Found {
                    hits: hits_of(&found),
                    nothing_names: found["none"].as_str().map(copy::hub),
                });
                cx.notify();
            });
        })
        .detach();
    }

    /// The hits for the query now, in ⌘K's order.
    fn ranked(&self, cx: &App) -> Vec<Entry> {
        let query = self.query.read(cx).value().to_string();
        let listed = self.listed();
        if self.preferences && query.trim().is_empty() {
            return listed
                .into_iter()
                .filter(|entry| match entry {
                    Entry::Preference { .. } => true,
                    Entry::Action { name } => PREFERENCE_ACTIONS.contains(&name.as_str()),
                    _ => false,
                })
                .collect();
        }
        let hits = self.found.iter().flat_map(|found| found.hits.iter());
        let (named, worded): (Vec<&Hit>, Vec<&Hit>) = hits.partition(|hit| hit.names_reference);
        named
            .into_iter()
            .map(|hit| Entry::Hit(hit.clone()))
            .chain(rank(&query, &listed, &self.recent).into_iter().cloned())
            .chain(worded.into_iter().map(|hit| Entry::Hit(hit.clone())))
            .collect()
    }

    /// Shows it with an empty query, its input focused; `back` takes focus again once it hides.
    pub fn show(&mut self, back: Option<FocusHandle>, window: &mut Window, cx: &mut Context<Self>) {
        self.shown = true;
        crate::card::covered(true, window, cx);
        self.back = back;
        self.selected = 0;
        self.query.update(cx, |query, cx| {
            query.set_value("", window, cx);
            query.focus(window, cx);
        });
        cx.notify();
    }

    fn hide(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.shown = false;
        crate::card::covered(false, window, cx);
        self.preferences = false;
        if let Some(back) = self.back.take() {
            window.focus(&back, cx);
        }
        cx.notify();
    }

    fn choose(&mut self, entry: Entry, window: &mut Window, cx: &mut Context<Self>) {
        if !matches!(entry, Entry::Hit(_)) {
            self.recent.retain(|name| name != entry.name());
            self.recent.insert(0, entry.name().to_owned());
        }
        self.hide(window, cx);
        let address = match &entry {
            // A command and a preference each open the box with their words drafted (#4437): neither is a page.
            Entry::Command { .. } | Entry::Preference { .. } => {
                (self.open)(&entry, window, cx);
                return;
            }
            Entry::Action { name } => {
                let name = name.clone();
                cx.defer_in(window, move |_, window, cx| {
                    crate::actions::run(&name, window, cx)
                });
                return;
            }
            // What needs you is its first ask, with its card (#1462); Needs you itself when nothing does.
            Entry::Open { address, .. } if *address == Address::page("needs-you") => {
                crate::views::open_asks()
                    .first()
                    .map_or_else(|| address.clone(), |(handle, _)| Address::ask(handle))
            }
            Entry::Open { address, .. } => address.clone(),
            Entry::Hit(hit) => {
                let Some(address) = hit.address.clone() else {
                    return;
                };
                crate::open::found(&hit.handle, &hit.context, cx);
                address
            }
            Entry::Page { page, value, .. } => Address {
                place: Place::Page,
                id: page.clone(),
                parameter: Some(value.clone()),
            },
        };
        crate::open::open(&address, window, cx).ok();
    }

    fn select(&mut self, by: isize, cx: &mut Context<Self>) {
        let count = self.ranked(cx).len();
        if count > 0 {
            self.selected = (self.selected as isize + by).clamp(0, count as isize - 1) as usize;
        }
        cx.notify();
    }
}

const PREFERENCE_ACTIONS: &[&str] = &["Keyboard shortcuts"]; // copy-exception: an action's identity; label() draws it

/// The key ⌘K shows beside an entry: an action's from the keymap, as a menu draws it (#1462).
fn shown_key(entry: &Entry) -> Option<String> {
    let Entry::Action { name } = entry else {
        return None;
    };
    // #1462's planted ⌘K writes the table's key as a hint, whatever the keymap says.
    let key = if cfg!(feature = "plant-written-key-hint") {
        crate::actions::table()
            .iter()
            .find(|a| a.name == *name)
            .and_then(|a| a.key.clone())
    } else {
        crate::actions::key(name)
    };
    key.map(|key| crate::actions::glyphs(&key))
}

impl Render for Palette {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if !self.shown {
            return div().id("commands");
        }
        let chrome = chrome::of(window);
        let query = self.query.read(cx).value().to_string();
        let ranked = self.ranked(cx);
        let selected = self.selected.min(ranked.len().saturating_sub(1));
        let none = self
            .found
            .as_ref()
            .filter(|_| ranked.is_empty() && !query.trim().is_empty())
            .map(|found| {
                found
                    .nothing_names
                    .clone()
                    .unwrap_or_else(|| copy::text("commands.no_match").to_owned())
            });
        div()
            .id("commands")
            .key_context("Commands")
            .absolute()
            .top(relative(0.1))
            .left_0()
            .right_0()
            .flex()
            .justify_center()
            .on_action(cx.listener(|this, _: &SelectUp, _, cx| this.select(-1, cx)))
            .on_action(cx.listener(|this, _: &SelectDown, _, cx| this.select(1, cx)))
            .capture_key_down(cx.listener({
                let chosen = ranked.get(selected).cloned();
                move |this, event: &KeyDownEvent, window, cx| {
                    if event.keystroke.key == "escape" {
                        this.hide(window, cx);
                        cx.stop_propagation();
                    } else if event.keystroke.key == "enter" {
                        // Return opens the selected entry, as a click on it does (#1460, #1462); the planted list takes
                        // a click alone.
                        if let Some(entry) = chosen
                            .clone()
                            .filter(|_| !cfg!(feature = "plant-commands-click-only"))
                        {
                            this.choose(entry, window, cx);
                        }
                        cx.stop_propagation();
                    }
                }
            }))
            .child(
                div()
                    .w(relative(0.5))
                    .flex_none()
                    .typed(sizes().body)
                    .p(sizes().space(1))
                    .flex()
                    .flex_col()
                    .gap(sizes().space(0))
                    .bg(chrome.raised)
                    .border(sizes().hairline)
                    .border_color(chrome.divider)
                    .rounded(sizes().radius)
                    .text_color(chrome.ink_primary)
                    .child(
                        div()
                            .flex_none()
                            .h(sizes().title.line + sizes().space(2))
                            .child(Input::new(&self.query)),
                    )
                    .children(none.map(|none| {
                        crate::views::observed("command-none")
                            .role(Role::Label)
                            .aria_label(none.clone())
                            .px(sizes().space(1))
                            .text_color(chrome.ink_secondary)
                            .child(none)
                    }))
                    .child(
                        crate::views::observed("command-list")
                            .role(Role::ListBox)
                            .aria_label(copy::text("commands.commands_and_pages"))
                            .flex_none()
                            // Half the window it opens at, before it scrolls.
                            .max_h(sizes().window.1 / 2.)
                            .overflow_y_scroll()
                            .flex()
                            .flex_col()
                            .children(ranked.into_iter().enumerate().map(|(at, entry)| {
                                let name = entry.name().to_owned();
                                let key = shown_key(&entry);
                                let id = match &entry {
                                    Entry::Hit(hit) => {
                                        ElementId::Name(format!("hit:{}", hit.handle).into())
                                    }
                                    _ => ("command", at).into(),
                                };
                                crate::views::observed(id)
                                    .role(Role::ListBoxOption)
                                    .aria_label(name.clone())
                                    .when_some(key.clone(), |hit, key| hit.aria_value(key))
                                    .aria_selected(at == selected)
                                    .h(sizes().space(4))
                                    .px(sizes().space(1))
                                    .flex()
                                    .items_center()
                                    .justify_between()
                                    .rounded(sizes().radius)
                                    .when(at == selected, |hit| hit.bg(chrome.selected))
                                    .hover(|style| style.bg(chrome.hover))
                                    .child(name)
                                    .children(key.map(|key| {
                                        div().text_color(chrome.ink_secondary).child(key)
                                    }))
                                    .on_click(cx.listener(move |this, _, window, cx| {
                                        this.choose(entry.clone(), window, cx)
                                    }))
                            })),
                    ),
            )
    }
}
