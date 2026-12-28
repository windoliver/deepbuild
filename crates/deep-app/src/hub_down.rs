use std::io::Read as _;
use std::os::unix::fs::MetadataExt as _;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use deep_shell::ui::*;

use crate::chrome;
use crate::copy;
use crate::hub::Older;
use crate::opened;
use crate::plain::planted;
use crate::views::{control, observed, Control};

const LABEL: &str = "com.deepbuild.hub";
const FLOOR: u64 = 1 << 30;
const BACK_WITHIN: Duration = Duration::from_secs(10);

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Failing {
    LoginItem,
    NotLoaded,
    Program(String),
    Disk(u64),
    Network,
}

impl Failing {
    pub fn words(&self) -> String {
        match self {
            Failing::LoginItem => copy::text("hub_down.login_item").to_owned(),
            Failing::NotLoaded => copy::text("hub_down.not_loaded").to_owned(),
            Failing::Program(path) => copy::fill("hub_down.program", &[path]),
            Failing::Disk(free) => copy::fill("hub_down.disk", &[&sized(*free)]),
            Failing::Network => copy::text("hub_down.network").to_owned(),
        }
    }
}

#[derive(Default)]
struct State {
    checked: Option<Instant>,
    running: bool,
    updating: bool,
    restarting: bool,
    first: Option<Failing>,
    note: Option<String>,
    updated: Option<String>,
}

static STATE: Mutex<State> = Mutex::new(State {
    checked: None,
    running: false,
    updating: false,
    restarting: false,
    first: None,
    note: None,
    updated: None,
});

fn sized(bytes: u64) -> String {
    if bytes >= 1_000_000_000 {
        copy::fill("hub_down.gb", &[&format!("{:.1}", bytes as f64 / 1e9)])
    } else {
        copy::fill("hub_down.mb", &[&format!("{:.1}", bytes as f64 / 1e6)])
    }
}

fn home() -> PathBuf {
    PathBuf::from(std::env::var_os("HOME").unwrap_or_default())
}

fn plist() -> PathBuf {
    home()
        .join(opened::place("launch_agents"))
        .join(format!("{LABEL}.plist"))
}

fn uid() -> u32 {
    std::fs::metadata(home()).map(|m| m.uid()).unwrap_or(0)
}

fn real(path: &Path) -> PathBuf {
    std::fs::canonicalize(path).unwrap_or_else(|_| path.to_owned())
}

fn under_temp(path: &Path) -> bool {
    let temps: Vec<PathBuf> = [std::env::temp_dir(), "/tmp".into(), "/var/folders".into()]
        .iter()
        .flat_map(|temp| [temp.clone(), real(temp)])
        .collect();
    [path.to_owned(), real(path)].iter().any(|path| {
        path.ancestors()
            .skip(1)
            .any(|above| temps.iter().any(|temp| temp == above))
    })
}

fn restart_by<'a>(
    printed: &str,
    (domain, job): (&'a str, &'a str),
    ours: &'a str,
) -> Result<[&'a str; 3], String> {
    let from = printed
        .lines()
        .find_map(|line| line.trim().strip_prefix("path = "));
    match from {
        None => Ok(["bootstrap", domain, ours]),
        Some(from) if real(Path::new(from)) == real(Path::new(ours)) => {
            Ok(["kickstart", "-k", job])
        }
        Some(from) => Err(from.to_owned()),
    }
}

fn ended(mut child: Child) -> bool {
    let by = Instant::now() + Duration::from_secs(10);
    while Instant::now() < by {
        match child.try_wait() {
            Ok(Some(status)) => return status.success(),
            Ok(None) => std::thread::sleep(Duration::from_millis(50)),
            Err(_) => return false,
        }
    }
    let _ = child.kill();
    false
}

fn ran(program: &str, args: &[&str]) -> bool {
    Command::new(program)
        .args(args)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(ended)
        .unwrap_or(false)
}

fn said(program: &str, args: &[&str]) -> String {
    let Ok(mut child) = Command::new(program)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    else {
        return String::new();
    };
    let stdout = child.stdout.take();
    let read = std::thread::spawn(move || {
        let mut out = String::new();
        let _ = stdout.map(|mut stdout| stdout.read_to_string(&mut out));
        out
    });
    ended(child);
    read.join().unwrap_or_default()
}

