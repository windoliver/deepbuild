//! Issue #1462: a replica's own copy of the hub (design: Replica). Every call the app makes of its hub lands here in
//! place of a socket, in order, so `see` can say what the app sent; nothing reaches your hub. It records `ask.later`
//! as the core does, so the list folds it, an answer and a row read as the core does (#1461), and refuses what the hub
//! refuses with no view installed. It never confirms you: only `test-confirm`'s file stands in for the OS.
//! Issue #1498: the app's `canvas.user` calls reach its copy of the canvas core ([`Core`]).

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, Condvar, Mutex};

use deep_app::hub::HubError;
use serde_json::{json, Value};

use super::core::Core;

/// How long before its default a later ask comes back: the drafted hour (#1462).
const LATER_BEFORE_MS: u64 = 60 * 60 * 1000;
const HOLD_MS: u64 = 10_000;
const READS: [&str; 6] = [
    "box.read",
    "agents.read",
    "memory.list",
    "numbers.read",
    "find.read",
    "row.read",
];
const READS_AGENT_FILES: &str = "commandk-reads-agent-files";
pub const STATES: [&str; 6] = [
    "answering",
    "stopped",
    "slow",
    "refusing",
    "failing",
    "cutting",
];
const WRITES: [&str; 6] = [
    "ask.answer",
    "ask.undo",
    "decision.overrule",
    "offer.save",
    "staged.undo",
    "session.note",
];
const ASK_MOVES: [&str; 8] = [
    "ask.answered",
    "ask.defaulted",
    "default.undone",
    "ask.cancelled",
    "ask.escalated",
    "ask.moot",
    "ask.superseded",
    "ask.unanswerable",
];

#[derive(Default)]
pub struct HubCopy {
    /// Every call, `{method, params}` and `error` when refused, in order.
    calls: Mutex<Vec<Value>>,
    /// The events the copy recorded that the replica hasn't delivered to the app's reader yet.
    pending: Mutex<Vec<Value>>,
    /// Each ask the record holds: its session and when its default applies.
    asks: Mutex<HashMap<String, (String, u64)>>,
    /// #1498: the hub's canvas core, as a session's page reads it.
    core: Mutex<Option<Core>>,
    agents: Option<Value>,
    reads: Value,
    lookups: Mutex<Option<Result<Lookups, String>>>,
    held_reads: Mutex<HeldReads>,
    turn: Condvar,
    refuses_writes: Mutex<bool>,
    fails_writes: Mutex<bool>,
    drafted: Mutex<u64>,
    allows: Mutex<HashMap<String, Vec<String>>>,
    unrecoverable: Mutex<HashMap<String, Vec<Value>>>,
    holds: Mutex<HashMap<String, Held>>,
    now: Mutex<u64>,
    cuts: Mutex<bool>,
    receipts: Mutex<HashMap<String, (Value, Value)>>,
    ahead: Mutex<Vec<Value>>,
}

struct Held {
    session: String,
    until: u64,
    steps: Vec<Value>,
    row: Option<Value>,
}

#[derive(Default)]
struct HeldReads {
    hub_is_slow: bool,
    oldest_first: Vec<u64>,
    tickets: u64,
}

struct Lookups {
    child: Child,
    queries: ChildStdin,
    answers: BufReader<ChildStdout>,
    stderr: PathBuf,
    copied: bool,
}

impl Lookups {
    fn line(&mut self) -> Result<String, String> {
        let mut line = String::new();
        match self.answers.read_line(&mut line) {
            Ok(n) if n > 0 => Ok(line),
            _ => Err(format!(
                "the copy of your record for ⌘K stopped: {}",
                std::fs::read_to_string(&self.stderr)
                    .unwrap_or_default()
                    .trim()
            )),
        }
    }

    fn ask(&mut self, query: &str) -> Result<Value, String> {
        if !self.copied {
            let line = self.line()?;
            if line.trim() != r#"{"ready":true}"# {
                return Err(format!("the copy of your record for ⌘K said {line:?}"));
            }
            self.copied = true;
        }
        writeln!(self.queries, "{}", json!({"query": query})).map_err(|e| e.to_string())?;
        let line = self.line()?;
        serde_json::from_str(&line).map_err(|_| format!("the lookup answered {line:?}"))
    }
}

impl Drop for Lookups {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl HubCopy {
    pub fn new(events: &[Value], core: Core, agents: Option<Value>, reads: Value) -> Arc<HubCopy> {
        let copy = HubCopy {
            core: Mutex::new(Some(core)),
            agents,
            reads,
            ..HubCopy::default()
        };
        for event in events {
            copy.saw(event);
        }
        Arc::new(copy)
    }

