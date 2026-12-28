//! Issue #326: notifications, the app shell's. An ask notifies only if it's still open a moment after it showed,
//! and never for the session whose page is open in the focused window; its notification carries the question, the
//! default and when the default applies, and a click opens its card and answers nothing. Finished work notifies
//! only through a notice you asked for, and makes no sound; a question sounds like a question. Of your devices, only
//! the one you used last plays a sound.
//!
//! Issue #883: what Notification Center holds from the app is one notification per session, withdrawn once its ask
//! closes, wherever the record says it closed. The default's time is a clock time in your time zone. Only a change
//! you could have seen notifies: re-reading the record, after a restart or a reconnect, posts nothing.
//!
//! Issue #994: asks that come due within [`SOUND_WINDOW`] of each other play one sound, and a tick posts one
//! notification per session, its newest. The app reads whether macOS will show it ([`NotificationSetting`]): off, an
//! ask due posts nothing and logs nothing as notified, and it posts once the setting allows. What the window says of
//! this and of the hub is one [`Reach`].

use std::cell::RefCell;
use std::collections::HashSet;
use std::time::Duration;

use serde_json::Value;

use crate::copy;
use crate::record::View;
use crate::states::{self, Table};

/// How long an ask must stay open after it shows before it notifies.
pub const NOTIFY_AFTER: Duration = Duration::from_secs(1);

/// Asks that come due this close together play one sound.
pub const SOUND_WINDOW: Duration = Duration::from_secs(2);

/// The sounds a notification can play. Finished work has none.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sound {
    Question,
}

/// One notification, as the OS is asked to show it.
#[derive(Clone, Debug, PartialEq)]
pub struct Notification {
    /// The ask it opens, `ask:<id>`; `None` for a notice.
    pub ask: Option<String>,
    pub session: String,
    /// Its title: DeepBuild and the session's task.
    pub title: String,
    /// Its title and body.
    pub text: String,
    pub sound: Option<Sound>,
}

/// What macOS says of the app's notifications. Not asked yet holds every post (#1100): macOS asks at the Set up click,
/// while you're at the Mac, never when an ask comes due.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum NotificationSetting {
    #[default]
    Allowed,
    Denied,
    AlertsNone,
    NotAsked,
}

static ASK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Set up was pressed (#1100): the app's notifier has macOS ask whether DeepBuild may notify you, now.
pub fn ask() {
    ASK.store(true, std::sync::atomic::Ordering::SeqCst);
}

/// Whether Set up asked for notifications since this was last called.
pub fn take_ask() -> bool {
    ASK.swap(false, std::sync::atomic::Ordering::SeqCst)
}

impl NotificationSetting {
    /// Its word on the app's log and to the hub (`notifications.report`).
    pub fn name(self) -> &'static str {
        match self {
            NotificationSetting::Allowed => "allowed",
            NotificationSetting::Denied => "denied",
            NotificationSetting::AlertsNone => "alerts_none",
            NotificationSetting::NotAsked => "not_asked",
        }
    }

    pub fn parse(name: &str) -> Option<NotificationSetting> {
        match name {
            "allowed" => Some(NotificationSetting::Allowed),
            "denied" => Some(NotificationSetting::Denied),
            "alerts_none" => Some(NotificationSetting::AlertsNone),
            "not_asked" => Some(NotificationSetting::NotAsked),
            _ => None,
        }
    }

    /// Whether posts wait: off, or not asked yet, since a post would have macOS ask when an ask comes due (#1100).
    /// #1100's planted app posts while not asked yet, as the merge base did, and macOS asks then.
    fn off(self) -> bool {
        self != NotificationSetting::Allowed
            && !(self == NotificationSetting::NotAsked
                && (crate::plain::planted("notifications-asked-at-first-post")
                    || crate::plain::planted("not-asked-reads-allowed")))
    }
}

/// What the app can't reach: the hub, and you, through macOS. The window's count and an ask's row read it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Reach {
    pub hub_down: bool,
    /// Since when the hub it says isn't answering went down (#1461).
    pub since: Option<u64>,
    pub setting: NotificationSetting,
    /// The asks Notification Center holds.
    pub delivered: Vec<String>,
}

/// The key of what the count says while the hub isn't answering.
const HUB_DOWN: &str = "notify.hub_down";