fn login_service() -> (bool, bool) {
    if let Some(file) = std::env::var_os("DEEP_APP_TEST_LOGIN_SERVICE") {
        let read: serde_json::Value = std::fs::read_to_string(file)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        return (
            read["loaded"].as_bool().unwrap_or(false),
            read["allowed"].as_bool().unwrap_or(false),
        );
    }
    let loaded = plist().exists()
        && ran(
            "/bin/launchctl",
            &["print", &format!("gui/{}/{LABEL}", uid())],
        );
    (loaded, true)
}

fn programs() -> Vec<String> {
    let text = std::fs::read_to_string(plist()).unwrap_or_default();
    let Some(args) = text
        .split("<key>ProgramArguments</key>")
        .nth(1)
        .and_then(|rest| rest.split("</array>").next())
    else {
        return Vec::new();
    };
    args.split("<string>")
        .skip(1)
        .filter_map(|s| s.split("</string>").next())
        .map(|s| {
            s.replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&amp;", "&")
        })
        .filter(|s| s.starts_with('/'))
        .collect()
}

fn walked(dir: &Path) -> u64 {
    let Ok(names) = std::fs::read_dir(dir) else {
        return 0;
    };
    names
        .flatten()
        .map(|entry| match entry.file_type() {
            Ok(t) if t.is_dir() => walked(&entry.path()),
            Ok(t) if t.is_file() => entry.metadata().map(|m| m.len()).unwrap_or(0),
            _ => 0,
        })
        .sum()
}

fn free() -> Option<u64> {
    if let Some(file) = std::env::var_os("DEEP_HUB_TEST_DISK") {
        let read: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(file).ok()?).ok()?;
        return Some(read["size"].as_u64()?.saturating_sub(walked(&home())));
    }
    let out = said("/bin/df", &["-k", &home().to_string_lossy()]);
    out.lines()
        .nth(1)?
        .split_whitespace()
        .nth(3)?
        .parse::<u64>()
        .ok()
        .map(|kb| kb * 1024)
}

fn network() -> bool {
    std::net::UdpSocket::bind("0.0.0.0:0")
        .and_then(|s| s.connect("192.0.2.1:9"))
        .is_ok()
}

pub fn first_failing() -> Option<Failing> {
    let (loaded, allowed) = login_service();
    if !allowed {
        return Some(Failing::LoginItem);
    }
    if !loaded {
        return Some(Failing::NotLoaded);
    }
    if let Some(gone) = programs().into_iter().find(|p| !Path::new(p).exists()) {
        return Some(Failing::Program(gone));
    }
    if let Some(free) = free().filter(|free| *free < FLOOR) {
        return Some(Failing::Disk(free));
    }
    (!network()).then_some(Failing::Network)
}

fn refresh() {
    let Ok(mut state) = STATE.lock() else { return };
    if state.running
        || state
            .checked
            .is_some_and(|at| at.elapsed() < Duration::from_secs(3))
    {
        return;
    }
    state.running = true;
    std::thread::spawn(|| {
        let first = first_failing();
        if let Ok(mut state) = STATE.lock() {
            state.first = first;
            state.checked = Some(Instant::now());
            state.running = false;
        }
    });
}

fn answers() -> bool {
    std::os::unix::net::UnixStream::connect(home().join(".deepbuild").join("hub.sock")).is_ok()
}

fn service_gone() -> bool {
    !plist().exists() || programs().iter().any(|p| !Path::new(p).exists())
}

fn sets_up_again(root: &Path, service_gone: bool) -> bool {
    let setup = |how: &str| root.join(format!("setup-{how}.json")).exists();
    setup("stopped") || (service_gone && setup("finished"))
}

fn set_up_stopped() -> Option<String> {
    let stopped = crate::setup::set_up().err()?;
    Some(
        stopped
            .line
            .or_else(crate::setup::reason)
            .unwrap_or_default(),
    )
}

