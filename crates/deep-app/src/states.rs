//! Issue #326: States people see. Every surface names a session's state with one word from the design's table,
//! with its extra (the round a claim was sent back in, the checks' expected time, when a quiet session was last
//! seen), and draws the look's status-map entry and glyph for it. The state comes from the record alone.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::sync::OnceLock;

use serde_json::Value;

use crate::copy;

mod rows;
use rows::ListRows;

/// How many times a claim is sent back before it becomes one ask (Stalled claims).
pub const SEND_BACKS: u64 = 3;

/// One row of States people see.
#[derive(Clone, Debug, PartialEq)]
pub enum State {
    /// A task the agent hasn't started.
    Queued,
    /// The agent's turn in progress.
    Working,
    /// A stop that claims done, its checks still running; how long they're expected to take, if known.
    SaysDone {
        expected_ms: Option<u64>,
    },
    Pass,
    /// A claim's verdict FAIL, with its round.
    SentBack {
        round: u64,
    },
    Blocked,
    Invalid,
    Inconclusive,
    /// An open ask.
    NeedsYou,
    /// A verdict on a commit that has moved.
    Stale,
    /// A session whose source went quiet, with when it was last seen.
    Quiet {
        last_seen: u64,
    },
}

/// The table's rows: the word on every surface, its status-map entry, and the words that never name it. Stuck,
/// flagged and finished are the states the hub's one reading gives a session that no claim names (#992), which the
/// list's rows carry (#1463); running is a running job's row (#1925).
pub const TABLE: [(&str, &str, &[&str]); 15] = [
    ("queued", "idle", &[]),
    ("working", "running", &["in progress"]), // copy-exception: a state code
    ("says done", "running", &["done"]),      // copy-exception: a state code
    ("PASS", "pass", &["proven", "passed"]),
    ("sent back", "fail", &["failed"]), // copy-exception: a state code
    ("BLOCKED", "blocked", &[]),
    ("INVALID", "invalid", &[]),
    ("INCONCLUSIVE", "inconclusive", &[]),
    ("needs you", "needs_you", &["waiting on you"]), // copy-exception: a state code
    ("stale", "stale", &["pass", "passed", "proven"]),
    ("quiet", "idle", &[]),
    ("stuck", "blocked", &[]),
    ("flagged", "fail", &[]),
    ("finished", "idle", &[]),
    ("running", "running", &[]),
];

/// The causes of the states a claim gives, and of a task not started (session.state's `cause`): the row is that state
/// alone, with no claim beside it.
const CLAIMED: [&str; 8] = [
    "sent_back",
    "blocked",
    "invalid",
    "inconclusive",
    "stale",
    "says_done",
    "pass",
    "queued",
];

/// A core `session.state`'s state, cause and status-map entry (#1456): the entry it carries, or for one recorded before
/// it carried one, the entry [`TABLE`] gives its state.
fn listed_of(data: &Value) -> (String, String, &'static str) {
    let word = |key: &str| data[key].as_str().unwrap_or_default().to_owned();
    let entry = match data["entry"].as_str() {
        Some(entry) => entry_of(entry),
        None => TABLE
            .iter()
            .find(|(known, ..)| *known == word("state"))
            .map_or("running", |(_, entry, _)| entry),
    };
    (word("state"), word("cause"), entry)
}

/// A state word the hub sends (#2403), drawn in the language shown: every word of [`TABLE`] but the five verdict words,
/// which stay as written, as does a word the table doesn't hold. The word itself stays the state's code: nothing
/// decides a state by the words drawn.
pub fn shown(word: &str) -> &str {
    match word {
        "queued" => copy::text("states.queued"),
        "working" => copy::text("states.working"),
        "says done" => copy::text("states.says_done"),
        "sent back" => copy::text("states.sent_back"),
        "needs you" => copy::text("states.needs_you"),
        "stale" => copy::text("states.stale"),
        "quiet" => copy::text("states.quiet"),
        "stuck" => copy::text("states.stuck"),
        "flagged" => copy::text("states.flagged"),
        "finished" => copy::text("states.finished"),
        "running" => copy::text("states.running"),
        other => other,
    }
}

pub fn sentence(word: &str) -> Option<String> {
    static SENTENCES: OnceLock<Value> = OnceLock::new();
    let table = SENTENCES.get_or_init(|| {
        serde_json::from_str(include_str!("../../../contracts/plain-states.json"))
            .expect("contracts/plain-states.json is JSON")
    });
    table["states"][word].as_str().map(copy::hub)
}

pub fn plain(word: &str, words: &str) -> String {
    match sentence(word) {
        Some(sentence) => format!("{sentence} · {words}"),
        None => words.to_owned(),
    }
}

/// Which table a state's words come from: the language shown, or English for what DeepBuild sends to an agent (#2403).
#[derive(Clone, Copy)]
enum Said {
    Shown,
    English,
}

impl Said {
    fn fill(self, key: &'static str, args: &[&dyn std::fmt::Display]) -> String {
        match self {
            Said::Shown => copy::fill(key, args),
            Said::English => copy::english(key, args),
        }
    }

    fn word(self, word: &'static str) -> String {
        match self {
            Said::Shown => shown(word).to_owned(),
            Said::English => word.to_owned(),
        }
    }
}

impl State {
    pub fn word(&self) -> &'static str {
        TABLE[self.row()].0
    }

    /// The status-map entry its mark draws.
    pub fn entry(&self) -> &'static str {
        TABLE[self.row()].1
    }

    fn row(&self) -> usize {
        match self {
            State::Queued => 0,
            State::Working => 1,
            State::SaysDone { .. } => 2,
            State::Pass => 3,
            State::SentBack { .. } => 4,
            State::Blocked => 5,
            State::Invalid => 6,
            State::Inconclusive => 7,
            State::NeedsYou => 8,
            State::Stale => 9,
            State::Quiet { .. } => 10,
        }
    }

    /// The word with its extra, as every surface writes it, in the language shown (#2403).
    pub fn text(&self, now: u64) -> String {
        self.said(now, Said::Shown)
    }

    fn said(&self, now: u64, said: Said) -> String {
        match self {
            State::SentBack { round } => said.fill("states.sent_back_round", &[round, &SEND_BACKS]),
            State::SaysDone {
                expected_ms: Some(ms),
            } => said.fill("states.says_done_checks", &[&span_in(*ms, said)]),
            State::Quiet { last_seen } => {
                let age = now.saturating_sub(*last_seen);
                changes_after(changes_in(age));
                // #1458's planted row reads its time the way no surface may, in a test build only.
                if crate::plain::planted("row-says-ago") {
                    return "quiet · last seen 2 min ago".to_owned(); // copy-exception: planted
                }
                said.fill("states.quiet_last_seen", &[&span_in(age, said)])
            }
            other => said.word(other.word()),
        }
    }
}

