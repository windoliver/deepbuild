use std::collections::HashMap;

use serde_json::Value;

use super::{now, Kind, Record};
use crate::states;

pub(super) fn read(view: &crate::record::View, kind: Kind, opened: Option<&str>) -> Record {
    let table = view.table();
    let applies: HashMap<String, u64> = table
        .open_asks(None)
        .into_iter()
        .filter_map(|ask| Some((states::handle(ask), table.deadline(ask)?)))
        .collect();
    let text = |row: &Value, key: &str| row[key].as_str().unwrap_or_default().to_owned();
    let listed: Vec<&Value> = if table.listed() {
        table.list()
    } else {
        Vec::new()
    };
    let is_ask = |row: &Value| text(row, "id").starts_with("ask:");
    let open: Vec<(String, String, String, String, Option<u64>)> = if table.listed() {
        listed
            .iter()
            .filter(|row| is_ask(row))
            .map(|row| {
                let id = text(row, "id");
                let status = view
                    .inbox
                    .iter()
                    .find(|ask| ask["ask"] == id.as_str())
                    .and_then(|ask| ask["status"].as_str())
                    .unwrap_or("open")
                    .to_owned();
                let question = crate::question::visible(&text(row, "title"));
                let at = applies.get(&id).copied();
                (id, text(row, "session"), question, status, at)
            })
            .collect()
    } else {
        view.needs_you()
            .into_iter()
            .map(|row| {
                (
                    text(row, "ask"),
                    text(row, "session"),
                    crate::question::visible(&text(row, "question")),
                    text(row, "status"),
                    applies.get(&text(row, "ask")).copied(),
                )
            })
            .collect()
    };
    let clock = now();
    let until = |handle: &str| {
        view.inbox
            .iter()
            .find(|row| row["ask"] == handle)
            .and_then(|row| row["until"].as_u64())
    };
    let mut open = open;
    for (handle, _, _, status, _) in &mut open {
        match until(handle) {
            Some(until) if status == "later" && until <= clock => *status = "shown".to_owned(),
            Some(until) if status == "later" => states::changes_after(until - clock),
            _ => {}
        }
    }
    open.sort_by_key(|(_, _, _, status, _)| status == "later");
    let sessions: Vec<(String, String, states::State)> = match kind {
        Kind::Sidebar if table.listed() => listed
            .iter()
            .filter(|row| !is_ask(row))
            .map(|row| {
                let session = text(row, "session");
                let state = table.state(&session);
                (
                    session,
                    crate::question::visible(&text(row, "title")),
                    state,
                )
            })
            .collect(),
        Kind::Sidebar => table.every_session(),
        Kind::Session | Kind::Line => {
            let session = opened
                .map(str::to_owned)
                .filter(|session| table.sessions().contains(session))
                .or_else(|| table.sessions().first().cloned())
                .unwrap_or_default();
            vec![(
                session.clone(),
                table.title(&session),
                table.state(&session),
            )]
        }
        Kind::Home
        | Kind::NeedsYou
        | Kind::Welcome
        | Kind::Agents
        | Kind::Rules
        | Kind::Decided
        | Kind::Numbers
        | Kind::Index
        | Kind::Document => Vec::new(),
    };
    let deadlines = match (kind, sessions.first()) {
        (Kind::Session, Some((first, ..))) => {
            let mine: Vec<&String> = open
                .iter()
                .filter(|(_, of, ..)| of == first)
                .map(|(handle, ..)| handle)
                .collect();
            table
                .open_asks(None)
                .into_iter()
                .filter(|ask| mine.contains(&&states::handle(ask)))
                .filter_map(|ask| table.deadline(ask))
                .collect()
        }
        _ => Vec::new(),
    };
    let details = match (kind, sessions.first()) {
        (Kind::Session, Some((session, ..))) => {
            let mut details = table.names(session);
            details.extend(
                table
                    .failure(session)
                    .into_iter()
                    .flat_map(str::lines)
                    .map(str::to_owned),
            );
            let stopped = table.stopped(session);
            details.extend(stopped.map(|(cause, core)| crate::codes::stopped(&cause, &core)));
            let why = table.why(session).iter();
            details.extend(why.map(|(code, text)| crate::codes::reason(code, text)));
            if crate::plain::planted("session-page-line-pr") {
                details.push(crate::plain::PLANTED_PR_LINE.to_owned());
            }
            if crate::plain::planted("session-page-line-attempt") {
                details.push(crate::plain::PLANTED_ATTEMPT_LINE.to_owned());
            }
            details
        }
        _ => Vec::new(),
    }
    .into();
    let jobs = match kind {
        Kind::Sidebar => listed
            .iter()
            .filter(|row| text(row, "id").starts_with("job:"))
            .map(|row| {
                if row["progress"].is_null() {
                    let since = row["since"].as_u64().unwrap_or(now());
                    states::changes_after(states::changes_in(now().saturating_sub(since)));
                }
                (
                    text(row, "id"),
                    states::job_words(row, now()),
                    text(row, "why"),
                    states::entry_of(row["entry"].as_str().unwrap_or("running")),
                )
            })
            .collect(),
        _ => Vec::new(),
    };
    Record {
        open,
        sessions,
        deadlines,
        details,
        jobs,
    }
}

pub(super) fn count_of(view: &crate::record::View) -> usize {
    let table = view.table();
    if table.listed() {
        return states::count(&table);
    }
    view.needs_you().len()
}
