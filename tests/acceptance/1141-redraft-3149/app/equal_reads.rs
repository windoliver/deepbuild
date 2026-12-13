#[path = "../../1141/app/surface.rs"]
mod surface;

#[allow(dead_code)]
#[path = "../../1141/app/reference/states.rs"]
mod merge_base_states;

#[path = "later_notifier.rs"]
mod later_notifier;

use std::collections::{BTreeSet, HashMap};

use deep_app::notify::{Notification, Notifier, NOTIFY_AFTER};
use deep_app::record;
use later_notifier as reference;
use merge_base_states as base;
use serde_json::{json, Value};

const SEEDS: std::ops::RangeInclusive<u64> = 1..=12;
const RECORDS: usize = 1_200;
const BEFORE_START: usize = 300;
const WORKING_SESSIONS: u64 = 8;
const T0: u64 = 1_760_000_000_000;
const HALF_HOUR: u64 = 1_800_000;
const REOPENED_AFTER_MS: u64 = 30_000;
const BURST_ASKS: usize = 10;
const BURST_SESSIONS: u64 = 4;
const CLOSES: [&str; 7] = [
    "decision.applied",
    "ask.answered",
    "ask.defaulted",
    "ask.escalated",
    "ask.cancelled",
    "ask.superseded",
    "ask.moot",
];
const WRITERS: [&str; 4] = ["core", "app", "hook", "mcp:agent"];
const OUTCOMES: [&str; 5] = ["PASS", "FAIL", "BLOCKED", "INVALID", "INCONCLUSIVE"];
const ATTENTION: [&str; 4] = ["working", "waiting", "unknown", "finished"];
const MOMENTS: [&str; 3] = ["today", "tomorrow", "another day"];

struct Rng(u64);

impl Rng {
    fn new(seed: u64) -> Rng {
        Rng(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1)
    }

    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0.wrapping_mul(0x2545_f491_4f6c_dd1d) >> 32) % n
    }

    fn pick<'a, T>(&mut self, items: &'a [T]) -> &'a T {
        &items[self.below(items.len() as u64) as usize]
    }
}

fn session_id(seed: u64, k: u64) -> String {
    format!("{:08x}-3149-4000-8000-{seed:06}{k:06}", 0x5e55_0000 + k)
}

struct Stream {
    seed: u64,
    rng: Rng,
    ts: u64,
    out: Vec<Value>,
    asks: Vec<(String, String)>,
    opened_at: HashMap<String, u64>,
    defaulted: Vec<String>,
    claims: Vec<(String, String)>,
    runs: Vec<(String, String)>,
    verdicts: Vec<(String, String)>,
}

impl Stream {
    fn new(seed: u64) -> Stream {
        Stream {
            seed,
            rng: Rng::new(seed),
            ts: T0,
            out: Vec::new(),
            asks: Vec::new(),
            opened_at: HashMap::new(),
            defaulted: Vec::new(),
            claims: Vec::new(),
            runs: Vec::new(),
            verdicts: Vec::new(),
        }
    }

    fn next_id(&self) -> String {
        format!("01KR{:04}{:018}", self.seed, self.out.len() + 1)
    }

    fn event(&self, kind: &str, writer: &str, session: Option<&str>, data: Value) -> Value {
        let mut event = json!({
            "v": 1, "id": self.next_id(), "kind": kind, "log_pos": self.out.len() + 1, "writer": writer,
            "actor": "you", "scope": "you", "ts": self.ts, "data": data, "evidence": [], "verified": true,
        });
        if let Some(session) = session {
            event["session"] = json!(session);
        }
        event
    }

    fn about(&self, mut event: Value, ask: &str) -> Value {
        event["subject"] = json!(ask);
        event
    }

    fn push(&mut self, event: Value) {
        self.out.push(event);
    }

    fn deadline(&mut self) -> u64 {
        self.ts + (1 + self.rng.below(144)) * HALF_HOUR
    }

    fn tool_call(&mut self, session: &str) {
        let kind = *self
            .rng
            .pick(&["tool.before", "tool.after", "prompt.submitted", "agent.stop"]);
        let event = self.event(
            kind,
            "hook",
            Some(session),
            json!({ "kind": "shell", "command": "npm test" }),
        );
        self.push(event);
    }