/// A moment as every surface writes it (#1458), in your time zone: "16:40" today, "tomorrow 16:40", and on another
/// day its weekday, "Mon 16:40". An ask's row, its card and its notification say when its default applies in these
/// words.
pub fn moment(at: u64, now: u64) -> String {
    let (Some(at), Some(today)) = (local(at), local(now)) else {
        return String::new();
    };
    let time = at.clock();
    match at.day - today.day {
        0 => time,
        1 => copy::fill("states.tomorrow_at", &[&time]),
        _ => copy::fill(ON_WEEKDAY[at.weekday_from_monday], &[&time]),
    }
}

pub(crate) fn clock_if_tomorrow(at: u64, now: u64) -> Option<String> {
    let (at, today) = (local(at)?, local(now)?);
    (at.day - today.day == 1).then(|| at.clock())
}

pub(crate) fn clock_at(ms: u64) -> Option<String> {
    local(ms).map(|at| at.clock())
}

struct LocalTime {
    day: i64,
    hour: i32,
    minute: i32,
    weekday_from_monday: usize,
}

impl LocalTime {
    fn clock(&self) -> String {
        format!("{:02}:{:02}", self.hour, self.minute)
    }
}

fn local(ms: u64) -> Option<LocalTime> {
    let seconds = libc::time_t::try_from(ms / 1000).ok()?;
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    #[cfg(unix)]
    let read = !unsafe { libc::localtime_r(&seconds, &mut tm) }.is_null();
    #[cfg(windows)]
    let read = unsafe { libc::localtime_s(&mut tm, &seconds) } == 0;
    read.then(|| LocalTime {
        day: days_from_civil(
            i64::from(tm.tm_year) + 1900,
            i64::from(tm.tm_mon) + 1,
            i64::from(tm.tm_mday),
        ),
        hour: tm.tm_hour,
        minute: tm.tm_min,
        weekday_from_monday: ((tm.tm_wday + 6) % 7) as usize,
    })
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let year_of_era = year - era * 400;
    let day_of_year = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    era * 146_097 + day_of_era - 719_468
}

/// A moment on another day by its weekday, Monday first (#2403): the table's words, never the platform's.
const ON_WEEKDAY: [&str; 7] = [
    "states.on_mon",
    "states.on_tue",
    "states.on_wed",
    "states.on_thu",
    "states.on_fri",
    "states.on_sat",
    "states.on_sun",
];

/// The table's lengths of time, longest unit first: what [`span`] writes and [`time_at_end`] finds.
const SPANS: [&str; 4] = [
    "states.span_d",
    "states.span_h",
    "states.span_min",
    "states.span_s",
];

thread_local! {
    /// In ms from the `now` it was written at, when the soonest age a state's text showed since [`ages_written`]
    /// next reads differently (#1546).
    static AGE_CHANGES: std::cell::Cell<Option<u64>> = const { std::cell::Cell::new(None) };
}

/// When the soonest age written since the last call next reads differently, in ms from the `now` it was written at;
/// `None` when no text written since showed an age. A view draws its texts, then takes this to set its next tick.
pub fn ages_written() -> Option<u64> {
    AGE_CHANGES.with(std::cell::Cell::take)
}

/// What `write` returns, with the soonest change of what it wrote, in ms from now (#1482). What it wrote still counts
/// for the view drawing now, so a view can keep what `write` gave it until then and draw with no tick missed.
pub fn written_in<R>(write: impl FnOnce() -> R) -> (R, Option<u64>) {
    let before = ages_written();
    let written = write();
    let during = ages_written();
    for wait in [before, during].into_iter().flatten() {
        changes_after(wait);
    }
    (written, during)
}

/// Notes that something just written from the clock reads differently `wait` ms from now.
pub fn changes_after(wait: u64) {
    AGE_CHANGES.with(|soonest| {
        soonest.set(Some(soonest.get().map_or(wait, |was: u64| was.min(wait))));
    });
}

/// How long until [`span`] of an age `ms` reads differently: at the next whole second, minute, hour or day it shows.
pub fn changes_in(ms: u64) -> u64 {
    let unit = match ms / 1000 {
        s if s >= 86_400 => 86_400_000,
        s if s >= 3600 => 3_600_000,
        s if s >= 60 => 60_000,
        _ => 1000,
    };
    unit - ms % unit
}

/// `words` and the length [`span`] wrote at their end, if one is: a row draws that length in a slot of its own at
/// its right edge, so a ticking time moves nothing else in the row (#1458).
pub fn time_at_end(words: &str) -> (&str, Option<&str>) {
    for key in SPANS {
        // The length as the language shown writes it: its words before and after the number (#2403).
        let Some((before, after)) = copy::text(key).split_once("{0}") else {
            continue;
        };
        let Some(head) = words.strip_suffix(after) else {
            continue;
        };
        let digits = head.len() - head.trim_end_matches(|c: char| c.is_ascii_digit()).len();
        let Some(rest) = head[..head.len() - digits]
            .strip_suffix(before)
            .and_then(|rest| rest.strip_suffix(' '))
        else {
            continue;
        };
        if digits > 0 {
            return (rest, Some(&words[rest.len() + 1..]));
        }
    }
    (words, None)
}

/// A running job's row words after its kind (#1925): its count from its tool's own counter with its time left, as the
/// hub wrote them; or, when its tool reports no counter, the word running and how long it has run, which a row draws
/// at its right edge. Never a bar, and never a count its tool didn't report.
pub fn job_words(row: &Value, now: u64) -> String {
    let title = row["title"].as_str().unwrap_or_default();
    match row["progress"].as_str() {
        Some(progress) => format!("{title} · {progress}"),
        None => {
            let ran = now.saturating_sub(row["since"].as_u64().unwrap_or(now));
            // A job's own word, such as a new project's working (#1342); running for one that names none.
            copy::fill(
                "states.job_ran",
                &[
                    &title,
                    &shown(row["word"].as_str().unwrap_or("running")),
                    &span(ran),
                ],
            )
        }
    }
}

/// A length of time as every surface writes it (#1458): "40 s", "12 min", "3 h" or "2 d", with a space and no "ago",
/// since the slot it's in says it's since.
pub fn span(ms: u64) -> String {
    span_in(ms, Said::Shown)
}

fn span_in(ms: u64, said: Said) -> String {
    match ms / 1000 {
        s if s >= 86_400 => said.fill(SPANS[0], &[&(s / 86_400)]),
        s if s >= 3600 => said.fill(SPANS[1], &[&(s / 3600)]),
        s if s >= 60 => said.fill(SPANS[2], &[&(s / 60)]),
        s => said.fill(SPANS[3], &[&s]),
    }
}