fn restart() {
    let again = sets_up_again(&crate::hub::root(), service_gone());
    let stopped = again.then(set_up_stopped).flatten();
    let file = plist();
    let file = file.to_string_lossy();
    let started = match std::env::var("DEEP_HUB_LAUNCHER") {
        Ok(launcher) if !launcher.is_empty() => ran(&launcher, &[&file]),
        _ if cfg!(target_os = "macos") && under_temp(&home()) => {
            if let Ok(mut state) = STATE.lock() {
                state.note = Some(copy::fill("hub_down.temp_home", &[&home().display()]));
            }
            return;
        }
        _ => {
            let domain = format!("gui/{}", uid());
            let job = format!("{domain}/{LABEL}");
            let printed = said("/bin/launchctl", &["print", &job]);
            match restart_by(&printed, (&domain, &job), &file) {
                Ok(args) => ran("/bin/launchctl", &args),
                Err(from) => {
                    if let Ok(mut state) = STATE.lock() {
                        let words = copy::fill("hub_down.another_home", &[&LABEL, &from, &job]);
                        state.note = Some(words);
                    }
                    return;
                }
            }
        }
    };
    let by = Instant::now() + BACK_WITHIN;
    while started && Instant::now() < by && !answers() {
        std::thread::sleep(Duration::from_millis(250));
    }
    if answers() {
        return;
    }
    let why = stopped
        .filter(|why| !why.is_empty())
        .or_else(|| first_failing().map(|f| f.words()));
    if let Ok(mut state) = STATE.lock() {
        state.note = Some(match why {
            Some(why) => copy::fill("hub_down.not_back", &[&why]),
            None => copy::text("hub_down.not_back_none").to_owned(),
        });
        state.checked = None;
    }
}

fn update() {
    let stopped = set_up_stopped().map(|why| copy::fill("hub_down.update_stopped", &[&why]));
    let installed = stopped.is_none();
    if let Ok(mut state) = STATE.lock() {
        state.updated = stopped;
        state.checked = None;
    }
    if installed {
        restart();
    }
}

struct Ended(std::sync::Arc<std::sync::atomic::AtomicBool>);

impl Drop for Ended {
    fn drop(&mut self) {
        let mut state = STATE.lock().unwrap_or_else(|e| e.into_inner());
        state.updating = false;
        state.restarting = false;
        drop(state);
        self.0.store(true, std::sync::atomic::Ordering::SeqCst);
    }
}

fn drawn_again_after(work: fn(), cx: &mut App) {
    let done = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let ended = Ended(done.clone());
    std::thread::spawn(move || {
        let _ended = ended;
        work();
    });
    cx.spawn(async move |cx| {
        while !done.load(std::sync::atomic::Ordering::SeqCst) {
            cx.background_executor()
                .timer(Duration::from_millis(100))
                .await;
        }
        cx.update(|cx| cx.refresh_windows());
    })
    .detach();
    cx.refresh_windows();
}

pub fn busy() -> bool {
    STATE
        .lock()
        .is_ok_and(|state| state.updating || state.restarting)
}

fn press_update(cx: &mut App) {
    if crate::setup::busy() {
        return;
    }
    let Ok(mut state) = STATE.lock() else { return };
    state.updating = true;
    state.updated = Some(copy::text("hub_down.updating").to_owned());
    drop(state);
    drawn_again_after(update, cx);
}

pub fn press(cx: &mut App) {
    let first = STATE.lock().ok().and_then(|s| s.first.clone());
    if first == Some(Failing::LoginItem) && !planted("hub-down-restart-only") {
        opened::settings(cx, "login_items");
        return;
    }
    if crate::setup::busy() {
        return;
    }
    let Ok(mut state) = STATE.lock() else { return };
    state.restarting = true;
    state.note = None;
    drop(state);
    drawn_again_after(restart, cx);
}

pub fn place(
    drawn: &mut Vec<AnyElement>,
    at: Option<usize>,
    empty: crate::empties::Empty,
    chrome: &chrome::Chrome,
) {
    let before_setup = crate::setup::never_ran() && !planted("hub-notice-before-setup");
    if matches!(empty, crate::empties::Empty::Unreachable { .. }) && !before_setup {
        let at = at.unwrap_or(drawn.len());
        drawn.insert(at, section(chrome));
    }
}

