use crate::seen::Seen;
use deep_journey_cdp::route::unbase64;
use deep_journey_cdp::Error;
use deep_journey_cdp::{stopped, Browser};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const ANSWER: Duration = Duration::from_secs(5);
const POLL: u64 = 20;

pub enum Fail {
    Overran,
    Unreached { line: Value, message: String },
    Failure(Value),
    Plain(String),
}

pub struct Driver {
    pub browser: Browser,
    pub page: String,
    pub seen: Rc<RefCell<Seen>>,
    pub job: Value,
    pub out: PathBuf,
    pub virtual_time: bool,
    pub own: f64,
    pub deadline: Option<Instant>,
    pub carried: Option<(Value, f64)>,
}

pub fn ms_since(t: Instant) -> f64 {
    t.elapsed().as_secs_f64() * 1000.0
}

pub fn epoch_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis())
}

pub fn iso(ms: u128) -> String {
    let secs = (ms / 1000) as i64;
    let milli = ms % 1000;
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mo = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(mo <= 2);
    format!(
        "{y:04}-{mo:02}-{d:02}T{:02}:{:02}:{:02}.{milli:03}Z",
        rem / 3600,
        rem % 3600 / 60,
        rem % 60
    )
}

pub fn thrown(details: &Value) -> String {
    details["exception"]["description"]
        .as_str()
        .or(details["text"].as_str())
        .unwrap_or("the page threw")
        .to_owned()
}

pub fn write_report(out: &Path, report: &Value) {
    let part = out.join("report.json.part");
    if std::fs::write(&part, report.to_string()).is_ok() {
        let _ = std::fs::rename(&part, out.join("report.json"));
    }
}

impl Driver {
    pub fn rep<R>(&self, f: impl FnOnce(&mut Value) -> R) -> R {
        f(&mut self.seen.borrow_mut().report)
    }

    pub fn now(&self) -> u64 {
        self.seen.borrow().now()
    }

    pub fn flush(&self) {
        self.rep(|r| {
            r["playwright"]["own"] = json!(self.own);
            write_report(&self.out, r);
        });
    }

    pub fn own<R>(&mut self, f: impl FnOnce(&mut Driver) -> R) -> R {
        let t = Instant::now();
        let r = f(self);
        self.own += ms_since(t);
        r
    }

    pub fn aside<R>(&mut self, f: impl FnOnce(&mut Driver) -> R) -> R {
        let t = Instant::now();
        let r = f(self);
        self.own -= ms_since(t);
        r
    }

    pub fn overran(&self) -> bool {
        self.deadline.is_some_and(|at| Instant::now() >= at)
    }

    fn bound(&self, d: Duration) -> Duration {
        match self.deadline {
            Some(at) => d.min(at.saturating_duration_since(Instant::now())),
            None => d,
        }
    }

    fn failed(&self, e: Error) -> Fail {
        if self.overran() || stopped() {
            Fail::Overran
        } else {
            Fail::Plain(e.to_string())
        }
    }

    pub fn call(&mut self, method: &str, params: Value, d: Duration) -> Result<Value, Fail> {
        let within = self.bound(d);
        let page = self.page.clone();
        let answer = self.browser.pipe.call(Some(&page), method, params, within);
        answer.map_err(|e| self.failed(e))
    }

    pub fn js(&mut self, expression: &str, d: Duration) -> Result<Value, Fail> {
        let r = self.call(
            "Runtime.evaluate",
            json!({ "expression": expression, "returnByValue": true, "awaitPromise": true }),
            d,
        )?;
        match r.get("exceptionDetails") {
            Some(x) => Err(Fail::Plain(thrown(x))),
            None => Ok(r["result"]["value"].clone()),
        }
    }

    pub fn js_or(&mut self, expression: &str, fallback: Value) -> Value {
        self.js(expression, ANSWER).unwrap_or(fallback)
    }

    pub fn dj(&mut self, f: &str, l: &Value) -> Result<Option<Value>, Fail> {
        match self.js(&format!("__deepJourney.{f}({l})"), ANSWER) {
            Ok(v) => Ok(Some(v)),
            Err(Fail::Plain(_)) if !self.overran() => Ok(None),
            Err(Fail::Plain(_)) => Err(Fail::Overran),
            Err(e) => Err(e),
        }
    }

