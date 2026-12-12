//! The machine's one GPU lease (#3219; design: Lease, Export, Render-back). With a hub answering,
//! deep-show holds the lease table's `gpu` lease while it draws on the GPU: shared for a kit and
//! for render-back, exclusive for an export and a timing reading, the modes #1015 set. It asks as
//! `deep lease` does, in the hub's one queue (`lease.gpu`), which serves waiters in the order they
//! asked, and shows the hub's line once a minute while it waits. Under a `deep lease` whose command
//! holds the GPU it draws under that lease, which the hub reads from the process table; the
//! environment alone never counts; a silent hub is waited for, never passed over for the file (#3929).
//! With no hub, the file `~/.cache/deepbuild-gpu/lease` is the lease, taken under `flock` on
//! `lease.lock`, and the reply says so. A kit that holds neither answers its GPU cases BLOCKED (#2133).

use std::io::{BufRead, BufReader, Write as _};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use deep_local_socket::Local;
use serde_json::{json, Value};

/// #3219's wrong programs, chosen by a scenario's `planted`: a deep-show that takes the file
/// beside a live hub; one that trusts `DEEP_LEASED` and draws with no lease; and an export whose
/// receipt writes a lease record of its own instead of the table's.
pub const FILE_BESIDE_HUB: &str = "kit_takes_file_beside_hub";
pub const TRUSTS_ENVIRONMENT: &str = "trusts_leased_env";
pub const OWN_RECORD: &str = "receipt_writes_own_lease";
pub const PLANTED: [&str; 3] = [FILE_BESIDE_HUB, TRUSTS_ENVIRONMENT, OWN_RECORD];

/// How long a kit waits for the lease: 600 tries 500 ms apart before #3219.
const KIT_WAIT: Duration = Duration::from_secs(300);
/// How often a waiter asks again, and how often it shows the hub's line: `deep lease`'s.
const POLL: Duration = Duration::from_millis(250);
const LINE_EVERY: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Shared,
    Exclusive,
}

impl Mode {
    fn name(self) -> &'static str {
        match self {
            Mode::Shared => "shared",
            Mode::Exclusive => "exclusive",
        }
    }
}

/// Set while a kit's GPU cases run with no GPU lease held: each answers BLOCKED instead of drawing.
static UNLEASED: AtomicBool = AtomicBool::new(false);

/// Whether the kit's GPU cases run with no lease held, so each answers BLOCKED.
pub fn unleased() -> bool {
    UNLEASED.load(Ordering::Relaxed)
}

/// #231: set while the kit's laws part exports under the lease the kit holds: an export's lease
/// is then the kit's, so it never waits for its own process.
static WITHIN: AtomicBool = AtomicBool::new(false);

/// Until it is dropped, an export of this process draws under the kit's own lease.
pub struct Within(());

/// The kit's lease covers the exports made until the answer is dropped.
pub fn within() -> Within {
    WITHIN.store(true, Ordering::Relaxed);
    Within(())
}

impl Drop for Within {
    fn drop(&mut self) {
        WITHIN.store(false, Ordering::Relaxed);
    }
}

/// The kit's GPU lease, shared, for `wait`: while it isn't held, `unleased` says so.
pub fn kit(planted: Option<&str>) -> GpuLease {
    let lease = GpuLease::take(Mode::Shared, "deep-show kit", Some(KIT_WAIT), planted);
    UNLEASED.store(!lease.held(), Ordering::Relaxed);
    lease
}

/// The GPU lease this process holds, until it is released or dropped.
pub struct GpuLease {
    held: Held,
    /// When it was asked for, in ms since the Unix epoch.
    asked: u64,
}

enum Held {
    /// The table's lease, this process's until it lets it go: `{id, resource, mode, holder, asked, granted}`.
    Table {
        hub: Hub,
        ticket: Value,
        secret: Value,
        lease: Value,
    },
    /// The lease a `deep lease` above this process holds, as the hub read it; that command lets it go.
    Above { lease: Value, command: Value },
    /// No hub is set up: the file is the lease, held under the lock.
    File {
        path: PathBuf,
        lock: std::fs::File,
        acquired: u64,
    },
    /// Neither was held once the wait ended.
    Nothing { why: String },
    /// The planted program that takes `DEEP_LEASED` at its word and holds nothing.
    Trusted,
    /// #231: the kit's lease, which this process holds already.
    Within,
    /// Let go.
    Released,
}

