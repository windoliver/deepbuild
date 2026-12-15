use std::collections::HashSet;
use std::time::Duration;

use chrono::{Local, TimeZone as _};
use serde_json::Value;

use crate::merge_base_states as states;

pub const SOUND_WINDOW: Duration = Duration::from_secs(2);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sound {
    Question,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Notification {
    pub ask: Option<String>,
    pub session: String,
    pub title: String,
    pub text: String,
    pub sound: Option<Sound>,
}

pub struct Notifier {
    after: Duration,
    waiting: Vec<(String, u64)>,
    notices: Vec<String>,
    read: HashSet<String>,
    delivered: Vec<Notification>,
    last_posted: Option<u64>,
    replaced: usize,
}

impl Notifier {
    pub fn new(after: Duration) -> Notifier {
        Notifier {
            after,
            waiting: Vec::new(),
            notices: Vec::new(),
            read: HashSet::new(),
            delivered: Vec::new(),
            last_posted: None,
            replaced: 0,
        }
    }

    pub fn start(&mut self, events: &[Value], delivered: Vec<Notification>) {
        self.read.extend(events.iter().filter_map(opening));
        self.delivered = delivered;
    }

    pub fn saw(&mut self, event: &Value, now: u64) {
        if let Some(id) = opening(event) {
            if self.read.insert(id) {
                let handle = match event["kind"].as_str() {
                    Some("ask.created") => states::handle(event),
                    _ => event["subject"].as_str().unwrap_or_default().to_owned(),
                };
                self.waiting
                    .push((handle, now + self.after.as_millis() as u64));
            }
        } else if event["kind"] == "notice.sent" {
            self.notices
                .push(event["session"].as_str().unwrap_or_default().to_owned());
        }
    }

    pub fn delivered(&self) -> &[Notification] {
        &self.delivered
    }

    pub fn replaced(&self) -> usize {
        self.replaced
    }

    pub fn due(
        &mut self,
        events: &[Value],
        now: u64,
        looking_at: Option<&str>,
        sounds: bool,
    ) -> Vec<Notification> {
        let (due, waiting): (Vec<_>, Vec<_>) =
            self.waiting.drain(..).partition(|(_, at)| *at <= now);
        self.waiting = waiting;
        if self
            .delivered
            .iter()
            .all(|notification| notification.ask.is_none())
            && self.notices.is_empty()
            && due.is_empty()
        {
            return Vec::new();
        }
        let closed = states::closed_asks(events);
        self.delivered.retain(|notification| {
            notification
                .ask
                .as_ref()
                .is_none_or(|ask| !closed.contains(ask.as_str()))
        });
        let mut out = Vec::new();
        for session in self.notices.drain(..) {
            out.push(Notification {
                ask: None,
                title: title(events, &session),
                text: notification_text(events, &session, now),
                session,
                sound: None,
            });
        }
        let open = if due.is_empty() {
            Vec::new()
        } else {
            states::open_asks(events, None)
        };
        for (handle, _) in due {
            let Some(ask) = open.iter().find(|ask| states::handle(ask) == handle) else {
                continue;
            };
            let session = ask["session"].as_str().unwrap_or_default();
            if looking_at == Some(session) {
                continue;
            }
            out.push(Notification {
                ask: Some(handle),
                session: session.to_owned(),
                title: title(events, session),
                text: ask_text(events, ask, now),
                sound: None,
            });
        }
        let mut out = self.newest_of_each_session(out);
        if let Some(first) = out.iter_mut().find(|notification| notification.ask.is_some()) {
            let apart = self
                .last_posted
                .is_none_or(|at| now.saturating_sub(at) >= SOUND_WINDOW.as_millis() as u64);
            first.sound = (sounds && apart).then_some(Sound::Question);
            self.last_posted = Some(now);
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

    fn newest_of_each_session(&mut self, out: Vec<Notification>) -> Vec<Notification> {
        let mut kept: Vec<Notification> = Vec::new();
        for notification in out.into_iter().rev() {
            if kept
                .iter()
                .any(|newer| newer.session == notification.session)
            {
                self.replaced += 1;
            } else {
                kept.push(notification);
            }
        }
        kept.reverse();
        kept
    }
}

fn opening(event: &Value) -> Option<String> {
    let opens = event["kind"] == "ask.created"
        || ((event["kind"] == "default.undone" || event["kind"] == "deadline.moved")
            && event["writer"] == "core"
            && event["data"]["deadline"].is_u64());
    opens.then(|| event["id"].as_str().unwrap_or_default().to_owned())
}

fn notification_text(events: &[Value], session: &str, now: u64) -> String {
    match states::open_asks(events, Some(session)).first() {
        Some(ask) => ask_text(events, ask, now),
        None => {
            let state = states::state(events, session);
            format!(
                "{}\n{} {}",
                title(events, session),
                states::glyph(state.entry()),
                state.text(now)
            )
        }
    }
}

fn title(events: &[Value], session: &str) -> String {
    format!("DeepBuild · {}", states::title(events, session))
}

fn ask_text(events: &[Value], ask: &Value, now: u64) -> String {
    let data = &ask["data"];
    let default = data["default"].as_str().unwrap_or_default();
    let label = data["options"]
        .as_array()
        .and_then(|options| options.iter().find(|option| option["id"] == default))
        .and_then(|option| option["label"].as_str())
        .unwrap_or(default);
    let deadline = states::deadline(events, ask).unwrap_or(now);
    format!(
        "{}\n{} {} — {} If you don't answer: {label}, at {}.",
        title(events, ask["session"].as_str().unwrap_or_default()),
        states::glyph(states::State::NeedsYou.entry()),
        states::State::NeedsYou.word(),
        data["question"].as_str().unwrap_or_default(),
        moment(deadline, now),
    )
}

fn moment(at: u64, now: u64) -> String {
    let local = |ms: u64| Local.timestamp_millis_opt(ms as i64).unwrap();
    let (at, today) = (local(at), local(now).date_naive());
    let time = at.format("%H:%M");
    match (at.date_naive() - today).num_days() {
        0 => time.to_string(),
        1 => format!("tomorrow {time}"),
        _ => format!("{} {time}", at.format("%a")),
    }
}
