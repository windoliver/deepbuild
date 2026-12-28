use std::collections::{HashMap, HashSet};

use super::{
    ask_of, built, needs_you, project_id, projects, quiet_holds, quiet_row, read, session_of,
    session_row, text, with_receipts, Ask, Item, Session,
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RowDelta {
    Upsert(String),
    Remove(String),
    Reorder(String),
}

struct Patched {
    at: (u64, u64),
    start: String,
    folded: bool,
    second: u64,
    held: Option<String>,
    asks: Vec<Ask>,
    sessions: Vec<Session>,
    session_at: HashMap<String, usize>,
    orders: Vec<String>,
    head: Vec<Item>,
    rest: Vec<Item>,
    rest_at: HashMap<String, usize>,
    until: Option<u64>,
    revision: u64,
}

thread_local! {
    static PATCHED: std::cell::RefCell<Option<Patched>> = const { std::cell::RefCell::new(None) };
}

pub fn patch(now: u64) -> Vec<RowDelta> {
    crate::record::with_view(|view| {
        PATCHED.with(|cell| {
            let mut cell = cell.borrow_mut();
            let ((deltas, whole), until) =
                crate::states::written_in(|| patch_view(&mut cell, view, now));
            if let Some(patched) = cell.as_mut() {
                let until = until.map(|wait| now + wait);
                patched.until = match (whole, patched.until) {
                    (false, Some(was)) => Some(until.map_or(was, |until| until.min(was))),
                    _ => until,
                };
                if !deltas.is_empty() {
                    patched.revision += 1;
                }
                if let Some(until) = patched.until.filter(|until| *until > now) {
                    crate::states::changes_after(until - now);
                }
            }
            deltas
        })
    })
    .unwrap_or_else(|| {
        forget_patched();
        Vec::new()
    })
}

pub fn patched(id: &str) -> Option<Item> {
    PATCHED.with(|cell| {
        let cell = cell.borrow();
        let patched = cell.as_ref()?;
        match patched.rest_at.get(id) {
            Some(&at) => patched.rest.get(at).cloned(),
            None => patched.head.iter().find(|item| item.id() == id).cloned(),
        }
    })
}

pub(crate) fn revision(now: u64) -> u64 {
    patch(now);
    PATCHED.with(|cell| cell.borrow().as_ref().map_or(0, |patched| patched.revision))
}

pub(crate) fn patched_items(now: u64) -> Vec<Item> {
    patch(now);
    PATCHED.with(|cell| {
        cell.borrow().as_ref().map_or(Vec::new(), |patched| {
            patched.head.iter().chain(&patched.rest).cloned().collect()
        })
    })
}

pub(crate) fn forget_patched() {
    PATCHED.with(|cell| cell.borrow_mut().take());
}

fn patch_view(
    cell: &mut Option<Patched>,
    view: &crate::record::View,
    now: u64,
) -> (Vec<RowDelta>, bool) {
    let table = view.table();
    let folded = crate::record::folded();
    let held = crate::held();
    #[cfg(feature = "env-plants")]
    let planted = std::env::var_os("DEEP_HUB_PLANT").is_some();
    #[cfg(not(feature = "env-plants"))]
    let planted = false;
    let whole = planted || !table.listed();
    let moved = cell
        .as_ref()
        .filter(|was| !whole && was.start == view.start && was.folded == folded)
        .and_then(|was| table.moved_since(was.at));
    let (Some(moved), Some(patched)) = (moved, cell.as_mut()) else {
        let revision = cell.as_ref().map_or(0, |was| was.revision);
        let was: Vec<Item> = cell
            .take()
            .map(|was| was.head.into_iter().chain(was.rest).collect())
            .unwrap_or_default();
        let fresh = whole_list(view, &table, folded, held, now, revision);
        let now: Vec<Item> = fresh.head.iter().chain(&fresh.rest).cloned().collect();
        *cell = Some(fresh);
        return (changes(&was, &now), true);
    };
    patched.at = table.moved();
    let clock = patched.second != now / 1000
        || patched.held != held
        || patched.until.is_some_and(|until| now >= until);
    patched.second = now / 1000;
    patched.held = held;
    let mut deltas = patch_sessions(patched, view, &table, &moved, now);
    let shown = !patched.asks.is_empty() || !patched.sessions.is_empty();
    if clock || patched.head.is_empty() == shown || moved.iter().any(|id| id.starts_with("ask:")) {
        deltas.splice(0..0, patch_asks(patched, view, &table, &moved, clock, now));
    }
    (deltas, clock)
}

fn whole_list(
    view: &crate::record::View,
    table: &crate::states::Table,
    folded: bool,
    held: Option<String>,
    now: u64,
    revision: u64,
) -> Patched {
    let (asks, sessions) = read(view, now);
    let orders = sessions
        .iter()
        .map(|s| {
            table
                .order_of(&format!("session:{}", s.id))
                .unwrap_or_default()
        })
        .collect();
    let any = !asks.is_empty() || !sessions.is_empty();
    let head = if any {
        needs_you(&asks, &HashMap::new())
    } else {
        Vec::new()
    };
    let rest = projects(&sessions, &mut HashMap::new(), &HashSet::new());
    Patched {
        at: table.moved(),
        start: view.start.clone(),
        folded,
        second: now / 1000,
        held,
        session_at: places(sessions.iter().map(|s| s.id.as_str())),
        rest_at: places(rest.iter().map(Item::id)),
        asks,
        sessions,
        orders,
        head,
        rest,
        until: None,
        revision,
    }
}

fn places<'a>(ids: impl Iterator<Item = &'a str>) -> HashMap<String, usize> {
    ids.enumerate()
        .map(|(at, id)| (id.to_owned(), at))
        .collect()
}

