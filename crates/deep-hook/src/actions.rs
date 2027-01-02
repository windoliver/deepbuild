//! `deep-hook mcp` and `deep-hook mcp actions`: DeepBuild's two MCP server entries, the deep_* tools and deep-actions
//! (#363), the plug-ins' two action tools. They are deep-hook rather than Node processes so that a session's servers
//! fit #824's memory budget: an idle Node process alone holds about 11 MB on the reference Mac (#3504). Each serves
//! what `deep mcp` or `deep mcp actions` serves, from the JSON files beside this one (scripts/actions-server.mjs writes
//! them from the hub's own tool lists, codes and pages): newline-delimited JSON-RPC on stdin and stdout, each tool call
//! forwarded to the hub as `deep mcp` forwards it, presenting the agent that started it as its parent. With the hub
//! away a call is answered within a second that the hub is unreachable, never with a success.

use crate::local::Local;
use std::cell::OnceCell;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{self, BufRead, BufReader, Write};
use std::net::Shutdown;
#[cfg(unix)]
use std::process::Command;
use std::process::ExitCode;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use deep_contracts::generated::{McpHandshakeProtocolVersion, McpMetaProtocolVersion};
use deep_contracts::{jcs, parse, Contract, Value};

use super::{
    address, home, hub_plant, member, quoted, read_line, set_cwd, setting, worktree_hub, Got,
};

mod llms;

/// The two action tools and the codes' pages, as the hub lists them.
const DATA: &str = include_str!("actions.json");
const DEEP: &str = include_str!("deep.json");
const RESOURCES: &str = include_str!("resources.json");
const LEAN: &str = include_str!("lean.json");
/// How long the hub has to take the connection and name its role.
const UNREACHABLE: Duration = Duration::from_millis(1000);
/// Longer than any call the hub holds open, as `deep mcp` waits for any client but Codex.
const ANSWER: Duration = Duration::from_secs(55);
const CODEX_TOOL_S: f64 = 60.0;
const VERSION_KEY: &str = "io.modelcontextprotocol/protocolVersion";

fn supported() -> Value {
    let alone = McpMetaProtocolVersion::ALL
        .iter()
        .rev()
        .map(|v| text(v.as_str()));
    let held = McpHandshakeProtocolVersion::ALL
        .iter()
        .rev()
        .map(|v| text(v.as_str()));
    Value::Array(alone.chain(held).collect())
}

const LINE_CAP: usize = 16 * 1024 * 1024;
const CAP_TEXT: &str = "16 MiB (16,777,216 bytes)";

enum Capped {
    Line(String),
    Unended(String),
    TooLong,
    End,
}

struct Lines<R> {
    reader: R,
    dropping: bool,
}

impl<R: BufRead> Lines<R> {
    fn next(&mut self) -> Capped {
        let mut line = Vec::new();
        loop {
            let read = match self.reader.fill_buf() {
                Ok(read) => read,
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(_) => return Capped::End,
            };
            if read.is_empty() {
                return match (self.dropping, line.is_empty()) {
                    (false, false) => match whole(line) {
                        Capped::Line(line) => Capped::Unended(line),
                        end => end,
                    },
                    _ => Capped::End,
                };
            }
            let newline = read.iter().position(|&b| b == b'\n');
            let part = &read[..newline.unwrap_or(read.len())];
            let passed = !self.dropping && line.len() + part.len() > LINE_CAP;
            if !self.dropping && !passed {
                line.extend_from_slice(part);
            }
            let used = newline.map_or(read.len(), |at| at + 1);
            self.reader.consume(used);
            if passed {
                self.dropping = newline.is_none();
                return Capped::TooLong;
            }
            if newline.is_some() {
                if std::mem::take(&mut self.dropping) {
                    continue;
                }
                return whole(line);
            }
        }
    }
}

fn whole(mut line: Vec<u8>) -> Capped {
    if line.last() == Some(&b'\r') {
        line.pop();
    }
    String::from_utf8(line).map_or(Capped::End, Capped::Line)
}

fn object(members: Vec<(&str, Value)>) -> Value {
    Value::Object(
        members
            .into_iter()
            .map(|(k, v)| (k.to_string(), v))
            .collect(),
    )
}
fn with_next(error: Value, next: Option<Value>) -> Value {
    match (error, next) {
        (Value::Object(mut members), Some(next)) => {
            members.push(("next".to_string(), next));
            Value::Object(members)
        }
        (error, _) => error,
    }
}
fn without_next(value: Value) -> (Value, Option<Value>) {
    match value {
        Value::Object(members) => {
            let (next, rest): (Vec<_>, Vec<_>) =
                members.into_iter().partition(|(k, _)| k == "next");
            (Value::Object(rest), next.into_iter().next().map(|(_, v)| v))
        }
        other => (other, None),
    }
}
fn text(s: &str) -> Value {
    Value::String(s.to_string())
}
fn list(value: Option<&Value>) -> &[Value] {
    match value {
        Some(Value::Array(items)) => items,
        _ => &[],
    }
}
fn pictures(value: &Value, blocks: &mut Vec<Value>) {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::io::Read;

    let socket = address();
    let Some(root) = socket.parent() else { return };
    let mut seen = HashSet::new();
    let mut left = 5 * 1024 * 1024;
    for shot in list(member(value, "snapshots")) {
        let hash = string(member(shot, "sha256"));
        if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) || !seen.insert(hash) {
            continue;
        }
        let path = root.join("evidence").join(&hash[..2]).join(&hash[2..]);
        if !fs::symlink_metadata(&path).is_ok_and(|m| m.is_file() && m.len() <= left) {
            continue;
        }
        let Ok(file) = fs::File::open(path) else {
            continue;
        };
        let mut bytes = Vec::new();
        if file.take(left + 1).read_to_end(&mut bytes).is_err()
            || bytes.len() as u64 > left
            || !bytes.starts_with(b"\x89PNG\r\n\x1a\n")
            || crate::remote::hex(ring::digest::digest(&ring::digest::SHA256, &bytes).as_ref())
                != hash
        {
            continue;
        }
        left -= bytes.len() as u64;
        blocks.push(object(vec![
            ("type", text("image")),
            ("mimeType", text("image/png")),
            ("data", Value::String(STANDARD.encode(bytes))),
        ]));
    }
}

