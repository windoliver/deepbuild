//! The app's client for the hub's socket (#16): it takes the hub's address from the one setting every client
//! reads (`hub.address` in ~/.deepbuild/config.json, `unix:<path>`; absent, ~/.deepbuild/hub.sock), presents
//! the app's own token (#3914), and calls the hub's methods. Every line both ways is one JSON object with `v`.

use deep_local_socket::Local as Socket;
use std::collections::VecDeque;
use std::io::{self, BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::{json, Value};

use crate::copy;

/// The installed hub's root: ~/.deepbuild.
pub fn root() -> PathBuf {
    deep_local_socket::installed_root()
}

/// The configured address, if the setting names one.
pub fn configured_address() -> Option<PathBuf> {
    let text = std::fs::read_to_string(root().join("config.json")).ok()?;
    let config: Value = serde_json::from_str(&text).ok()?;
    let address = config.get("hub")?.get("address")?.as_str()?;
    address.strip_prefix("unix:").map(PathBuf::from)
}

/// Whether sounds play (#1998): `sounds` in config.json, on unless it says false. You change it in the box's words.
pub fn sounds_on() -> bool {
    std::fs::read_to_string(root().join("config.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|config| config.get("sounds")?.as_bool())
        .unwrap_or(true)
}

/// The hub's address: the setting's, or the installed hub's socket.
pub fn address() -> PathBuf {
    configured_address().unwrap_or_else(|| root().join("hub.sock"))
}

pub fn token(socket: &Path) -> PathBuf {
    beside_or_installed(socket, &Path::new("app").join("hub.token"))
}

pub fn control_token(socket: &Path) -> String {
    std::fs::read_to_string(beside_or_installed(socket, Path::new("control.token")))
        .unwrap_or_default()
        .trim()
        .to_owned()
}

fn beside_or_installed(socket: &Path, file: &Path) -> PathBuf {
    socket
        .parent()
        .map(|dir| dir.join(file))
        .filter(|beside| beside.exists())
        .unwrap_or_else(|| root().join(file))
}

/// The hub contract the app speaks, "major.minor" (#41): the hub's `CONTRACT` in packages/hub/src/wire.ts.
pub const CONTRACT: &str = "1.0";
/// Every hub method the app calls (#41), which the hub's hello must list (`FEATURES` in packages/hub/src/wire.ts).
pub const NEEDS: &[&str] = &[
    crate::record::CALLS[0],
    crate::record::CALLS[1],
    crate::record::CALLS[2],
    crate::record::CALLS[3],
    "notifications.report",
    "app.focus",
    "views.shown",
    "views.hidden",
    "row.read",
    "canvas.drawn",
    "canvas.user",
    "find.read",
    "device.pair",
    "ask.answer",
    "ask.undo",
    "ask.confirm",
    "ask.later",
    "ask.hand_on",
    "ask.card",
    "views.installed",
    "command.run",
    "agents.read",
    "session.pause",
    "session.rename",
    "signin.open",
    "box.say",
    "box.read",
    "session.note",
    "doctor.fix",
    "card.used",
    "memory.list",
    "view.crashed",
    "agents.subscribe",
    "terminal.subscribe",
];
/// The keys of the one step that fixes each side being older.
const HUB_FIX: &str = "hub.hub_fix";
const CLIENT_FIX: &str = "hub.client_fix";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Older {
    Hub,
    App,
}

/// The one screen the app shows instead of calling, when the hub's hello doesn't cover what the app calls: which side
/// is older and the one step that fixes it, as packages/hub/src/compat.ts words it. `None` when the hello covers it.
#[cfg(not(feature = "plant-calls-unlisted"))]
pub fn older(hello: &Value) -> Option<(Older, String)> {
    let parts = |contract: &str| {
        let mut parts = contract
            .split('.')
            .map(|part| part.parse::<u64>().unwrap_or(0));
        (parts.next().unwrap_or(0), parts.next().unwrap_or(0))
    };
    let need = parts(CONTRACT);
    let contract = hello.get("contract").and_then(Value::as_str);
    let listed = |method: &&str| {
        hello
            .get("features")
            .and_then(Value::as_array)
            .is_some_and(|features| features.iter().any(|f| f.as_str() == Some(method)))
    };
    let missing: Vec<&str> = NEEDS.iter().filter(|m| !listed(m)).copied().collect();
    match contract.map(parts) {
        Some(have) if have.0 > need.0 => Some((
            Older::App,
            copy::fill(
                "hub.app_older",
                &[
                    &CONTRACT,
                    &contract.unwrap_or_default(),
                    &copy::text(CLIENT_FIX),
                ],
            ),
        )),
        Some(have) if have >= need && missing.is_empty() => None,
        Some(have) if have >= need => Some((
            Older::Hub,
            copy::fill(
                "hub.hub_missing",
                &[&missing.join(", "), &copy::text(HUB_FIX)],
            ),
        )),
        Some(_) => Some((
            Older::Hub,
            copy::fill(
                "hub.hub_older",
                &[
                    &contract.unwrap_or_default(),
                    &CONTRACT,
                    &copy::text(HUB_FIX),
                ],
            ),
        )),
        None if crate::plain::planted("older-hub-says-contract-none") => Some((
            Older::Hub,
            copy::fill("hub.hub_older", &[&"none", &CONTRACT, &copy::text(HUB_FIX)]),
        )),
        None => Some((
            Older::Hub,
            copy::fill("hub.hub_older_unnamed", &[&CONTRACT, &copy::text(HUB_FIX)]),
        )),
    }
}

/// The planted app (#41, in no shipped build): every hello covers it, so it calls without checking.
#[cfg(feature = "plant-calls-unlisted")]
pub fn older(_: &Value) -> Option<(Older, String)> {
    None
}

pub const CLOSED: &str = "the hub closed the connection"; // copy-exception: a closed socket's mark, which the card reads as unreachable and never draws

/// A refusal the hub wrote, as error@2 gives it, or a hub older than the app, with the screen it shows instead.
#[derive(Debug)]
pub enum HubError {
    Io(io::Error),
    Protocol(String),
    Refused(Value),
    Older(String),
}

impl From<io::Error> for HubError {
    fn from(error: io::Error) -> Self {
        HubError::Io(error)
    }
}

/// What a failed call says in plain words, a refusal in the hub's own words where it gave some.
pub fn why(error: &HubError) -> String {
    if crate::plain::planted("hub-error-debug-form") {
        return format!("{error:?}");
    }
    match error {
        HubError::Refused(refusal) => refusal_words(refusal)
            .map_or_else(|| copy::text("plain.hub_refused").to_owned(), str::to_owned),
        HubError::Older(screen) => screen.clone(),
        HubError::Io(_) => copy::text("plain.hub_unreachable").to_owned(),
        HubError::Protocol(_) => copy::text("plain.hub_unreadable").to_owned(),
    }
}

pub fn refusal_words(refusal: &Value) -> Option<&str> {
    let words = if crate::plain::planted("refusal-reads-message") {
        "message"
    } else {
        "remediation"
    };
    refusal[words].as_str()
}

/// Issue #1462: a replica's own copy of the hub, which takes every call the app makes of it in place of a socket.
pub type Local = std::sync::Arc<dyn Fn(&str, &Value) -> Result<Value, HubError> + Send + Sync>;

static LOCAL: std::sync::Mutex<Option<Local>> = std::sync::Mutex::new(None);

/// Sends the app's calls to `local` from now on: the replica's door, in no shipped build.
#[cfg(feature = "fixtures")]
pub fn set_local(local: Option<Local>) {
    *LOCAL.lock().unwrap_or_else(|e| e.into_inner()) = local;
}

/// The replica's copy of the hub, when one takes the app's calls.
pub fn local() -> Option<Local> {
    LOCAL.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

/// One call the app makes of its hub on a connection of its own: a write a control asks for. Blocks, so a view runs
/// it off the main thread.
pub fn call_app(method: &str, params: Value) -> Result<Value, HubError> {
    match local() {
        Some(local) => local(method, &params),
        None => HubClient::app()?.call(method, params),
    }
}

/// One connection to the hub, after its hello.
pub struct HubClient {
    reader: BufReader<Socket>,
    writer: Socket,
    /// The hub's hello: its start ID and the features it lists.
    pub hello: Value,
    ids: u64,
    /// Lines that came while a call waited for its reply, such as stream frames, in the order they came.
    pending: VecDeque<Value>,
    /// What a read that timed out had of its line so far.
    partial: String,
    wait: Duration,
}

const SOON: Duration = Duration::from_secs(1);
static CALLS: std::sync::Mutex<Option<(PathBuf, HubClient)>> = std::sync::Mutex::new(None);

pub fn call_soon(method: &str, params: Value, queues: bool) -> Option<Result<Value, HubError>> {
    let mut kept = match CALLS.try_lock() {
        Ok(kept) => kept,
        Err(std::sync::TryLockError::Poisoned(kept)) => kept.into_inner(),
        Err(_) if queues => CALLS.lock().unwrap_or_else(|e| e.into_inner()),
        Err(_) => return None,
    };
    let wait = if queues {
        Duration::from_secs(10)
    } else {
        SOON
    };
    let socket = address();
    let held = kept.take().filter(|(held, _)| *held == socket);
    let reply = match held.map_or_else(|| HubClient::app_within(wait), |(_, client)| Ok(client)) {
        Ok(mut client) => {
            client.wait = wait;
            let reply = client.call(method, params);
            if matches!(reply, Ok(_) | Err(HubError::Refused(_))) {
                *kept = Some((socket, client));
            }
            reply
        }
        Err(error) => Err(error),
    };
    Some(reply)
}

impl HubClient {
    pub fn connect(path: &Path) -> Result<Self, HubError> {
        Self::connect_within(path, Duration::from_secs(10))
    }

    pub(crate) fn connect_within(path: &Path, wait: Duration) -> Result<Self, HubError> {
        let stream = Socket::connect(path)?;
        stream.set_read_timeout(Some(wait))?;
        let writer = stream.try_clone()?;
        let mut client = HubClient {
            reader: BufReader::new(stream),
            writer,
            hello: Value::Null,
            ids: 0,
            pending: VecDeque::new(),
            partial: String::new(),
            wait,
        };
        client.hello = client.read()?;
        if client.hello.get("hello").and_then(Value::as_str) != Some("deep-hub") {
            return Err(HubError::Protocol(format!(
                "not a hub's hello: {}",
                client.hello
            )));
        }
        Ok(client)
    }

    fn read(&mut self) -> Result<Value, HubError> {
        self.read_within(self.wait)?
            .ok_or_else(|| HubError::Io(io::ErrorKind::TimedOut.into()))
    }

    /// The next line within `timeout`, or None when none came; a line cut by the timeout is kept for the next read. A
    /// zero `timeout` takes only what has come, waiting for nothing (#2661): the window's idle tick never blocks.
    fn read_within(&mut self, timeout: Duration) -> Result<Option<Value>, HubError> {
        let waits = !timeout.is_zero();
        if waits {
            self.writer
                .set_read_timeout(Some(timeout.max(Duration::from_millis(1))))?;
        } else {
            self.writer.set_nonblocking(true)?;
        }
        let read = self.reader.read_line(&mut self.partial);
        if !waits {
            self.writer.set_nonblocking(false)?;
        }
        match read {
            Ok(0) => return Err(HubError::Protocol(CLOSED.into())),
            Ok(_) => {}
            Err(e)
                if matches!(
                    e.kind(),
                    io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut
                ) =>
            {
                return Ok(None)
            }
            Err(e) => return Err(e.into()),
        }
        let line = std::mem::take(&mut self.partial);
        let value: Value = serde_json::from_str(line.trim_end())
            .map_err(|e| HubError::Protocol(format!("{e}: {line}")))?;
        if value.get("v").and_then(Value::as_u64) != Some(1) {
            return Err(HubError::Protocol(format!("a line without v: 1: {line}")));
        }
        Ok(Some(value))
    }

    /// The next line that answered no call, such as a stream frame, within `timeout`.
    pub fn next(&mut self, timeout: Duration) -> Result<Option<Value>, HubError> {
        match self.pending.pop_front() {
            Some(line) => Ok(Some(line)),
            None => self.read_within(timeout),
        }
    }

    fn send(&mut self, message: Value) -> Result<(), HubError> {
        let mut line =
            serde_json::to_string(&message).map_err(|e| HubError::Protocol(e.to_string()))?;
        line.push('\n');
        self.writer.write_all(line.as_bytes())?;
        Ok(())
    }

    /// Whether the hub's hello covers every method the app calls (#41); otherwise the screen it shows, before any call.
    pub fn covers_app(&self) -> Result<(), HubError> {
        older(&self.hello).map_or(Ok(()), |(_, screen)| Err(HubError::Older(screen)))
    }

    /// A connection of its own to the hub at its address, as the app.
    pub fn app() -> Result<Self, HubError> {
        Self::app_within(Duration::from_secs(10))
    }

    pub(crate) fn app_soon() -> Result<Self, HubError> {
        Self::app_within(SOON)
    }

    fn app_within(wait: Duration) -> Result<Self, HubError> {
        let socket = address();
        let token = std::fs::read_to_string(token(&socket))?;
        let mut client = HubClient::connect_within(&socket, wait)?;
        client.hello_app(token.trim())?;
        Ok(client)
    }

    /// Presents the app's token as the app; the hub answers with the role it took.
    pub fn hello_app(&mut self, token: &str) -> Result<(), HubError> {
        self.send(json!({ "v": 1, "hello": "app", "token": token }))?;
        let reply = self.read()?;
        match reply.get("role").and_then(Value::as_str) {
            Some("app") => Ok(()),
            _ => Err(reply
                .get("error")
                .cloned()
                .map(HubError::Refused)
                .unwrap_or_else(|| HubError::Protocol(reply.to_string()))),
        }
    }

    /// One method call: its result, or the hub's refusal.
    pub fn last_id(&self) -> String {
        format!("app#{}", self.ids)
    }

    pub fn call(&mut self, method: &str, params: Value) -> Result<Value, HubError> {
        self.ids += 1;
        let id = format!("app#{}", self.ids);
        self.send(json!({ "v": 1, "id": id, "method": method, "params": params }))?;
        loop {
            let mut line = self.read()?;
            let own = line.get("id").and_then(Value::as_str) == Some(id.as_str());
            if !own || !(line.get("result").is_some() || line.get("error").is_some()) {
                self.pending.push_back(line);
                continue;
            }
            // The line is the call's own: its result is taken out of it, never copied (#2661).
            let mut reply = std::mem::take(line.as_object_mut().expect("a line with an id"));
            if let Some(error) = reply.remove("error") {
                return Err(HubError::Refused(error));
            }
            return reply
                .remove("result")
                .ok_or_else(|| HubError::Protocol(Value::Object(reply).to_string()));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{root, token, why, HubError};

    #[test]
    fn a_failed_hub_call_reads_as_plain_words_never_its_debug_form() {
        let broken = HubError::Io(std::io::Error::from_raw_os_error(32));
        let bare = HubError::Refused(serde_json::json!({ "code": "E_ASK_CLOSED" }));
        let unreadable = HubError::Protocol("expected value at line 1 column 1".into());
        for error in [broken, bare, unreadable] {
            let said = why(&error);
            for token in ["Io(", "Os {", "Err(", "{\"", "E_ASK_CLOSED", "column"] {
                assert!(!said.contains(token), "{said}");
            }
            assert!(said.contains(". "), "{said}");
        }
    }

    #[test]
    fn a_refusal_reads_as_the_remediation_the_hub_wrote() {
        let refused = HubError::Refused(serde_json::json!({
            "code": "not_found", "retryable": false, "remediation": "No installed view runs tidy.",
            "path": "/params/action", "actual": "tidy", "evidence": [],
        }));
        assert_eq!(why(&refused), "No installed view runs tidy.");
    }

    #[test]
    fn the_token_beside_the_socket_else_the_installed_roots() {
        let installed = token(&root().join("hub.sock"));
        let dir = std::env::temp_dir().join(format!("dh2958-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let socket = dir.join("hub.sock");
        assert_eq!(token(&socket), installed);
        let beside = dir.join(installed.strip_prefix(root()).unwrap());
        std::fs::create_dir_all(beside.parent().unwrap()).unwrap();
        std::fs::write(&beside, "t").unwrap();
        assert_eq!(token(&socket), beside);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
