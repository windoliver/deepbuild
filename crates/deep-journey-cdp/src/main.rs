mod act;
mod driver;
mod seen;
mod steps;

use act::end_state;
use deep_journey_cdp::png::zip;
use deep_journey_cdp::webm::webm;
use deep_journey_cdp::{
    browser_cache, find, stop, stopped, Browser, Profile, ENCODER_SCRIPT, PAGE_SCRIPT, SYSTEM,
};
use driver::{epoch_ms, iso, Driver, ANSWER};
use seen::{Seen, Shared, FRAME_US};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::{Duration, Instant, SystemTime};

const SEEK: &str = "(() => { window.__deepAnchor = 0; const born = new WeakMap(); window.__deepSeek = () => { const now = Math.round(performance.now()) - (window.__deepSkew || 0); for (const a of document.getAnimations()) { if (!born.has(a)) { born.set(a, window.__deepAnchor); a.pause(); } a.currentTime = Math.max(0, now - born.get(a)); } return document.getAnimations().length; }; })()";

extern "C" fn on_term(_: libc::c_int) {
    stop();
}

fn blank_report() -> Value {
    json!({
        "started": null, "steps": [], "endState": [], "requests": [], "errors": [], "console": [], "video": null, "trace": null,
        "redaction": { "state": "complete", "since": null }, "secretTyped": false, "bundle": {}, "ended": null, "died": null,
        "playwright": { "started": 0, "ended": 0, "own": 0 },
    })
}

fn write_report(out: &Path, report: &Value) {
    let part = out.join("report.json.part");
    if std::fs::write(&part, report.to_string()).is_ok() {
        let _ = std::fs::rename(&part, out.join("report.json"));
    }
}

fn wait_for_job(job: &Path) -> Result<Value, i32> {
    let stop_file = PathBuf::from(format!("{}.stop", job.display()));
    loop {
        if stopped() {
            return Err(143);
        }
        if job.exists() {
            let text = std::fs::read_to_string(job).map_err(|_| 66)?;
            return serde_json::from_str(&text).map_err(|_| 65);
        }
        if stop_file.exists() {
            return Err(0);
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}

fn launch() -> Result<Browser, String> {
    let cache =
        browser_cache(|k| std::env::var(k).ok()).ok_or("no HOME to find the browser cache from")?;
    let exe = find(&cache, SYSTEM)
        .ok_or_else(|| format!("no Chromium in {} or the system's Chrome", cache.display()))?;
    let scratch = std::env::var("TMPDIR").map_or_else(|_| std::env::temp_dir(), PathBuf::from);
    Browser::launch(&exe, &scratch)
}

fn encoder(
    b: &mut Browser,
    seen: &Rc<RefCell<Seen>>,
    width: u32,
    height: u32,
) -> Result<(), String> {
    let p = &mut b.pipe;
    let target = p
        .call(
            None,
            "Target.createTarget",
            json!({ "url": "about:blank" }),
            ANSWER,
        )
        .map_err(|e| e.to_string())?["targetId"]
        .clone();
    let attached = p
        .call(
            None,
            "Target.attachToTarget",
            json!({ "targetId": target, "flatten": true }),
            ANSWER,
        )
        .map_err(|e| e.to_string())?;
    let session = attached["sessionId"]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    seen.borrow_mut().encoder = Some(session.clone());
    let s = Some(session.as_str());
    let setup = vec![
        (
            "Fetch.enable",
            json!({ "patterns": [{ "urlPattern": "https://encoder.invalid/*" }] }),
        ),
        ("Page.enable", json!({})),
        ("Runtime.enable", json!({})),
        ("Runtime.addBinding", json!({ "name": "__deepChunk" })),
    ];
    p.calls(s, setup, ANSWER).map_err(|e| e.to_string())?;
    p.call(
        s,
        "Page.navigate",
        json!({ "url": "https://encoder.invalid/" }),
        ANSWER,
    )
    .map_err(|e| e.to_string())?;
    p.wait(s, "Page.loadEventFired", ANSWER)
        .map_err(|e| e.to_string())?;
    let started = format!("{ENCODER_SCRIPT}; __deepEncoder.start({width}, {height})");
    let r = p
        .call(
            s,
            "Runtime.evaluate",
            json!({ "expression": started }),
            ANSWER,
        )
        .map_err(|e| e.to_string())?;
    match r.get("exceptionDetails") {
        Some(x) => Err(driver::thrown(x)),
        None => Ok(()),
    }
}

fn finish_video(d: &mut Driver, width: u32, height: u32, ended: u64) -> Option<&'static str> {
    if !d.virtual_time {
        let page = d.page.clone();
        let _ = d
            .browser
            .pipe
            .call(Some(&page), "Page.stopScreencast", json!({}), ANSWER);
    }
    d.idle(1);
    d.seen.borrow_mut().encoding = false;
    let session = d.seen.borrow().encoder.clone()?;
    let stills = std::mem::take(&mut d.seen.borrow_mut().stills);
    let mut next = 0;
    let mut slot = 0;
    while !stills.is_empty() && slot <= u128::from(ended) * 1000 {
        let mut picture = "null".to_owned();
        while next < stills.len() && stills[next].0 <= slot {
            picture = format!("'{}'", stills[next].1);
            next += 1;
        }
        let _ = d.browser.pipe.post(
            Some(&session),
            "Runtime.evaluate",
            json!({ "expression": format!("__deepEncoder.frame({picture}, {slot})") }),
        );
        slot += FRAME_US;
    }
    let r = d.browser.pipe.call(Some(&session), "Runtime.evaluate", json!({ "expression": "__deepEncoder.stop()", "awaitPromise": true, "returnByValue": true }), Duration::from_secs(30)).ok()?;
    let n = r["result"]["value"].as_u64().unwrap_or_default() as usize;
    let until = Instant::now() + Duration::from_secs(5);
    while d.seen.borrow().frames.len() < n && Instant::now() < until {
        d.idle(10);
    }
    let s = d.seen.borrow();
    if s.frames.is_empty() || s.encoder_error.is_some() {
        return None;
    }
    std::fs::write(
        d.out.join("video.webm"),
        webm(width, height, &s.frames, ended),
    )
    .ok()?;
    Some("video.webm")
}

fn trace(d: &Driver) -> Option<&'static str> {
    let body = d.rep(|r| json!({ "steps": d.job["steps"], "endState": d.job["endState"], "requests": r["requests"] }).to_string());
    std::fs::write(d.out.join("trace.zip"), zip("trace.json", body.as_bytes())).ok()?;
    Some("trace.zip")
}