fn taken(value: &Value, key: &str) -> Option<usize> {
    match value {
        Value::Object(members) => members.iter().position(|(k, _)| k == key),
        _ => None,
    }
}
fn take(value: Value, at: usize) -> Value {
    match value {
        Value::Object(mut members) => members.swap_remove(at).1,
        _ => Value::Null,
    }
}
fn string(value: Option<&Value>) -> &str {
    match value {
        Some(Value::String(s)) => s,
        _ => "",
    }
}
fn rereads_tool_list(lean: &Value, client: Option<&Value>) -> bool {
    let part = |key| string(client.and_then(|c| member(c, key)));
    let (name, version) = (part("name"), part("version"));
    let versions = member(lean, "clients").and_then(|clients| member(clients, name));
    !name.is_empty()
        && !version.is_empty()
        && list(versions).iter().any(|v| string(Some(v)) == version)
}
fn groups_of_tool<'a>(lean: &'a Value, tool: &str) -> Vec<&'a str> {
    let holds = |tools: &Value| list(Some(tools)).iter().any(|t| string(Some(t)) == tool);
    match member(lean, "groups") {
        Some(Value::Object(groups)) => {
            let named = groups.iter().filter(|(_, tools)| holds(tools));
            named.map(|(group, _)| group.as_str()).collect()
        }
        _ => Vec::new(),
    }
}
fn groups_of_guide<'a>(lean: &'a Value, guide: &str) -> Vec<&'a str> {
    let groups = member(lean, "guides").and_then(|guides| member(guides, guide));
    list(groups).iter().map(|g| string(Some(g))).collect()
}
fn lists_new_group(open: &mut HashSet<String>, groups: Vec<&str>) -> bool {
    let before = open.len();
    open.extend(groups.into_iter().map(str::to_string));
    open.len() > before
}
fn without_descriptions(schema: &Value, named: bool) -> Value {
    match schema {
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|i| without_descriptions(i, false))
                .collect(),
        ),
        Value::Object(members) => Value::Object(
            members
                .iter()
                .filter(|(key, _)| named || key != "description")
                .map(|(key, value)| {
                    let inner = without_descriptions(value, !named && key == "properties");
                    (key.clone(), inner)
                })
                .collect(),
        ),
        other => other.clone(),
    }
}
fn start_list(lean: &Value, tools: &[Value], open: &HashSet<String>) -> Vec<Value> {
    let mut start = Vec::new();
    for tool in tools {
        let name = string(member(tool, "name"));
        let groups = groups_of_tool(lean, name);
        if groups.iter().any(|group| !open.contains(*group)) {
            continue;
        }
        let used = member(lean, "uses").and_then(|uses| member(uses, name));
        start.push(match (tool, used) {
            (Value::Object(members), Some(used)) if groups.is_empty() => Value::Object(
                members
                    .iter()
                    .map(|(key, value)| {
                        let lean = match key.as_str() {
                            "description" => used.clone(),
                            "inputSchema" => without_descriptions(value, false),
                            _ => value.clone(),
                        };
                        (key.clone(), lean)
                    })
                    .collect(),
            ),
            _ => tool.clone(),
        });
    }
    start
}

/// JSON as `JSON.stringify` writes it, members in the order they came: the text an agent reads, and its hooks see,
/// is `deep mcp actions`' to the byte, so a failure's signature (#26) doesn't change with the server.
fn ordered(value: &Value) -> String {
    let mut out = String::new();
    ordered_into(&mut out, value);
    out
}

fn ordered_into(out: &mut String, value: &Value) {
    match value {
        Value::Array(items) => {
            out.push('[');
            for (at, item) in items.iter().enumerate() {
                if at > 0 {
                    out.push(',');
                }
                ordered_into(out, item);
            }
            out.push(']');
        }
        Value::Object(members) => {
            // A JavaScript object lists its array-index keys first, in ascending order, then the rest as they came.
            let index = |k: &str| match k.parse::<u32>() {
                Ok(n) if n < u32::MAX && n.to_string() == k => Some(n),
                _ => None,
            };
            let mut keys: Vec<&(String, Value)> =
                members.iter().filter(|(k, _)| index(k).is_some()).collect();
            keys.sort_by_key(|(k, _)| index(k));
            keys.extend(members.iter().filter(|(k, _)| index(k).is_none()));
            out.push('{');
            for (at, (k, v)) in keys.into_iter().enumerate() {
                if at > 0 {
                    out.push(',');
                }
                out.push_str(&quoted(k));
                out.push(':');
                ordered_into(out, v);
            }
            out.push('}');
        }
        leaf => out.push_str(&jcs(leaf)),
    }
}