impl Reach {
    /// The count: `count`, or with the hub down that it isn't answering, since a number may be old.
    pub fn count(&self, count: String) -> String {
        if self.hub_down {
            return copy::text(HUB_DOWN).to_owned();
        }
        count
    }

    /// What you should know beside the count, a row of its own (#1455): notifications are off, and the fix.
    pub fn notice(&self) -> Option<&'static str> {
        match self.setting {
            NotificationSetting::Allowed | NotificationSetting::NotAsked => None,
            NotificationSetting::Denied => Some(copy::text("notify.denied")),
            NotificationSetting::AlertsNone => Some(copy::text("notify.alerts_none")),
        }
    }

    /// Whether `ask`'s row says it wasn't notified.
    pub fn not_notified(&self, ask: &str) -> bool {
        self.setting.off() && !self.delivered.iter().any(|held| held == ask)
    }
}

thread_local! {
    static REACH: RefCell<Reach> = RefCell::default();
}

/// What the window draws from now on.
pub fn publish(reach: Reach) {
    REACH.with(|cell| *cell.borrow_mut() = reach);
}

pub fn reach() -> Reach {
    REACH.with(|cell| cell.borrow().clone())
}

pub struct Notifier {
    after: Duration,
    /// Asks that opened, each with when it may notify, in the order they opened.
    waiting: Vec<(String, u64)>,
    /// Notices sent, each with the session it's about.
    notices: Vec<String>,
    /// The events that opened an ask, by id, that this notifier has read: reading one again posts nothing.
    read: HashSet<String>,
    /// What Notification Center holds from the app: one notification per session.
    delivered: Vec<Notification>,
    /// When an ask last came due and posted: the next one sounds only after a gap of [`SOUND_WINDOW`].
    last_due: Option<u64>,
    /// What macOS says, as last read.
    setting: NotificationSetting,
    /// Asks that came due with notifications off, `(handle, session)`, and how many of them the log has.
    missed: Vec<(String, String)>,
    logged: usize,
    /// The work runs whose end was told, by their approval's ask, and the log position last read for one (#1348).
    told: HashSet<String>,
    told_at: Option<u64>,
    /// The asks that came due and posted nothing, for the session you're looking at or with notifications off, since
    /// they were last taken: what the window says instead (#3232).
    unposted: Vec<String>,
    /// The asks the window said as they opened (#3232): each posts nothing when it comes due.
    said: HashSet<String>,
    focused: bool,
}

impl Notifier {
    /// The app's own waits [`NOTIFY_AFTER`].
    pub fn new(after: Duration) -> Notifier {
        Notifier {
            after,
            waiting: Vec::new(),
            notices: Vec::new(),
            read: HashSet::new(),
            delivered: Vec::new(),
            last_due: None,
            setting: NotificationSetting::Allowed,
            missed: Vec::new(),
            logged: 0,
            told: HashSet::new(),
            told_at: None,
            unposted: Vec::new(),
            said: HashSet::new(),
            focused: false,
        }
    }

    pub fn focused(&mut self, focused: bool) {
        self.focused = focused;
    }

    /// The window said the ask `handle` as it opened (#3232): it posts nothing, so nothing is heard twice.
    pub fn said(&mut self, handle: String) {
        self.said.insert(handle);
    }

    /// The asks that came due and posted nothing since this was last asked, in the order they came due (#3232).
    pub fn take_unposted(&mut self) -> Vec<String> {
        std::mem::take(&mut self.unposted)
    }

    /// The app read `setting` at `now`: asks missed while it was off and still open post once it allows.
    pub fn set_setting(&mut self, setting: NotificationSetting, now: u64) {
        self.setting = setting;
        if !setting.off() {
            self.waiting
                .extend(self.missed.drain(..).map(|(ask, _)| (ask, now)));
            self.logged = 0;
        }
    }

    /// The asks that came due with notifications off since this was last asked, `(handle, session)`.
    pub fn newly_missed(&mut self) -> Vec<(String, String)> {
        let new = self.missed[self.logged..].to_vec();
        self.logged = self.missed.len();
        new
    }

    /// The setting as last read, and the asks Notification Center holds.
    pub fn reach(&self, hub_down: bool) -> Reach {
        Reach {
            hub_down,
            since: None,
            setting: self.setting,
            delivered: self
                .delivered
                .iter()
                .filter_map(|notification| notification.ask.clone())
                .collect(),
        }
    }