impl GpuLease {
    /// Waits for the GPU lease in `mode` as `what` (a kit, an export), for `wait` or, with none, as long as it takes.
    pub fn take(mode: Mode, what: &str, wait: Option<Duration>, planted: Option<&str>) -> GpuLease {
        let asked = now_ms();
        let deadline = wait.map(|w| Instant::now() + w);
        let held = if WITHIN.load(Ordering::Relaxed) {
            Held::Within
        } else if planted == Some(TRUSTS_ENVIRONMENT) && std::env::var_os("DEEP_LEASED").is_some() {
            Held::Trusted
        } else {
            match (planted != Some(FILE_BESIDE_HUB)).then(Hub::find).flatten() {
                Some(hub) => table(hub, mode, what, deadline),
                None => file(deadline),
            }
        };
        GpuLease { held, asked }
    }

    /// Whether it holds the GPU, by the table's lease, an ancestor's or the file.
    pub fn held(&self) -> bool {
        !matches!(self.held, Held::Nothing { .. } | Held::Released)
    }

    /// What a kit's reply says of it: whether it holds the GPU, and whose lease it is.
    pub fn reply(&self) -> Value {
        match &self.held {
            Held::Table { lease, .. } => {
                json!({"gpu": true, "from": "table", "id": lease["id"], "mode": lease["mode"]})
            }
            Held::Above { lease, command } => {
                json!({"gpu": true, "from": "table", "id": lease["id"], "mode": lease["mode"], "above": command})
            }
            Held::File { .. } => json!({"gpu": true, "from": "file"}),
            Held::Trusted => json!({"gpu": true, "from": "environment"}),
            Held::Within => json!({"gpu": true, "from": "kit"}),
            Held::Nothing { why } => json!({"gpu": false, "why": why}),
            Held::Released => json!({"gpu": false}),
        }
    }

    /// Lets it go: the record an export's receipt keeps. The table's lease is named by its ID with
    /// the table's three times; the file's, or the planted program's own, by this process's clock.
    pub fn release(mut self, holder: &str, planted: Option<&str>) -> Value {
        let held = std::mem::replace(&mut self.held, Held::Released);
        let (asked, now) = (self.asked, now_ms());
        let own = |from: &str, acquired: u64| {
            json!({"from": from, "resource": {"host": "local", "kind": "gpu", "key": "gpu"}, "holder": holder,
                "asked": asked, "acquired": acquired, "waited_ms": acquired.saturating_sub(asked), "released": now})
        };
        match held {
            Held::Table {
                hub,
                ticket,
                secret,
                lease,
            } => {
                let released = hub
                    .call("lease.release", json!({"ticket": ticket, "secret": secret}))
                    .ok()
                    .and_then(|r| r["released"].as_u64());
                if planted == Some(OWN_RECORD) {
                    let mut record = own("table", asked);
                    record["id"] = json!(format!("lease:{}", std::process::id()));
                    return record;
                }
                table_record(&lease, "table", released)
            }
            Held::Above { lease, .. } => table_record(&lease, "above", None),
            Held::File {
                path,
                lock,
                acquired,
            } => {
                let _ = std::fs::remove_file(path);
                drop(lock);
                own("file", acquired)
            }
            Held::Trusted => own("environment", now_ms()),
            Held::Within => own("kit", asked),
            Held::Nothing { .. } | Held::Released => json!({"from": "none"}),
        }
    }
}

impl Drop for GpuLease {
    fn drop(&mut self) {
        UNLEASED.store(false, Ordering::Relaxed);
        match std::mem::replace(&mut self.held, Held::Released) {
            Held::Table {
                hub,
                ticket,
                secret,
                ..
            } => {
                let _ = hub.call("lease.release", json!({"ticket": ticket, "secret": secret}));
            }
            Held::File { path, lock, .. } => {
                let _ = std::fs::remove_file(path);
                drop(lock);
            }
            _ => {}
        }
    }
}