    /// #1498: the canvas core, for the replica's own calls.
    pub fn core<R>(&self, f: impl FnOnce(&mut Core) -> R) -> R {
        f(lock(&self.core).as_mut().expect("the copy holds its core"))
    }

    /// An event of the record, as the replica holds it.
    pub fn saw(&self, event: &Value) {
        if event["kind"] == "plan.proposed" {
            let ask = event["data"]["ask"].as_str().unwrap_or_default().to_owned();
            let steps = event["data"]["steps"].as_array().into_iter().flatten();
            let held: Vec<Value> = steps
                .filter(|step| step["public"] == true && cant_undo(step["undo"].as_str()))
                .map(|step| step["does"].clone())
                .collect();
            lock(&self.unrecoverable).insert(ask, held);
            return;
        }
        if event["kind"] != "ask.created" {
            return;
        }
        let handle = format!("ask:{}", event["id"].as_str().unwrap_or_default());
        let session = event["session"].as_str().unwrap_or_default().to_owned();
        let deadline = event["data"]["deadline"].as_u64().unwrap_or(0);
        let allows = event["data"]["options"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|option| option["decision"] == "allow")
            .filter_map(|option| option["id"].as_str().map(str::to_owned))
            .collect();
        lock(&self.allows).insert(handle.clone(), allows);
        lock(&self.asks).insert(handle, (session, deadline));
    }

    fn passes(&self, now: u64) {
        *lock(&self.now) = now;
        let mut holds = lock(&self.holds);
        let due: Vec<String> = holds
            .iter()
            .filter(|(_, held)| held.until <= now)
            .map(|(ask, _)| ask.clone())
            .collect();
        for ask in due {
            if let Some(held) = holds.remove(&ask) {
                self.record(
                    &held.session,
                    json!({"kind": "approval.started", "subject": ask, "data": {"steps": held.steps}}),
                );
            }
        }
    }

    fn holds_yes(&self, ask: &str, option: &Value) -> Option<Vec<Value>> {
        let allows = lock(&self.allows).get(ask).is_some_and(|allows| {
            option
                .as_str()
                .is_some_and(|o| allows.iter().any(|a| a == o))
        });
        let steps = lock(&self.unrecoverable)
            .get(ask)
            .cloned()
            .unwrap_or_default();
        (allows && !steps.is_empty()).then_some(steps)
    }

    pub fn copy_record_for_lookups(&self, root: &Path, folder: &Path) {
        let started = (|| {
            std::fs::create_dir_all(folder).map_err(|e| format!("{}: {e}", folder.display()))?;
            let script = Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../packages/reading/dist/lookups.js");
            let stderr = folder.join("stderr");
            let mut node = Command::new("node");
            node.arg(&script)
                .arg(root)
                .arg(folder)
                .env_remove("DEEP_HUB_PLANT");
            if deep_app::plain::planted(READS_AGENT_FILES) {
                node.env("DEEP_HUB_PLANT", READS_AGENT_FILES);
            }
            let mut child = node
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(std::fs::File::create(&stderr).map_err(|e| e.to_string())?)
                .spawn()
                .map_err(|e| format!("node {}: {e}", script.display()))?;
            Ok(Lookups {
                queries: child.stdin.take().expect("piped"),
                answers: BufReader::new(child.stdout.take().expect("piped")),
                child,
                stderr,
                copied: false,
            })
        })();
        *lock(&self.lookups) = Some(started);
    }

    pub fn answers_as(&self, state: &str) {
        lock(&self.held_reads).hub_is_slow = state == "slow";
        *lock(&self.refuses_writes) = state == "refusing";
        *lock(&self.fails_writes) = state == "failing";
        *lock(&self.cuts) = state == "cutting";
        self.turn.notify_all();
        deep_app::record::set_local_hub(match state {
            "stopped" => deep_app::record::LocalHub::Stops,
            "slow" => deep_app::record::LocalHub::Slow,
            _ => deep_app::record::LocalHub::Answers,
        });
    }

    fn hold_while_slow(&self) -> Option<u64> {
        let mut held = lock(&self.held_reads);
        if !held.hub_is_slow {
            return None;
        }
        held.tickets += 1;
        let ticket = held.tickets;
        held.oldest_first.push(ticket);
        let _newest_turn = self
            .turn
            .wait_while(held, |h| {
                h.hub_is_slow || h.oldest_first.last() != Some(&ticket)
            })
            .unwrap_or_else(|e| e.into_inner());
        Some(ticket)
    }