    fn ask(&mut self, session: &str) {
        let n = self.out.len() + 1;
        let deadline = self.deadline();
        let kind = *self.rng.pick(&["taste", "authority"]);
        let default = *self.rng.pick(&["yes", "no"]);
        let writer = *self.rng.pick(&["core", "mcp:agent"]);
        let event = self.event(
            "ask.created",
            writer,
            Some(session),
            json!({
                "kind": kind, "question": format!("Question {n}?"),
                "options": [{ "id": "yes", "label": "Yes" }, { "id": "no", "label": "No" }],
                "default": default, "deadline": deadline, "owner": "you",
            }),
        );
        let handle = format!("ask:{}", self.next_id());
        self.opened_at.insert(handle.clone(), self.ts);
        self.asks.push((handle, session.to_owned()));
        self.push(event);
    }

    fn burst_of_asks(&mut self) {
        let first = self.rng.below(WORKING_SESSIONS);
        for i in 0..BURST_ASKS {
            if i > 0 {
                self.ts += 20 + self.rng.below(60);
            }
            let k = (first + self.rng.below(BURST_SESSIONS)) % WORKING_SESSIONS;
            self.ask(&session_id(self.seed, k));
        }
        self.ts += 1_000;
    }

    fn close(&mut self) {
        let newest = self.asks.len().min(6) as u64;
        let (ask, of) = if self.rng.below(5) < 4 {
            self.asks[self.asks.len() - 1 - self.rng.below(newest) as usize].clone()
        } else {
            self.rng.pick(&self.asks).clone()
        };
        let kind = *self.rng.pick(&CLOSES);
        let writer = if self.rng.below(3) == 0 {
            *self.rng.pick(&WRITERS)
        } else {
            "core"
        };
        let column = (self.rng.below(2) == 0).then_some(of.as_str());
        let close = if kind == "decision.applied" {
            let (named, _) = self.rng.pick(&self.asks).clone();
            let data = json!({ "decision": format!("decision:{}", self.next_id()), "ask": ask });
            self.about(self.event(kind, writer, column, data), &named)
        } else {
            self.about(self.event(kind, writer, column, json!({})), &ask)
        };
        if kind == "ask.defaulted" {
            self.defaulted.push(ask);
        }
        self.push(close);
    }

    fn opens_again(&mut self, kind: &str, session: &str) {
        let ask = if kind == "default.undone" && !self.defaulted.is_empty() && self.rng.below(10) < 7
        {
            self.rng.pick(&self.defaulted).clone()
        } else {
            self.rng.pick(&self.asks).0.clone()
        };
        let writer = if self.rng.below(4) < 3 {
            "core"
        } else {
            *self.rng.pick(&WRITERS)
        };
        let deadline = self.deadline();
        let data = match kind {
            "default.undone" if self.rng.below(20) < 17 => json!({ "deadline": deadline }),
            "default.undone" => json!({}),
            _ => json!({ "deadline": deadline, "span": 3_600_000, "because": "notice" }),
        };
        let opens = writer == "core" && data["deadline"].is_u64();
        let last = self.opened_at.get(&ask).copied().unwrap_or(0);
        if opens && self.ts.saturating_sub(last) < REOPENED_AFTER_MS {
            self.tool_call(session);
            return;
        }
        if opens {
            self.opened_at.insert(ask.clone(), self.ts);
        }
        let event = self.about(self.event(kind, writer, None, data), &ask);
        self.push(event);
    }

    fn claim(&mut self, session: &str) {
        let claim = format!("claim:{}", self.next_id());
        self.claims.push((claim.clone(), session.to_owned()));
        let made = self.event(
            "claim.made",
            "mcp:agent",
            Some(session),
            json!({ "summary": "done" }),
        );
        self.push(made);
        if self.rng.below(2) == 0 {
            let verdict = format!("verdict:{}", self.next_id());
            let outcome = *self.rng.pick(&OUTCOMES);
            let judged = self.event(
                "verdict.made",
                "core",
                Some(session),
                json!({ "claim": claim, "verdict": verdict, "outcome": outcome }),
            );
            self.push(judged);
            self.verdicts.push((verdict.clone(), session.to_owned()));
            if self.rng.below(3) == 0 {
                let stale = self.event(
                    "verdict.stale",
                    "core",
                    Some(session),
                    json!({ "verdict": verdict }),
                );
                self.push(stale);
            }
        }
    }