/// A table lease's record: its ID, resource, mode and holder, and when it was asked for, granted and released.
fn table_record(lease: &Value, from: &str, released: Option<u64>) -> Value {
    let (asked, granted) = (lease["asked"].as_u64(), lease["granted"].as_u64());
    json!({"from": from, "id": lease["id"], "resource": lease["resource"], "mode": lease["mode"], "holder": lease["holder"],
        "asked": asked, "acquired": granted, "waited_ms": granted.zip(asked).map(|(g, a)| g.saturating_sub(a)),
        "released": released})
}

/// The table's lease, through the hub's queue, asked again while the hub doesn't answer.
fn table(hub: Hub, mode: Mode, what: &str, deadline: Option<Instant>) -> Held {
    let cwd = std::env::current_dir()
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    let ask = json!({"mode": mode.name(), "what": what, "cwd": cwd});
    let mut place: Option<Value> = None;
    let mut shown: Option<Instant> = None;
    loop {
        let line = match hub.call("lease.gpu", place.clone().unwrap_or_else(|| ask.clone())) {
            Ok(reply) => match reply["status"].as_str() {
                Some("granted") if reply["above"].is_object() => {
                    return Held::Above {
                        lease: reply["lease"].clone(),
                        command: reply["above"]["command"].clone(),
                    }
                }
                Some("granted") => {
                    return Held::Table {
                        ticket: reply["ticket"].clone(),
                        secret: reply["secret"].clone(),
                        lease: reply["lease"].clone(),
                        hub,
                    }
                }
                Some("waiting") => {
                    place = Some(json!({"ticket": reply["ticket"], "secret": reply["secret"]}));
                    reply["line"].as_str().unwrap_or_default().to_string()
                }
                _ => {
                    return Held::Nothing {
                        why: format!("the hub at {} answered lease.gpu with no lease: {reply}", hub.socket.display()),
                    }
                }
            },
            Err(Fail::Refused(error)) if place.is_some() => {
                place = None;
                format!("the hub at {} dropped this process's place, so it asks again: {error}", hub.socket.display())
            }
            Err(Fail::Refused(error)) => {
                return Held::Nothing {
                    why: format!("the hub at {} refused lease.gpu: {error}", hub.socket.display()),
                }
            }
            Err(Fail::Silent) => format!(
                "the hub at {} doesn't answer, and another process may hold its table's gpu lease, so the lease file is not taken",
                hub.socket.display()
            ),
        };
        if deadline.is_some_and(|d| Instant::now() >= d) {
            if let Some(place) = place {
                let _ = hub.call("lease.release", place);
            }
            return Held::Nothing {
                why: format!("no GPU lease after the wait: {line}"),
            };
        }
        if shown.is_none_or(|s| s.elapsed() >= LINE_EVERY) {
            eprintln!("{line}");
            shown = Some(Instant::now());
        }
        std::thread::sleep(POLL);
    }
}

/// The file as the lease, with no hub to ask: created new under the lock and holding this process's ID.
fn file(deadline: Option<Instant>) -> Held {
    let dir = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join(".cache")
        .join("deepbuild-gpu");
    let _ = std::fs::create_dir_all(&dir);
    file_in(&dir, deadline)
}

fn file_in(dir: &Path, deadline: Option<Instant>) -> Held {
    let path = dir.join("lease");
    let own = dir.join(format!("lease.{}", std::process::id()));
    loop {
        let lock = match locked(&dir.join("lease.lock")) {
            Ok(lock) => lock,
            Err(error) => {
                return Held::Nothing {
                    why: format!(
                        "no GPU lease: {} can't be locked: {error}",
                        dir.join("lease.lock").display()
                    ),
                }
            }
        };
        let holder: Option<u32> = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| s.trim().parse().ok());
        if let Some(lock) = lock {
            if holder.is_some_and(|pid| !crate::processes::alive(pid)) {
                let _ = std::fs::remove_file(&path);
            }
            let linked = std::fs::write(&own, std::process::id().to_string())
                .and_then(|()| std::fs::hard_link(&own, &path));
            let _ = std::fs::remove_file(&own);
            if linked.is_ok() {
                return Held::File {
                    path,
                    lock,
                    acquired: now_ms(),
                };
            }
        }
        if deadline.is_some_and(|d| Instant::now() >= d) {
            let by = holder.map_or("a process whose ID it does not hold".to_string(), |pid| {
                format!("process {pid}")
            });
            return Held::Nothing {
                why: format!(
                    "no GPU lease after the wait: {} is held by {by}",
                    path.display()
                ),
            };
        }
        std::thread::sleep(Duration::from_millis(if deadline.is_some() {
            500
        } else {
            50
        }));
    }
}