    fn answered_held(&self, ticket: Option<u64>) {
        if let Some(ticket) = ticket {
            lock(&self.held_reads).oldest_first.retain(|t| *t != ticket);
            self.turn.notify_all();
        }
    }

    /// What the app sent its hub since launch.
    pub fn calls(&self) -> Vec<Value> {
        lock(&self.calls).clone()
    }

    /// The events recorded since last taken, for the replica to deliver.
    pub fn take_pending(&self, now: u64) -> Vec<Value> {
        self.passes(now);
        std::mem::take(&mut *lock(&self.pending))
    }

    pub fn ahead(&self, event: Value) {
        lock(&self.ahead).push(event);
    }

    /// One call of the app's, answered as the hub would.
    pub fn take(&self, method: &str, params: &Value) -> Result<Value, HubError> {
        let held = (method == "find.read")
            .then(|| self.hold_while_slow())
            .flatten();
        let answered = self.once(method, params);
        self.answered_held(held);
        let mut call = json!({"method": method, "params": params});
        if let Err(error) = &answered {
            call["error"] = json!(deep_app::hub::why(error));
        }
        lock(&self.calls).push(call);
        answered
    }

    fn once(&self, method: &str, params: &Value) -> Result<Value, HubError> {
        let Some(request) = params["request"]
            .as_str()
            .filter(|_| WRITES.contains(&method))
        else {
            return self.answer(method, params);
        };
        let kept = lock(&self.receipts).get(request).cloned();
        let answered = match kept {
            Some((sent, _)) if sent != *params => Err(HubError::Refused(json!({
                "code": "conflict", "path": "/params/request", "actual": request,
                "remediation": format!("The request ID {request} was sent before with other params, so this write is refused; send a new write with a new request ID."),
            }))),
            Some((_, first)) => Ok(first),
            None => {
                let answered = self.answer(method, params);
                if let Ok(result) = &answered {
                    lock(&self.receipts)
                        .insert(request.to_owned(), (params.clone(), result.clone()));
                }
                answered
            }
        };
        if std::mem::take(&mut *lock(&self.cuts)) {
            return Err(HubError::Protocol(deep_app::hub::CLOSED.to_owned()));
        }
        answered
    }

    fn since_view(&self, ask: &str, view: &Value) -> Result<(), HubError> {
        let Some(view) = view.as_u64() else {
            return Ok(());
        };
        let ahead = lock(&self.ahead);
        let Some(change) = ahead.iter().rev().find(|event| {
            event["subject"] == ask
                && event["log_pos"].as_u64() > Some(view)
                && ASK_MOVES.contains(&event["kind"].as_str().unwrap_or_default())
        }) else {
            return Ok(());
        };
        let named = match change["kind"].as_str() {
            Some("ask.answered") => format!(
                "it was answered {}",
                change["data"]["answer"].as_str().unwrap_or_default()
            ),
            kind => format!("{} reached it", kind.unwrap_or_default()),
        };
        Err(HubError::Refused(json!({
            "code": "changed", "path": "/params/view", "actual": change["log_pos"],
            "remediation": format!("{ask} changed after the view this was sent from (log position {view}): {named}, at log position {}. That stands and nothing was changed; read {ask} again.", change["log_pos"]),
        })))
    }

