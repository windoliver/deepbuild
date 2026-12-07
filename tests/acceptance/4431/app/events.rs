use std::time::{Duration, Instant};

use deep_app::list::{self, Item, RowDelta};
use deep_app::record;
use serde_json::{json, Value};

const SESSIONS: usize = 900;
const ASKS: usize = 100;
const PROJECTS: usize = 10;
const EVENTS: usize = 1_000;
const EVERY: Duration = Duration::from_millis(5);
const T0: u64 = 1_800_000_000_000;

fn session_id(i: usize) -> String {
    format!("01KB4431S{i:017}")
}

fn session_row_id(i: usize) -> String {
    format!("session:{}", session_id(i))
}

fn ask_ulid(j: usize) -> String {
    format!("01KB4431A{j:017}")
}

fn ask_row_id(j: usize) -> String {
    format!("ask:{}", ask_ulid(j))
}

struct Record {
    events: Vec<Value>,
    pos: u64,
}

impl Record {
    fn add(&mut self, mut event: Value) -> Value {
        self.pos += 1;
        event["v"] = json!(1);
        if event.get("id").is_none() {
            event["id"] = json!(format!("01KB4431E{:017}", self.pos));
        }
        event["log_pos"] = json!(self.pos);
        event["ts"] = json!(self.ts());
        event["actor"] = json!("you");
        event["scope"] = json!("you");
        self.events.push(event.clone());
        event
    }

    fn ts(&self) -> u64 {
        T0 + self.pos * 5
    }
}

fn session_row(i: usize, doing: &str, at: u64) -> Value {
    json!({
        "kind": "row.set", "writer": "core", "session": session_id(i),
        "data": {
            "id": session_row_id(i), "session": session_id(i), "listed": true, "order": format!("1{i:09}"),
            "title": format!("Task {i:04}"), "project": format!("project-{}", i % PROJECTS), "word": "working",
            "entry": "running", "unread": false, "why": "", "since": T0 - 3_600_000 + i as u64,
            "doing": {"words": doing, "at": at, "ago": false},
        },
    })
}

fn ask_row(id: &str, order: usize, title: &str, session: usize) -> Value {
    json!({
        "kind": "row.set", "writer": "core",
        "data": {"id": id, "listed": true, "order": format!("0{order:09}"), "title": title, "session": session_id(session)},
    })
}

fn fixture() -> Record {
    let mut record = Record { events: Vec::new(), pos: 0 };
    for i in 0..SESSIONS {
        record.add(session_row(i, "Running npm test", T0 - 60_000));
    }
    for j in 0..ASKS {
        record.add(json!({
            "kind": "ask.created", "writer": "agent", "session": session_id(j * 9 % SESSIONS), "id": ask_ulid(j),
            "data": {"kind": "choice", "question": format!("Ship change {j}?"),
                     "options": [{"id": "yes", "label": "Yes"}, {"id": "no", "label": "No"}]},
        }));
    }
    let shown: Vec<Value> = (0..ASKS).map(|j| json!({"ask": ask_row_id(j)})).collect();
    record.add(json!({"kind": "ask.batched", "writer": "core", "data": {"asks": shown}}));
    for j in 0..ASKS {
        record.add(ask_row(&ask_row_id(j), j, &format!("Ship change {j}?"), j * 9 % SESSIONS));
    }
    record
}

enum Expect {
    Hooks(u64),
    Doing(String),
    Listed(String, usize),
    Gone(usize),
}

fn shows(id: &str, expect: &Expect) -> Option<String> {
    let item = list::patched(id);
    let row = match &item {
        Some(Item::Row(row)) => Some(row),
        _ => None,
    };
    let open = |count: usize| match list::patched(list::HEADING) {
        Some(Item::Heading { count: Some(n), .. }) if n == count => None,
        other => Some(format!("Needs you's heading should count {count} asks, the list holds {other:?}")),
    };
    match expect {
        Expect::Hooks(n) => match row {
            Some(row) if row.hooks.0 == *n => None,
            _ => Some(format!("{id} should show {n} hook events, the list holds {item:?}")),
        },
        Expect::Doing(words) => match row.and_then(|row| row.doing.as_ref()) {
            Some(doing) if doing.words == *words => None,
            _ => Some(format!("{id} should be doing {words:?}, the list holds {item:?}")),
        },
        Expect::Listed(title, count) => match row {
            Some(row) if row.title == *title => open(*count),
            _ => Some(format!("{id} should be listed as {title:?}, the list holds {item:?}")),
        },
        Expect::Gone(count) => match &item {
            None => open(*count),
            Some(_) => Some(format!("{id} should have left the list, it holds {item:?}")),
        },
    }
}