/// The app's look, the clean one: its status map gives each entry a color and a glyph.
fn look() -> &'static Value {
    static LOOK: OnceLock<Value> = OnceLock::new();
    LOOK.get_or_init(|| deep_canvas_marks::look::shipped("clean").expect("the clean look ships"))
}

/// The glyph the app's look gives a status-map entry.
pub fn glyph(entry: &str) -> &'static str {
    look()["status_treatment"]["glyph"][entry]
        .as_str()
        .unwrap_or("?")
}

/// The color the look gives a status-map entry, as `0xrrggbb`. Only a status mark is drawn in it.
pub fn color(entry: &str) -> u32 {
    look()["status"][entry]
        .as_str()
        .and_then(|hex| u32::from_str_radix(hex.trim_start_matches('#'), 16).ok())
        .unwrap_or(0)
}

/// A state as a status mark and its words: "✓ PASS".
pub fn mark(state: &State, now: u64) -> String {
    copy::fill("states.mark", &[&glyph(state.entry()), &state.text(now)])
}

/// The kinds that close an ask: each move of the contract's ask.machine@1 into a final state, so the app keeps no
/// close list of its own (#2026).
pub fn closing() -> &'static [String] {
    static KINDS: OnceLock<Vec<String>> = OnceLock::new();
    KINDS.get_or_init(|| {
        let machine: Value = serde_json::from_str(include_str!(
            "../../../packages/contracts/schemas/ask.machine@1.json"
        ))
        .expect("ask.machine@1 is JSON");
        let mut kinds: Vec<String> = machine["moves"]
            .as_array()
            .expect("ask.machine@1 holds moves")
            .iter()
            .filter(|step| {
                machine["final"]
                    .as_array()
                    .is_some_and(|end| end.contains(&step["to"]))
            })
            .filter_map(|step| step["event"].as_str().map(str::to_owned))
            .collect();
        kinds.sort();
        kinds.dedup();
        kinds
    })
}

pub fn ended(events: &[Value], handle: &str) -> Option<u64> {
    if events
        .iter()
        .any(|event| crate::handed::away(event, handle))
    {
        return None;
    }
    let at = events.iter().position(|event| closes(event, handle))?;
    let end = &events[at];
    if end["kind"] != "ask.unanswerable" {
        return None;
    }
    let letters = |id: &str| -> String { id.chars().filter(char::is_ascii_alphanumeric).collect() };
    let session = letters(
        end["data"]["session"]
            .as_str()
            .unwrap_or_default()
            .trim_start_matches("session:"),
    );
    events[..at]
        .iter()
        .rev()
        .filter(|event| letters(event["session"].as_str().unwrap_or_default()) == session)
        .take_while(|event| event["kind"] != "session.start")
        .filter(|event| event["kind"] == "session.gone" || event["kind"] == "session.end")
        .last()
        .and_then(|event| event["ts"].as_u64())
        .or(end["ts"].as_u64())
}

/// An ask's handle, `ask:<the id of its ask.created>`.
pub fn handle(ask: &Value) -> String {
    format!("ask:{}", ask["id"].as_str().unwrap_or_default())
}

/// Whether an event closed the ask `handle`, as the core reads it: a decision applied names its ask in its data,
/// and no agent closes an ask.
pub fn closes(event: &Value, handle: &str) -> bool {
    let writer = event["writer"].as_str().unwrap_or_default();
    let ask = if event["kind"] == "decision.applied" {
        &event["data"]["ask"]
    } else {
        &event["subject"]
    };
    closing().iter().any(|kind| event["kind"] == kind.as_str())
        && ask == handle
        && writer != "hook"
        && !writer.starts_with("mcp:")
}

/// The open asks, oldest first; of one session when `session` names one. Events carry their session as the
/// record's `session` column. One pass over the events reads every ask, so a long record costs one walk, not one
/// per ask.
pub fn open_asks<'a>(events: &'a [Value], session: Option<&str>) -> Vec<&'a Value> {
    let readings = readings(events);
    events
        .iter()
        .filter(|event| event["kind"] == "ask.created")
        .filter(|ask| session.is_none_or(|session| ask["session"] == session))
        .filter(|ask| readings.get(handle(ask).as_str()).is_none_or(Reading::open))
        .collect()
}

/// Whether the ask `handle` is open, as the core reads the record.
pub fn is_open(events: &[Value], handle: &str) -> bool {
    reading(events, handle).open()
}

/// When the ask's default applies: the deadline the core last gave it, by an undo of its default or a move (#908),
/// else its own.
pub fn deadline(events: &[Value], ask: &Value) -> Option<u64> {
    reading(events, &handle(ask))
        .deadline
        .or_else(|| ask["data"]["deadline"].as_u64())
}

/// An ask as the core reads the record in order: the first close decides, only the core's undo of a default opens it
/// again, and the core moves an open ask's deadline.
#[derive(Clone, Debug, Default)]
struct Reading {
    closed: Option<&'static str>,
    deadline: Option<u64>,
}

impl Reading {
    fn open(&self) -> bool {
        self.closed.is_none()
    }

    /// Whether no event can open it again: closed other than by its default.
    fn done(&self) -> bool {
        self.closed.is_some_and(|kind| kind != "ask.defaulted")
    }

    /// One event about this ask, in log order.
    fn read(&mut self, event: &Value, handle: &str) {
        if self.closed.is_none() && crate::handed::away(event, handle) {
            self.closed = Some("ask.handed");
        } else if self.closed.is_none() && closes(event, handle) {
            self.closed = closing()
                .iter()
                .find(|kind| event["kind"] == kind.as_str())
                .map(String::as_str);
        } else if self.closed.is_none()
            && event["kind"] == "deadline.moved"
            && event["writer"] == "core"
            && event["subject"] == handle
        {
            self.deadline = event["data"]["deadline"].as_u64().or(self.deadline);
        } else if self.closed == Some("ask.answered")
            && event["kind"] == "approval.withdrawn"
            && event["writer"] == "core"
            && event["subject"] == handle
        {
            // Your yes withdrawn inside the hub's hold, before its steps started (#1101): the ask is open again.
            self.closed = None;
        } else if self.closed == Some("ask.defaulted")
            && event["kind"] == "default.undone"
            && event["writer"] == "core"
            && event["subject"] == handle
        {
            if let Some(again) = event["data"]["deadline"].as_u64() {
                self.closed = None;
                self.deadline = Some(again);
            }
        }
    }
}

/// The ask `handle`, read from every event.
fn reading(events: &[Value], handle: &str) -> Reading {
    let mut reading = Reading::default();
    for event in events {
        reading.read(event, handle);
    }
    reading
}

