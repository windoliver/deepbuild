//! Issue #1998: the box at the foot of every page (#1461). You say a change in words; the hub drafts it as a proposed change,
//! approved on its question card in Needs you like any other ask, and the box says it was drafted and opens that card.
//! ⌘K's preference words open the box with their change drafted beside its current value, so there is no Settings
//! page to hunt for.
//!
//! Issue #1461: one box, at the foot of every page, the lane's width, 2 to 10 lines and then it scrolls. On an ask's
//! page it's the card's words: it answers that ask by the card's arming and input rules and never starts work, and its
//! send control says what the press does.

use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::Arc;

use deep_shell::ui::input::{InputEvent, Textarea, TextareaState};
use deep_shell::ui::prelude::FluentBuilder as _;
use deep_shell::ui::*;
use serde_json::{json, Value};

use crate::chrome::{self, sizes, Typed as _};
use crate::copy;
use crate::question::Target;
use crate::views::observed;
use crate::views::{control, Control};

/// Sends the box's words to the hub (`box.say`): the proposal and its ask, or `unread`, the one line why nothing was drafted.
pub type Say = Arc<dyn Fn(&str) -> Result<Value, String> + Send + Sync>;

const READ_AFTER: std::time::Duration = std::time::Duration::from_millis(250);

/// `box.say` through the app's own hub connection.
pub fn hub_say() -> Say {
    Arc::new(|words| {
        crate::hub::call_app("box.say", json!({ "words": words }))
            .map_err(|error| crate::hub::why(&error))
    })
}

/// What the box last heard back.
enum Said {
    Nothing,
    Drafted { ask: String, question: String },
    Unread(String),
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Read {
    Unknown,
    Change,
    Project,
    Known,
    Link,
    Question,
}

/// The box: your words, what a ⌘K preference word drafted them beside, and what came back.
pub struct WordsBox {
    input: Entity<TextareaState>,
    to: String,
    drafts: HashMap<String, String>,
    beside: Option<String>,
    given_back: bool,
    said: Said,
    say: Say,
    read: (String, Read),
    hint: bool,
    opening: Option<String>,
    sent: Option<Subscription>,
    sends: u64,
    _entered: Subscription,
}

fn steering(cx: &App) -> Option<String> {
    crate::open::opened_session(cx).filter(|_| crate::card::showing(cx).is_none())
}

fn words_to(cx: &App) -> String {
    use crate::address::{Address, Place};
    crate::open::current(cx)
        .filter(|open| matches!(open.place, Place::Ask | Place::Session))
        .map(|open| Address::new(open.place, &open.id).to_string())
        .unwrap_or_default()
}

fn link_in(words: &str) -> Option<String> {
    repo_key(words).filter(|_| !crate::plain::planted("link-as-new-project"))
}

fn is_request(words: &str) -> bool {
    let said = words.trim().to_lowercase();
    let mut said = said.split_whitespace();
    matches!(
        (said.next(), said.next()),
        (Some("please"), _)
            | (Some("can" | "could"), Some("you" | "we"))
            | (Some("will" | "would"), Some("you"))
    )
}

fn is_question(words: &str) -> bool {
    ((words.trim().ends_with('?') && !is_request(words)) || question_read(words).is_some())
        && !crate::plain::planted("question-as-new-project")
}

fn repo_key(url: &str) -> Option<String> {
    let url = url.trim();
    let rest = ["https://", "http://", "ssh://git@", "git@"]
        .iter()
        .find_map(|scheme| url.strip_prefix(scheme))?;
    let rest = rest.replacen(':', "/", usize::from(url.starts_with("git@")));
    let mut parts = rest.trim_end_matches('/').split('/');
    let host = parts.next()?.to_lowercase();
    let host = host.strip_prefix("www.").unwrap_or(&host);
    let (owner, name) = (parts.next()?, parts.next()?);
    let name = name.strip_suffix(".git").unwrap_or(name);
    let word = |s: &str| {
        !s.is_empty()
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c))
    };
    (["github.com", "gitlab.com", "codeberg.org"].contains(&host)
        && parts.next().is_none()
        && word(owner)
        && word(name))
    .then(|| format!("{host}/{owner}/{name}").to_lowercase())
}