    fn answer(&self, method: &str, params: &Value) -> Result<Value, HubError> {
        let refused = |path: &str, remediation: String| {
            Err(HubError::Refused(
                json!({"code": "not_found", "path": path, "remediation": remediation}),
            ))
        };
        match method {
            _ if *lock(&self.fails_writes) && !READS.contains(&method) => {
                Err(HubError::Io(std::io::Error::from_raw_os_error(32)))
            }
            "ask.answer" | "box.say" | "session.note" if *lock(&self.refuses_writes) => {
                Err(HubError::Refused(
                    json!({"code": "unavailable", "remediation": "The hub refused the write."}),
                ))
            }
            "command.run" => refused(
                "/params/action",
                format!(
                    "No installed view runs {}.",
                    params["action"].as_str().unwrap_or_default()
                ),
            ),
            "ask.confirm" => Err(HubError::Refused(
                json!({"code": "confirm", "remediation": "No one confirms you in a replica."}),
            )),
            "ask.later" => {
                let ask = params["ask"].as_str().unwrap_or_default().to_owned();
                let Some((session, deadline)) = lock(&self.asks).get(&ask).cloned() else {
                    return refused("/params/ask", format!("{ask} is no ask"));
                };
                self.record(
                    &session,
                    json!({"kind": "ask.later", "subject": ask, "data": {"until": deadline.saturating_sub(LATER_BEFORE_MS)}}),
                );
                Ok(json!({"ask": ask}))
            }
            "session.pause" => {
                let session = params["session"].as_str().unwrap_or_default().to_owned();
                // A session subject in letters and digits, as every session event names it.
                let letters: String = session
                    .chars()
                    .filter(char::is_ascii_alphanumeric)
                    .collect();
                self.record(
                    &session,
                    json!({"kind": "session.paused", "subject": format!("session:{letters}"), "data": {}}),
                );
                Ok(json!({"session": session, "paused": true}))
            }
            // A rename is the name you gave the session, and its row is set with it, as the core records them (#2018).
            "session.rename" => {
                let session = params["session"].as_str().unwrap_or_default().to_owned();
                let name = params["name"]
                    .as_str()
                    .unwrap_or_default()
                    .trim()
                    .to_owned();
                if name.is_empty() {
                    return Err(HubError::Refused(
                        json!({"code": "type", "path": "/params/name", "remediation": "Give the session a name."}),
                    ));
                }
                let letters: String = session
                    .chars()
                    .filter(char::is_ascii_alphanumeric)
                    .collect();
                self.record(
                    &session,
                    json!({"kind": "session.named", "subject": format!("session:{letters}"), "data": {"name": name, "by": "you"}}),
                );
                let id = format!("session:{session}");
                let row = deep_app::record::with_view(|view| {
                    let table = view.table();
                    Some((table.row_of(&id)?.clone(), table.order_of(&id)?))
                })
                .flatten();
                if let Some((mut row, order)) = row {
                    row["title"] = json!(name);
                    row["listed"] = json!(true);
                    row["order"] = json!(order);
                    self.record(&session, json!({"kind": "row.set", "data": row}));
                }
                Ok(json!({"session": session, "name": name}))
            }
            "box.say" => match sounds_change(params) {
                Some(on) => Ok(self.draft_sounds(on)),
                None => Ok(json!({"unread": "A replica drafts nothing."})),
            },
            "box.read" => Ok(json!({"change": sounds_change(params).is_some()})),
            "session.note" => {
                let session = params["session"].as_str().unwrap_or_default().to_owned();
                self.record(
                    &session,
                    json!({"kind": "session.note", "data": {"session": session, "text": params["text"], "request": params["request"]}}),
                );
                Ok(json!({"session": session, "request": params["request"]}))
            }
            "agents.read" => Ok(self.agents.clone().unwrap_or_else(|| json!({}))),
            "memory.list" | "numbers.read" => {
                Ok(self.reads.get(method).cloned().unwrap_or_else(|| json!({})))
            }
            "find.read" => {
                let refused =
                    |why: String| HubError::Refused(json!({"code": "lookup", "remediation": why}));
                match lock(&self.lookups).as_mut() {
                    Some(Ok(lookups)) => lookups
                        .ask(params["query"].as_str().unwrap_or_default())
                        .map_err(refused),
                    Some(Err(why)) => Err(refused(why.clone())),
                    None => Ok(json!({"hits": []})),
                }
            }
            // #1498: a session's page, its tabs and your input, which the canvas core plays.
            "canvas.user" => self
                .core(|core| core.user(&params["call"]))
                .map_err(HubError::Refused),
            // An answer closes its ask and its row leaves the list, as the core records them (#1461).
            "ask.answer" => {
                let ask = params["ask"].as_str().unwrap_or_default().to_owned();
                let Some((session, _)) = lock(&self.asks).get(&ask).cloned() else {
                    return refused("/params/ask", format!("{ask} is no ask"));
                };
                self.record(
                    &session,
                    json!({"kind": "ask.answered", "subject": ask, "data": {"answer": params["option"], "words": params["words"], "via": "card"}}),
                );
                let row = self.unlist_row(&session, &ask);
                let Some(steps) = self.holds_yes(&ask, &params["option"]) else {
                    return Ok(json!({"answered": true}));
                };
                let until = *lock(&self.now) + HOLD_MS;
                self.record(
                    &session,
                    json!({"kind": "approval.held", "subject": ask, "data": {"until": until, "steps": steps}}),
                );
                lock(&self.holds).insert(
                    ask,
                    Held {
                        session,
                        until,
                        steps,
                        row,
                    },
                );
                Ok(json!({"answered": true, "held": true, "hold_s": HOLD_MS / 1000}))
            }
            "ask.undo" => {
                let ask = params["ask"].as_str().unwrap_or_default().to_owned();
                self.since_view(&ask, &params["view"])?;
                let Some(held) = lock(&self.holds).remove(&ask) else {
                    return refused(
                        "/params/ask",
                        format!("{ask} didn't take its default, so there's nothing to undo."),
                    );
                };
                self.record(
                    &held.session,
                    json!({"kind": "approval.withdrawn", "subject": ask, "data": {"steps": held.steps, "restarted": false}}),
                );
                if let Some(mut row) = held.row {
                    row["listed"] = json!(true);
                    self.record(&held.session, json!({"kind": "row.set", "data": row}));
                }
                let deadline = lock(&self.asks).get(&ask).map(|(_, deadline)| *deadline);
                Ok(json!({"ask": ask, "deadline": deadline, "withdrawn": true}))
            }
            "events.read" => {
                let after = params["after"].as_u64().unwrap_or(0);
                let events: Vec<Value> = lock(&self.ahead)
                    .iter()
                    .filter(|event| event["log_pos"].as_u64() > Some(after))
                    .cloned()
                    .collect();
                Ok(json!({"events": events}))
            }
            // A row read: the row as the record holds it, no longer unread (#1461).
            "row.read" => {
                let id = params["id"].as_str().unwrap_or_default().to_owned();
                let row = deep_app::record::with_view(|view| {
                    let table = view.table();
                    Some((table.row_of(&id)?.clone(), table.order_of(&id)?))
                })
                .flatten();
                if let Some((mut row, order)) = row {
                    row["unread"] = json!(false);
                    row["listed"] = json!(true);
                    row["order"] = json!(order);
                    let session = row["session"].as_str().unwrap_or_default().to_owned();
                    self.record(&session, json!({"kind": "row.set", "data": row}));
                }
                Ok(json!({"id": id}))
            }
            _ => Ok(json!({})),
        }
    }