fn section(chrome: &chrome::Chrome) -> AnyElement {
    refresh();
    let older = crate::record::older_side()
        .filter(|side| {
            !planted(match side {
                Older::Hub => "older-hub-restart-only",
                Older::App => "older-app-restart-hub",
            })
        })
        .or_else(|| planted("stopped-hub-says-update").then_some(Older::Hub));
    let busy = crate::setup::busy();
    let (first, note, updated) = STATE
        .lock()
        .map(|mut s| {
            if older != Some(Older::Hub) && !s.updating {
                s.updated = None;
            }
            (s.first.clone(), s.note.clone(), s.updated.clone())
        })
        .unwrap_or_default();
    let first = first.filter(|_| !planted("hub-down-restart-only"));
    let label = match first {
        Some(Failing::LoginItem) => copy::text("hub_down.login_items"),
        _ => copy::text("hub_down.restart"),
    };
    let line = |id: &'static str, words: String| {
        observed(id)
            .role(Role::Label)
            .aria_label(words.clone())
            .child(words)
            .into_any_element()
    };
    let s = crate::chrome::sizes();
    let edge = planted("hub-notice-at-list-edge");
    div()
        .flex()
        .flex_col()
        .flex_none()
        .when(!edge, |notice| {
            notice.gap(s.space(1)).pt(s.space(1)).px(s.space(1))
        })
        .children(first.map(|f| line("hub-down-item", f.words())))
        .children(note.map(|n| line("hub-down-note", n)))
        .children(older.map(|side| {
            let steps = match side {
                Older::Hub => "hub_down.hub_older_steps",
                Older::App => "hub_down.app_older_steps",
            };
            line("hub-down-steps", copy::text(steps).to_owned())
        }))
        .children(updated.map(|u| line("hub-down-updated", u)))
        .children((older == Some(Older::Hub) && !busy).then(|| {
            control(
                "hub-down-update",
                Control::Main,
                copy::text("hub_down.update"),
                chrome,
            )
            .on_click(|_, _, cx| press_update(cx))
        }))
        .children((older.is_none() && !busy).then(|| {
            control("hub-down-fix", Control::Main, label, chrome).on_click(|_, _, cx| press(cx))
        }))
        .into_any_element()
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    use std::sync::Arc;
    use std::time::{Duration, Instant};

    use deep_shell::ui::{div, Context, IntoElement, Render, TestAppContext, Window};

    use super::{drawn_again_after, sets_up_again, STATE};

    static LET_GO: AtomicBool = AtomicBool::new(false);
    static BREAK_NOW: AtomicBool = AtomicBool::new(false);

    struct Counted(Arc<AtomicUsize>);

    impl Render for Counted {
        fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
            self.0.fetch_add(1, Ordering::SeqCst);
            div()
        }
    }

    fn held() {
        while !LET_GO.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(5));
        }
    }

    fn breaks() {
        while !BREAK_NOW.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(5));
        }
        panic!("the restart broke");
    }

    fn counted(cx: &mut TestAppContext) -> Arc<AtomicUsize> {
        let draws = Arc::new(AtomicUsize::new(0));
        let counter = draws.clone();
        cx.add_window(move |_, _| Counted(counter));
        cx.run_until_parked();
        draws
    }

    fn draws_past(cx: &mut TestAppContext, draws: &AtomicUsize, seen: usize) -> usize {
        let by = Instant::now() + Duration::from_secs(10);
        loop {
            cx.executor().advance_clock(Duration::from_millis(200));
            cx.run_until_parked();
            let now = draws.load(Ordering::SeqCst);
            if now > seen || Instant::now() > by {
                return now;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    #[test]
    fn the_window_is_drawn_again_when_the_update_or_restart_starts_and_when_it_ends() {
        let cx = &mut TestAppContext::single();
        let draws = counted(cx);
        let shown = draws.load(Ordering::SeqCst);
        cx.update(|cx| drawn_again_after(held, cx));
        let started = draws_past(cx, &draws, shown);
        assert!(
            started > shown,
            "pressing didn't draw the window again: {shown} draws before, {started} after"
        );
        LET_GO.store(true, Ordering::SeqCst);
        let ended = draws_past(cx, &draws, started);
        assert!(
            ended > started,
            "the work ended and the window wasn't drawn again: {started} draws before, {ended} after"
        );
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_restart_is_refused_only_in_a_home_under_a_temp_folder_and_says_why() {
        const NAME: &str =
            "hub_down::tests::a_restart_is_refused_only_in_a_home_under_a_temp_folder_and_says_why";
        const HOMES: [&str; 2] = ["/private/var/folders/no-such-home", "/no-such-home"];
        if std::env::var("HOME").is_ok_and(|home| HOMES.contains(&home.as_str())) {
            super::restart();
            let note = STATE.lock().unwrap_or_else(|e| e.into_inner()).note.clone();
            println!("\nNOTE {}", note.unwrap_or_default());
            return;
        }
        let notes = HOMES.map(|home| {
            let ran = std::process::Command::new(std::env::current_exe().expect("this test"))
                .args(["--exact", "--nocapture", NAME])
                .env("HOME", home)
                .env_remove("DEEP_HUB_LAUNCHER")
                .env_remove("DEEP_APP_TEST_LOGIN_SERVICE")
                // blocking call: a test waits for itself, run again in that home
                .output()
                .expect("the test runs itself in that home");
            let said = String::from_utf8_lossy(&ran.stdout);
            let note = said.lines().find_map(|line| line.strip_prefix("NOTE "));
            note.unwrap_or(&said).to_owned()
        });
        assert_eq!(
            notes,
            [
                "The hub wasn't restarted: this home, /private/var/folders/no-such-home, is under a temp folder, and its hub would keep the one login service every home shares, even after that folder is gone.",
                "The restart didn't bring the hub back within 10 s: The hub's login service isn't loaded.",
            ],
            "what the page says after Restart the hub in {HOMES:?}"
        );
    }

    #[test]
    fn a_restart_kills_a_running_hub_only_when_launchctl_says_this_home_loaded_it() {
        const DOMAIN: &str = "gui/501";
        const JOB: &str = "gui/501/com.deepbuild.hub";
        let dir = std::env::temp_dir().join(format!("deep-2203-plists-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let [this, linked, other] =
            ["this", "linked", "other"].map(|home| dir.join(home).join("com.deepbuild.hub.plist"));
        std::fs::create_dir_all(dir.join("this")).unwrap();
        std::fs::write(&this, "").unwrap();
        std::os::unix::fs::symlink(dir.join("this"), dir.join("linked")).unwrap();
        let loaded_from = |plist: &std::path::Path| {
            format!(
                "gui/501/com.deepbuild.hub = {{\n\tactive count = 1\n\tpath = {}\n\ttype = LaunchAgent\n\tstate = running\n\n\tstdout path = /hub.log\n}}\n",
                plist.display()
            )
        };
        let ours = this.display().to_string();
        let no_word = String::new();
        let found = [
            loaded_from(&this),
            loaded_from(&linked),
            loaded_from(&other),
            no_word,
        ]
        .map(|printed| super::restart_by(&printed, (DOMAIN, JOB), &ours));
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(
            found,
            [
                Ok(["kickstart", "-k", JOB]),
                Ok(["kickstart", "-k", JOB]),
                Err(other.display().to_string()),
                Ok(["bootstrap", DOMAIN, &ours]),
            ],
            "how the hub is restarted with a job loaded from this home's plist, from this home's through a link, from another home's, and with no word of a job"
        );
    }

    #[test]
    fn a_program_that_never_ends_is_stopped_and_what_it_said_is_kept() {
        let began = Instant::now();
        let said = super::said("/bin/sh", &["-c", "echo loaded; exec sleep 60"]);
        assert_eq!(said, "loaded\n");
        assert!(began.elapsed() < Duration::from_secs(40), "{began:?}");
    }

    #[test]
    fn a_restart_that_breaks_still_ends_and_gives_the_controls_back() {
        let cx = &mut TestAppContext::single();
        let draws = counted(cx);
        STATE.lock().unwrap_or_else(|e| e.into_inner()).restarting = true;
        let shown = draws.load(Ordering::SeqCst);
        cx.update(|cx| drawn_again_after(breaks, cx));
        let started = draws_past(cx, &draws, shown);
        BREAK_NOW.store(true, Ordering::SeqCst);
        let by = Instant::now() + Duration::from_secs(10);
        let (mut ended, mut restarting) = (started, true);
        while (ended == started || restarting) && Instant::now() < by {
            cx.executor().advance_clock(Duration::from_millis(200));
            cx.run_until_parked();
            ended = draws.load(Ordering::SeqCst);
            restarting = STATE.lock().unwrap_or_else(|e| e.into_inner()).restarting;
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(
            started > shown && ended > started && !restarting,
            "after the restart broke: {shown} draws before it, {started} when it started, {ended} after it broke; still restarting: {restarting}"
        );
    }

    #[test]
    fn a_restart_sets_the_hub_up_again_only_where_setup_had_finished_or_stopped() {
        let home = std::env::temp_dir().join(format!("deep-restart-{}", std::process::id()));
        std::fs::create_dir_all(&home).unwrap();
        std::fs::write(home.join("claude-hooks.json"), "{}").unwrap();
        let taken_out = sets_up_again(&home, true);
        std::fs::write(home.join("setup-finished.json"), "{}").unwrap();
        let [service_gone, service_there] = [true, false].map(|gone| sets_up_again(&home, gone));
        let [finished, stopped] =
            ["finished", "stopped"].map(|how| home.join(format!("setup-{how}.json")));
        std::fs::rename(finished, stopped).unwrap();
        let stopped = [true, false].map(|gone| sets_up_again(&home, gone));
        let _ = std::fs::remove_dir_all(&home);
        assert_eq!(
            ([taken_out, service_gone, service_there], stopped),
            ([false, true, false], [true, true])
        );
    }
}