fn held(d: &mut Driver, index: usize) {
    if d.job["hold"] != true || index == 0 {
        return;
    }
    let file = d.out.join(format!("go-{index}"));
    while !file.exists() && !stopped() {
        d.idle(50);
    }
}

fn open(d: &mut Driver, profile: &Profile) -> Result<(), String> {
    let page = d.page.clone();
    let s = Some(page.as_str());
    let mut setup = vec![
        (
            "Page.addScriptToEvaluateOnNewDocument",
            json!({ "source": PAGE_SCRIPT }),
        ),
        ("Network.enable", json!({})),
    ];
    if d.virtual_time {
        setup.push((
            "Page.addScriptToEvaluateOnNewDocument",
            json!({ "source": SEEK }),
        ));
    }
    d.browser
        .pipe
        .calls(s, setup, ANSWER)
        .map_err(|e| e.to_string())?;
    if d.job["video"] == true {
        let seen = d.seen.clone();
        encoder(&mut d.browser, &seen, profile.width, profile.height)?;
    }
    if d.virtual_time {
        let policy = json!({ "policy": "pause", "initialVirtualTime": 1_700_000_000 });
        d.browser
            .pipe
            .call(s, "Emulation.setVirtualTimePolicy", policy, ANSWER)
            .map_err(|e| e.to_string())?;
    } else if d.job["video"] == true {
        let cast = json!({ "format": "jpeg", "quality": 80, "maxWidth": profile.width, "maxHeight": profile.height, "everyNthFrame": 1 });
        d.browser
            .pipe
            .call(s, "Page.startScreencast", cast, ANSWER)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn journey(d: &mut Driver, profile: &Profile) -> Result<(), String> {
    d.own(|d| open(d, profile))?;
    let started = {
        let mut s = d.seen.borrow_mut();
        s.restart();
        s.encoding = !d.virtual_time;
        iso(epoch_ms())
    };
    d.rep(|r| r["started"] = json!(started));
    let steps = d.job["steps"].as_array().cloned().unwrap_or_default();
    let mut ok = true;
    for (i, step) in steps.iter().enumerate() {
        held(d, i);
        if stopped() {
            return Ok(());
        }
        ok = steps::run_step(d, step, i);
        if !ok {
            break;
        }
    }
    let last_failed = d.rep(|r| {
        r["steps"]
            .as_array()
            .and_then(|s| s.last())
            .is_some_and(|s| s["outcome"] == "failed")
    });
    if ok || last_failed {
        for c in d.job["endState"].as_array().cloned().unwrap_or_default() {
            end_state(d, &c);
        }
        if d.rep(|r| r["endState"].as_array().is_some_and(|e| !e.is_empty())) {
            let file = d.shot("end-state");
            d.rep(|r| {
                r["endState"]
                    .as_array_mut()
                    .into_iter()
                    .flatten()
                    .for_each(|e| e["screenshot"] = json!(file))
            });
            d.flush();
        }
    }
    let ended = d.now();
    d.rep(|r| {
        r["requests"]
            .as_array_mut()
            .into_iter()
            .flatten()
            .filter(|e| e["ended"].is_null())
            .for_each(|e| e["unfinished"] = json!(true));
        r["ended"] = json!(ended);
    });
    if d.job["trace"] == true {
        let t = trace(d);
        d.rep(|r| r["trace"] = json!(t));
    }
    if d.job["video"] == true {
        let v = d.own(|d| finish_video(d, profile.width, profile.height, ended));
        d.rep(|r| r["video"] = json!(v));
    }
    Ok(())
}

fn main() {
    unsafe {
        libc::signal(
            libc::SIGTERM,
            on_term as extern "C" fn(libc::c_int) as libc::sighandler_t,
        );
    }
    let job_file = PathBuf::from(std::env::var("DEEP_JOURNEY_JOB").unwrap_or_default());
    let launched = launch();
    let launch_ended = SystemTime::now();
    let job = match wait_for_job(&job_file) {
        Ok(job) => job,
        Err(code) => {
            drop(launched);
            std::process::exit(code);
        }
    };
    let out = PathBuf::from(job["out"].as_str().unwrap_or_default());
    let _ = std::fs::create_dir_all(&out);
    let mut report = blank_report();
    let launch_waited = std::fs::metadata(&job_file)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|written| launch_ended.duration_since(written).ok())
        .unwrap_or_default();
    report["playwright"]["started"] = json!((epoch_ms() - launch_waited.as_millis()) as u64);
    let done = |out: &Path| {
        let _ = std::fs::write(out.join("done"), "");
    };
    let profile = Profile::from_json(&job["profile"]);
    let (mut browser, profile) = match (launched, profile) {
        (Ok(b), Ok(p)) => (b, p),
        (Err(e), _) | (_, Err(e)) => {
            report["died"] = json!(e);
            write_report(&out, &report);
            done(&out);
            return;
        }
    };
    let launch_own = Instant::now();
    let page = match browser.page(&profile) {
        Ok(p) => p.session,
        Err(e) => {
            report["died"] = json!(e.to_string());
            write_report(&out, &report);
            done(&out);
            return;
        }
    };
    let seen = Rc::new(RefCell::new(Seen::new(report, page.clone(), None)));
    browser.pipe.watch(Some(Box::new(Shared(seen.clone()))));
    let mut d = Driver {
        browser,
        page,
        seen,
        virtual_time: job["virtual_time"] == true,
        job,
        out: out.clone(),
        own: driver::ms_since(launch_own) + launch_waited.as_secs_f64() * 1000.0,
        deadline: None,
        carried: None,
    };
    let ran = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| journey(&mut d, &profile)));
    if stopped() {
        d.rep(|r| r["died"] = json!("stopped"));
        d.flush();
        drop(d);
        std::process::exit(143);
    }
    let died = match ran {
        Ok(Ok(())) => None,
        Ok(Err(e)) => Some(e),
        Err(p) => {
            let why = p
                .downcast_ref::<String>()
                .cloned()
                .or_else(|| p.downcast_ref::<&str>().map(|s| (*s).to_owned()));
            d.rep(|r| r["died"] = json!(why.unwrap_or_else(|| "the driver panicked".into())));
            d.flush();
            drop(d);
            std::process::exit(70);
        }
    };
    if let Some(why) = &died {
        d.rep(|r| r["died"] = json!(why));
    }
    let closing = Instant::now();
    let Driver {
        browser, seen, own, ..
    } = d;
    browser.close();
    let mut report = Rc::try_unwrap(seen)
        .map(|s| s.into_inner().report)
        .unwrap_or_else(|s| s.borrow().report.clone());
    report["playwright"]["own"] = json!(own + driver::ms_since(closing));
    report["playwright"]["ended"] = json!(epoch_ms() as u64);
    write_report(&out, &report);
    done(&out);
}