fn patch_asks(
    patched: &mut Patched,
    view: &crate::record::View,
    table: &crate::states::Table,
    moved: &HashSet<&str>,
    clock: bool,
    now: u64,
) -> Vec<RowDelta> {
    let was: HashMap<&str, &Ask> = patched
        .asks
        .iter()
        .map(|a| (a.handle.as_str(), a))
        .collect();
    let mut asks: Vec<Ask> = table
        .listed_ids()
        .filter(|id| id.starts_with("ask:"))
        .map(
            |id| match was.get(id).filter(|_| !clock && !moved.contains(id)) {
                Some(ask) => (*ask).clone(),
                None => {
                    let title = table
                        .row_of(id)
                        .map(|row| text(row, "title"))
                        .unwrap_or_default();
                    ask_of(
                        view,
                        table,
                        id.to_owned(),
                        &title,
                        patched.held.as_deref(),
                        now,
                    )
                }
            },
        )
        .collect();
    asks.sort_by_key(|ask| ask.status == "later");
    with_receipts(view, &mut asks, now);
    let kept: HashMap<&str, (Option<&Ask>, &Item)> = patched
        .head
        .iter()
        .map(|item| (item.id(), (was.get(item.id()).copied(), item)))
        .collect();
    let head = if asks.is_empty() && patched.sessions.is_empty() {
        Vec::new()
    } else {
        needs_you(&asks, &kept)
    };
    let deltas = changes(&patched.head, &head);
    patched.head = head;
    patched.asks = asks;
    deltas
}

fn patch_sessions(
    patched: &mut Patched,
    view: &crate::record::View,
    table: &crate::states::Table,
    moved: &HashSet<&str>,
    now: u64,
) -> Vec<RowDelta> {
    let mut changed = Vec::new();
    let mut placed = true;
    for id in moved.iter().filter(|id| id.starts_with("session:")) {
        let fresh = table
            .row_of(id)
            .map(|row| (session_of(view, table, row, now), table.order_of(id)));
        let at = patched.session_at.get(&id["session:".len()..]).copied();
        match (at, fresh) {
            (None, None) => {}
            (Some(at), Some((s, order)))
                if order.as_deref() == Some(patched.orders[at].as_str())
                    && s.id == patched.sessions[at].id
                    && s.project == patched.sessions[at].project
                    && (s.word == "quiet") == (patched.sessions[at].word == "quiet") =>
            {
                if s != patched.sessions[at] {
                    patched.sessions[at] = s;
                    changed.push(at);
                }
            }
            _ => placed = false,
        }
    }
    if !placed {
        return replace_projects(patched, view, table, moved, now);
    }
    let mut deltas = Vec::new();
    for at in changed {
        let s = &patched.sessions[at];
        let (id, item) = if s.word == "quiet" {
            let project = s.project.as_deref();
            let quiet: Vec<&Session> = patched
                .sessions
                .iter()
                .filter(|q| q.project.as_deref() == project && q.word == "quiet")
                .collect();
            let id = format!("quiet:{}", project_id(project));
            let held = patched
                .rest_at
                .get(&id)
                .is_some_and(|&at| quiet_holds(&patched.rest[at], project, &quiet));
            if held {
                continue;
            }
            let item = built(quiet_row(id.clone(), project, &quiet));
            (id, item)
        } else {
            let id = format!("session:{}", s.id);
            let item = built(session_row(id.clone(), s));
            (id, item)
        };
        if let Some(&place) = patched.rest_at.get(&id) {
            if patched.rest[place] != item {
                patched.rest[place] = item;
                deltas.push(RowDelta::Upsert(id));
            }
        }
    }
    deltas
}