    fn recent_claim(&mut self, among: usize) -> (String, String) {
        let newest = self.claims.len().min(among) as u64;
        self.claims[self.claims.len() - 1 - self.rng.below(newest) as usize].clone()
    }

    fn step(&mut self) {
        self.ts += 200 + self.rng.below(2_800);
        let k = self.rng.below(WORKING_SESSIONS + 1);
        let session = session_id(self.seed, k);
        if k == WORKING_SESSIONS {
            let event = if self.rng.below(2) == 0 {
                self.event("agent.stop", "hook", Some(&session), json!({}))
            } else {
                self.event("notice.sent", "core", Some(&session), json!({}))
            };
            self.push(event);
            return;
        }
        let roll = self.rng.below(400);
        if roll == 0 {
            self.burst_of_asks();
            return;
        }
        let asked = !self.asks.is_empty();
        let claimed = !self.claims.is_empty();
        match roll / 4 {
            24..=29 => {
                let state = *self.rng.pick(&ATTENTION);
                let event = self.event(
                    "session.attention",
                    "hook",
                    Some(&session),
                    json!({ "state": state }),
                );
                self.push(event);
            }
            30..=33 => {
                let thread = session_id(self.seed, self.rng.below(WORKING_SESSIONS));
                let title = format!("Task {}", self.rng.below(20));
                let column = (self.rng.below(2) == 0).then_some(session.as_str());
                let event = self.event(
                    "task.created",
                    "core",
                    column,
                    json!({ "thread": thread, "title": title }),
                );
                self.push(event);
            }
            34..=41 => self.ask(&session),
            42..=63 if asked => self.close(),
            64..=68 if asked => self.opens_again("default.undone", &session),
            69..=73 if asked => self.opens_again("deadline.moved", &session),
            74..=79 => self.claim(&session),
            80..=83 if claimed => {
                let (claim, of) = self.recent_claim(3);
                let run = format!("run:{}", self.next_id());
                self.runs.push((run.clone(), of.clone()));
                let check = format!("k{}", self.rng.below(3));
                let event = self.event(
                    "run.started",
                    "core",
                    Some(&of),
                    json!({ "claim": claim, "check": check, "run": run }),
                );
                self.push(event);
            }
            84..=86 if !self.runs.is_empty() => {
                let (run, of) = self.rng.pick(&self.runs).clone();
                let outcome = if self.rng.below(4) < 3 {
                    "passed"
                } else {
                    "failed"
                };
                let event = self.event(
                    "run.finished",
                    "core",
                    Some(&of),
                    json!({ "run": run, "outcome": outcome }),
                );
                self.push(event);
            }
            87..=91 if claimed => {
                let (claim, of) = self.recent_claim(4);
                let verdict = format!("verdict:{}", self.next_id());
                self.verdicts.push((verdict.clone(), of.clone()));
                let outcome = *self.rng.pick(&OUTCOMES);
                let event = self.event(
                    "verdict.made",
                    "core",
                    Some(&of),
                    json!({ "claim": claim, "verdict": verdict, "outcome": outcome }),
                );
                self.push(event);
            }
            92..=93 if !self.verdicts.is_empty() => {
                let (verdict, of) = self.rng.pick(&self.verdicts).clone();
                let event = self.event(
                    "verdict.stale",
                    "core",
                    Some(&of),
                    json!({ "verdict": verdict }),
                );
                self.push(event);
            }
            94..=95 if claimed => {
                let (claim, of) = self.rng.pick(&self.claims).clone();
                let round = 1 + self.rng.below(3);
                let event = self.event(
                    "claim.sent_back",
                    "core",
                    Some(&of),
                    json!({ "claim": claim, "round": round }),
                );
                self.push(event);
            }
            _ => self.tool_call(&session),
        }
    }
}

fn stream(seed: u64) -> Vec<Value> {
    let mut stream = Stream::new(seed);
    while stream.out.len() < RECORDS {
        stream.step();
    }
    stream.out.truncate(RECORDS);
    stream.out
}