    fn draft_sounds(&self, on: bool) -> Value {
        let mut drafted = lock(&self.drafted);
        *drafted += 1;
        let id = format!("01KB4436DR{:016}", *drafted);
        let ask = format!("ask:{id}");
        let question = if on {
            "Turn sounds on?"
        } else {
            "Turn sounds off?"
        };
        let deadline = crate::NOW + LATER_BEFORE_MS * 24;
        let session = lock(&self.asks)
            .values()
            .map(|(session, _)| session.clone())
            .min()
            .unwrap_or_default();
        lock(&self.asks).insert(ask.clone(), (session.clone(), deadline));
        self.record(
            &session,
            json!({"id": id, "kind": "ask.created", "data": {"kind": "choice", "question": question,
                "options": [{"id": "apply", "label": "Apply", "decision": "none"}, {"id": "decline", "label": "Don't", "decision": "none"}],
                "recommended": "apply", "deadline": deadline, "fallback": "you", "default": "decline", "provisional": false, "owner": "you"}}),
        );
        json!({"ask": ask, "question": question, "status": "proposed"})
    }

    fn unlist_row(&self, session: &str, ask: &str) -> Option<Value> {
        let row = deep_app::record::with_view(|view| {
            let table = view.table();
            table.listed().then(|| {
                let mut row = table.row_of(ask)?.clone();
                row["order"] = json!(table.order_of(ask)?);
                Some(row)
            })
        })
        .flatten()?;
        self.record(
            session,
            json!({"kind": "row.set", "data": {"id": ask, "listed": false}}),
        );
        row
    }

    /// An event the copy appends as the core.
    fn record(&self, session: &str, mut event: Value) {
        event["v"] = json!(1);
        event["writer"] = json!("core");
        event["actor"] = json!("you");
        event["scope"] = json!("you");
        event["session"] = json!(session);
        lock(&self.pending).push(event);
    }
}

fn cant_undo(undo: Option<&str>) -> bool {
    let undo = undo.unwrap_or_default().trim().to_lowercase();
    undo.is_empty()
        || undo == "none"
        || undo == "no"
        || ["can't", "cannot", "not ", "irreversible"]
            .iter()
            .any(|start| undo.starts_with(start))
}

fn sounds_change(params: &Value) -> Option<bool> {
    let said = params["words"]
        .as_str()
        .unwrap_or_default()
        .trim()
        .to_lowercase();
    match said.trim_end_matches(['.', '!']) {
        "mute" | "turn sounds off" | "turn the sounds off" | "sounds off" => Some(false),
        "unmute" | "turn sounds on" | "turn the sounds on" | "sounds on" => Some(true),
        _ => None,
    }
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}