fn checkouts() -> Vec<(String, String)> {
    crate::record::with_history(|events| {
        events
            .iter()
            .filter(|event| event["kind"] == "session.start")
            .filter_map(|event| {
                let project = event["project"].as_str().filter(|p| !p.is_empty())?;
                Some((
                    project.to_owned(),
                    event["data"]["worktree"].as_str()?.to_owned(),
                ))
            })
            .collect()
    })
}

fn project_at(link: &str, checkouts: &[(String, String)]) -> Option<String> {
    checkouts.iter().find_map(|(project, worktree)| {
        let origin = origin_of(std::path::Path::new(worktree))?;
        (repo_key(&origin).as_deref() == Some(link)).then(|| project.clone())
    })
}

fn origin_of(worktree: &std::path::Path) -> Option<String> {
    let dot = worktree.join(".git");
    let mut dir = if dot.is_dir() {
        dot
    } else {
        let linked = std::fs::read_to_string(&dot).ok()?;
        worktree.join(linked.strip_prefix("gitdir:")?.trim())
    };
    if let Ok(common) = std::fs::read_to_string(dir.join("commondir")) {
        dir = dir.join(common.trim());
    }
    let config = std::fs::read_to_string(dir.join("config")).ok()?;
    let mut origin = false;
    config.lines().map(str::trim).find_map(|line| {
        if line.starts_with('[') {
            origin = line == "[remote \"origin\"]";
            return None;
        }
        let (key, value) = line.split_once('=')?;
        (origin && key.trim() == "url").then(|| value.trim().to_owned())
    })
}

fn question_read(words: &str) -> Option<&'static str> {
    let said = words.trim().to_lowercase();
    let said: Vec<&str> = said
        .trim_end_matches(['?', '!', '.'])
        .split_whitespace()
        .collect();
    match said.join(" ").as_str() {
        "what did you learn" => Some("memory.list"),
        "what costs me most" => Some(crate::record::NUMBERS),
        _ => None,
    }
}

fn answer(read: Option<&str>, heard: &Value) -> String {
    let rows = |key: &str| heard[key].as_array().cloned().unwrap_or_default();
    match read {
        Some("memory.list") => {
            let lessons: Vec<String> = rows("lessons")
                .iter()
                .filter_map(|lesson| lesson["text"].as_str().map(crate::question::visible))
                .collect();
            if lessons.is_empty() {
                copy::text("words.learned_nothing").to_owned()
            } else {
                copy::fill("words.learned", &[&lessons.join("; ")])
            }
        }
        Some(crate::record::NUMBERS) => {
            let rows = rows("rows");
            let most = rows
                .iter()
                .filter(|row| row["id"] == "spend.usd")
                .filter_map(|row| Some((row["subject"].as_str()?, row["value"].as_f64()?)))
                .max_by(|a, b| a.1.total_cmp(&b.1));
            match most {
                Some((subject, usd)) => copy::fill(
                    "words.costs_most",
                    &[&part_named(subject), &format!("${usd:.2}")],
                ),
                None => copy::text("words.costs_nothing").to_owned(),
            }
        }
        _ => copy::text("words.questions").to_owned(),
    }
}

fn part_named(subject: &str) -> String {
    crate::record::with_history(|events| {
        events.iter().find_map(|event| {
            (event["kind"] == "task.created" && event["data"]["task_ref"] == subject)
                .then(|| {
                    event["data"]["title"]
                        .as_str()
                        .map(crate::question::visible)
                })
                .flatten()
        })
    })
    .unwrap_or_else(|| subject.to_owned())
}

fn read_words(words: &str) -> Read {
    match crate::hub::call_app("box.read", json!({ "words": words })) {
        Ok(reply) if reply["change"] == true => Read::Change,
        Ok(reply) if reply["change"] == false => Read::Project,
        _ => Read::Unknown,
    }
}