#[derive(Default)]
struct Reached {
    closes_written: BTreeSet<(String, String)>,
    closed_by: BTreeSet<String>,
    decision_by_data: bool,
    reopened: bool,
    moved: bool,
    states: BTreeSet<String>,
    titled_by_task: bool,
    ask_posts: usize,
    notice_posts: usize,
    withdrawals: usize,
    several_sessions_one_sound: usize,
    newest_kept: usize,
    silent_within_window: usize,
    moments: BTreeSet<&'static str>,
}

fn line(ask: &Option<String>, session: &str, title: &str, text: &str, sound: String) -> String {
    format!(
        "{} · session {session} · {title:?} · {text:?} · sound {sound}",
        ask.as_deref().unwrap_or("notice")
    )
}

fn app_line(n: &Notification) -> String {
    line(&n.ask, &n.session, &n.title, &n.text, format!("{:?}", n.sound))
}

fn reference_line(n: &reference::Notification) -> String {
    line(&n.ask, &n.session, &n.title, &n.text, format!("{:?}", n.sound))
}

fn subject_of(line: &str) -> String {
    let mut parts = line.split(" · ");
    match parts.next() {
        Some("notice") => format!("the notice for {}", parts.next().unwrap_or_default()),
        Some(ask) => ask.to_owned(),
        None => String::new(),
    }
}

fn session_of(line: &str) -> &str {
    line.split(" · ").nth(1).unwrap_or_default()
}

fn history(events: &[Value], ask: &str) -> String {
    events
        .iter()
        .filter(|event| {
            event["subject"] == ask || event["data"]["ask"] == ask || base::handle(event) == ask
        })
        .map(|event| {
            format!(
                "{} {} @{}",
                event["kind"].as_str().unwrap_or("?"),
                event["writer"].as_str().unwrap_or("?"),
                event["log_pos"]
            )
        })
        .collect::<Vec<_>>()
        .join(", ")
}

fn deciding_close<'a>(events: &'a [Value], ask: &str) -> Option<&'a Value> {
    let mut closed: Option<&Value> = None;
    for event in events {
        if closed.is_none() && base::closes(event, ask) {
            closed = Some(event);
        } else if closed.is_some_and(|close| close["kind"] == "ask.defaulted")
            && event["kind"] == "default.undone"
            && event["writer"] == "core"
            && event["subject"] == ask
            && event["data"]["deadline"].is_u64()
        {
            closed = None;
        }
    }
    closed
}

fn open_asks_differ(events: &[Value], scope: Option<&str>, at: &str) -> Result<(), String> {
    let want: Vec<String> = base::open_asks(events, scope)
        .into_iter()
        .map(base::handle)
        .collect();
    let got = surface::open_asks(scope);
    if got == want {
        return Ok(());
    }
    let of = scope.unwrap_or("every session");
    let odd = got
        .iter()
        .find(|ask| !want.contains(ask))
        .or_else(|| want.iter().find(|ask| !got.contains(ask)));
    let Some(ask) = odd else {
        return Err(format!(
            "{at}: the open asks of {of} stand in another order: app {got:?}, merge base {want:?}"
        ));
    };
    let (merge_base_reads, app_reads) = if want.contains(ask) {
        ("open", "closed")
    } else {
        ("closed", "open")
    };
    Err(format!(
        "{at}: {ask} reads {merge_base_reads} in the merge base's whole-list read and {app_reads} in the app's folded \
         view, among the open asks of {of} (app {got:?}, merge base {want:?}); the events about it: {}",
        history(events, ask)
    ))
}

fn asks_differ(events: &[Value], at: &str) -> Result<(), String> {
    open_asks_differ(events, None, at)?;
    for session in base::sessions(events) {
        open_asks_differ(events, Some(&session), at)?;
    }
    for ask in base::open_asks(events, None) {
        let handle = base::handle(ask);
        let (want, got) = (base::deadline(events, ask), surface::deadline(&handle));
        if got != want {
            return Err(format!(
                "{at}: {handle} defaults at {want:?} in the merge base's whole-list read and at {got:?} in the app's \
                 folded view; the events about it: {}",
                history(events, &handle)
            ));
        }
    }
    Ok(())
}