fn replace_projects(
    patched: &mut Patched,
    view: &crate::record::View,
    table: &crate::states::Table,
    moved: &HashSet<&str>,
    now: u64,
) -> Vec<RowDelta> {
    let mut was: HashMap<String, Session> = std::mem::take(&mut patched.sessions)
        .into_iter()
        .map(|s| (format!("session:{}", s.id), s))
        .collect();
    let mut orders = Vec::new();
    let mut sessions = Vec::new();
    for id in table.listed_ids().filter(|id| id.starts_with("session:")) {
        let Some(row) = table.row_of(id) else {
            continue;
        };
        let s = match was.remove(id).filter(|_| !moved.contains(id)) {
            Some(s) => s,
            None => session_of(view, table, row, now),
        };
        orders.push(table.order_of(id).unwrap_or_default());
        sessions.push(s);
    }
    let shifted: HashSet<&str> = moved
        .iter()
        .filter_map(|id| id.strip_prefix("session:"))
        .collect();
    let mut kept: HashMap<String, Item> = patched
        .rest
        .iter()
        .map(|item| (item.id().to_owned(), item.clone()))
        .collect();
    let rest = projects(&sessions, &mut kept, &shifted);
    let deltas = changes(&patched.rest, &rest);
    patched.session_at = places(sessions.iter().map(|s| s.id.as_str()));
    patched.rest_at = places(rest.iter().map(Item::id));
    patched.sessions = sessions;
    patched.orders = orders;
    patched.rest = rest;
    deltas
}

fn changes(was: &[Item], now: &[Item]) -> Vec<RowDelta> {
    let before: HashMap<&str, (usize, &Item)> = was
        .iter()
        .enumerate()
        .map(|(at, item)| (item.id(), (at, item)))
        .collect();
    let mut deltas = Vec::new();
    let mut last = None;
    for item in now {
        match before.get(item.id()) {
            Some((_, old)) if *old != item => deltas.push(RowDelta::Upsert(item.id().to_owned())),
            Some((at, _)) => {
                if last.is_some_and(|last| *at < last) {
                    deltas.push(RowDelta::Reorder(item.id().to_owned()));
                }
                last = Some(last.map_or(*at, |last: usize| last.max(*at)));
            }
            None => deltas.push(RowDelta::Upsert(item.id().to_owned())),
        }
    }
    let after: HashSet<&str> = now.iter().map(Item::id).collect();
    deltas.extend(
        was.iter()
            .filter(|item| !after.contains(item.id()))
            .map(|item| RowDelta::Remove(item.id().to_owned())),
    );
    deltas
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use sha2::{Digest, Sha256};

    use super::{patch, patched};
    use crate::list::{build, read, Item};

    fn whole(id: &str) -> Option<Item> {
        crate::record::with_view(|view| {
            let (asks, sessions) = read(view, 0);
            build(&asks, &sessions)
                .into_iter()
                .find(|item| item.id() == id)
        })
        .flatten()
    }

    #[test]
    fn an_ask_its_exception_released_is_patched_as_the_whole_list_reads_it() {
        let key = format!("{:x}", Sha256::digest(b"asks.fold:s1"));
        crate::record::install_local([
            json!({"log_pos": 1, "kind": "ask.created", "id": "x1", "session": "s1", "writer": "core",
                   "data": {"kind": "exception", "key": key}}),
            json!({"log_pos": 2, "kind": "row.set", "writer": "core",
                   "data": {"id": "ask:a1", "listed": true, "order": "1", "title": "Ship it?"}}),
            json!({"log_pos": 3, "kind": "ask.created", "id": "a1", "session": "s1", "writer": "mcp:agent",
                   "data": {"kind": "taste"}}),
        ]);
        patch(0);
        let folded = patched("ask:a1");
        assert_eq!(folded, whole("ask:a1"));
        crate::record::feed(
            json!({"log_pos": 4, "kind": "ask.answered", "writer": "core", "subject": "ask:x1",
                                   "data": {"answer": "together"}}),
        );
        patch(0);
        assert_ne!(whole("ask:a1"), folded);
        assert_eq!(patched("ask:a1"), whole("ask:a1"));
    }
}