thread_local! {
    static BOX: RefCell<Option<WeakEntity<WordsBox>>> = const { RefCell::new(None) };
    /// The box's input's keys, which a snapshot reads as `box-draft` holding the keyboard (#1462).
    static KEYS: RefCell<Option<FocusHandle>> = const { RefCell::new(None) };
}

/// Puts the keyboard in the box (⌘N, F6): its words stay as they are.
pub fn focus(window: &mut Window, cx: &mut App) {
    let Some(entity) = BOX.with(|cell| cell.borrow().as_ref().and_then(WeakEntity::upgrade)) else {
        return;
    };
    crate::card::let_go();
    entity.update(cx, |this, cx| {
        this.input.update(cx, |input, cx| input.focus(window, cx));
        cx.notify();
    });
}

/// A printable key typed on a page: the box takes the keyboard and the key's text (#1462).
pub fn type_in(text: &str, window: &mut Window, cx: &mut App) {
    let Some(entity) = BOX.with(|cell| cell.borrow().as_ref().and_then(WeakEntity::upgrade)) else {
        return;
    };
    crate::card::let_go();
    let text = text.to_owned();
    entity.update(cx, |this, cx| {
        this.input.update(cx, |input, cx| {
            input.focus(window, cx);
            input.insert(text, window, cx);
        });
        cx.notify();
    });
}

/// The box's keys, once it's made.
pub(crate) fn keys() -> Option<FocusHandle> {
    KEYS.with(|keys| keys.borrow().clone())
}

/// Whether the box holds the keyboard in `window`.
pub fn focused(window: &Window) -> bool {
    KEYS.with(|keys| {
        keys.borrow()
            .as_ref()
            .is_some_and(|keys| keys.is_focused(window))
    })
}

impl WordsBox {
    pub fn new(say: Say, window: &mut Window, cx: &mut Context<Self>) -> Self {
        // Return sends, Shift-Return starts a line; on an ask's page Return sends nothing, since no key answers (#1462).
        let input = cx.new(|cx| {
            // #1461's planted box grows with its lines past 10.
            let most = if crate::plain::planted("box-grows-past-10") {
                100
            } else {
                10
            };
            TextareaState::new(window, cx)
                .auto_grow(2, most)
                .submit_on_enter(true)
        });
        let entered = cx.subscribe_in(
            &input,
            window,
            |this: &mut Self, input, event: &InputEvent, window, cx| match event {
                InputEvent::PressEnter { .. } if answering(cx).is_none() => this.send(window, cx),
                InputEvent::PressEnter { .. } => {
                    this.hint = !crate::plain::planted("return-silent-on-ask");
                    cx.notify();
                }
                InputEvent::Change => {
                    this.hint = false;
                    if this.beside.is_some() && input.read(cx).value().trim().is_empty() {
                        this.clear(window, cx);
                    }
                    if let Some(card) = answering(cx) {
                        let words = input.read(cx).value().to_string();
                        card.update(cx, |card, cx| card.type_words(&words, cx));
                    }
                    this.reread(cx);
                    cx.notify();
                }
                _ => {}
            },
        );
        BOX.with(|cell| *cell.borrow_mut() = Some(cx.entity().downgrade()));
        let keys = input.read(cx).focus_handle(cx);
        KEYS.with(|cell| *cell.borrow_mut() = Some(keys));
        WordsBox {
            input,
            to: words_to(cx),
            drafts: HashMap::new(),
            beside: None,
            given_back: false,
            said: Said::Nothing,
            say,
            read: (String::new(), Read::Unknown),
            hint: false,
            opening: None,
            sent: None,
            sends: 0,
            _entered: entered,
        }
    }

    fn steering(&self, cx: &App) -> Option<String> {
        steering(cx).filter(|_| self.beside.is_none())
    }