fn sessions_differ(events: &[Value], at: &str, reached: &mut Reached) -> Result<(), String> {
    let want: Vec<(String, String, String)> = base::every_session(events)
        .into_iter()
        .map(|(session, title, state)| (session, title, format!("{state:?}")))
        .collect();
    let got: Vec<(String, String, String)> = surface::sidebar()
        .into_iter()
        .map(|(session, title, state)| (session, title, format!("{state:?}")))
        .collect();
    if got != want {
        let first = (0..want.len().max(got.len()))
            .find(|&i| got.get(i) != want.get(i))
            .unwrap_or(0);
        let session = got
            .get(first)
            .or(want.get(first))
            .map_or("", |(session, ..)| session.as_str());
        return Err(format!(
            "{at}: session {session} reads {:?} in the app's sidebar and {:?} in the merge base's whole-list read",
            got.get(first),
            want.get(first)
        ));
    }
    for (_, title, state) in base::every_session(events) {
        reached.states.insert(state.word().to_owned());
        reached.titled_by_task |= title.starts_with("Task ");
    }
    Ok(())
}

fn posts_differ(got: &[String], want: &[String], at: &str) -> Result<(), String> {
    if got == want {
        return Ok(());
    }
    let first = (0..got.len().max(want.len()))
        .find(|&i| got.get(i) != want.get(i))
        .unwrap_or(0);
    let named = got.get(first).or(want.get(first)).map_or_else(String::new, |line| subject_of(line));
    Err(format!(
        "{at}: {named} is where the posts part: the app's notifier posted {got:#?}, the merge base's whole-list \
         notifier under the later rules {want:#?}"
    ))
}

fn held_differ(got: &[String], want: &[String], at: &str) -> Result<(), String> {
    if got == want {
        return Ok(());
    }
    let odd = got
        .iter()
        .find(|line| !want.contains(line))
        .or_else(|| want.iter().find(|line| !got.contains(line)));
    let named = odd.map_or_else(|| "the order".to_owned(), |line| subject_of(line));
    Err(format!(
        "{at}: {named} differs in what Notification Center holds: {got:#?} from the app, {want:#?} from the merge \
         base's whole-list notifier under the later rules"
    ))
}

fn moment_of(text: &str) -> Option<&'static str> {
    let (_, moment) = text.rsplit_once(", at ")?;
    let moment = moment.strip_suffix('.')?;
    if moment.starts_with("tomorrow ") {
        Some(MOMENTS[1])
    } else if moment.starts_with(|c: char| c.is_ascii_digit()) {
        Some(MOMENTS[0])
    } else {
        Some(MOMENTS[2])
    }
}

fn tally_tick(
    reached: &mut Reached,
    held_before: &[String],
    posts: &[reference::Notification],
    held_after: &[String],
    replaced: bool,
) {
    let asks: Vec<&reference::Notification> = posts.iter().filter(|n| n.ask.is_some()).collect();
    reached.ask_posts += asks.len();
    reached.notice_posts += posts.len() - asks.len();
    reached.withdrawals += held_before
        .iter()
        .filter(|line| line.starts_with("ask:"))
        .filter(|line| !held_after.iter().any(|now| session_of(now) == session_of(line)))
        .count();
    let sessions: BTreeSet<&str> = asks.iter().map(|n| n.session.as_str()).collect();
    let sounds = asks.iter().filter(|n| n.sound.is_some()).count();
    if sessions.len() > 1 && sounds == 1 {
        reached.several_sessions_one_sound += 1;
    }
    if !asks.is_empty() && sounds == 0 {
        reached.silent_within_window += 1;
    }
    if replaced {
        reached.newest_kept += 1;
    }
    reached.moments.extend(asks.iter().filter_map(|n| moment_of(&n.text)));
}