fn locked(path: &Path) -> std::io::Result<Option<std::fs::File>> {
    let file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(path)?;
    match file.try_lock() {
        Ok(()) => Ok(Some(file)),
        Err(std::fs::TryLockError::WouldBlock) => Ok(None),
        Err(std::fs::TryLockError::Error(error)) => Err(error),
    }
}

enum Fail {
    Silent,
    Refused(Value),
}

/// The hub this process's HOME names, as deep-hook and the deep commands find it.
struct Hub {
    socket: PathBuf,
    token: String,
}

impl Hub {
    /// `hub.use`'s dev hub for this folder, else `hub.address`, else `~/.deepbuild/hub.sock`, with
    /// the control token beside it, else the installed hub's; none without a token to present.
    fn find() -> Option<Hub> {
        let root = Some(deep_local_socket::installed_root()).filter(|r| r.is_absolute())?;
        let config: Value = std::fs::read_to_string(root.join("config.json"))
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        let hub = &config["hub"];
        let socket = used(&hub["use"])
            .or_else(|| {
                hub["address"]
                    .as_str()?
                    .strip_prefix("unix:")
                    .map(PathBuf::from)
            })
            .unwrap_or_else(|| root.join("hub.sock"));
        let beside = socket.with_file_name("control.token");
        let token = if beside.exists() {
            beside
        } else {
            root.join("control.token")
        };
        let token = std::fs::read_to_string(token).ok()?.trim().to_string();
        Some(Hub { socket, token })
    }

    /// One call as the `cli` role, naming this process as the peer: its result, or why there is none.
    fn call(&self, method: &str, params: Value) -> Result<Value, Fail> {
        let silent = |_| Fail::Silent;
        let stream = Local::connect(&self.socket).map_err(silent)?;
        stream
            .set_read_timeout(Some(Duration::from_secs(60)))
            .map_err(silent)?;
        let mut out = stream.try_clone().map_err(silent)?;
        let mut lines = BufReader::new(stream).lines();
        let mut next = || -> Result<Value, Fail> {
            let line = lines.next().ok_or(Fail::Silent)?.map_err(silent)?;
            serde_json::from_str(&line).map_err(|_| Fail::Silent)
        };
        if next()?["hello"] != "deep-hub" {
            return Err(Fail::Silent);
        }
        let peer = json!({"pid": std::process::id(), "start": started()});
        writeln!(
            out,
            "{}",
            json!({"v": 1, "hello": "cli", "token": self.token, "peer": peer})
        )
        .map_err(silent)?;
        loop {
            let line = next()?;
            if line.get("role").is_some() {
                break;
            }
            if let Some(error) = line.get("error") {
                return Err(Fail::Refused(error.clone()));
            }
        }
        writeln!(
            out,
            "{}",
            json!({"v": 1, "id": 1, "method": method, "params": params})
        )
        .map_err(silent)?;
        loop {
            let reply = next()?;
            if reply["id"] == 1 {
                return reply
                    .get("result")
                    .cloned()
                    .ok_or_else(|| Fail::Refused(reply["error"].clone()));
            }
        }
    }
}