fn refusal(code: &str, retryable: bool, remediation: &str) -> Value {
    object(vec![
        ("code", text(code)),
        ("retryable", Value::Bool(retryable)),
        ("remediation", text(remediation)),
        ("path", text("")),
        ("actual", text("")),
        ("evidence", Value::Array(Vec::new())),
    ])
}

/// error@2 for a hub that can't be reached: retryable, nothing recorded.
fn unreachable(why: &str) -> Value {
    refusal("unavailable", true, &format!("The DeepBuild hub is unreachable ({why}); nothing was recorded. Call again once it is back."))
}

fn too_large(who: &str) -> Value {
    refusal("too_large", false, &format!("The DeepBuild hub's reply ran past {CAP_TEXT} with no end of line, so {who} gave up on it and read none of it. The hub may already have acted on the call, so check its effect before making it again."))
}

fn worded(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(s)) => s.clone(),
        Some(other) => jcs(other),
        None => "undefined".into(),
    }
}

#[cfg(windows)]
fn parent() -> (u32, String) {
    let pid = crate::local::parent_id();
    (pid, crate::local::windows::started(pid))
}

/// The agent that started this server, by PID and start time as `ps -o lstart=` prints it.
#[cfg(unix)]
fn parent() -> (u32, String) {
    let pid = crate::local::parent_id();
    let start = Command::new("ps")
        .args(["-o", "lstart=", "-p", &pid.to_string()])
        .env("LC_ALL", "C")
        .output()
        .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string())
        .unwrap_or_default();
    (pid, start)
}

/// What the hub answered a call: its result, its refusal (or the hub's unreachability), or a reply line this
/// parser can't read, passed on as the hub wrote it.
enum Reply {
    Result(Value),
    Refused(Value),
    Unread(String),
}

/// The calls waiting on a connection, by id; None once it has closed.
type Waiting = Arc<Mutex<Option<HashMap<String, mpsc::Sender<Reply>>>>>;

/// A call that stopped waiting, so a late reply goes nowhere.
fn forget(waiting: &Waiting, id: &str) {
    if let Some(calls) = waiting.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        calls.remove(id);
    }
}

/// The hub as `deep mcp` holds it: one connection, made at the first call and again after it closes, with the
/// hello said once on it; requests queue for it as Node's socket buffers them, and each reply goes to its call by id.
struct Hub {
    hello: String,
    // The queue to the connection's writer while it is up, with the calls waiting on it.
    conn: Mutex<Option<(mpsc::Sender<String>, Waiting)>>,
    ids: AtomicU64,
    // A connect still running, perhaps past its second.
    connecting: Arc<AtomicBool>,
    // Connects that failed so far: calls that waited on a try that failed fail with it, as `deep mcp`'s share one.
    failed: AtomicU64,
    in_flight: Mutex<HashMap<String, String>>,
    who: &'static str,
}