    /// The app starts on the record's `view` with what Notification Center still holds from it: nothing already
    /// in the record notifies, since you could have seen it before.
    pub fn start(&mut self, view: &View, delivered: Vec<Notification>) {
        self.read
            .extend(view.unseen.iter().flat_map(openings).map(|(key, _)| key));
        // And nothing the hub's list already holds.
        self.read
            .extend(view.table().list().iter().filter_map(|row| listing(row)));
        self.delivered = delivered;
        // A run that had ended already was told, or could have been seen.
        self.told
            .extend(view.table().ended_runs().into_iter().map(|(ask, _)| ask));
        self.told_at = Some(view.log_pos);
    }

    /// An event reached the app at `now`.
    pub fn saw(&mut self, event: &Value, now: u64) {
        for (key, handle) in openings(event) {
            if self.read.insert(key) && !self.waiting.iter().any(|(waiting, _)| *waiting == handle)
            {
                self.waiting
                    .push((handle, now + self.after.as_millis() as u64));
            }
        }
        // The hub's list takes an ask in a moment after the core shows it (#1463), and only a listed ask is in sight:
        // being listed opens it too, so one that came due in between still notifies; leaving the list lets its next
        // listing, when its Later ends, open it again.
        if event["kind"] == "row.set" {
            if let Some(key) = listing(&event["data"]) {
                let handle = key["row ".len()..].to_owned(); // copy-exception: a record key read back, never drawn
                if event["data"]["listed"] != true {
                    self.read.remove(&key);
                } else if self.read.insert(key)
                    && !self.waiting.iter().any(|(waiting, _)| *waiting == handle)
                {
                    self.waiting
                        .push((handle, now + self.after.as_millis() as u64));
                }
            }
        }
        if event["kind"] == "notice.sent" {
            self.notices
                .push(event["session"].as_str().unwrap_or_default().to_owned());
        }
    }

    /// What Notification Center holds from the app now.
    pub fn delivered(&self) -> &[Notification] {
        &self.delivered
    }

    /// When something next comes due, if anything waits.
    pub fn next_due(&self) -> Option<u64> {
        let notice = (!self.notices.is_empty()).then_some(0);
        self.waiting
            .iter()
            .map(|(_, due)| *due)
            .min()
            .into_iter()
            .chain(notice)
            .min()
    }

