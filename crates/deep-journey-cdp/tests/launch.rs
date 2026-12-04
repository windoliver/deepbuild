use deep_journey_cdp::{browser_cache, find, Browser, Profile, SYSTEM};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::time::Duration;

fn scratch(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-journey-cdp-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn executable(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, "").unwrap();
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
}

fn installed_browser() -> PathBuf {
    let cache = browser_cache(|k| std::env::var(k).ok())
        .unwrap_or_else(|| panic!("BLOCKED: no HOME to find the browser cache from"));
    find(&cache, SYSTEM).unwrap_or_else(|| {
        panic!(
            "BLOCKED: no Chromium in {} or the system's Chrome",
            cache.display()
        )
    })
}

fn serve_one_page() -> String {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/", listener.local_addr().unwrap());
    std::thread::spawn(move || {
        for mut stream in listener.incoming().flatten() {
            let mut request = [0u8; 4096];
            let _ = stream.read(&mut request);
            let body = "<!doctype html><title>t</title>";
            let _ = write!(stream, "HTTP/1.1 200 OK\r\ncontent-type: text/html\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len());
        }
    });
    url
}

fn tcp_listeners(pid: u32) -> usize {
    let out = std::process::Command::new("lsof")
        .args(["-nP", "-a", "-iTCP", "-sTCP:LISTEN", "-p", &pid.to_string()])
        .output()
        .unwrap_or_else(|e| panic!("BLOCKED: lsof doesn't run: {e}"));
    String::from_utf8_lossy(&out.stdout).lines().skip(1).count()
}

#[test]
fn the_newest_cached_headless_shell_wins_over_older_revisions_and_the_system_browser() {
    let cache = scratch("find");
    let shell = |rev: &str| {
        cache.join(format!(
            "chromium_headless_shell-{rev}/chrome-headless-shell-mac-arm64/chrome-headless-shell"
        ))
    };
    let system = cache.join("system/chrome");
    executable(&system);
    let system_list = [system.to_str().unwrap()];
    assert_eq!(
        find(&cache, &system_list),
        Some(system.clone()),
        "with nothing cached, the system browser"
    );
    executable(&shell("999"));
    executable(&shell("1248"));
    std::fs::create_dir_all(cache.join("chromium_headless_shell-2000")).unwrap();
    assert_eq!(
        find(&cache, &system_list),
        Some(shell("1248")),
        "the newest revision that holds a runnable shell"
    );
    let _ = std::fs::remove_dir_all(&cache);
}

#[test]
fn the_browser_cache_is_the_named_path_else_the_platforms_cache_under_home() {
    let named =
        browser_cache(|k| (k == "PLAYWRIGHT_BROWSERS_PATH").then(|| "/somewhere/browsers".into()));
    assert_eq!(named, Some(PathBuf::from("/somewhere/browsers")));
    let homed = browser_cache(|k| (k == "HOME").then(|| "/h".into())).unwrap();
    assert!(
        homed.starts_with("/h") && homed.ends_with("ms-playwright"),
        "{}",
        homed.display()
    );
    assert_eq!(browser_cache(|_| None), None);
}

#[test]
fn a_page_runs_under_the_journey_profile_and_the_browser_listens_on_no_tcp_port() {
    let dir = scratch("launch");
    let mut browser = Browser::launch(&installed_browser(), &dir).unwrap();
    let profile = Profile::from_json(&json!({ "width": 1280, "height": 720, "locale": "de-DE", "timezone": "Asia/Tokyo", "colorScheme": "dark", "reducedMotion": "reduce" })).unwrap();
    let page = browser.page(&profile).unwrap();
    let s = Some(page.session.as_str());
    let url = serve_one_page();
    browser
        .pipe
        .call(
            s,
            "Page.navigate",
            json!({ "url": url }),
            Duration::from_secs(30),
        )
        .unwrap();
    browser
        .pipe
        .wait(s, "Page.loadEventFired", Duration::from_secs(30))
        .unwrap();
    let seen = browser.pipe.call(s, "Runtime.evaluate", json!({ "awaitPromise": true, "returnByValue": true, "expression": "(async () => ({ width: innerWidth, height: innerHeight, screen: [screen.width, screen.height], scale: devicePixelRatio, language: navigator.language, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, dark: matchMedia('(prefers-color-scheme: dark)').matches, reduce: matchMedia('(prefers-reduced-motion: reduce)').matches, worker: String(await navigator.serviceWorker.register('/sw.js').catch((e) => 'threw ' + e.name)), focused: document.hasFocus() }))()" }), Duration::from_secs(30)).unwrap();
    let listening = tcp_listeners(browser.pid());
    browser.close();
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(
        seen["result"]["value"],
        json!({ "width": 1280, "height": 720, "screen": [1280, 720], "scale": 1, "language": "de-DE", "zone": "Asia/Tokyo", "dark": true, "reduce": true, "worker": "undefined", "focused": true }),
        "{seen}"
    );
    assert_eq!(listening, 0, "the browser's TCP listeners");
}

#[test]
fn a_refused_call_names_its_method_and_the_browsers_message() {
    let dir = scratch("refused");
    let mut browser = Browser::launch(&installed_browser(), &dir).unwrap();
    let refused = browser.pipe.call(
        None,
        "Target.attachToTarget",
        json!({ "targetId": "none", "flatten": true }),
        Duration::from_secs(30),
    );
    browser.close();
    let _ = std::fs::remove_dir_all(&dir);
    let message = refused
        .map(|v: Value| v.to_string())
        .unwrap_err()
        .to_string();
    assert!(
        message.starts_with("Target.attachToTarget: ")
            && message.len() > "Target.attachToTarget: ".len(),
        "{message}"
    );
}