    fn reread(&mut self, cx: &mut Context<Self>) {
        let words = self.input.read(cx).value().trim().to_owned();
        if words == self.read.0 {
            return;
        }
        self.read = (words.clone(), Read::Unknown);
        if words.is_empty() || answering(cx).is_some() || self.steering(cx).is_some() {
            return;
        }
        if is_question(&words) {
            self.read.1 = Read::Question;
            return;
        }
        let link = link_in(&words);
        let checkouts = link.as_ref().map(|_| checkouts()).unwrap_or_default();
        cx.spawn(async move |this, cx| {
            cx.background_executor().timer(READ_AFTER).await;
            let asked = words.clone();
            if this
                .update(cx, |this, _| this.read.0 != asked)
                .unwrap_or(true)
            {
                return;
            }
            let read = cx
                .background_spawn(async move {
                    match link {
                        Some(link) => {
                            project_at(&link, &checkouts).map_or(Read::Link, |_| Read::Known)
                        }
                        None => read_words(&asked),
                    }
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                if this.read.0 == words {
                    this.read.1 = read;
                    cx.notify();
                }
            });
        })
        .detach();
    }

    fn clear(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.beside = None;
        let words = self.drafts.remove(&self.to).unwrap_or_default();
        self.given_back = !words.is_empty();
        self.input
            .update(cx, |input, cx| input.set_value(words, window, cx));
        self.reread(cx);
    }

    fn readdress(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let to = words_to(cx);
        if to == self.to {
            return;
        }
        let left = std::mem::replace(&mut self.to, to);
        if self.beside.take().is_none() {
            let words = self.input.read(cx).value().to_string();
            self.drafts.insert(left, words);
        }
        let words = self.drafts.remove(&self.to).unwrap_or_default();
        self.said = Said::Nothing;
        self.hint = false;
        self.read = (String::new(), Read::Unknown);
        self.input
            .update(cx, |input, cx| input.set_value(words.clone(), window, cx));
        if let Some(card) = answering(cx) {
            card.update(cx, |card, cx| card.type_words(&words, cx));
        }
        self.reread(cx);
    }

    fn taken(&mut self, to: &str, words: &str, window: &mut Window, cx: &mut Context<Self>) {
        if self.to != to {
            self.drafts
                .retain(|address, draft| address != to || draft.trim() != words);
        } else if self.input.read(cx).value().trim() == words {
            self.clear(window, cx);
        }
    }

    fn answered_on(
        &mut self,
        card: &Entity<crate::card::Card>,
        sent: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let to = self.to.clone();
        self.sent = Some(cx.subscribe_in(
            card,
            window,
            move |this, _, _: &crate::card::Sent, window, cx| {
                this.taken(&to, &sent, window, cx);
                this.sent = None;
            },
        ));
    }