    /// What is due at `now`, over the record's `view`: `looking_at` is the session whose page is open in the
    /// focused window, and `sounds` whether this device is the one that plays sounds. A notification of an ask
    /// that closed leaves Notification Center first, and each one posted replaces its session's.
    pub fn due(
        &mut self,
        view: &View,
        now: u64,
        looking_at: Option<&str>,
        sounds: bool,
    ) -> Vec<Notification> {
        // The asks are read only on a tick that can change what is shown: one with a notification to withdraw, a
        // notice to post or an ask come due. An idle tick reads nothing.
        let (due, waiting): (Vec<_>, Vec<_>) =
            self.waiting.drain(..).partition(|(_, at)| *at <= now);
        self.waiting = waiting;
        // A work run that has ended is told once (#1348), read only when the record moved.
        let ended = if self.told_at == Some(view.log_pos) {
            Vec::new()
        } else {
            self.told_at = Some(view.log_pos);
            let ended: Vec<_> = view
                .table()
                .ended_runs()
                .into_iter()
                .filter(|(ask, _)| !self.told.contains(ask))
                .collect();
            self.told.extend(ended.iter().map(|(ask, _)| ask.clone()));
            ended
        };
        if self
            .delivered
            .iter()
            .all(|notification| notification.ask.is_none())
            && self.notices.is_empty()
            && due.is_empty()
            && ended.is_empty()
        {
            return Vec::new();
        }
        let table = view.table();
        let table = &*table;
        // An ask stays shown until the events close it, whether or not they hold its creation: one raised before the
        // app started is read from the inbox, never from the events.
        self.delivered.retain(|notification| {
            notification
                .ask
                .as_ref()
                .is_none_or(|ask| table.is_open(ask))
        });
        let mut out = Vec::new();
        for (ask, sessions) in ended {
            if self.setting.off() {
                continue;
            }
            out.push(Notification {
                ask: None,
                title: "DeepBuild".to_owned(), // copy-exception: the product's name
                text: end_notice(table, &sessions),
                session: ask,
                sound: None,
            });
        }
        for session in self.notices.drain(..) {
            if self.setting.off() {
                continue;
            }
            out.push(Notification {
                ask: None,
                title: title(table, &session),
                text: notification_text(table, &session, now),
                session,
                sound: None,
            });
        }
        // The open asks are read only for a tick with an ask come due; one waiting for its batch notifies nothing (#22).
        let open = if due.is_empty() {
            Vec::new()
        } else {
            let shown = view.needs_you();
            table
                .open_asks(None)
                .into_iter()
                .filter(|ask| {
                    shown
                        .iter()
                        .any(|row| row["ask"] == states::handle(ask).as_str())
                })
                .collect()
        };
        // Asks shown together in one showing are one card, so they post one notification (#1345): the batch's, under
        // its first ask, saying how many it holds.
        let mut batches: Vec<(&[String], usize, usize)> = Vec::new();
        for (handle, _) in due {
            if self.said.remove(&handle) {
                continue;
            }
            let Some(ask) = open.iter().find(|ask| states::handle(ask) == handle) else {
                continue;
            };
            let session = ask["session"].as_str().unwrap_or_default();
            let focused = self.focused && !crate::plain::planted("banner-while-focused");
            if focused || looking_at == Some(session) {
                self.unposted.push(handle);
                continue;
            }
            if self.setting.off() {
                if !self.missed.iter().any(|(ask, _)| *ask == handle) {
                    self.unposted.push(handle.clone());
                    self.missed.push((handle, session.to_owned()));
                }
                continue;
            }
            let batch = table.batch(&handle);
            if let Some(seen) = batches
                .iter_mut()
                .find(|(b, ..)| !b.is_empty() && *b == batch)
            {
                seen.2 += 1;
                continue;
            }
            batches.push((batch, out.len(), 1));
            out.push(Notification {
                ask: Some(handle),
                session: session.to_owned(),
                title: title(table, session),
                text: ask_text(table, ask, now),
                sound: None,
            });
        }
        for &(_, at, count) in batches.iter().filter(|(.., count)| *count > 1) {
            out[at].title = "DeepBuild".to_owned(); // copy-exception: the product's name
            out[at].text = batch_text(&out[at].text, count);
        }
        // Each session keeps its newest; the one sound goes on what is left.
        let mut kept: Vec<Notification> = Vec::new();
        for notification in out.into_iter().rev() {
            if !kept
                .iter()
                .any(|newer| newer.session == notification.session)
            {
                kept.insert(0, notification);
            }
        }
        let mut out = kept;
        if let Some(first) = out.iter_mut().find(|n| n.ask.is_some()) {
            let quiet = self
                .last_due
                .is_none_or(|at| now.saturating_sub(at) >= SOUND_WINDOW.as_millis() as u64);
            first.sound = (sounds && quiet).then_some(Sound::Question);
            self.last_due = Some(now);
        }
        for notification in &out {
            match self
                .delivered
                .iter_mut()
                .find(|delivered| delivered.session == notification.session)
            {
                Some(delivered) => *delivered = notification.clone(),
                None => self.delivered.push(notification.clone()),
            }
        }
        out
    }
}

/// Whether the notifier reads the event: it opens an ask, gives it a new deadline, shows asks or sends a notice.
pub fn reads(event: &Value) -> bool {
    !openings(event).is_empty()
        || event["kind"] == "notice.sent"
        || (event["kind"] == "row.set" && listing(&event["data"]).is_some())
}

/// The key a list row of an ask is read under, `row ask:<id>`; `None` for a session's or a job's row.
fn listing(row: &Value) -> Option<String> {
    row["id"]
        .as_str()
        .filter(|id| id.starts_with("ask:"))
        .map(|id| format!("row {id}")) // copy-exception: a record key, never drawn
}

/// Each ask the event puts in front of you, keyed by the event and the ask: the core showing it, at its batch or at
/// once (#22), the core's undo of its default, or the core moving its deadline (#908), so the notification names the
/// time its default applies. An ask being raised is one too, for a record nothing shows its asks in: it notifies only
/// if the ask is in sight when it comes due, and one waiting for its batch isn't.
fn openings(event: &Value) -> Vec<(String, String)> {
    let id = event["id"].as_str().unwrap_or_default();
    if event["kind"] == "ask.created" {
        return vec![(id.to_owned(), states::handle(event))];
    }
    if event["writer"] != "core" {
        return Vec::new();
    }
    if event["kind"] == "ask.batched" {
        return event["data"]["asks"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|item| item["ask"].as_str())
            .map(|ask| (format!("{id} {ask}"), ask.to_owned()))
            .collect();
    }
    let reopens = (event["kind"] == "default.undone" || event["kind"] == "deadline.moved")
        && event["data"]["deadline"].is_u64();
    match event["subject"].as_str() {
        Some(ask) if reopens => vec![(id.to_owned(), ask.to_owned())],
        _ => Vec::new(),
    }
}