fn tally_record(all: &[Value], reached: &mut Reached) {
    for event in all {
        let kind = event["kind"].as_str().unwrap_or_default();
        if CLOSES.contains(&kind) {
            let writer = event["writer"].as_str().unwrap_or_default();
            reached
                .closes_written
                .insert((kind.to_owned(), writer.to_owned()));
        }
        if event["writer"] == "core" && event["data"]["deadline"].is_u64() {
            let Some(ask) = event["subject"].as_str() else {
                continue;
            };
            let before = &all[..event["log_pos"].as_u64().unwrap_or(1) as usize - 1];
            let defaulted =
                deciding_close(before, ask).is_some_and(|close| close["kind"] == "ask.defaulted");
            reached.reopened |= event["kind"] == "default.undone" && defaulted;
            reached.moved |= event["kind"] == "deadline.moved" && deciding_close(before, ask).is_none();
        }
    }
    for ask in all.iter().filter(|event| event["kind"] == "ask.created") {
        let handle = base::handle(ask);
        if let Some(close) = deciding_close(all, &handle) {
            reached
                .closed_by
                .insert(close["kind"].as_str().unwrap_or_default().to_owned());
            reached.decision_by_data |=
                close["kind"] == "decision.applied" && close["subject"] != handle.as_str();
        }
    }
}

fn held_from_before(events: &[Value]) -> Vec<(String, String, String)> {
    let mut held: Vec<(String, String, String)> = Vec::new();
    for ask in base::open_asks(events, None) {
        let session = ask["session"].as_str().unwrap_or_default().to_owned();
        let title = format!("DeepBuild · {}", base::title(events, &session));
        held.retain(|(_, of, _)| *of != session);
        held.push((base::handle(ask), session, title));
    }
    held
}

fn judge_seed(seed: u64, reached: &mut Reached) -> Result<(), String> {
    let all = stream(seed);
    let (start, rest) = all.split_at(BEFORE_START);
    record::install_local(start.iter().cloned());
    let mut events: Vec<Value> = start.to_vec();
    let held = held_from_before(&events);
    let mut app = Notifier::new(NOTIFY_AFTER);
    let mut merge_base = reference::Notifier::new(NOTIFY_AFTER);
    surface::start(
        &mut app,
        held.iter()
            .map(|(ask, session, title)| Notification {
                ask: Some(ask.clone()),
                session: session.clone(),
                title: title.clone(),
                text: format!("{title}\nheld from before"),
                sound: None,
            })
            .collect(),
    );
    merge_base.start(
        &events,
        held.iter()
            .map(|(ask, session, title)| reference::Notification {
                ask: Some(ask.clone()),
                session: session.clone(),
                title: title.clone(),
                text: format!("{title}\nheld from before"),
                sound: None,
            })
            .collect(),
    );
    let at = |events: &[Value]| format!("seed {seed}, after log_pos {}", events.len());
    asks_differ(&events, &at(&events))?;
    sessions_differ(&events, &at(&events), reached)?;
    for (i, event) in rest.iter().enumerate() {
        let now = event["ts"].as_u64().unwrap_or_default();
        record::feed(event.clone());
        events.push(event.clone());
        app.saw(event, now);
        merge_base.saw(event, now);
        let here = at(&events);
        let last = i + 1 == rest.len();
        if i % 3 == 0 || last {
            asks_differ(&events, &here)?;
        } else {
            open_asks_differ(&events, None, &here)?;
        }
        let looking_at = (i % 4 == 0).then(|| event["session"].as_str()).flatten();
        let held_before: Vec<String> = merge_base.delivered().iter().map(reference_line).collect();
        let replaced_before = merge_base.replaced();
        let posted: Vec<String> = surface::due(&mut app, now, looking_at, true)
            .iter()
            .map(app_line)
            .collect();
        let posts = merge_base.due(&events, now, looking_at, true);
        let want: Vec<String> = posts.iter().map(reference_line).collect();
        posts_differ(&posted, &want, &here)?;
        let got_held: Vec<String> = app.delivered().iter().map(app_line).collect();
        let want_held: Vec<String> = merge_base.delivered().iter().map(reference_line).collect();
        held_differ(&got_held, &want_held, &here)?;
        let replaced = merge_base.replaced() > replaced_before;
        tally_tick(reached, &held_before, &posts, &want_held, replaced);
        if i % 24 == 0 || last {
            sessions_differ(&events, &here, reached)?;
        }
    }
    tally_record(&all, reached);
    Ok(())
}

fn judge_streams() -> Result<Reached, String> {
    let mut reached = Reached::default();
    for seed in SEEDS {
        judge_seed(seed, &mut reached)?;
    }
    Ok(reached)
}