    fn send(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let words = self.input.read(cx).value().trim().to_owned();
        if words.is_empty() {
            return;
        }
        if let Some(session) = self.steering(cx) {
            return self.steer(session, words, window, cx);
        }
        if let Some(link) = link_in(&words) {
            return self.open_repo(link, window, cx);
        }
        if is_question(&words) {
            return self.ask(words, window, cx);
        }
        let say = self.say.clone();
        let to = self.to.clone();
        cx.spawn_in(window, async move |this, cx| {
            let sent = words.clone();
            let heard = cx.background_spawn(async move { say(&sent) }).await;
            let _ = this.update_in(cx, |this, window, cx| {
                let accepted = matches!(&heard, Ok(reply) if reply["ask"].is_string() || reply["state"] == "working");
                this.said = match heard {
                    Ok(reply) if reply["ask"].is_string() => Said::Drafted {
                        ask: reply["ask"].as_str().unwrap_or_default().to_owned(),
                        question: reply["question"].as_str().unwrap_or_default().to_owned(),
                    },
                    // Words for a new project (#1342): its brief is being worked out, and its card comes to Needs you.
                    Ok(reply) if reply["state"] == "working" => Said::Unread(copy::fill(
                        "words.working_on_it",
                        &[&reply["heading"].as_str().unwrap_or_default()],
                    )),
                    Ok(reply) => Said::Unread(
                        reply["unread"]
                            .as_str()
                            .unwrap_or(copy::text("words.nothing_drafted"))
                            .to_owned(),
                    ),
                    Err(error) => Said::Unread(copy::fill("words.hub_didnt_take", &[&error])),
                };
                let waits = crate::plain::planted("draft-waits-for-click");
                if accepted && !waits {
                    this.taken(&to, &words, window, cx);
                }
                match &this.said {
                    Said::Drafted { ask, .. } if !waits => {
                        this.opening = Some(ask.clone());
                        this.open_drafted(window, cx);
                    }
                    _ => {}
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn open_drafted(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(ask) = self.opening.clone() else {
            return;
        };
        let handle = format!("ask:{}", ask.strip_prefix("ask:").unwrap_or(&ask));
        let asked = crate::record::with_history(|events| {
            events.iter().any(|event| {
                event["kind"] == "ask.created" && crate::states::handle(event) == handle
            })
        });
        if !asked {
            return;
        }
        self.opening = None;
        let address = crate::address::Address::ask(&ask);
        cx.defer_in(window, move |_, window, cx| {
            crate::open::open(&address, window, cx).ok();
        });
    }

    fn open_repo(&mut self, link: String, window: &mut Window, cx: &mut Context<Self>) {
        let checkouts = checkouts();
        cx.spawn_in(window, async move |this, cx| {
            let project = cx
                .background_spawn(async move { project_at(&link, &checkouts) })
                .await;
            let _ = this.update_in(cx, |this, window, cx| {
                match project {
                    Some(project) => {
                        this.said = Said::Nothing;
                        this.clear(window, cx);
                        let address =
                            crate::address::Address::new(crate::address::Place::Project, &project);
                        cx.defer_in(window, move |_, window, cx| {
                            crate::open::open(&address, window, cx).ok();
                        });
                    }
                    None => this.said = Said::Unread(copy::text("words.repo_not_built").to_owned()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn ask(&mut self, words: String, window: &mut Window, cx: &mut Context<Self>) {
        cx.spawn_in(window, async move |this, cx| {
            let read = question_read(&words);
            let heard = cx
                .background_spawn(async move {
                    match read {
                        Some(crate::record::NUMBERS) => {
                            crate::record::numbers().map_err(|error| crate::hub::why(&error))
                        }
                        Some(method) => crate::hub::call_app(method, json!({}))
                            .map_err(|error| crate::hub::why(&error)),
                        None => Ok(Value::Null),
                    }
                })
                .await;
            let _ = this.update_in(cx, |this, _, cx| {
                this.said = Said::Unread(match heard {
                    Ok(heard) => answer(read, &heard),
                    Err(error) => copy::fill("words.hub_didnt_take", &[&error]),
                });
                cx.notify();
            });
        })
        .detach();
    }

    fn steer(
        &mut self,
        session: String,
        words: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.sends += 1;
        let request = format!("box-{}-{}", crate::views::now(), self.sends);
        let to = self.to.clone();
        cx.spawn_in(window, async move |this, cx| {
            let text = words.clone();
            let heard = cx
                .background_spawn(async move {
                    crate::hub::call_app(
                        "session.note",
                        json!({ "session": session, "text": text, "request": request }),
                    )
                    .map_err(|error| crate::hub::why(&error))
                })
                .await;
            let _ = this.update_in(cx, |this, window, cx| {
                match heard {
                    Ok(taken) => {
                        this.taken(&to, &words, window, cx);
                        if this.to == to {
                            let said = if taken["waits"] == "next_prompt" {
                                "words.waits_for_prompt"
                            } else {
                                "words.steered"
                            };
                            this.said = Said::Unread(copy::text(said).to_owned());
                        }
                    }
                    Err(error) => {
                        this.said = Said::Unread(copy::fill("words.not_steered", &[&error]));
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}

/// The card whose page the box is on (#1461), when an ask's page is shown.
fn answering(cx: &App) -> Option<Entity<crate::card::Card>> {
    crate::card::showing(cx)
}

/// The preferences ⌘K lists, each with the words it is found by: there is no Settings page, so each opens the box.
pub const PREFERENCES: &[(&str, &[&str])] = &[(
    "Sounds", // copy-exception: a preference's identity; ⌘K draws preference_label
    &[
        "sound",
        "sounds",
        "mute",
        "unmute",
        "notifications",
        "settings",
    ],
)];

/// A preference's name as ⌘K draws it in the language shown (#2403); the English name stays its identity.
fn preference_label(name: &str) -> &str {
    match name {
        "Sounds" => copy::text("words.sounds"),
        _ => name,
    }
}

/// The English name of the preference ⌘K drew as `shown`.
fn preference_named(shown: &str) -> &str {
    PREFERENCES
        .iter()
        .map(|(name, _)| *name)
        .find(|name| *name == shown || preference_label(name) == shown)
        .unwrap_or(shown)
}

const DEAD_ENDS: &[(&str, &[&str], &str)] = &[
    (
        "Appearance", // copy-exception: planted wrong program
        &["theme", "font"],
        "The theme follows macOS's light or dark appearance, in the system font at its default size.", // copy-exception: planted wrong program
    ),
    (
        "Keys", // copy-exception: planted wrong program
        &["keys", "shortcuts"],
        "⌘K opens commands and pages; Return sends the box's words.", // copy-exception: planted wrong program
    ),
];

fn dead_ends() -> &'static [(&'static str, &'static [&'static str], &'static str)] {
    if cfg!(feature = "plant-dead-end-preferences") {
        DEAD_ENDS
    } else {
        &[]
    }
}

/// ⌘K's entries for the preferences.
pub fn preference_entries() -> Vec<crate::commands::Entry> {
    PREFERENCES
        .iter()
        .copied()
        .chain(dead_ends().iter().map(|(name, words, _)| (*name, *words)))
        .map(|(name, words)| crate::commands::Entry::Preference {
            name: preference_label(name).to_owned(),
            words,
        })
        .collect()
}

/// A preference's change drafted beside its current value: turning sounds off beside sounds being on, and so on.
/// The drafted words stay English: they are your words to the hub's box, which reads English sentences.
pub fn preference(name: &str) -> (&'static str, String) {
    if let Some((_, _, now)) = dead_ends().iter().find(|(dead, _, _)| *dead == name) {
        return ("", (*now).to_owned());
    }
    match preference_named(name) {
        "Sounds" if crate::hub::sounds_on() => (
            "turn sounds off", // copy-exception: words the hub's box reads, sent as your words
            copy::text("words.sounds_on").to_owned(),
        ),
        _ => (
            "turn sounds on", // copy-exception: words the hub's box reads, sent as your words
            copy::text("words.sounds_off").to_owned(),
        ),
    }
}

/// ⌘K's preference entry: the box opens with its change drafted beside what it is now.
pub fn open_preference(name: &str, window: &mut Window, cx: &mut App) {
    let (words, now) = preference(name);
    draft(words, &now, window, cx);
}

pub fn open_command(name: &str, window: &mut Window, cx: &mut App) {
    let words = format!("run {name}"); // copy-exception: words the hub's box reads, sent as your words
    draft(
        &words,
        &copy::fill("words.command_waits", &[&name]),
        window,
        cx,
    );
}

/// Opens the box with `words` drafted beside `now`, what it is at present, its input focused.
pub fn draft(words: &str, now: &str, window: &mut Window, cx: &mut App) {
    let Some(entity) = BOX.with(|cell| cell.borrow().as_ref().and_then(WeakEntity::upgrade)) else {
        return;
    };
    if answering(cx).is_some() {
        crate::open::beside_asks(window, cx);
    }
    entity.update(cx, |this, cx| {
        this.readdress(window, cx);
        let typed = this.input.read(cx).value().to_string();
        if this.beside.is_none() && !typed.trim().is_empty() {
            this.drafts.insert(this.to.clone(), typed);
        }
        this.beside = Some(now.to_owned());
        this.said = Said::Nothing;
        this.input.update(cx, |input, cx| {
            input.set_value(words.to_owned(), window, cx);
            input.focus(window, cx);
        });
        cx.notify();
    });
}

impl Render for WordsBox {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let chrome = chrome::of(window);
        let s = sizes();
        let line = |id: &'static str, text: String| {
            observed(id)
                .role(Role::Label)
                .aria_label(text.clone())
                .child(text)
        };
        let card = answering(cx);
        if self.opening.is_some() {
            self.open_drafted(window, cx);
        }
        self.readdress(window, cx);
        let draft = self.input.read(cx).value().to_string();
        let wordless = draft.trim().is_empty();
        // On an ask's page the box is the card's words, and its control says what the press does (#1461).
        let (send, lines) = match &card {
            Some(card) => card.read(cx).words_send(),
            None => (self.verb(&draft, cx), Vec::new()),
        };
        let hint = (self.hint && card.is_some()).then(|| {
            line(
                "box-hint",
                copy::text("words.return_answers_nothing").to_owned(),
            )
        });
        let said = match (&self.said, &card) {
            (_, Some(_)) | (Said::Nothing, _) => None,
            (Said::Unread(why), None) => Some(line("box-said", why.clone()).into_any_element()),
            (Said::Drafted { ask, question }, None) => {
                let ask = ask.clone();
                Some(
                    div()
                        .flex()
                        .gap(s.space(1))
                        .items_center()
                        .child(line("box-said", copy::fill("words.drafted", &[question])))
                        .child(
                            control(
                                "box-open",
                                Control::Plain,
                                copy::text("words.open_its_card"),
                                chrome,
                            )
                            .on_click(move |_, window, cx| {
                                let ask = crate::address::Address::ask(&ask);
                                crate::open::open(&ask, window, cx).ok();
                            }),
                        )
                        .into_any_element(),
                )
            }
        };
        let send_control = control("box-send", Control::Plain, send, chrome)
            .flex_none()
            .when(crate::plain::planted("quiet-second-accent"), |control| {
                control.text_color(rgb(0xd9480f)) // color-literal-exception: #1464's planted wrong program, in an env-plants build only; review 2027-06-30
            });
        // #1461's planted box sends its words as new work on an ask's page too.
        let starts_work = crate::plain::planted("box-starts-work");
        let send_control = match card.clone().filter(|_| !starts_work) {
            // The card's own press: its arming and input rules decide what it does.
            Some(card) => {
                let down = card.clone();
                send_control
                    .on_mouse_down(MouseButton::Left, move |event, window, cx| {
                        down.update(cx, |card, cx| {
                            card.pressing(Target::Send, event, window, cx)
                        });
                    })
                    // Your words stay until the hub takes the answer they went with.
                    .on_click(cx.listener(move |this, _, window, cx| {
                        let sent = this.input.read(cx).value().trim().to_owned();
                        this.answered_on(&card, sent, window, cx);
                        if crate::plain::planted("box-clears-on-send") {
                            this.clear(window, cx);
                        }
                        card.update(cx, |card, cx| card.pressed(Target::Send, cx));
                    }))
            }
            None => send_control.on_click(cx.listener(|this, _, window, cx| this.send(window, cx))),
        };
        // Where the box is drawn: the window's notices sit above it, and on an ask's page it measures with the card.
        let on_page = card.is_some();
        let measure = canvas(
            move |bounds, window, _| {
                crate::notice::box_drawn(bounds, window);
                if on_page {
                    crate::card::box_measured(f32::from(bounds.size.height).ceil() as i64);
                }
            },
            |_, _, _, _| {},
        )
        .absolute()
        .size_full();
        observed("box")
            .role(Role::Group)
            .aria_label(copy::text("words.say_a_change"))
            .relative()
            // A press in the box takes the keyboard from the card on an ask's page (#1461).
            .capture_any_mouse_down(|_, _, _| crate::card::let_go())
            // Escape gives the keyboard back to the list, the words kept (#1462).
            .capture_key_down(cx.listener(|this, event: &KeyDownEvent, window, cx| {
                this.given_back &= event.is_held;
                if this.given_back {
                    return cx.stop_propagation();
                }
                if event.keystroke.key == "escape" && event.keystroke.modifiers == Modifiers::none()
                {
                    crate::views::focus_list(window, cx);
                    cx.stop_propagation();
                }
            }))
            .flex_none()
            .w_full()
            .flex()
            .flex_col()
            .gap(s.space(0))
            .child(measure)
            .children(
                self.beside
                    .clone()
                    .filter(|_| !on_page)
                    .map(|now| line("box-current", now).text_color(chrome.ink_secondary)),
            )
            .children(lines.into_iter().enumerate().map(|(n, text)| {
                observed(("box-note", n))
                    .role(Role::Label)
                    .aria_label(text)
                    .typed(s.small)
                    .text_color(chrome.ink_secondary)
                    .child(text)
            }))
            .child(
                // The lane's width, 12 inside, the one radius, on the raised fill with no border (#1461).
                div()
                    .w_full()
                    .flex()
                    .items_end()
                    .gap(s.space(1))
                    .p(s.space(2))
                    .rounded(s.radius)
                    .bg(chrome.raised)
                    // The words are the input's value (#1459's author id).
                    .child(
                        observed("box-draft")
                            .role(Role::TextInput)
                            .aria_label(copy::text("words.say_a_change"))
                            .aria_value(draft)
                            .flex_1()
                            .min_w_0()
                            .when(on_page, |d| d.aria_label(copy::text("words.your_words")))
                            .child(Textarea::new(&self.input)),
                    )
                    .when(!(on_page && wordless), |row| row.child(send_control)),
            )
            .children(said)
            .children(hint)
    }
}

impl WordsBox {
    fn verb(&self, draft: &str, cx: &App) -> &'static str {
        if draft.trim().is_empty() {
            return copy::text("words.send");
        }
        if crate::plain::planted("box-reads-send") {
            return copy::text("words.send");
        }
        if self.steering(cx).is_some() {
            return copy::text("words.steer");
        }
        match self.read {
            (ref read, Read::Change) if read == draft.trim() => copy::text("words.draft_change"),
            (ref read, Read::Project) if read == draft.trim() => copy::text("words.new_project"),
            (ref read, Read::Known) if read == draft.trim() => copy::text("words.open_project"),
            (ref read, Read::Link) if read == draft.trim() => copy::text("words.add_repo"),
            (ref read, Read::Question) if read == draft.trim() => copy::text("words.ask_deepbuild"),
            _ => copy::text("words.send"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{draft, type_in, Say, WordsBox};
    use deep_shell::ui::{KeyDownEvent, Keystroke, TestAppContext, VisualTestContext};
    use serde_json::json;
    use std::sync::Arc;

    #[test]
    fn words_given_back_lose_nothing_to_a_key_still_held_and_take_the_next_key_at_their_end() {
        for held in ["backspace", "delete"] {
            let cx = &mut TestAppContext::single();
            cx.update(|cx| {
                crate::init(cx);
            });
            let say: Say = Arc::new(|_| Ok(json!({})));
            let window = cx.add_window(|window, cx| WordsBox::new(say, window, cx));
            let mut drawn = VisualTestContext::from_window(window.into(), cx);
            drawn.update(|window, cx| {
                type_in("index the title", window, cx);
                draft("turn sounds off", "Sounds are on", window, cx);
            });
            for (key, is_held) in [
                ("cmd-a", false),
                (held, false),
                (held, true),
                (held, true),
                ("s", false),
            ] {
                let mut keystroke = Keystroke::parse(key).unwrap();
                keystroke.key_char = (key == "s").then(|| key.to_owned());
                drawn.simulate_event(KeyDownEvent {
                    keystroke,
                    is_held,
                    prefer_character_input: false,
                });
            }
            let words = cx.update(|cx| {
                window
                    .update(cx, |this, _, cx| this.input.read(cx).value().to_string())
                    .unwrap()
            });
            assert_eq!(words, "index the titles", "{held} held");
        }
    }
}