/// The notification a session's state posts, with its plain sentence before its word (#3495).
pub fn notification_text(table: &Table, session: &str, now: u64) -> String {
    match table.open_asks(Some(session)).first() {
        Some(ask) => ask_text(table, ask, now),
        None => {
            let state = table.state(session);
            format!(
                "{}\n{} {}",
                title(table, session),
                states::glyph(state.entry()),
                states::plain(state.word(), &state.text(now))
            )
        }
    }
}

/// Whether a notification Notification Center still holds carries this ask's question, as the notification shows it:
/// marked (#1510).
pub fn carries(text: &str, question: &str) -> bool {
    !question.is_empty() && text.contains(&first_line(question))
}

pub(crate) fn first_line(question: &str) -> String {
    let (first, rest) = question.split_once('\n').unwrap_or((question, ""));
    let more = if rest.trim().is_empty() { "" } else { "…" };
    format!("{}{more}", crate::question::visible(first.trim_end()))
}

/// The run's end notice (#1348), with each state's sentence before its word (#3495), such as
/// "DeepBuild\nAll 2 tasks have stopped: 1 done, and the checks agree · PASS, 1 needs you."
pub fn end_notice(table: &Table, sessions: &[String]) -> String {
    let mut counts: Vec<(&'static str, usize)> = Vec::new();
    for session in sessions {
        let word = table.state(session).word();
        match counts.iter_mut().find(|(known, _)| *known == word) {
            Some((_, count)) => *count += 1,
            None => counts.push((word, 1)),
        }
    }
    let tasks = copy::count("notify.tasks_stopped", sessions.len() as u64, &[]);
    let counts: Vec<String> = counts
        .iter()
        .map(|(word, count)| {
            let said = states::plain(word, states::shown(word));
            copy::count("notify.state_count", *count as u64, &[&said])
        })
        .collect();
    copy::fill(
        "notify.end_notice",
        &[&tasks, &counts.join(copy::text("notify.count_comma"))],
    )
}

/// A notification's title: it names DeepBuild and the session's task.
fn title(table: &Table, session: &str) -> String {
    // With the list's rows (#1463), the row's project and title: an untitled session reads by its project and agent,
    // never an ID. The planted app puts the session's ID where its title goes, in a build with env-plants only.
    if let Some(row) = table.row_of(&format!("session:{session}")) {
        let text = |key: &str| row[key].as_str().unwrap_or_default().to_owned();
        let named = if crate::plain::planted("notification-title-id") {
            session.to_owned()
        } else {
            crate::question::visible(&text("title"))
        };
        return match row["project"].as_str() {
            Some(project) => format!("{} · {named}", crate::question::visible(project)),
            None => named,
        };
    }
    format!("DeepBuild · {}", table.title(session)) // copy-exception: the product's name and a session's title
}

/// A batch's notification (#1345), from its first ask's: how many questions the one card holds, then the first's
/// question and default.
fn batch_text(first: &str, count: usize) -> String {
    let line = first.split_once('\n').map_or(first, |(_, line)| line);
    let first = line.split_once(" — ").map_or(line, |(_, rest)| rest);
    copy::count(
        "notify.batch",
        count as u64,
        &[
            &states::glyph(states::State::NeedsYou.entry()),
            &states::shown(states::State::NeedsYou.word()),
            &first,
        ],
    )
}

/// An ask's notification: the session's task, the question, and the default with when it applies.
fn ask_text(table: &Table, ask: &Value, now: u64) -> String {
    let data = &ask["data"];
    let default = data["default"].as_str().unwrap_or_default();
    let label = data["options"]
        .as_array()
        .and_then(|options| options.iter().find(|option| option["id"] == default))
        .and_then(|option| option["label"].as_str())
        .unwrap_or(default);
    // The ask's words as the card draws them, its controls and direction marks shown (#1510).
    let (question, label) = (
        first_line(data["question"].as_str().unwrap_or_default()),
        crate::question::visible(label),
    );
    // The undo of its default gives it a new deadline.
    let deadline = table.deadline(ask).unwrap_or(now);
    copy::fill(
        "notify.ask",
        &[
            &title(table, ask["session"].as_str().unwrap_or_default()),
            &states::glyph(states::State::NeedsYou.entry()),
            &states::shown(states::State::NeedsYou.word()),
            &question,
            &label,
            &states::moment(deadline, now),
        ],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn view(events: &[Value]) -> View {
        let mut view = View::default();
        for event in events {
            view.apply(event.clone());
        }
        view
    }

    #[test]
    fn a_notification_held_from_before_the_app_started_stays_until_its_ask_closes() {
        // The ask was raised before the app started: its creation is in the inbox, not among the events streamed since.
        let held = Notification {
            ask: Some("ask:a1".into()),
            session: "s1".into(),
            title: String::new(),
            text: String::new(),
            sound: None,
        };
        let mut notifier = Notifier::new(Duration::from_secs(1));
        notifier.start(&View::default(), vec![held]);
        let unrelated =
            json!({"kind": "ask.answered", "writer": "core", "subject": "ask:a2", "data": {}});
        notifier.notices.push("s2".into());
        notifier.due(&view(std::slice::from_ref(&unrelated)), 1_000, None, false);
        assert_eq!(notifier.delivered().len(), 2, "{:?}", notifier.delivered());
        let closed =
            json!({"kind": "ask.answered", "writer": "core", "subject": "ask:a1", "data": {}});
        notifier.due(&view(&[unrelated, closed]), 2_000, None, false);
        let left: Vec<&str> = notifier
            .delivered()
            .iter()
            .map(|n| n.session.as_str())
            .collect();
        assert_eq!(left, ["s2"]);
    }

    #[test]
    fn a_question_of_several_lines_shows_its_first_and_its_notification_still_carries_it() {
        let question = "Go ahead with the trip to Lisbon?\n\n**What it books**\nFlights";
        let ask = json!({"kind": "ask.created", "id": "a1", "session": "s1", "data": {
            "question": question, "default": "no", "deadline": 1_000,
            "options": [{"id": "no", "label": "No"}]}});
        let text = notification_text(&view(&[ask]).table(), "s1", 500);
        assert!(
            text.contains("Go ahead with the trip to Lisbon?…") && !text.contains("books"),
            "{text}"
        );
        assert!(carries(&text, question));
    }

    #[test]
    fn a_notification_says_when_the_default_applies_after_its_undo() {
        let ask = json!({"kind": "ask.created", "id": "a1", "session": "s1", "data": {
            "question": "Push?", "default": "no", "deadline": 1_000,
            "options": [{"id": "no", "label": "No"}]}});
        let again = 2_000 + 2 * 3_600_000;
        let events = vec![
            ask,
            json!({"kind": "ask.defaulted", "writer": "core", "subject": "ask:a1", "data": {}}),
            json!({"kind": "default.undone", "writer": "core", "subject": "ask:a1",
                   "data": {"deadline": again}}),
        ];
        let text = notification_text(&view(&events).table(), "s1", 2_000);
        let want = crate::states::clock_at(again).unwrap();
        assert!(
            text.ends_with(&format!("If you don't answer: No, at {want}.")),
            "{text}"
        );
    }

    #[test]
    fn a_notification_shows_a_direction_mark_as_the_card_does() {
        // #1510: an override in the question or the default's label would read the rest backwards.
        let ask = json!({"kind": "ask.created", "id": "a1", "session": "s1", "data": {
            "question": "Open invoice\u{202e}txt.exe?", "default": "no", "deadline": 1_000,
            "options": [{"id": "no", "label": "No\u{202e}"}]}});
        let text = notification_text(&view(&[ask]).table(), "s1", 1_000);
        assert!(text.contains("Open invoice\\u{202e}txt.exe?"), "{text}");
        assert!(text.contains("If you don't answer: No\\u{202e},"), "{text}");
        assert!(!text.contains('\u{202e}'), "{text}");
    }

    #[test]
    fn a_notification_the_app_finds_after_a_relaunch_still_carries_its_marked_question() {
        // #1510: the posted text holds the marked question, so a relaunch that looks for the raw one withdraws it.
        let question = "Deploy?\nThis restarts prod\u{202e}";
        let ask = json!({"kind": "ask.created", "id": "a1", "session": "s1", "data": {
            "question": question, "default": "no", "deadline": 1_000,
            "options": [{"id": "no", "label": "No"}]}});
        let text = notification_text(&view(&[ask]).table(), "s1", 1_000);
        assert!(carries(&text, question), "{text}");
        assert!(!carries(&text, "Push?"), "{text}");
    }

    #[test]
    fn a_moved_deadline_posts_the_notification_again_with_the_time_it_moved_to() {
        // #908: posted at raise with its deadline then, the ask's deadline moves while the Mac sleeps.
        let raised = 1_000;
        let ask = json!({"kind": "ask.created", "id": "a1", "session": "s1", "data": {
            "question": "Push?", "default": "no", "deadline": raised + 3_600_000,
            "options": [{"id": "no", "label": "No"}]}});
        let shown = json!({"kind": "ask.batched", "id": "b1", "writer": "core", "data": {
            "batch": "now:1970-01-01T00:00:01.000Z", "asks": [{"ask": "ask:a1"}]}});
        let mut notifier = Notifier::new(Duration::from_secs(1));
        notifier.start(&view(&[ask.clone(), shown.clone()]), Vec::new());
        let woke = raised + 9 * 3_600_000;
        let moved = woke + 3_600_000;
        let event = json!({"kind": "deadline.moved", "id": "m1", "writer": "core", "subject": "ask:a1",
                           "data": {"span": moved - (raised + 3_600_000), "deadline": moved, "because": "notice"}});
        notifier.saw(&event, woke);
        let posted = notifier.due(&view(&[ask, shown, event]), woke + 1_000, None, false);
        let want = crate::states::clock_at(moved).unwrap();
        assert_eq!(posted.len(), 1, "{posted:?}");
        assert!(
            posted[0]
                .text
                .ends_with(&format!("If you don't answer: No, at {want}.")),
            "{}",
            posted[0].text
        );
    }

    #[test]
    fn an_ask_notifies_when_the_core_shows_it_not_when_it_is_raised() {
        // #22: an ask waits for its batch, and the notification interrupts you only once it shows.
        let ask = json!({"kind": "ask.created", "id": "a1", "session": "s1", "writer": "mcp:agent", "data": {
            "question": "Push?", "default": "no", "deadline": 99_000_000,
            "options": [{"id": "no", "label": "No"}]}});
        // The record is a batching core's: an earlier ask was shown and answered.
        let before = [
            json!({"kind": "ask.created", "id": "a0", "session": "s1", "writer": "mcp:agent", "data": {"question": "Lint?"}}),
            json!({"kind": "ask.batched", "id": "b0", "writer": "core", "data": {"asks": [{"ask": "ask:a0"}]}}),
            json!({"kind": "ask.answered", "id": "c0", "writer": "core", "subject": "ask:a0", "data": {}}),
        ];
        let with = |events: &[Value]| view(&[&before[..], events].concat());
        let mut notifier = Notifier::new(Duration::from_secs(1));
        notifier.start(&View::default(), Vec::new());
        notifier.saw(&ask, 1_000);
        let early = notifier.due(&with(std::slice::from_ref(&ask)), 5_000, None, false);
        assert_eq!(early.len(), 0, "notified before its batch: {early:?}");

        let shown = json!({"kind": "ask.batched", "id": "b1", "writer": "core", "data": {
            "batch": "batch:1970-01-01T08:00:00.000Z", "asks": [{"ask": "ask:a1"}]}});
        notifier.saw(&shown, 6_000);
        let posted = notifier.due(&with(&[ask, shown]), 8_000, None, false);
        let asks: Vec<Option<&str>> = posted.iter().map(|n| n.ask.as_deref()).collect();
        assert_eq!(asks, [Some("ask:a1")], "{posted:?}");
    }

    #[test]
    fn an_ask_notifies_once_the_hubs_list_holds_it_though_it_came_due_before() {
        // The hub lists an ask a moment after the core shows it (#1463): one that came due in between still notifies.
        let row = |event: &str, id: &str| {
            json!({"kind": "row.set", "id": event, "writer": "core",
            "data": {"id": id, "listed": true, "order": event, "session": "s1"}})
        };
        let (session, listed) = (row("r0", "session:s1"), row("r1", "ask:a1"));
        let ask = json!({"kind": "ask.created", "id": "a1", "session": "s1", "writer": "mcp:agent", "data": {
            "question": "Push?", "default": "no", "deadline": 99_000_000,
            "options": [{"id": "no", "label": "No"}]}});
        let shown = json!({"kind": "ask.batched", "id": "b1", "writer": "core", "data": {"asks": [{"ask": "ask:a1"}]}});
        let asks = |posted: &[Notification]| -> Vec<String> {
            posted.iter().filter_map(|n| n.ask.clone()).collect()
        };
        let mut notifier = Notifier::new(Duration::from_secs(1));
        notifier.start(&view(std::slice::from_ref(&session)), Vec::new());
        notifier.saw(&ask, 1_000);
        notifier.saw(&shown, 1_500);
        let before = view(&[session.clone(), ask.clone(), shown.clone()]);
        let early = notifier.due(&before, 2_100, None, false);
        assert_eq!(
            asks(&early),
            Vec::<String>::new(),
            "before the hub listed it"
        );

        notifier.saw(&listed, 2_300);
        let posted = notifier.due(&view(&[session, ask, shown, listed]), 3_400, None, false);
        assert_eq!(asks(&posted), ["ask:a1"], "{posted:?}");
    }

    #[test]
    fn an_ask_in_a_record_with_no_batches_notifies_when_it_is_raised() {
        // A fixture's record, or an older hub's: nothing shows its asks, the list draws them at once, and so each notifies.
        let ask = json!({"kind": "ask.created", "id": "a1", "session": "s1", "writer": "mcp:agent", "data": {
            "question": "Push?", "default": "no", "deadline": 99_000_000,
            "options": [{"id": "no", "label": "No"}]}});
        let mut notifier = Notifier::new(Duration::from_secs(1));
        notifier.start(&View::default(), Vec::new());
        notifier.saw(&ask, 1_000);
        let posted = notifier.due(&view(std::slice::from_ref(&ask)), 5_000, None, false);
        let asks: Vec<Option<&str>> = posted.iter().map(|n| n.ask.as_deref()).collect();
        assert_eq!(asks, [Some("ask:a1")], "{posted:?}");
    }

    #[test]
    fn another_sessions_ask_posts_nothing_while_the_window_is_key_and_a_banner_once_not() {
        let ask = |id: &str| {
            json!({"kind": "ask.created", "id": id, "session": "s2", "writer": "mcp:agent", "data": {
                "question": "Push?", "default": "no", "deadline": 99_000_000,
                "options": [{"id": "no", "label": "No"}]}})
        };
        let (a1, a2) = (ask("a1"), ask("a2"));
        let mut notifier = Notifier::new(Duration::from_secs(1));
        notifier.start(&View::default(), Vec::new());
        notifier.focused(true);
        notifier.saw(&a1, 1_000);
        let posted = notifier.due(&view(std::slice::from_ref(&a1)), 5_000, Some("s1"), false);
        assert!(posted.is_empty(), "{posted:?}");
        assert_eq!(notifier.take_unposted(), ["ask:a1"]);

        notifier.focused(false);
        notifier.saw(&a2, 6_000);
        let posted = notifier.due(&view(&[a1, a2]), 9_000, None, false);
        let asks: Vec<Option<&str>> = posted.iter().map(|n| n.ask.as_deref()).collect();
        assert_eq!(asks, [Some("ask:a2")], "{posted:?}");
    }

    #[test]
    fn a_state_that_has_a_sentence_leads_its_notification_and_the_end_notice_with_it() {
        let events = [
            json!({"kind": "claim.made", "writer": "core", "session": "s1", "id": "c1", "log_pos": 1, "ts": 1, "data": {}}),
            json!({"kind": "verdict.made", "writer": "core", "session": "s1", "id": "v1", "log_pos": 2, "ts": 2,
                   "data": {"claim": "claim:c1", "verdict": "verdict:v1", "outcome": "PASS"}}),
        ];
        let view = view(&events);
        let text = notification_text(&view.table(), "s1", 1_000);
        assert!(
            text.ends_with("✓ done, and the checks agree · PASS"),
            "{text}"
        );
        let notice = end_notice(&view.table(), &["s1".to_owned()]);
        assert!(
            notice.ends_with(": 1 done, and the checks agree · PASS."),
            "{notice}"
        );
    }
}