fn unreached(reached: &Reached) -> Vec<String> {
    let mut missing: Vec<String> = Vec::new();
    for kind in CLOSES {
        for writer in WRITERS {
            if !reached
                .closes_written
                .contains(&(kind.to_owned(), writer.to_owned()))
            {
                missing.push(format!("{kind} by {writer}"));
            }
        }
        if !reached.closed_by.contains(kind) {
            missing.push(format!("an ask closed by {kind}"));
        }
    }
    for (word, ..) in base::TABLE {
        if !reached.states.contains(word) {
            missing.push(format!("a session that is {word}"));
        }
    }
    for moment in MOMENTS {
        if !reached.moments.contains(moment) {
            missing.push(format!("an ask notified with its default applying {moment}"));
        }
    }
    for (hit, case) in [
        (
            reached.decision_by_data,
            "a decision applied that closes the ask its data names",
        ),
        (reached.reopened, "a default the core undid"),
        (reached.moved, "an open ask's deadline the core moved"),
        (reached.titled_by_task, "a session titled by its task"),
        (reached.ask_posts > 0, "an ask notified"),
        (reached.notice_posts > 0, "a notice posted"),
        (reached.withdrawals > 0, "a notification withdrawn"),
        (
            reached.several_sessions_one_sound > 0,
            "asks of several sessions due in one tick, with one sound",
        ),
        (
            reached.newest_kept > 0,
            "a session's notification replaced by its newer one in the same tick",
        ),
        (
            reached.silent_within_window > 0,
            "an ask notified within 2 s of the one before, with no sound",
        ),
    ] {
        if !hit {
            missing.push(case.to_owned());
        }
    }
    missing
}

fn named_in(difference: &str) -> Option<(u64, usize, String)> {
    let rest = difference.strip_prefix("seed ")?;
    let (seed, rest) = rest.split_once(", after log_pos ")?;
    let (log_pos, rest) = rest.split_once(": ")?;
    let ask = rest.split_whitespace().next()?;
    if !ask.starts_with("ask:") {
        return None;
    }
    Some((seed.parse().ok()?, log_pos.parse().ok()?, ask.to_owned()))
}

#[test]
fn ac2_each_sessions_state_title_and_open_asks_and_the_notifiers_posts_and_withdrawals_equal_the_merge_bases_whole_list_reads(
) {
    let reached = judge_streams().unwrap_or_else(|difference| panic!("FAIL: {difference}"));
    let missing = unreached(&reached);
    assert!(
        missing.is_empty(),
        "BLOCKED: the seeded streams never reach {missing:?}"
    );
    println!(
        "{} streams of {RECORDS} records: {} ask notifications, {} notices, {} withdrawals; {} ticks with asks of \
         several sessions and one sound, {} notifications replaced by their session's newer one in a tick, {} ticks \
         with asks and no sound; moments {:?}; states {:?}",
        SEEDS.count(),
        reached.ask_posts,
        reached.notice_posts,
        reached.withdrawals,
        reached.several_sessions_one_sound,
        reached.newest_kept,
        reached.silent_within_window,
        reached.moments,
        reached.states
    );
}

#[test]
#[cfg_attr(
    not(feature = "plant-drops-close"),
    ignore = "the wrong program is built only with --features plant-drops-close"
)]
fn twin_plant_drops_close_a_reader_that_drops_an_asks_close_fails_ac2_naming_the_ask() {
    let difference = match judge_streams() {
        Ok(_) => panic!("FAIL: the reader that drops every ask.moot passed AC2's judge"),
        Err(difference) => difference,
    };
    let (seed, log_pos, ask) =
        named_in(&difference).unwrap_or_else(|| panic!("FAIL: the failure names no ask: {difference}"));
    let events = stream(seed);
    let close = deciding_close(&events[..log_pos], &ask);
    assert!(
        close.is_some_and(|close| close["kind"] == "ask.moot"),
        "FAIL: the failure names {ask}, whose close as the merge base reads it at log_pos {log_pos} is {:?}, not a \
         dropped ask.moot: {difference}",
        close.map(|close| &close["kind"])
    );
    println!("the planted reader fails AC2, naming {ask}: {difference}");
}