impl Hub {
    /// A connection the hub has taken and named its role on, within UNREACHABLE.
    fn connect(&self) -> Option<(mpsc::Sender<String>, Waiting)> {
        // As `deep mcp` reads the address setting: a worktree sent to a dev hub reaches it; otherwise a config.json
        // that isn't JSON, or a hub.address that isn't unix:<absolute path>, reaches no hub rather than the default.
        let path = match worktree_hub(setting("hub", "use").as_ref()) {
            Some(path) => path,
            None => {
                if let Ok(text) = fs::read_to_string(home().join("config.json")) {
                    let config = parse(&text).ok()?;
                    match member(&config, "hub").and_then(|hub| member(hub, "address")) {
                        None => {}
                        Some(Value::String(a))
                            if a.strip_prefix("unix:").is_some_and(|p| p.starts_with('/')) => {}
                        Some(_) => return None,
                    }
                }
                address()
            }
        };
        let due = Instant::now() + UNREACHABLE;
        // A hub that takes no connection (its backlog full, or stopped) is unreachable within the second too; while
        // one try is still stuck there, no other starts.
        if self.connecting.swap(true, Ordering::SeqCst) {
            return None;
        }
        let (tx, rx) = mpsc::channel();
        let connecting = Arc::clone(&self.connecting);
        let started = thread::Builder::new().spawn(move || {
            let tried = Local::connect(path);
            connecting.store(false, Ordering::SeqCst);
            let _ = tx.send(tried);
        });
        if started.is_err() {
            self.connecting.store(false, Ordering::SeqCst);
            return None;
        }
        let stream = rx.recv_timeout(UNREACHABLE).ok()?.ok()?;
        let mut writer = stream.try_clone().ok()?;
        let mut reader = BufReader::new(stream);
        if !matches!(read_line(&mut reader, Some(due)), Got::Line(_)) {
            return None;
        }
        writer.write_all(self.hello.as_bytes()).ok()?;
        loop {
            match read_line(&mut reader, Some(due)) {
                Got::Line(line)
                    if parse(line.trim_end()).is_ok_and(|v| member(&v, "role").is_some()) =>
                {
                    break
                }
                Got::Line(_) => {}
                _ => return None,
            }
        }
        let waiting: Waiting = Arc::new(Mutex::new(Some(HashMap::new())));
        let woken = Arc::clone(&waiting);
        let who = self.who;
        // A write that fails shuts the connection, which the reader takes as its close.
        let (queue, requests) = mpsc::channel::<String>();
        thread::Builder::new()
            .spawn(move || {
                for request in requests {
                    if writer.write_all(request.as_bytes()).is_err() {
                        break;
                    }
                }
                let _ = writer.shutdown(Shutdown::Both);
            })
            .ok()?;
        reader.get_ref().set_read_timeout(None).ok()?;
        let mut lines = Lines {
            reader,
            dropping: false,
        };
        thread::Builder::new()
            .spawn(move || loop {
                let line = match lines.next() {
                    Capped::Line(line) => line,
                    end => {
                        let refusal = match end {
                            Capped::TooLong => {
                                let _ = lines.reader.get_ref().shutdown(Shutdown::Both);
                                too_large(who)
                            }
                            _ => unreachable("it closed the connection"),
                        };
                        let closed = woken.lock().unwrap_or_else(|e| e.into_inner()).take();
                        for (_, wake) in closed.into_iter().flatten() {
                            let _ = wake.send(Reply::Refused(refusal.clone()));
                        }
                        return;
                    }
                };
                let line = line.trim_end();
                let (id, reply) = match parse(line) {
                    Ok(reply) => {
                        let id = string(member(&reply, "id")).to_string();
                        let next = member(&reply, "next").cloned();
                        match (taken(&reply, "error"), taken(&reply, "result")) {
                            (Some(at), _) => (id, Reply::Refused(with_next(take(reply, at), next))),
                            (None, Some(at)) => (id, Reply::Result(take(reply, at))),
                            (None, None) => (id, Reply::Result(Value::Null)),
                        }
                    }
                    // The hub writes a reply's id first; past it is what this parser couldn't read.
                    Err(_) => match line
                        .strip_prefix("{\"v\":1,\"id\":\"")
                        .and_then(|rest| rest.split_once('"'))
                    {
                        Some((id, _)) => (id.to_string(), Reply::Unread(line.to_string())),
                        None => continue,
                    },
                };
                let wake = woken
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .as_mut()
                    .and_then(|calls| calls.remove(&id));
                if let Some(wake) = wake {
                    let _ = wake.send(reply);
                }
            })
            .ok()?;
        Some((queue, waiting))
    }

    /// One call through the hub, answered within `wait` of its start.
    fn call(
        &self,
        tool: &str,
        arguments: &Value,
        client: Option<&Value>,
        mine: &str,
        wait: Duration,
    ) -> Reply {
        let id = format!("mcp#{}", self.ids.fetch_add(1, Ordering::Relaxed) + 1);
        self.in_flight
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(mine.to_string(), id.clone());
        let reply = self.send(&id, tool, arguments, client, wait);
        let mut in_flight = self.in_flight.lock().unwrap_or_else(|e| e.into_inner());
        if in_flight.get(mine) == Some(&id) {
            in_flight.remove(mine);
        }
        reply
    }

    fn send(
        &self,
        id: &str,
        tool: &str,
        arguments: &Value,
        client: Option<&Value>,
        wait: Duration,
    ) -> Reply {
        let due = Instant::now() + wait;
        let id = id.to_string();
        let client = client.map_or(String::new(), |c| format!(",\"client\":{}", ordered(c)));
        let request = format!(
            "{{\"v\":1,\"id\":{},\"method\":\"mcp.call\",\"params\":{{\"tool\":{},\"arguments\":{}{client}}}}}\n",
            quoted(&id),
            quoted(tool),
            ordered(arguments)
        );
        let (tx, rx) = mpsc::channel();
        let failed = self.failed.load(Ordering::SeqCst);
        let waiting = {
            // Calls made while it connects wait for that connection, as `deep mcp`'s do.
            let mut conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
            // The call is waiting before its request goes, on a connection still open, or on a new one.
            let mut tx = Some(tx);
            let mut wait_on = |waiting: &Waiting| match waiting
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .as_mut()
            {
                Some(calls) => calls
                    .insert(id.clone(), tx.take().expect("one wait per call"))
                    .is_none(),
                None => false,
            };
            if !conn.as_ref().is_some_and(|(_, waiting)| wait_on(waiting)) {
                // A try that failed while this call waited for it is this call's answer too.
                *conn = None;
                if self.failed.load(Ordering::SeqCst) != failed {
                    return Reply::Refused(unreachable("no answer on its socket"));
                }
                *conn = self.connect();
                if !conn.as_ref().is_some_and(|(_, waiting)| wait_on(waiting)) {
                    *conn = None;
                    self.failed.fetch_add(1, Ordering::SeqCst);
                    return Reply::Refused(unreachable("no answer on its socket"));
                }
            }
            let (queue, waiting) = conn.as_ref().expect("connected above");
            let waiting = Arc::clone(waiting);
            if queue.send(request).is_err() {
                *conn = None;
                forget(&waiting, &id);
                return Reply::Refused(unreachable("it closed the connection"));
            }
            waiting
        };
        match rx.recv_timeout(due.saturating_duration_since(Instant::now())) {
            Ok(reply) => reply,
            Err(_) => {
                forget(&waiting, &id);
                Reply::Refused(unreachable("it did not answer in time"))
            }
        }
    }