    pub fn sleep(&mut self, ms: u64) {
        if self.virtual_time {
            self.advance(ms);
            let _ = self.js("__deepSeek()", ANSWER);
            return;
        }
        self.idle(ms);
    }

    pub fn idle(&mut self, ms: u64) {
        let d = self.bound(Duration::from_millis(ms));
        let _ = self.browser.pipe.wait_for(|_| false, "a pause", d);
    }

    pub fn advance(&mut self, ms: u64) {
        let page = self.page.clone();
        let p = &mut self.browser.pipe;
        let policy = json!({ "policy": "pauseIfNetworkFetchesPending", "budget": ms });
        p.forget(Some(&page), "Emulation.virtualTimeBudgetExpired");
        if p.call(
            Some(&page),
            "Emulation.setVirtualTimePolicy",
            policy,
            ANSWER,
        )
        .is_ok()
        {
            let _ = p.wait(
                Some(&page),
                "Emulation.virtualTimeBudgetExpired",
                ANSWER + Duration::from_millis(ms),
            );
        }
    }

    pub fn wait_event(&mut self, method: &str, within: Duration) -> Result<Value, Fail> {
        let page = self.page.clone();
        let within = self.bound(within);
        let got = self.browser.pipe.wait(Some(&page), method, within);
        got.map_err(|e| self.failed(e))
    }

    pub fn spent(&self, started: Instant, waited: u64) -> u64 {
        if self.virtual_time {
            waited
        } else {
            started.elapsed().as_millis() as u64
        }
    }

    pub fn poll<T>(
        &mut self,
        timeout: u64,
        mut f: impl FnMut(&mut Driver) -> Result<Option<T>, Fail>,
    ) -> Result<Option<T>, Fail> {
        let started = Instant::now();
        let mut waited = 0;
        loop {
            if let Some(v) = f(self)? {
                return Ok(Some(v));
            }
            if self.overran() {
                return Err(Fail::Overran);
            }
            let spent = self.spent(started, waited);
            if spent >= timeout {
                return Ok(None);
            }
            let step = POLL.min(timeout - spent);
            self.sleep(step);
            waited += step;
        }
    }

    pub fn capture(&mut self) -> Option<String> {
        let page = self.page.clone();
        if self.virtual_time {
            let id = self
                .browser
                .pipe
                .send(
                    Some(&page),
                    "Page.captureScreenshot",
                    json!({ "format": "png" }),
                )
                .ok()?;
            let until = Instant::now() + ANSWER;
            let mut skew = 0;
            let mut step = 16;
            let mut got = None;
            while got.is_none() && Instant::now() < until {
                match self.browser.pipe.reply(
                    id,
                    "Page.captureScreenshot",
                    Duration::from_millis(100),
                ) {
                    Ok(r) => got = r["data"].as_str().map(str::to_owned),
                    Err(_) => {
                        self.advance(step);
                        skew += step;
                        step *= 2;
                    }
                }
            }
            if skew > 0 {
                let _ = self.js(
                    &format!("window.__deepSkew = (window.__deepSkew || 0) + {skew}"),
                    ANSWER,
                );
            }
            return got;
        }
        for params in [
            json!({ "format": "png", "optimizeForSpeed": true }),
            json!({ "format": "png" }),
        ] {
            if let Ok(r) =
                self.browser
                    .pipe
                    .call(Some(&page), "Page.captureScreenshot", params, ANSWER)
            {
                if let Some(data) = r["data"].as_str() {
                    return Some(data.to_owned());
                }
            }
        }
        None
    }

    pub fn keep(&mut self, name: &str, data: &str) -> Option<String> {
        let file = format!("{name}.png");
        std::fs::write(self.out.join(&file), unbase64(data)).ok()?;
        if self.virtual_time {
            let mut s = self.seen.borrow_mut();
            let at = s.t0.elapsed().as_micros();
            s.stills.push((at, data.to_owned()));
        }
        Some(file)
    }

    pub fn shot(&mut self, name: &str) -> Option<String> {
        let data = self.capture()?;
        self.keep(name, &data)
    }
}