/// The dev hub `hub.use` sends the folder this process runs in to, the longest worktree winning.
fn used(uses: &Value) -> Option<PathBuf> {
    let cwd = std::env::current_dir().ok()?;
    let real = std::fs::canonicalize(&cwd).unwrap_or_else(|_| cwd.clone());
    uses.as_object()?
        .iter()
        .filter_map(|(worktree, a)| {
            Some((PathBuf::from(worktree), a.as_str()?.strip_prefix("unix:")?))
        })
        .filter(|(worktree, _)| real.starts_with(worktree) || cwd.starts_with(worktree))
        .max_by_key(|(worktree, _)| worktree.as_os_str().len())
        .map(|(_, path)| PathBuf::from(path))
}

/// This process's start as `ps -o lstart=` prints it under LC_ALL=C, which the hub compares with
/// its own reading to find the session above it; read once.
fn started() -> &'static str {
    // fixed: this process's start time, read on first use
    static STARTED: OnceLock<String> = OnceLock::new();
    STARTED.get_or_init(read_start)
}

#[cfg(target_os = "macos")]
fn read_start() -> String {
    let mut info: libc::proc_bsdinfo = unsafe { std::mem::zeroed() };
    let size = std::mem::size_of::<libc::proc_bsdinfo>() as i32;
    let pid = std::process::id() as i32;
    let read =
        unsafe { libc::proc_pidinfo(pid, libc::PROC_PIDTBSDINFO, 0, (&raw mut info).cast(), size) };
    if read != size {
        return String::new();
    }
    let at = info.pbi_start_tvsec as libc::time_t;
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    if unsafe { libc::localtime_r(&at, &mut tm) }.is_null() {
        return String::new();
    }
    // The C locale's `%c`, which this process keeps: it never sets another.
    let mut buf = [0u8; 64];
    let n = unsafe {
        libc::strftime(
            buf.as_mut_ptr().cast(),
            buf.len(),
            c"%a %b %e %H:%M:%S %Y".as_ptr(),
            &tm,
        )
    };
    String::from_utf8_lossy(&buf[..n]).into_owned()
}