/// Every ask an event names, each read from the events about it alone: what [`reading`] gives each, in one pass.
/// Only an event about an ask can change one's reading, so the others are passed over.
fn readings(events: &[Value]) -> BTreeMap<&str, Reading> {
    let mut out: BTreeMap<&str, Reading> = BTreeMap::new();
    for event in events {
        if let Some(handle) = about(event) {
            out.entry(handle).or_default().read(event, handle);
        }
    }
    out
}

/// The one ask an event can be about: a decision applied names its ask in its data, any other its subject.
fn about(event: &Value) -> Option<&str> {
    let about = if event["kind"] == "decision.applied" {
        &event["data"]["ask"]
    } else {
        &event["subject"]
    };
    about.as_str().filter(|handle| handle.starts_with("ask:"))
}

/// The readings a session's row shows beside it, newest last.
pub const READINGS: usize = 3;

/// Issue #1141: the record folded as its events arrive, in log order, each once: what the app shows of it, each
/// session's title, the inputs of its state and its open asks, and each ask's reading, not the events themselves.
/// A read costs what it shows, whatever the record's length, and gives what reading every event would.
#[derive(Clone, Debug, Default)]
pub struct Table {
    /// The sessions, in the order each first appears.
    order: Vec<String>,
    sessions: HashMap<String, Session>,
    /// Each thread's title, from the first task.created that names it.
    titles: HashMap<String, Option<String>>,
    /// Every ask an event is about, read as the core reads it.
    readings: HashMap<String, Reading>,
    /// Each taste call raised, by handle: its session and its question (#3234).
    tastes: HashMap<String, (String, String)>,
    /// Each session's taste calls answered where none of their pictures was drawn, by question (#3234).
    unseen: HashMap<String, Vec<String>>,
    /// The ask.created events, in log order, of every ask some event could still leave open.
    asks: Vec<Value>,
    /// Each reading's newest value and the time it is as of, in ms (#1172).
    values: HashMap<String, (f64, u64)>,
    /// Each start's facts from its `start.started` (#1348): the run's approval ask, the issue, the branch and
    /// the repo, by start; and the session each start became, from its `start.session`.
    starts: HashMap<String, Start>,
    started: HashMap<String, String>,
    /// The list's rows the hub built (#1463), by ID: each one's place in the list and the row, as its newest
    /// row.set gives them.
    rows: ListRows,
    holds: Vec<(String, u64)>,
    /// Whether the record holds any row.set: a record from before the hub built rows keeps the app's own reading.
    listed: bool,
    /// Each session's project, from the first event that names one (#1462): the list's heading it goes under.
    projects: HashMap<String, String>,
    /// Each agent the Agents page lists, as its newest agent.reach says it (#2019), in the order the record first names them.
    agents: Vec<(String, Value)>,
    /// The asks each ask showed beside in its newest showing of several, the core's, in batch order (#1345).
    batches: HashMap<String, Vec<String>>,
    landed: HashMap<String, u64>,
}

/// What a start says of the session it became (#1348): the approval ask of the work run it's part of, and the real
/// names a session's page shows.
#[derive(Clone, Debug, Default)]
struct Start {
    ask: String,
    issue: Option<u64>,
    branch: String,
    repo: String,
}

/// What a session's state is read from: of its own events, only the newest of each kind it reads, and each claim's
/// verdict, send-back and checks.
#[derive(Clone, Debug, Default)]
struct Session {
    /// The newest time its events give, but for the core's `session.state` and `session.gone` (#992).
    last_seen: Option<u64>,
    /// The state, cause and status-map entry the core last recorded for it as `session.state` (#992), from the one
    /// reading over the record that `deep status` lists.
    listed: Option<(String, String, &'static str)>,
    /// The state its newest session.attention gives.
    attention: Option<String>,
    /// The `log_pos` of its newest activity: an attention, a tool call or a prompt.
    activity: Option<u64>,
    /// The `log_pos` of its newest work (#992): a tool call, a prompt, or an attention that it works or waits on you.
    /// The sidebar row's claim is its stop's, which neither the turn's end the core records again after the claim nor
    /// the idle prompt a minute later hides.
    work: Option<u64>,
    /// Its newest claim.made: the claim's handle and its `log_pos`.
    claim: Option<(String, u64)>,
    /// Each claim's newest verdict: its outcome and the verdict's handle.
    verdicts: HashMap<String, (String, String)>,
    /// The verdicts a verdict.stale names.
    stale: BTreeSet<String>,
    /// The round each claim's newest send-back names.
    rounds: HashMap<String, Option<u64>>,
    /// The checks each claim's runs ran.
    checks: HashMap<String, BTreeSet<String>>,
    /// Each run's first start of each check, with its time; a run as its JSON.
    starts: HashMap<String, Vec<(String, Option<u64>)>>,
    /// The times each run finished clean.
    passed: HashMap<String, Vec<Option<u64>>>,
    /// Its newest readings (#990), oldest first: what the hub saw beside it, such as its terminal's program status.
    readings: Vec<String>,
    /// How long each check's clean runs took, shortest first.
    took: HashMap<String, Vec<u64>>,
    /// Its newest run's failure when that run failed (#1348): what it gave, its trace included, else its assertion.
    failure: Option<String>,
    /// How many events its own hooks have sent, and when the newest came (#2021): the working mark moves once for
    /// each, and holds still while none comes.
    hooks: (u64, Option<u64>),
    /// The cause of its newest stop of its own turn when that turn ended failed (#2029).
    stopped: Option<String>,
    /// Each claim's newest verdict's reasons the core gave of its own (#2029): each code with its sentence.
    why: HashMap<String, Vec<(String, String)>>,
}

impl Table {
    /// Whether folding `event` in would leave the table as it is (#1482): the hub writing a row it already wrote, or
    /// the core reading a session's state again as it already holds it. Nothing else is judged a no-op.
    pub fn is_noop(&self, event: &Value) -> bool {
        let data = &event["data"];
        match event["kind"].as_str().unwrap_or_default() {
            "row.set" => {
                let Some(id) = data["id"].as_str() else {
                    return false;
                };
                let held = self.rows.get(id);
                self.listed
                    && match data["listed"] == true {
                        true => held.is_some_and(|(order, row)| {
                            order.as_str() == data["order"].as_str().unwrap_or_default()
                                && row == data
                        }),
                        false => held.is_none(),
                    }
            }
            "session.state" => {
                let Some(session) = event["session"].as_str() else {
                    return false;
                };
                event["writer"] == "core"
                    && self
                        .sessions
                        .get(session)
                        .is_some_and(|held| held.listed == Some(listed_of(data)))
            }
            _ => false,
        }
    }