    fn cancel(&self, mine: &str) -> bool {
        let id = self
            .in_flight
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(mine);
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        id.zip(conn.as_ref()).is_some_and(|(id, (queue, _))| {
            let cancel = format!(
                "{{\"v\":1,\"id\":{},\"method\":\"mcp.cancel\",\"params\":{{\"call\":{}}}}}\n",
                quoted(&format!("{id}:cancel")),
                quoted(&id)
            );
            queue.send(cancel).is_ok()
        })
    }

    fn tools(&self) -> Option<Vec<Value>> {
        let (queue, waiting) = self.connect()?;
        let id = format!("mcp#{}", self.ids.fetch_add(1, Ordering::Relaxed) + 1);
        let (tx, rx) = mpsc::channel();
        waiting
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .as_mut()?
            .insert(id.clone(), tx);
        let request = format!(
            "{{\"v\":1,\"id\":{},\"method\":\"mcp.tools\",\"params\":{{}}}}\n",
            quoted(&id)
        );
        queue.send(request).ok()?;
        match rx.recv_timeout(UNREACHABLE).ok()? {
            Reply::Result(result) => {
                let at = taken(&result, "tools")?;
                match take(result, at) {
                    Value::Array(tools) => Some(tools),
                    _ => None,
                }
            }
            _ => None,
        }
    }
}

fn codex_tool_s() -> f64 {
    let codex = std::env::var_os("CODEX_HOME")
        .filter(|h| !h.is_empty())
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| home().with_file_name(".codex"));
    let text = fs::read_to_string(codex.join("config.toml")).unwrap_or_default();
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    let mut table = "";
    for line in text.lines().map(str::trim) {
        if let Some(name) = line.strip_prefix('[') {
            table = name.split(']').next().unwrap_or_default().trim();
        } else if let Some((key, value)) = line.split_once('=') {
            let value = value.split('#').next().unwrap_or_default().trim();
            if table == "mcp_servers.deep" && key.trim() == "tool_timeout_sec" {
                let number = value
                    .split_once('.')
                    .map_or(digits(value), |(a, b)| digits(a) && digits(b));
                return if number {
                    value.parse().unwrap_or(CODEX_TOOL_S)
                } else {
                    CODEX_TOOL_S
                };
            }
        }
    }
    CODEX_TOOL_S
}

fn answer_wait(client: Option<&Value>) -> Duration {
    match client.and_then(|c| member(c, "name")) {
        Some(Value::String(name)) if name.to_lowercase().contains("codex") => {
            ANSWER.max(Duration::from_secs_f64(codex_tool_s()))
        }
        _ => ANSWER,
    }
}

fn nearest<'a>(wrong: &str, listed: &[&'a str]) -> Option<&'a str> {
    let reach = (wrong.chars().count() / 3).max(1);
    listed
        .iter()
        .filter(|name| **name != wrong)
        .map(|name| (distance(wrong, name), *name))
        .filter(|(d, _)| *d <= reach)
        .min()
        .map(|(_, name)| name)
}

fn distance(a: &str, b: &str) -> usize {
    let (x, y): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let mut d: Vec<Vec<usize>> = (0..=x.len())
        .map(|i| {
            (0..=y.len())
                .map(|j| {
                    if i == 0 {
                        j
                    } else if j == 0 {
                        i
                    } else {
                        0
                    }
                })
                .collect()
        })
        .collect();
    for i in 1..=x.len() {
        for j in 1..=y.len() {
            let swap = usize::from(x[i - 1] != y[j - 1]);
            d[i][j] = (d[i - 1][j] + 1)
                .min(d[i][j - 1] + 1)
                .min(d[i - 1][j - 1] + swap);
            if i > 1 && j > 1 && x[i - 1] == y[j - 2] && x[i - 2] == y[j - 1] {
                d[i][j] = d[i][j].min(d[i - 2][j - 2] + 1);
            }
        }
    }
    d[x.len()][y.len()]
}