fn said(delta: &RowDelta) -> String {
    match delta {
        RowDelta::Upsert(id) => format!("upsert {id}"),
        RowDelta::Remove(id) => format!("remove {id}"),
        RowDelta::Reorder(id) => format!("reorder {id}"),
    }
}

fn main() {
    let home = std::env::temp_dir().join(format!("deep-4431-home-{}", std::process::id()));
    std::fs::create_dir_all(&home).expect("the run's own home");
    std::env::set_var("HOME", &home);

    let mut record = fixture();
    record::install_local(record.events.clone());
    let started = record.ts();
    let first = list::patch(started);
    let first_rebuilt = list::take_rows_rebuilt();
    let _ = record::take_events_scanned();

    let mut ids: Vec<String> = (0..SESSIONS).map(session_row_id).collect();
    ids.extend((0..ASKS).map(ask_row_id));
    let rows = ids.iter().filter(|id| list::patched(id).is_some()).count();
    ids.push(list::HEADING.to_owned());
    ids.extend((0..PROJECTS).map(|p| format!("heading:project-{p}")));

    let mut hooks = vec![0u64; SESSIONS];
    let mut open = ASKS;
    let mut removed = 0;
    let mut readings = Vec::with_capacity(EVENTS);
    let clock = Instant::now();
    for k in 0..EVENTS {
        let slot = EVERY * k as u32;
        if let Some(wait) = slot.checked_sub(clock.elapsed()) {
            std::thread::sleep(wait);
        }
        let s = k * 7919 % SESSIONS;
        let (event, row, expect) = match k % 10 {
            0..=6 => {
                hooks[s] += 1;
                let event = json!({"kind": "tool.before", "writer": "hook", "session": session_id(s),
                    "data": {"tool": "Bash", "command": format!("npm test -- --shard {k}")}});
                (event, session_row_id(s), Expect::Hooks(hooks[s]))
            }
            7 => {
                hooks[s] += 1;
                let event = json!({"kind": "session.activity", "writer": "hook", "session": session_id(s),
                    "subject": format!("session:{}", session_id(s)), "data": {"activity": format!("Reading the tests, step {k}")}});
                (event, session_row_id(s), Expect::Hooks(hooks[s]))
            }
            8 => {
                let words = format!("Running step {k}");
                (session_row(s, &words, record.ts() + 1), session_row_id(s), Expect::Doing(words))
            }
            _ if (k / 10) % 2 == 0 => {
                let id = format!("ask:01KB4431N{k:017}");
                let title = format!("New question {k}?");
                open += 1;
                ids.push(id.clone());
                (ask_row(&id, ASKS + k, &title, s), id, Expect::Listed(title, open))
            }
            _ => {
                let id = ask_row_id(removed);
                removed += 1;
                open -= 1;
                let event = json!({"kind": "row.set", "writer": "core", "data": {"id": id, "listed": false}});
                (event, id, Expect::Gone(open))
            }
        };
        let event = record.add(event);
        let kind = event["kind"].as_str().unwrap_or_default().to_owned();
        let now = record.ts();
        let at = Instant::now();
        record::feed(event);
        let deltas = list::patch(now);
        let us = at.elapsed().as_secs_f64() * 1e6;
        let rebuilt = list::take_rows_rebuilt();
        let scanned = record::take_events_scanned();
        let wrong = shows(&row, &expect);
        readings.push(json!({
            "k": k, "kind": kind, "row": row, "us": us, "rebuilt": rebuilt, "scanned": scanned,
            "deltas": deltas.iter().map(said).collect::<Vec<_>>(), "wrong": wrong,
        }));
    }

    let ended = record.ts();
    let patched: Vec<(String, Option<Item>)> = ids.iter().map(|id| (id.clone(), list::patched(id))).collect();
    record::install_local(record.events.clone());
    let _ = list::patch(ended);
    let differs: Vec<String> = patched
        .into_iter()
        .filter_map(|(id, kept)| {
            let whole = list::patched(&id);
            (kept != whole).then(|| format!("{id}: patched {kept:?}, built whole {whole:?}"))
        })
        .take(10)
        .collect();

    println!(
        "{}",
        json!({
            "profile": if cfg!(debug_assertions) { "debug" } else { "release" },
            "plant": std::env::var("DEEP_HUB_PLANT").ok(),
            "rows": rows, "first_deltas": first.len(), "first_rebuilt": first_rebuilt,
            "events": readings, "differs": differs,
        })
    );
    let _ = std::fs::remove_dir_all(&home);
}