    /// Folds one event in, the next in log order.
    pub fn apply(&mut self, event: &Value) {
        if cfg!(feature = "plant-drops-close") && event["kind"] == "ask.moot" {
            return;
        }
        if let Some(handle) = about(event) {
            self.rows.touch(handle);
            let reading = self.readings.entry(handle.to_owned()).or_default();
            let done = reading.done();
            reading.read(event, handle);
            if !done && reading.done() {
                self.asks.retain(|ask| self::handle(ask) != handle);
            }
            if reading.closed == Some("ask.handed") {
                self.rows.remove(handle);
            }
        }
        if let (Some(session), Some(project)) =
            (event["session"].as_str(), event["project"].as_str())
        {
            if !project.is_empty() {
                self.projects
                    .entry(session.to_owned())
                    .or_insert_with(|| project.to_owned());
            }
        }
        let kind = event["kind"].as_str().unwrap_or_default();
        if kind == "ask.created" {
            self.rows.touch(&handle(event));
        }
        if kind == "ask.created" && !self.readings.get(&handle(event)).is_some_and(Reading::done) {
            self.asks.push(event.clone());
        }
        // A taste call answered where none of the pictures it judges was drawn reads so beside it (#3234).
        if kind == "ask.created" && event["data"]["kind"] == "taste" {
            if let Some(session) = event["session"].as_str() {
                let question = event["data"]["question"].as_str().unwrap_or_default();
                self.tastes
                    .insert(handle(event), (session.to_owned(), question.to_owned()));
            }
        }
        if kind == "ask.answered" && event["writer"] == "core" {
            let pictures = event["data"]["pictures"].as_array();
            let unseen = pictures.is_some_and(|pictures| {
                !pictures.is_empty() && pictures.iter().all(|picture| picture["shown"] != true)
            });
            let taste = event["subject"]
                .as_str()
                .and_then(|ask| self.tastes.get(ask));
            if let (true, Some((session, question))) = (unseen, taste) {
                self.unseen
                    .entry(session.clone())
                    .or_default()
                    .push(question.clone());
            }
        }
        if kind == "reading.recorded" {
            let data = &event["data"];
            if let (Some(reading), Some(value)) = (data["reading"].as_str(), data["value"].as_f64())
            {
                let as_of = data["as_of"].as_u64().unwrap_or(0);
                self.values.insert(reading.to_owned(), (value, as_of));
            }
        }
        // A showing of several asks is one card's, and one notification's (#1345).
        if kind == "ask.batched" && event["writer"] == "core" {
            let asks: Vec<String> = event["data"]["asks"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|item| item["ask"].as_str().map(str::to_owned))
                .collect();
            for ask in &asks {
                self.rows.touch(ask);
            }
            if asks.len() > 1 {
                for ask in &asks {
                    self.batches.insert(ask.clone(), asks.clone());
                }
            }
        }
        if kind == "landing.made" && event["writer"] == "core" && event["data"]["step"] == "landed"
        {
            let claim = event["data"]["claim"].as_str().unwrap_or_default();
            let made = self.sessions.iter().find(|(_, own)| {
                own.claim
                    .as_ref()
                    .is_some_and(|(newest, _)| newest == claim)
                    || own.verdicts.contains_key(claim)
            });
            if let (Some((session, _)), Some(at)) = (made, event["ts"].as_u64()) {
                self.landed.insert(session.clone(), at);
            }
        }
        if kind == "start.started" {
            let data = &event["data"];
            let text = |key: &str| data[key].as_str().unwrap_or_default().to_owned();
            self.starts.insert(
                text("run"),
                Start {
                    ask: text("ask"),
                    issue: data["issue"].as_u64(),
                    branch: text("branch"),
                    repo: text("repo"),
                },
            );
        }
        if kind == "start.session" {
            let data = &event["data"];
            if let (Some(run), Some(session)) = (data["run"].as_str(), data["session"].as_str()) {
                self.started.insert(session.to_owned(), run.to_owned());
            }
        }
        if kind == "row.set" {
            let data = &event["data"];
            if let Some(id) = data["id"].as_str() {
                self.listed = true;
                let handed = |reading: &Reading| reading.closed == Some("ask.handed");
                if data["listed"] == true && !self.readings.get(id).is_some_and(handed) {
                    let order = data["order"].as_str().unwrap_or_default().to_owned();
                    self.rows.set(id, order, data.clone());
                } else {
                    self.rows.remove(id);
                }
            }
        }
        if ["approval.held", "approval.started", "approval.withdrawn"].contains(&kind)
            && event["writer"] == "core"
        {
            if let Some(handle) = event["subject"].as_str() {
                self.holds.retain(|(held, _)| held != handle);
                if let Some(until) = (kind == "approval.held")
                    .then(|| event["data"]["until"].as_u64())
                    .flatten()
                {
                    self.holds.push((handle.to_owned(), until));
                }
            }
        }
        if kind == "agent.reach" {
            let data = &event["data"];
            if let Some(agent) = data["agent"].as_str() {
                match self.agents.iter_mut().find(|(id, _)| id == agent) {
                    Some(newest) => newest.1 = data.clone(),
                    None => self.agents.push((agent.to_owned(), data.clone())),
                }
            }
        }
        if kind == "task.created" {
            if let Some(thread) = event["data"]["thread"].as_str() {
                self.titles
                    .entry(thread.to_owned())
                    .or_insert_with(|| event["data"]["title"].as_str().map(str::to_owned));
            }
        }
        let Some(session) = event["session"].as_str() else {
            return;
        };
        if !self.sessions.contains_key(session) {
            self.order.push(session.to_owned());
        }
        if event["writer"] == "hook" {
            self.rows.touch(&format!("session:{session}"));
        }
        self.sessions
            .entry(session.to_owned())
            .or_default()
            .apply(event, kind);
    }

    /// The rows a read of the hub gives, in its order (#2026): what the views draw until the record before the read is
    /// folded, so Needs you never waits on the history.
    pub fn seeded(rows: &[Value]) -> Table {
        let mut table = Table {
            listed: true,
            ..Table::default()
        };
        for (at, row) in rows.iter().enumerate() {
            if let Some(id) = row["id"].as_str() {
                table.rows.set(id, format!("{at:010}"), row.clone());
            }
        }
        table
    }

    pub fn moved(&self) -> (u64, u64) {
        self.rows.moved()
    }

    pub fn moved_since(&self, at: (u64, u64)) -> Option<HashSet<&str>> {
        self.rows.moved_since(at)
    }

    pub fn holds(&self) -> &[(String, u64)] {
        &self.holds
    }

    /// Whether the record holds the list's rows (#1463), so every view reads them and not its own reading.
    pub fn listed(&self) -> bool {
        self.listed
    }

    /// The list's rows (#1463), in the list's one order: by each row's order key's bytes, then by ID.
    pub fn list(&self) -> Vec<&Value> {
        self.rows.ids().filter_map(|id| self.row_of(id)).collect()
    }

    pub fn touch(&mut self, id: &str) {
        self.rows.touch(id);
    }

