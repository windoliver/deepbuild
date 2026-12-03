use crate::pipe::{Error, Pipe};
use serde_json::{json, Value};
use std::fs::File;
use std::os::fd::{FromRawFd, RawFd};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

const ANSWER: Duration = Duration::from_secs(30);

pub const SYSTEM: &[&str] = &[
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
];

const CACHED: &[(&str, &[&str])] = &[
    ("chromium_headless_shell-", &["chrome-headless-shell-mac-arm64/chrome-headless-shell", "chrome-headless-shell-mac-x64/chrome-headless-shell", "chrome-headless-shell-linux64/chrome-headless-shell", "chrome-headless-shell-linux-arm64/chrome-headless-shell"]),
    ("chromium-", &["chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-linux64/chrome", "chrome-linux-arm64/chrome"]),
];

const DISABLED_FEATURES: &str = "AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,DialMediaRouteProvider,GlobalMediaControls,HttpsUpgrades,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,BlockOriginHeaderModificationOnRedirect,AvoidCorsURLLoaderRestartOnRedirect,Translate,AutoDeElevate,OptimizationHints,NetworkTimeServiceQuerying,AimEnabled";

const SWITCHES: &[&str] = &[
    "--headless",
    "--remote-debugging-pipe",
    "--no-startup-window",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--mute-audio",
    "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4",
    "--enable-features=CDPScreenshotNewSurface",
    "--enable-blink-features=ComputedAccessibilityInfo",
    "--disable-threaded-animation",
    "--disable-lcd-text",
    "--enable-unsafe-swiftshader",
    "--disable-field-trial-config",
    "--disable-background-networking",
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-back-forward-cache",
    "--disable-breakpad",
    "--disable-client-side-phishing-detection",
    "--disable-component-extensions-with-background-pages",
    "--disable-component-update",
    "--no-default-browser-check",
    "--disable-default-apps",
    "--disable-extensions",
    "--allow-pre-commit-input",
    "--disable-hang-monitor",
    "--disable-ipc-flooding-protection",
    "--disable-popup-blocking",
    "--disable-prompt-on-repost",
    "--disable-renderer-backgrounding",
    "--force-color-profile=srgb",
    "--metrics-recording-only",
    "--no-first-run",
    "--password-store=basic",
    "--use-mock-keychain",
    "--no-service-autorun",
    "--disable-search-engine-choice-screen",
    "--disable-sync",
];

const NO_SERVICE_WORKERS: &str =
    "if (self.ServiceWorkerContainer) ServiceWorkerContainer.prototype.register = async () => {};";

pub fn find(cache: &Path, system: &[&str]) -> Option<PathBuf> {
    for (prefix, layouts) in CACHED {
        let mut revisions: Vec<(u64, PathBuf)> = std::fs::read_dir(cache)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|entry| {
                let name = entry.file_name().into_string().ok()?;
                let revision = name.strip_prefix(prefix)?.parse().ok()?;
                Some((revision, entry.path()))
            })
            .collect();
        revisions.sort_by_key(|r| std::cmp::Reverse(r.0));
        for (_, dir) in revisions {
            if let Some(found) = layouts.iter().map(|l| dir.join(l)).find(|p| runnable(p)) {
                return Some(found);
            }
        }
    }
    system.iter().map(PathBuf::from).find(|p| runnable(p))
}

fn runnable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(path).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}

pub struct Profile {
    pub width: u32,
    pub height: u32,
    pub locale: String,
    pub timezone: String,
    pub color_scheme: String,
    pub reduced_motion: String,
}

impl Profile {
    pub fn from_json(v: &Value) -> Result<Profile, String> {
        let text = |key: &str| {
            v[key]
                .as_str()
                .map(str::to_owned)
                .ok_or_else(|| format!("the profile has no {key}"))
        };
        let size = |key: &str| {
            v[key]
                .as_u64()
                .and_then(|n| u32::try_from(n).ok())
                .ok_or_else(|| format!("the profile has no {key}"))
        };
        Ok(Profile {
            width: size("width")?,
            height: size("height")?,
            locale: text("locale")?,
            timezone: text("timezone")?,
            color_scheme: text("colorScheme")?,
            reduced_motion: text("reducedMotion")?,
        })
    }
}

pub struct Browser {
    child: Child,
    profile_dir: PathBuf,
    pub pipe: Pipe,
    pub version: String,
}

pub struct Page {
    pub session: String,
}