/// Serves the agent on stdin and stdout until stdin closes, then waits for the calls still running.
pub fn serve(rest: &[String]) -> ExitCode {
    let (deep, server) = match rest {
        [] => (true, "deep"),
        [s] if s == "actions" => (false, "deep-actions"),
        _ => {
            eprintln!("Usage: deep-hook <agent> <event>, with the hook's JSON on stdin. Run deep-hook --help.");
            return ExitCode::from(2);
        }
    };
    let data = parse(DATA).expect("actions.json is JSON");
    let listed = if deep {
        parse(DEEP).expect("deep.json is JSON")
    } else {
        data.clone()
    };
    let tools = list(member(&listed, "tools")).to_vec();
    let lean_data = parse(LEAN).expect("lean.json is JSON");
    let codes = list(member(&data, "codes")).to_vec();
    let resources = OnceCell::new();
    let generated = || resources.get_or_init(|| parse(RESOURCES).expect("resources.json is JSON"));
    let served = || {
        if deep {
            list(member(generated(), "resources"))
        } else {
            &[]
        }
    };
    let instructions = member(&listed, "instructions")
        .cloned()
        .expect("the server's data holds instructions");
    let who = if deep { "deep mcp" } else { server };
    let _ballast =
        (deep && hub_plant().as_deref() == Some("mcp-loads-hub")).then(|| vec![1u8; 48 << 20]);
    let (pid, start) = parent();
    let folder = std::env::current_dir().unwrap_or_default();
    // A worktree `deep hub use --root` sent to a dev hub reaches that hub, as the session's hooks do.
    set_cwd(folder.clone());
    let cwd = folder.to_string_lossy().into_owned();
    let paseo = std::env::var("DEEP_PASEO_BIND")
        .ok()
        .filter(|bind| !bind.is_empty())
        .map_or(String::new(), |bind| {
            format!(",\"paseo\":{}", quoted(&bind))
        });
    let hub = Hub {
        hello: format!(
            "{{\"v\":1,\"hello\":\"mcp\",\"parent\":{{\"pid\":{pid},\"start\":{}}},\"cwd\":{}{paseo}}}\n",
            quoted(&start),
            quoted(&cwd)
        ),
        conn: Mutex::new(None),
        ids: AtomicU64::new(0),
        connecting: Arc::default(),
        failed: AtomicU64::new(0),
        in_flight: Mutex::default(),
        who,
    };
    let named = |info: Option<&Value>| {
        let part = |key| {
            info.and_then(|i| member(i, key))
                .cloned()
                .unwrap_or(Value::Null)
        };
        object(vec![("name", part("name")), ("version", part("version"))])
    };
    let mut client: Option<Value> = None;
    let cancelled = Mutex::new(HashSet::new());
    let out = Mutex::new(io::stdout());
    let send = |id: &Value, key: &str, value: Value| {
        let message = object(vec![
            ("jsonrpc", text("2.0")),
            ("id", id.clone()),
            (key, value),
        ]);
        let mut out = out.lock().unwrap_or_else(|e| e.into_inner());
        let _ = writeln!(out, "{}", ordered(&message));
        let _ = out.flush();
    };
    let failure = |code: f64, message: String| {
        object(vec![
            ("code", Value::Number(code)),
            ("message", Value::String(message)),
        ])
    };
    let mut opened = false;
    let mut lean = false;
    let mut open = HashSet::new();
    let list_changed = || {
        let mut out = out.lock().unwrap_or_else(|e| e.into_inner());
        let _ = writeln!(
            out,
            "{{\"jsonrpc\":\"2.0\",\"method\":\"notifications/tools/list_changed\"}}"
        );
        let _ = out.flush();
    };
    thread::scope(|scope| {
        let mut lines = Lines {
            reader: io::stdin().lock(),
            dropping: false,
        };
        loop {
            let raw = match lines.next() {
                Capped::Line(raw) | Capped::Unended(raw) => raw,
                Capped::TooLong => {
                    send(
                        &Value::Null,
                        "error",
                        failure(
                            -32600.0,
                            format!("A request line ran past {CAP_TEXT}; it was dropped unread. Send each JSON-RPC message as one line of at most 16 MiB."),
                        ),
                    );
                    continue;
                }
                Capped::End => break,
            };
            let Ok(request) = parse(&raw) else {
                send(
                    &Value::Null,
                    "error",
                    failure(
                        -32700.0,
                        "Parse error: send one JSON-RPC message per line.".into(),
                    ),
                );
                continue;
            };
            let empty = Value::Object(Vec::new());
            let params = member(&request, "params").unwrap_or(&empty);
            let method = worded(member(&request, "method"));
            // A notification; a cancelled request gets no reply, and the hub drops it (#1923).
            let Some(id) = member(&request, "id").cloned() else {
                if method == "notifications/cancelled" {
                    let mine = ordered(member(params, "requestId").unwrap_or(&Value::Null));
                    let mut gone = cancelled.lock().unwrap_or_else(|e| e.into_inner());
                    if hub.cancel(&mine) {
                        gone.insert(mine);
                    }
                }
                continue;
            };
            let asked = (!opened && method != "initialize")
                .then(|| member(params, "_meta").and_then(|meta| member(meta, VERSION_KEY)))
                .flatten();
            let alone = asked
                .is_some_and(|v| McpMetaProtocolVersion::from_json(v, "/params/_meta").is_ok());
            if let Some(v) = asked.filter(|v| {
                !alone && McpHandshakeProtocolVersion::from_json(v, "/params/_meta").is_err()
            }) {
                let data = object(vec![("supported", supported()), ("requested", v.clone())]);
                let mut error = failure(-32022.0, "Unsupported protocol version".into());
                if let Value::Object(members) = &mut error {
                    members.push(("data".into(), data));
                }
                send(&id, "error", error);
                continue;
            }
            let cached = matches!(
                method.as_str(),
                "server/discover" | "tools/list" | "resources/list" | "resources/read"
            );
            let send = move |id: &Value, key: &str, value: Value| match value {
                Value::Object(mut members) if alone && key == "result" => {
                    members.insert(0, ("resultType".into(), text("complete")));
                    if cached {
                        members.push(("ttlMs".into(), Value::Number(0.0)));
                        members.push(("cacheScope".into(), text("private")));
                    }
                    send(id, key, Value::Object(members))
                }
                value => send(id, key, value),
            };
            if alone {
                if let Some(info) = member(params, "_meta")
                    .and_then(|m| member(m, "io.modelcontextprotocol/clientInfo"))
                {
                    client = Some(named(Some(info)));
                }
            }
            let info = || {
                object(vec![
                    ("name", text(server)),
                    // #1495: the hook binary's version is its crate's, which a release moves.
                    ("version", text(env!("CARGO_PKG_VERSION"))),
                ])
            };
            let capabilities = |lean: bool| {
                let tools = if lean {
                    object(vec![("listChanged", Value::Bool(true))])
                } else {
                    empty.clone()
                };
                object(vec![("tools", tools), ("resources", empty.clone())])
            };
            match method.as_str() {
                "server/discover" => {
                    let meta = object(vec![("io.modelcontextprotocol/serverInfo", info())]);
                    let mut result = vec![
                        ("supportedVersions", supported()),
                        ("capabilities", capabilities(false)),
                        ("_meta", meta),
                        ("instructions", instructions.clone()),
                    ];
                    if !alone {
                        result.insert(0, ("resultType", text("complete")));
                        result.push(("ttlMs", Value::Number(0.0)));
                        result.push(("cacheScope", text("private")));
                    }
                    send(&id, "result", object(result));
                }
                "initialize" => {
                    opened = true;
                    client = Some(named(member(params, "clientInfo")));
                    lean = deep && !rereads_tool_list(&lean_data, member(params, "clientInfo"));
                    // #2854: the client's revision when mcp.handshake@1 holds it, as a whole string; the newest otherwise.
                    let version = member(params, "protocolVersion")
                        .and_then(|v| {
                            McpHandshakeProtocolVersion::from_json(v, "/params/protocolVersion")
                                .ok()
                        })
                        .unwrap_or(
                            McpHandshakeProtocolVersion::ALL
                                [McpHandshakeProtocolVersion::ALL.len() - 1],
                        )
                        .as_str();
                    send(
                        &id,
                        "result",
                        object(vec![
                            ("protocolVersion", text(version)),
                            ("capabilities", capabilities(lean)),
                            ("serverInfo", info()),
                            // #2897: what a client that loads tools by search reads at the start.
                            ("instructions", instructions.clone()),
                        ]),
                    );
                }
                "ping" if !alone => send(&id, "result", empty.clone()),
                "tools/list" => {
                    let listed = deep.then(|| hub.tools()).flatten();
                    let mut reply = format!(
                        "{{\"jsonrpc\":\"2.0\",\"id\":{},\"result\":{{\"tools\":[",
                        ordered(&id)
                    );
                    let all = listed.as_deref().unwrap_or(&tools);
                    let start = lean.then(|| start_list(&lean_data, all, &open));
                    for (at, tool) in start.as_deref().unwrap_or(all).iter().enumerate() {
                        if at > 0 {
                            reply.push(',');
                        }
                        ordered_into(&mut reply, tool);
                    }
                    reply.push_str("]}}");
                    let mut out = out.lock().unwrap_or_else(|e| e.into_inner());
                    let _ = writeln!(out, "{reply}");
                    let _ = out.flush();
                }
                "resources/list" => {
                    let listed = codes.iter().map(|page| {
                        let code = string(member(page, "code"));
                        object(vec![
                            ("uri", Value::String(format!("deep://codes/{code}"))),
                            ("name", text(code)),
                            (
                                "description",
                                member(page, "meaning").cloned().unwrap_or(Value::Null),
                            ),
                            ("mimeType", text("application/json")),
                        ])
                    });
                    send(
                        &id,
                        "result",
                        object(vec![(
                            "resources",
                            Value::Array(listed.chain(served().iter().cloned()).collect()),
                        )]),
                    );
                }
                "resources/read" => {
                    let uri = worded(member(params, "uri"));
                    let code = uri.strip_prefix("deep://codes/").filter(|c| {
                        !c.is_empty() && c.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
                    });
                    let page = match served().iter().find(|r| string(member(r, "uri")) == uri) {
                        Some(listed) => Some((
                            member(listed, "mimeType").cloned().unwrap_or(Value::Null),
                            match member(member(generated(), "texts").unwrap_or(&empty), &uri) {
                                Some(Value::String(fixed)) => fixed.clone(),
                                _ => llms::page(
                                    member(generated(), "llms").unwrap_or(&empty),
                                    &folder,
                                ),
                            },
                        )),
                        None => code
                            .and_then(|c| {
                                codes.iter().find(|page| string(member(page, "code")) == c)
                            })
                            .map(|page| (text("application/json"), ordered(page))),
                    };
                    match page {
                        Some((mime, body)) => {
                            let content = object(vec![
                                ("uri", Value::String(uri.clone())),
                                ("mimeType", mime),
                                ("text", Value::String(body)),
                            ]);
                            send(
                                &id,
                                "result",
                                object(vec![("contents", Value::Array(vec![content]))]),
                            );
                            let guide = uri.strip_prefix("deep://guides/").filter(|_| deep);
                            let groups = guide.map(|guide| groups_of_guide(&lean_data, guide));
                            if lists_new_group(&mut open, groups.unwrap_or_default()) && lean {
                                list_changed();
                            }
                        }
                        None => {
                            let under = |prefix: &str| {
                                let uris = served().iter().map(|r| string(member(r, "uri")));
                                uris.filter(|u| u.starts_with(prefix)).collect::<Vec<_>>()
                            };
                            let message = if deep && uri.starts_with("deep://guides/") {
                                let all = under("deep://guides/").join(", ");
                                format!("No resource {uri}; the guides are {all}.")
                            } else if deep && uri.starts_with("deep://examples/") {
                                let all = under("deep://examples/").join(", ");
                                format!("No resource {uri}; the starter examples are {all}.")
                            } else {
                                let all: Vec<String> = codes
                                    .iter()
                                    .map(|p| format!("deep://codes/{}", string(member(p, "code"))))
                                    .collect();
                                format!(
                                    "No resource {uri}; the codes' pages are {}.",
                                    all.join(", ")
                                )
                            };
                            send(
                                &id,
                                "error",
                                failure(if alone { -32602.0 } else { -32002.0 }, message),
                            );
                        }
                    }
                }
                "tools/call" => {
                    let name = worded(member(params, "name"));
                    let names: Vec<&str> =
                        tools.iter().map(|t| string(member(t, "name"))).collect();
                    if !names.contains(&name.as_str()) && name != "deep_start" {
                        let message = match nearest(&name, &names) {
                            Some(near) => format!("No tool {name}; call {near} in place of it."),
                            None => format!("No tool {name}; the tools are {}.", names.join(", ")),
                        };
                        send(&id, "error", failure(-32602.0, message));
                        continue;
                    }
                    if lean && lists_new_group(&mut open, groups_of_tool(&lean_data, &name)) {
                        list_changed();
                    }
                    let arguments = match member(params, "arguments") {
                        None | Some(Value::Null) => empty.clone(),
                        Some(given) => given.clone(),
                    };
                    let (hub, cancelled, client) = (&hub, &cancelled, client.clone());
                    let mine = ordered(&id);
                    // A call that waits holds up no other call.
                    scope.spawn(move || {
                        let wait = answer_wait(client.as_ref());
                        let reply = hub.call(&name, &arguments, client.as_ref(), &mine, wait);
                        if cancelled.lock().unwrap_or_else(|e| e.into_inner()).remove(&mine) {
                            return;
                        }
                        let (ok, value) = match reply {
                            Reply::Result(value) => (true, value),
                            Reply::Refused(value) => (false, value),
                            // Not "unreachable": the hub answered, and the call may have run.
                            Reply::Unread(line) => {
                                let content = object(vec![
                                    ("type", text("text")),
                                    ("text", Value::String(format!("{who} couldn't read the hub's reply as JSON both languages read alike; the call may have run. The hub's reply: {line}"))),
                                ]);
                                send(&id, "result", object(vec![("content", Value::Array(vec![content])), ("isError", Value::Bool(true))]));
                                return;
                            }
                        };
                        // A plug-in action that started and failed is an error the agent sees, with its report (#363).
                        let (value, next) = if ok { (value, None) } else { without_next(value) };
                        let status = string(member(&value, "status"));
                        let failed = ok && ((!deep && status == "failed") || (name == "deep_env" && status == "BLOCKED"));
                        let content = object(vec![
                            ("type", text("text")),
                            ("text", Value::String(ordered(&value))),
                        ]);
                        let mut blocks = vec![content];
                        if deep && ok && name == "deep_show" {
                            pictures(&value, &mut blocks);
                        }
                        if let Some(next) = next {
                            blocks.push(object(vec![
                                ("type", text("resource")),
                                ("resource", object(vec![
                                    ("uri", text("deep://next")),
                                    ("mimeType", text("application/json")),
                                    ("text", Value::String(ordered(&object(vec![("next", next)])))),
                                ])),
                            ]));
                        }
                        let mut result = vec![
                            ("content", Value::Array(blocks)),
                            ("isError", Value::Bool(!ok || failed)),
                        ];
                        if ok {
                            result.push(("structuredContent", value));
                        }
                        send(&id, "result", object(result));
                    });
                }
                method => send(
                    &id,
                    "error",
                    failure(-32601.0, format!("Method {method} not found.")),
                ),
            }
        }
    });
    ExitCode::SUCCESS
}

#[cfg(test)]
mod tests {
    use super::ordered;
    use deep_contracts::parse;

    #[test]
    fn a_text_is_what_json_stringify_writes() {
        // Node's JSON.stringify(JSON.parse(input)), read off Node 24: index keys first and ascending, a repeated
        // key where it first came with its last value, numbers in ECMAScript's form.
        let input = "{\"b\":1,\"2\":0,\"10\":{\"z\":1,\"0\":2},\"01\":2,\"4294967295\":3,\"4294967294\":4,\"a\":[1e21,-0,0.1,\"\u{2028}\\u0001\\\"x\"],\"b\":5}";
        let node = "{\"2\":0,\"10\":{\"0\":2,\"z\":1},\"4294967294\":4,\"b\":5,\"01\":2,\"4294967295\":3,\"a\":[1e+21,0,0.1,\"\u{2028}\\u0001\\\"x\"]}";
        assert_eq!(ordered(&parse(input).unwrap()), node);
    }
}