    pub fn listed_ids(&self) -> impl Iterator<Item = &str> {
        self.rows.ids()
    }

    /// The hub's count of a session's open asks (#2018): the list's ask rows that are its, where the hub built the
    /// list, else the asks of it that no event closed.
    pub fn asks_of(&self, session: &str) -> usize {
        if self.listed {
            return self
                .rows
                .values()
                .filter(|(_, row)| {
                    row["id"].as_str().is_some_and(|id| id.starts_with("ask:"))
                        && row["session"] == session
                })
                .count();
        }
        self.asks
            .iter()
            .filter(|ask| self.open_of(ask, Some(session)))
            .count()
    }

    /// The list's order key of the row with this ID.
    pub fn order_of(&self, id: &str) -> Option<String> {
        self.rows.get(id).map(|(order, _)| order.clone())
    }

    /// Each agent the Agents page lists, with whether its sessions reach DeepBuild (#2019).
    pub fn agents(&self) -> &[(String, Value)] {
        &self.agents
    }

    /// The list's row with this ID.
    pub fn row_of(&self, id: &str) -> Option<&Value> {
        self.rows.get(id).map(|(_, row)| row)
    }

    /// A reading's newest value and the time it is as of, in ms.
    pub fn value(&self, reading: &str) -> Option<(f64, u64)> {
        self.values.get(reading).copied()
    }

    /// The sessions in the record, in the order they first appear.
    pub fn sessions(&self) -> &[String] {
        &self.order
    }

    /// The title of the session's task, as every surface draws it. The agent chooses it, so its controls and
    /// direction marks show as the question card shows them (#1738); the record keeps the bytes.
    /// The project a session is part of, as its events name it; empty when none does (#1462).
    pub fn project(&self, session: &str) -> String {
        self.projects.get(session).cloned().unwrap_or_default()
    }

    pub fn title(&self, session: &str) -> String {
        // The session's one name (#2018): its row's, as the hub built it, the same on every surface.
        if let Some(title) = self
            .row_of(&format!("session:{session}"))
            .and_then(|row| row["title"].as_str())
        {
            return crate::question::visible(title);
        }
        let title = self
            .titles
            .get(session)
            .cloned()
            .flatten()
            .unwrap_or_else(|| untitled(session));
        crate::question::visible(&title)
    }

    /// How many events a session's own hooks have sent the record, and when the newest came (#2021).
    pub fn hooks(&self, session: &str) -> (u64, Option<u64>) {
        self.sessions.get(session).map_or((0, None), |s| s.hooks)
    }

    /// A session's state.
    pub fn state(&self, session: &str) -> State {
        // An ask the session raised, still open, leaves it needing you.
        if self.asks_you(session) {
            return State::NeedsYou;
        }
        self.sessions
            .get(session)
            .map_or(State::Queued, Session::state)
    }

    /// The sidebar row's words after the session's title, in the language shown (#2403), and the status-map entry its
    /// mark draws (#992): the state the core last recorded for the session as `session.state`, so the sidebar and
    /// `deep status` name it the same, with "process gone mid-turn" for a process gone; then a claim's state, if the
    /// session's newest stop made one. A session with no `session.state` yet reads as [`Table::state`] does, but for its
    /// stop's claim, which it keeps.
    pub fn row(&self, session: &str, now: u64) -> (String, &'static str) {
        // The hub's row (#1463), the one reading of the session (#2018): its word and its entry, read no second way.
        if let Some(row) = self.row_of(&format!("session:{session}")) {
            let word = row["word"].as_str().unwrap_or_default();
            // The planted app reads a session waiting on you as working, in a build with the env-plants feature only.
            if crate::plain::planted("waiting-as-working") && word == "needs you" {
                return (shown("working").to_owned(), "running");
            }
            return (
                shown(word).to_owned(),
                entry_of(row["entry"].as_str().unwrap_or_default()),
            );
        }
        // The claim the row adds is its stop's, which only later work hides.
        let claim = match self.sessions.get(session) {
            Some(own) if !self.asks_you(session) => own.read(own.work),
            _ => self.state(session),
        };
        let Some((listed, cause, entry)) =
            self.sessions.get(session).and_then(|s| s.listed.as_ref())
        else {
            return (claim.text(now), claim.entry());
        };
        // The planted app reads a session waiting on you as working, in a build with the env-plants feature only.
        let planted = crate::plain::planted("waiting-as-working");
        // A claim's state or a task not started, which the core recorded as the session's (#2018), is the row's, with
        // the entry it was sent: the app adds no reading of the claim of its own beside it.
        if CLAIMED.contains(&cause.as_str()) {
            return (shown(listed).to_owned(), entry);
        }
        // The word and entry it was sent (#1456), read by its cause, a code: never by matching the word.
        let (word, entry) = match cause.as_str() {
            "waiting" if planted => (shown("working").to_owned(), "running"),
            "gone" => (copy::text("states.flagged_gone").to_owned(), *entry),
            "quiet" => {
                let last_seen = self
                    .sessions
                    .get(session)
                    .and_then(|s| s.last_seen)
                    .unwrap_or(0);
                (State::Quiet { last_seen }.text(now), *entry)
            }
            _ => (shown(listed).to_owned(), *entry),
        };
        match claim {
            State::SaysDone { .. }
            | State::Pass
            | State::SentBack { .. }
            | State::Blocked
            | State::Invalid
            | State::Inconclusive
            | State::Stale => (
                copy::fill("states.word_claim", &[&word, &claim.text(now)]),
                claim.entry(),
            ),
            _ => (word, entry),
        }
    }

    /// The session's taste calls answered where none of their pictures was drawn, by question (#3234).
    pub fn unseen(&self, session: &str) -> &[String] {
        self.unseen.get(session).map_or(&[], Vec::as_slice)
    }

    /// A session's newest readings, oldest first, at most [`READINGS`].
    pub fn readings(&self, session: &str) -> &[String] {
        self.sessions.get(session).map_or(&[], |s| &s.readings)
    }

    /// Every session in the record, with its name and its state: in the list's one order where the hub built the
    /// list's rows (#1463, #2018), else in the order each first appears.
    pub fn every_session(&self) -> Vec<(String, String, State)> {
        if self.listed {
            return self
                .list()
                .into_iter()
                .filter_map(|row| row["id"].as_str()?.strip_prefix("session:"))
                .map(|session| (session.to_owned(), self.title(session), self.state(session)))
                .collect();
        }
        self.order
            .iter()
            .map(|session| (session.clone(), self.title(session), self.state(session)))
            .collect()
    }

    pub fn open_ask(&self, handle: &str) -> Option<&Value> {
        let id = handle.strip_prefix("ask:")?;
        self.asks
            .iter()
            .rev()
            .find(|ask| ask["id"].as_str().unwrap_or_default() == id)
            .filter(|_| self.is_open(handle))
    }