#[cfg(all(unix, not(target_os = "macos")))]
fn read_start() -> String {
    std::process::Command::new("ps")
        .args(["-o", "lstart=", "-p", &std::process::id().to_string()])
        .env("LC_ALL", "C")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

#[cfg(windows)]
fn read_start() -> String {
    crate::processes::started()
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_empty_lease_file_is_held_and_never_taken() {
        let dir = std::env::temp_dir().join(format!("deep-2133-lease-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("the lease folder");
        std::fs::write(dir.join("lease"), "").expect("an empty lease");
        let waiting = {
            let dir = dir.clone();
            std::thread::spawn(move || {
                let held = file_in(&dir, Some(Instant::now() + Duration::from_secs(3)));
                GpuLease { held, asked: 0 }.reply()
            })
        };
        std::thread::sleep(Duration::from_secs(1));
        let still_there = dir.join("lease").exists();
        let returned = waiting.is_finished();
        let reply = waiting.join().expect("the waiter");
        let _ = std::fs::remove_dir_all(&dir);
        assert!(still_there, "the empty lease was removed");
        assert!(!returned, "take returned within one second: {reply}");
        assert_eq!(reply["gpu"], json!(false), "{reply}");
    }

    #[cfg(unix)]
    #[test]
    fn waiters_after_a_killed_holder_never_both_hold_the_file() {
        use std::io::{BufRead as _, Read as _};
        const NAME: &str =
            "kit::lease::tests::waiters_after_a_killed_holder_never_both_hold_the_file";
        if let (Some(dir), Some(at)) = (
            std::env::var_os("DEEP_3929_WAITER_DIR"),
            std::env::var("DEEP_3929_WAITER_AT").ok(),
        ) {
            let at = std::time::UNIX_EPOCH + Duration::from_nanos(at.parse().expect("a start"));
            while std::time::SystemTime::now() < at {}
            let held = file_in(
                Path::new(&dir),
                Some(Instant::now() + Duration::from_millis(20)),
            );
            println!("WAITER {}", matches!(held, Held::File { .. }));
            let _ = std::io::stdin().read_to_end(&mut Vec::new());
            drop(held);
            return;
        }
        let dir = std::env::temp_dir().join(format!("deep-3929-race-{}", std::process::id()));
        let mut gone = std::process::Command::new("true")
            .spawn()
            .expect("a holder");
        let dead = gone.id();
        gone.wait().expect("the holder ends");
        for round in 0..60 {
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).expect("the lease folder");
            std::fs::write(dir.join("lease"), dead.to_string()).expect("the killed holder's lease");
            let at = std::time::SystemTime::now() + Duration::from_millis(1500);
            let at = at
                .duration_since(std::time::UNIX_EPOCH)
                .expect("now")
                .as_nanos();
            let mut waiters: Vec<_> = (0..8)
                .map(|_| {
                    std::process::Command::new(std::env::current_exe().expect("this test"))
                        .args(["--exact", "--nocapture", NAME])
                        .env("DEEP_3929_WAITER_DIR", &dir)
                        .env("DEEP_3929_WAITER_AT", at.to_string())
                        .stdin(std::process::Stdio::piped())
                        .stdout(std::process::Stdio::piped())
                        .spawn()
                        .expect("a waiter")
                })
                .collect();
            let said: Vec<String> = waiters
                .iter_mut()
                .map(|w| {
                    std::io::BufReader::new(w.stdout.as_mut().expect("its output"))
                        .lines()
                        .map_while(Result::ok)
                        .find(|l| l.starts_with("WAITER "))
                        .unwrap_or_default()
                })
                .collect();
            for mut w in waiters {
                drop(w.stdin.take());
                let _ = w.wait();
            }
            let holders = said.iter().filter(|l| *l == "WAITER true").count();
            assert!(
                said.iter().all(|l| l.starts_with("WAITER ")),
                "round {round}: a waiter said nothing: {said:?}"
            );
            assert!(
                holders <= 1,
                "round {round}: {holders} waiters hold the file lease at once"
            );
            assert_eq!(
                holders, 1,
                "round {round}: no waiter took the killed holder's lease"
            );
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn a_waiter_whose_place_the_hub_lost_asks_again_and_holds_the_table_lease() {
        use std::io::{BufRead as _, Write as _};
        let socket =
            std::env::temp_dir().join(format!("deep-3929-hub-{}.sock", std::process::id()));
        let _ = std::fs::remove_file(&socket);
        let listener = std::os::unix::net::UnixListener::bind(&socket).expect("the hub's socket");
        let lease = json!({"id": "lease:01", "resource": {"kind": "gpu"}, "mode": "exclusive"});
        let replies = [
            json!({"result": {"status": "waiting", "ticket": "t1", "secret": "s1", "line": "behind A"}}),
            json!({"error": {"message": "this GPU lease lost its place in the queue; ask again"}}),
            json!({"result": {"status": "granted", "ticket": "t2", "secret": "s2", "lease": lease}}),
            json!({"result": {"released": 1}}),
        ];
        let (said, asked) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            for reply in replies {
                let (stream, _) = listener.accept().expect("a call");
                let mut out = stream.try_clone().expect("its writer");
                let mut lines = std::io::BufReader::new(stream).lines();
                writeln!(out, "{}", json!({"hello": "deep-hub"})).expect("the hello");
                lines.next();
                writeln!(out, "{}", json!({"role": "cli"})).expect("the role");
                let call: Value =
                    serde_json::from_str(&lines.next().expect("a call").expect("its line"))
                        .expect("a call's JSON");
                let _ = said.send(call["params"].clone());
                let mut reply = reply;
                reply["id"] = json!(1);
                writeln!(out, "{reply}").expect("the reply");
            }
        });
        let held = table(
            Hub {
                socket: socket.clone(),
                token: "token".to_string(),
            },
            Mode::Exclusive,
            "deep-show test",
            Some(Instant::now() + Duration::from_secs(20)),
        );
        let reply = GpuLease { held, asked: 0 }.reply();
        let _ = std::fs::remove_file(&socket);
        assert_eq!(
            reply["from"],
            json!("table"),
            "the waiter did not ask again: {reply}"
        );
        assert_eq!(reply["id"], json!("lease:01"), "{reply}");
        let asked: Vec<Value> = asked.try_iter().collect();
        assert!(
            asked[2].get("ticket").is_none(),
            "the third call was not a fresh ask: {asked:?}"
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_hub_that_refuses_the_token_answers_no_lease_at_once_and_says_why() {
        use std::io::{BufRead as _, Write as _};
        let socket =
            std::env::temp_dir().join(format!("deep-3929-token-{}.sock", std::process::id()));
        let _ = std::fs::remove_file(&socket);
        let listener = std::os::unix::net::UnixListener::bind(&socket).expect("the hub's socket");
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(stream) = stream else { return };
                let mut out = stream.try_clone().expect("its writer");
                let mut lines = std::io::BufReader::new(stream).lines();
                let _ = writeln!(out, "{}", json!({"hello": "deep-hub"}));
                lines.next();
                let _ = writeln!(
                    out,
                    "{}",
                    json!({"id": null, "error": {"code": "credential", "message": "Present the control token"}})
                );
            }
        });
        let from = Instant::now();
        let held = table(
            Hub {
                socket: socket.clone(),
                token: "an old launch's token".to_string(),
            },
            Mode::Exclusive,
            "deep-show test",
            Some(Instant::now() + Duration::from_secs(5)),
        );
        let waited = from.elapsed();
        let reply = GpuLease { held, asked: 0 }.reply();
        let _ = std::fs::remove_file(&socket);
        assert_eq!(reply["gpu"], json!(false), "{reply}");
        assert!(
            waited < Duration::from_secs(2),
            "it waited {waited:?}: {reply}"
        );
        assert!(
            reply["why"]
                .as_str()
                .unwrap_or_default()
                .contains("control token"),
            "the reason doesn't give the hub's refusal: {reply}"
        );
    }

    #[test]
    fn a_lease_lock_that_cannot_be_locked_answers_no_lease_at_once_and_says_why() {
        let dir = std::env::temp_dir().join(format!("deep-3929-lock-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("lease.lock")).expect("a folder where the lock goes");
        let from = Instant::now();
        let held = file_in(&dir, Some(Instant::now() + Duration::from_secs(5)));
        let waited = from.elapsed();
        let reply = GpuLease { held, asked: 0 }.reply();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(reply["gpu"], json!(false), "{reply}");
        assert!(
            waited < Duration::from_secs(2),
            "it waited {waited:?}: {reply}"
        );
        assert!(
            reply["why"]
                .as_str()
                .unwrap_or_default()
                .contains("lease.lock"),
            "the reason doesn't name the lock: {reply}"
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_hub_that_does_not_answer_never_leaves_the_file_as_the_lease() {
        if let Some(home) = std::env::var_os("DEEP_3929_SILENT_HUB_HOME") {
            let lease = GpuLease::take(
                Mode::Exclusive,
                "deep-show test",
                Some(Duration::from_secs(2)),
                None,
            );
            let reply = lease.reply();
            let file = PathBuf::from(home).join(".cache/deepbuild-gpu/lease");
            assert!(!file.exists(), "the file was taken beside the hub: {reply}");
            assert!(
                !lease.held(),
                "the lease was held with the hub silent: {reply}"
            );
            assert_eq!(reply["gpu"], json!(false), "{reply}");
            return;
        }
        let home = std::env::temp_dir().join(format!("deep-3929-hub-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(home.join(".deepbuild")).expect("the hub's folder");
        std::fs::write(home.join(".deepbuild/control.token"), "token").expect("the hub's token");
        let child = std::process::Command::new(std::env::current_exe().expect("this test"))
            .args(["--exact", "--nocapture"])
            .arg("kit::lease::tests::a_hub_that_does_not_answer_never_leaves_the_file_as_the_lease")
            .env("DEEP_3929_SILENT_HUB_HOME", &home)
            .env("HOME", &home)
            .output()
            .expect("the child");
        let said = String::from_utf8_lossy(&child.stdout).to_string()
            + &String::from_utf8_lossy(&child.stderr);
        let _ = std::fs::remove_dir_all(&home);
        assert!(child.status.success(), "{}: {said}", child.status);
        assert!(said.contains("1 passed"), "the take ran: {said}");
    }
}