impl Browser {
    pub fn launch(executable: &Path, scratch: &Path) -> Result<Browser, String> {
        let profile_dir = scratch.join("browser-profile");
        let (to_browser, browser_reads) = cloexec_pipe()?;
        let (browser_writes, from_browser) = cloexec_pipe()?;
        let mut command = Command::new(executable);
        command
            .args(SWITCHES)
            .arg(format!("--disable-features={DISABLED_FEATURES}"))
            .arg(format!("--user-data-dir={}", profile_dir.display()))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        unsafe {
            command.pre_exec(move || {
                let reads = libc::fcntl(browser_reads, libc::F_DUPFD, 10);
                let writes = libc::fcntl(browser_writes, libc::F_DUPFD, 10);
                if reads < 0 || writes < 0 || libc::dup2(reads, 3) < 0 || libc::dup2(writes, 4) < 0
                {
                    return Err(std::io::Error::last_os_error());
                }
                Ok(())
            });
        }
        let spawned = command.spawn();
        unsafe {
            libc::close(browser_reads);
            libc::close(browser_writes);
        }
        let child = spawned.map_err(|e| format!("{} doesn't start: {e}", executable.display()))?;
        let pipe = Pipe::new(unsafe { File::from_raw_fd(to_browser) }, unsafe {
            File::from_raw_fd(from_browser)
        });
        let mut browser = Browser {
            child,
            profile_dir,
            pipe,
            version: String::new(),
        };
        let answer = browser
            .pipe
            .call(None, "Browser.getVersion", json!({}), ANSWER)
            .map_err(|e| e.to_string())?;
        browser.version = answer["product"].as_str().unwrap_or_default().to_owned();
        Ok(browser)
    }

    pub fn pid(&self) -> u32 {
        self.child.id()
    }

    pub fn page(&mut self, profile: &Profile) -> Result<Page, Error> {
        let p = &mut self.pipe;
        let context = p.call(
            None,
            "Target.createBrowserContext",
            json!({ "disposeOnDetach": true }),
            ANSWER,
        )?["browserContextId"]
            .clone();
        let target = p.call(
            None,
            "Target.createTarget",
            json!({ "url": "about:blank", "browserContextId": context }),
            ANSWER,
        )?["targetId"]
            .clone();
        let session = p.call(
            None,
            "Target.attachToTarget",
            json!({ "targetId": target, "flatten": true }),
            ANSWER,
        )?["sessionId"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        let s = Some(session.as_str());
        let fonts = if cfg!(target_os = "macos") {
            json!({ "standard": "Times", "fixed": "Courier", "serif": "Times", "sansSerif": "Helvetica", "cursive": "Apple Chancery", "fantasy": "Papyrus" })
        } else {
            json!({ "standard": "Times New Roman", "fixed": "Monospace", "serif": "Times New Roman", "sansSerif": "Arial", "cursive": "Comic Sans MS", "fantasy": "Impact" })
        };
        let calls = vec![
            ("Page.enable", json!({})),
            ("Runtime.enable", json!({})),
            ("Log.enable", json!({})),
            ("Page.setLifecycleEventsEnabled", json!({ "enabled": true })),
            (
                "Emulation.setFocusEmulationEnabled",
                json!({ "enabled": true }),
            ),
            (
                "Emulation.setDeviceMetricsOverride",
                json!({ "width": profile.width, "height": profile.height, "deviceScaleFactor": 1, "mobile": false, "screenWidth": profile.width, "screenHeight": profile.height }),
            ),
            (
                "Emulation.setUserAgentOverride",
                json!({ "userAgent": "", "acceptLanguage": profile.locale }),
            ),
            (
                "Emulation.setLocaleOverride",
                json!({ "locale": profile.locale }),
            ),
            (
                "Emulation.setTimezoneOverride",
                json!({ "timezoneId": profile.timezone }),
            ),
            (
                "Emulation.setEmulatedMedia",
                json!({ "media": "", "features": [{ "name": "prefers-color-scheme", "value": profile.color_scheme }, { "name": "prefers-reduced-motion", "value": profile.reduced_motion }] }),
            ),
            ("Page.setFontFamilies", json!({ "fontFamilies": fonts })),
            (
                "Page.addScriptToEvaluateOnNewDocument",
                json!({ "source": NO_SERVICE_WORKERS }),
            ),
        ];
        p.calls(s, calls, ANSWER)?;
        Ok(Page { session })
    }

    pub fn close(mut self) {
        let _ = self.pipe.send(None, "Browser.close", json!({}));
        let until = Instant::now() + Duration::from_secs(5);
        while Instant::now() < until {
            if let Ok(Some(_)) = self.child.try_wait() {
                return;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

impl Drop for Browser {
    fn drop(&mut self) {
        if let Ok(None) = self.child.try_wait() {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
        let _ = std::fs::remove_dir_all(&self.profile_dir);
    }
}

fn cloexec_pipe() -> Result<(RawFd, RawFd), String> {
    let mut fds = [0; 2];
    unsafe {
        if libc::pipe(fds.as_mut_ptr()) != 0 {
            return Err(format!("no pipe: {}", std::io::Error::last_os_error()));
        }
        for fd in fds {
            libc::fcntl(fd, libc::F_SETFD, libc::FD_CLOEXEC);
        }
    }
    Ok((fds[1], fds[0]))
}