    /// The open asks, oldest first; of one session when `session` names one.
    pub fn open_asks(&self, session: Option<&str>) -> Vec<&Value> {
        self.asks
            .iter()
            .filter(|ask| self.open_of(ask, session))
            .collect()
    }

    /// Whether `ask` is open, and of `session` when it names one: a count or a test of the open asks reads each through
    /// this and builds no list (#2661).
    fn open_of(&self, ask: &Value, session: Option<&str>) -> bool {
        session.is_none_or(|session| ask["session"] == session) && self.is_open(&handle(ask))
    }

    /// Whether `session` has an ask open.
    fn asks_you(&self, session: &str) -> bool {
        self.asks.iter().any(|ask| self.open_of(ask, Some(session)))
    }

    /// How many asks a decision applied for you closed: #2026's planted count adds them back.
    pub fn decided(&self) -> usize {
        self.readings
            .values()
            .filter(|reading| reading.closed == Some("decision.applied"))
            .count()
    }

    /// Whether the ask `handle` is open: any ask no event closed is, whether or not the record holds its creation.
    pub fn is_open(&self, handle: &str) -> bool {
        self.readings.get(handle).is_none_or(Reading::open)
    }

    pub fn closed_by(&self, handle: &str) -> Option<&'static str> {
        self.readings.get(handle).and_then(|reading| reading.closed)
    }

    /// When the ask's default applies: the deadline the core last gave it, else its own.
    /// The asks `handle` showed beside in its newest showing of several, itself among them; empty when it showed alone (#1345).
    pub fn batch(&self, handle: &str) -> &[String] {
        self.batches.get(handle).map_or(&[], Vec::as_slice)
    }

    pub fn deadline(&self, ask: &Value) -> Option<u64> {
        self.readings
            .get(&handle(ask))
            .and_then(|reading| reading.deadline)
            .or_else(|| ask["data"]["deadline"].as_u64())
    }

    pub fn landed(&self, session: &str) -> Option<u64> {
        self.landed.get(session).copied()
    }

    /// The failure of the session's newest run, when it failed (#1348).
    pub fn failure(&self, session: &str) -> Option<&str> {
        self.sessions.get(session)?.failure.as_deref()
    }

    /// The cause of a session's newest stop when its turn ended failed (#2029), with the core's text for it: its list
    /// row's why, as the hub words it.
    pub fn stopped(&self, session: &str) -> Option<(String, String)> {
        let cause = self.sessions.get(session)?.stopped.clone()?;
        let row = self.row_of(&format!("session:{session}"));
        let core = row
            .and_then(|row| row["why"].as_str())
            .unwrap_or_else(|| copy::text("states.turn_ended_failed"));
        Some((cause, core.to_owned()))
    }

    /// The reasons the core gave of its own (#2029) to the verdict on a session's newest claim: each code with its sentence.
    pub fn why(&self, session: &str) -> &[(String, String)] {
        let Some(own) = self.sessions.get(session) else {
            return &[];
        };
        own.claim
            .as_ref()
            .and_then(|(claim, _)| own.why.get(claim))
            .map_or(&[], Vec::as_slice)
    }

    /// The real names a session's page shows of a session a work run started (#1348): the session, and its start's
    /// issue, branch and repo. None for a session no start names.
    pub fn names(&self, session: &str) -> Vec<String> {
        let Some(start) = self
            .started
            .get(session)
            .and_then(|run| self.starts.get(run))
        else {
            return Vec::new();
        };
        let mut names = vec![copy::fill("states.name_session", &[&session])];
        names.extend(
            start
                .issue
                .map(|issue| copy::fill("states.name_issue", &[&issue])),
        );
        names.extend(
            (!start.branch.is_empty()).then(|| copy::fill("states.name_branch", &[&start.branch])),
        );
        names.extend(
            (!start.repo.is_empty()).then(|| copy::fill("states.name_repo", &[&start.repo])),
        );
        names
    }

    /// Each work run whose every session has stopped (#1348): none queued, working, waiting on its checks or sent
    /// back to try again. A run is its approval's ask, with its sessions in the order they started.
    pub fn ended_runs(&self) -> Vec<(String, Vec<String>)> {
        let mut runs: Vec<(String, Vec<String>)> = Vec::new();
        for session in &self.order {
            let Some(start) = self
                .started
                .get(session)
                .and_then(|run| self.starts.get(run))
            else {
                continue;
            };
            match runs.iter_mut().find(|(ask, _)| *ask == start.ask) {
                Some((_, sessions)) => sessions.push(session.clone()),
                None => runs.push((start.ask.clone(), vec![session.clone()])),
            }
        }
        runs.retain(|(_, sessions)| {
            sessions.iter().all(|session| {
                !matches!(
                    self.state(session),
                    State::Queued
                        | State::Working
                        | State::SaysDone { .. }
                        | State::SentBack { .. }
                )
            })
        });
        runs
    }
}

impl Session {
    /// One of the session's events, the next in log order.
    fn apply(&mut self, event: &Value, kind: &str) {
        let data = &event["data"];
        let text = |value: &Value| value.as_str().map(str::to_owned);
        let pos = event["log_pos"].as_u64().unwrap_or(0);
        if event["writer"] == "hook" {
            self.hooks = (self.hooks.0 + 1, event["ts"].as_u64().or(self.hooks.1));
        }
        // A reading is shown beside the session and moves nothing about it (#990): no state, no sign of life.
        if kind == "session.reading" {
            if let Some(reading) = text(&data["reading"]) {
                self.readings.push(reading);
                let over = self.readings.len().saturating_sub(READINGS);
                self.readings.drain(..over);
            }
            return;
        }
        // The core's reading of its state and its finding the process gone (#992) are no sign of the session.
        if kind == "session.state" || kind == "session.gone" {
            if kind == "session.state" && event["writer"] == "core" {
                self.listed = Some(listed_of(data));
            }
            return;
        }
        if let Some(ts) = event["ts"].as_u64() {
            self.last_seen = Some(self.last_seen.map_or(ts, |seen| seen.max(ts)));
        }
        if kind == "session.attention" {
            self.attention = Some(data["state"].as_str().unwrap_or_default().to_owned());
        }
        if [
            "session.attention",
            "tool.before",
            "tool.after",
            "prompt.submitted",
        ]
        .contains(&kind)
        {
            self.activity = Some(pos);
            // A turn's end, the core's again after its claim, the idle prompt's a minute later (#992), or the core's
            // quiet reading is no new work.
            if kind != "session.attention"
                || ["working", "waiting"].contains(&data["state"].as_str().unwrap_or_default())
            {
                self.work = Some(pos);
            }
        }
        match kind {
            "claim.made" => {
                let id = event["id"].as_str().unwrap_or_default();
                self.claim = Some((format!("claim:{id}"), pos));
            }
            "verdict.made" => {
                if let Some(claim) = text(&data["claim"]) {
                    let outcome = data["outcome"].as_str().unwrap_or_default().to_owned();
                    let verdict = data["verdict"].as_str().unwrap_or_default().to_owned();
                    let why = data["why"].as_array().into_iter().flatten();
                    let why = why.map(|w| {
                        (
                            text(&w["reason"]).unwrap_or_default(),
                            text(&w["text"]).unwrap_or_default(),
                        )
                    });
                    self.why.insert(claim.clone(), why.collect());
                    self.verdicts.insert(claim, (outcome, verdict));
                }
            }
            "verdict.stale" => self.stale.extend(text(&data["verdict"])),
            // A child's stop ends no turn of the session's own; a turn that ended well names no cause to show.
            "agent.stop" if data["child"].is_null() => {
                self.stopped =
                    (data["outcome"] == "failed").then(|| text(&data["cause"]).unwrap_or_default());
            }
            "claim.sent_back" => {
                if let Some(claim) = text(&data["claim"]) {
                    self.rounds.insert(claim, data["round"].as_u64());
                }
            }
            "run.started" => {
                let Some(check) = text(&data["check"]) else {
                    return;
                };
                if let Some(claim) = text(&data["claim"]) {
                    self.checks.entry(claim).or_default().insert(check.clone());
                }
                let run = data["run"].to_string();
                let starts = self.starts.entry(run.clone()).or_default();
                if starts.iter().any(|(known, _)| *known == check) {
                    return;
                }
                let at = event["ts"].as_u64();
                starts.push((check.clone(), at));
                for finished in self.passed.get(&run).into_iter().flatten() {
                    took(&mut self.took, &check, at, *finished);
                }
            }
            "run.finished" if data["outcome"] == "failed" => {
                self.failure = ["actual", "assertion", "check"]
                    .iter()
                    .find_map(|key| text(&data[*key]).filter(|text| !text.is_empty()));
            }
            "run.finished" if data["outcome"] == "passed" => {
                self.failure = None;
                let run = data["run"].to_string();
                let at = event["ts"].as_u64();
                self.passed.entry(run.clone()).or_default().push(at);
                for (check, started) in self.starts.get(&run).into_iter().flatten() {
                    took(&mut self.took, check, *started, at);
                }
            }
            _ => {}
        }
    }

    /// Its state, with no ask of it open.
    fn state(&self) -> State {
        self.read(self.activity)
    }

    /// Its state, with no ask of it open, with `activity` as its newest activity: a claim made since shows.
    fn read(&self, activity: Option<u64>) -> State {
        if let Some((claim, _)) = self
            .claim
            .as_ref()
            .filter(|(_, at)| activity.is_none_or(|activity| activity < *at))
        {
            let Some((outcome, verdict)) = self.verdicts.get(claim) else {
                return State::SaysDone {
                    expected_ms: self.expected(claim),
                };
            };
            if self.stale.contains(verdict) {
                return State::Stale;
            }
            return match outcome.as_str() {
                "PASS" => State::Pass,
                "FAIL" => State::SentBack {
                    round: self.rounds.get(claim).copied().flatten().unwrap_or(1),
                },
                "BLOCKED" => State::Blocked,
                "INVALID" => State::Invalid,
                _ => State::Inconclusive,
            };
        }
        match self.attention.as_deref() {
            Some("unknown") => State::Quiet {
                last_seen: self.last_seen.unwrap_or(0),
            },
            Some(_) => State::Working,
            None if activity.is_some() => State::Working,
            None => State::Queued,
        }
    }

    /// How long the claim's checks are expected to take: for each check it runs, the median of that check's clean
    /// runs, the longest of them.
    fn expected(&self, claim: &str) -> Option<u64> {
        self.checks
            .get(claim)
            .into_iter()
            .flatten()
            .filter_map(|check| {
                let took = self.took.get(check)?;
                took.get(took.len() / 2).copied()
            })
            .max()
    }
}

/// A clean run of `check` that started at `started` and finished at `finished` took the time between, kept in order.
fn took(
    took: &mut HashMap<String, Vec<u64>>,
    check: &str,
    started: Option<u64>,
    finished: Option<u64>,
) {
    if let Some(ms) = finished
        .zip(started)
        .and_then(|(finished, started)| finished.checked_sub(started))
    {
        let took = took.entry(check.to_owned()).or_default();
        let at = took.partition_point(|known| *known <= ms);
        took.insert(at, ms);
    }
}

/// A session's title when no task names it.
fn untitled(session: &str) -> String {
    copy::fill("states.untitled", &[&&session[..session.len().min(8)]])
}

/// The verdict line the app sends to the session's chat. What DeepBuild sends to an agent stays in English (#2403),
/// whatever language the app draws in.
pub fn verdict_line(table: &Table, session: &str, now: u64) -> String {
    let state = table.state(session);
    format!(
        "DeepBuild {} {} · {}", // copy-exception: sent to the agent, in English
        glyph(state.entry()),
        state.said(now, Said::English),
        table.title(session)
    )
}

/// The one count of what needs you: every open ask in the record, the same on every device.
pub fn count(table: &Table) -> usize {
    if table.listed() {
        return table
            .list()
            .iter()
            .filter(|row| row["id"].as_str().is_some_and(|id| id.starts_with("ask:")))
            .count();
    }
    table.open_asks(None).len()
}

/// A status-map entry the hub names, as the table holds it; one the table doesn't name draws as idle.
pub fn entry_of(entry: &str) -> &'static str {
    TABLE
        .iter()
        .find(|(_, known, _)| *known == entry)
        .map_or("idle", |(_, known, _)| known)
}

/// The menu bar's menu under the count: a line per session, its task and its status mark. A record whose rows the hub
/// built (#1463) says each session as the list and `deep status` do: its row's title, its entry's mark and its word
/// (#1462).
pub fn menu(table: &Table, now: u64) -> Vec<String> {
    if table.listed() {
        return table
            .list()
            .into_iter()
            .filter(|row| {
                row["id"]
                    .as_str()
                    .is_some_and(|id| id.starts_with("session:"))
            })
            .map(|row| {
                let text = |key: &str| row[key].as_str().unwrap_or_default();
                let title = crate::question::visible(text("title"));
                copy::fill(
                    "states.menu_row",
                    &[
                        &title,
                        &glyph(entry_of(text("entry"))),
                        &shown(text("word")),
                    ],
                )
            })
            .collect();
    }
    table
        .every_session()
        .into_iter()
        .map(|(_, title, state)| {
            copy::fill("states.menu_row_marked", &[&title, &mark(&state, now)])
        })
        .collect()
}

#[cfg(test)]
mod tests;
