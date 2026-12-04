use deep_journey_cdp::route::{first, unbase64};
use deep_journey_cdp::webm::Frame;
use deep_journey_cdp::{Outbox, Watcher};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use std::time::Instant;

const ASSETS: &[&str] = &["script", "stylesheet", "image", "font", "media"];
pub const FRAME_US: u128 = 1_000_000 / 15;

pub struct Seen {
    pub report: Value,
    pub t0: Instant,
    pub current: Value,
    pub url: String,
    pub page: String,
    pub encoder: Option<String>,
    pub encoding: bool,
    pub frames: Vec<Frame>,
    pub encoder_error: Option<String>,
    pub latest: Option<String>,
    pub stills: Vec<(u128, String)>,
    main_frame: Option<String>,
    requests: HashMap<String, usize>,
    next_slot: u128,
    pub slots: u64,
}

impl Seen {
    pub fn new(report: Value, page: String, encoder: Option<String>) -> Seen {
        Seen {
            report,
            t0: Instant::now(),
            current: Value::Null,
            url: "about:blank".into(),
            page,
            encoder,
            encoding: false,
            frames: Vec::new(),
            encoder_error: None,
            latest: None,
            stills: Vec::new(),
            main_frame: None,
            requests: HashMap::new(),
            next_slot: 0,
            slots: 0,
        }
    }

    pub fn now(&self) -> u64 {
        self.t0.elapsed().as_millis() as u64
    }

    pub fn restart(&mut self) {
        self.t0 = Instant::now();
        self.next_slot = 0;
    }

    pub fn encode_due(&mut self, out: &mut Outbox) {
        let Some(encoder) = self.encoder.clone().filter(|_| self.encoding) else {
            return;
        };
        let now = self.t0.elapsed().as_micros();
        while self.next_slot <= now {
            let jpeg = self
                .latest
                .take()
                .map_or("null".into(), |j| format!("'{j}'"));
            out.push((
                Some(encoder.clone()),
                "Runtime.evaluate",
                json!({ "expression": format!("__deepEncoder.frame({jpeg}, {})", self.next_slot) }),
            ));
            self.next_slot += FRAME_US;
            self.slots += 1;
        }
    }

    fn request(&mut self, p: &Value) {
        let id = p["requestId"].as_str().unwrap_or_default().to_owned();
        let now = self.now();
        if let (Some(r), Some(&i)) = (
            p.get("redirectResponse").filter(|r| r.is_object()),
            self.requests.get(&id),
        ) {
            let e = &mut self.report["requests"][i];
            e["status"] = r["status"].clone();
            e["ended"] = json!(now);
        }
        let url = p["request"]["url"].as_str().unwrap_or_default();
        if url.starts_with("data:") {
            return;
        }
        let kind = p["type"].as_str().unwrap_or("Other").to_lowercase();
        let entry = json!({ "url": url, "method": p["request"]["method"], "type": kind, "started": now, "ended": null, "status": null, "size": null, "step": self.current, "failed": null, "unfinished": false });
        let list = self.report["requests"].as_array_mut().expect("requests");
        self.requests.insert(id, list.len());
        list.push(entry);
    }

    fn entry(&mut self, p: &Value) -> Option<&mut Value> {
        let i = *self.requests.get(p["requestId"].as_str()?)?;
        Some(&mut self.report["requests"][i])
    }

    fn error(&mut self, e: Value) {
        if let Some(list) = self.report["errors"].as_array_mut() {
            list.push(e);
        }
    }

    fn network(&mut self, method: &str, p: &Value) {
        let now = self.now();
        match method {
            "Network.requestWillBeSent" => self.request(p),
            "Network.responseReceived" => {
                let Some(e) = self.entry(p) else { return };
                e["status"] = p["response"]["status"].clone();
                e["size"] = json!(0);
                let (url, kind, step) = (
                    e["url"].clone(),
                    e["type"].as_str().unwrap_or_default().to_owned(),
                    e["step"].clone(),
                );
                let status = p["response"]["status"].as_u64().unwrap_or_default();
                if status >= 400 && ASSETS.contains(&kind.as_str()) {
                    self.error(json!({ "kind": "request", "url": url, "status": status, "unfinished": false, "at": now, "step": step }));
                }
            }
            "Network.dataReceived" => {
                if let Some(e) = self.entry(p) {
                    let had = e["size"].as_u64().unwrap_or_default();
                    e["size"] = json!(had + p["dataLength"].as_u64().unwrap_or_default());
                }
            }
            "Network.loadingFinished" => {
                let Some(e) = self.entry(p) else { return };
                e["ended"] = json!(now);
                let (url, kind, size) = (
                    e["url"].as_str().unwrap_or_default().to_owned(),
                    e["type"].clone(),
                    e["size"].clone(),
                );
                if (kind == "script" || kind == "stylesheet") && size.is_u64() {
                    self.report["bundle"][pathname(&url)] = size;
                }
            }
            "Network.loadingFailed" => {
                let Some(e) = self.entry(p) else { return };
                let failed = p["errorText"].as_str().unwrap_or("failed").to_owned();
                e["ended"] = json!(now);
                e["failed"] = json!(failed);
                let (url, kind, step) = (
                    e["url"].clone(),
                    e["type"].as_str().unwrap_or_default().to_owned(),
                    e["step"].clone(),
                );
                if ASSETS.contains(&kind.as_str()) && !failed.contains("ERR_ABORTED") {
                    self.error(json!({ "kind": "request", "url": url, "status": null, "unfinished": true, "at": now, "step": step }));
                }
            }
            _ => {}
        }
    }

    fn page_event(&mut self, method: &str, p: &Value, out: &mut Outbox) {
        let now = self.now();
        match method {
            "Page.screencastFrame" => {
                out.push((
                    Some(self.page.clone()),
                    "Page.screencastFrameAck",
                    json!({ "sessionId": p["sessionId"] }),
                ));
                self.latest = p["data"].as_str().map(str::to_owned);
            }
            "Page.frameNavigated" if p["frame"]["parentId"].is_null() => {
                self.main_frame = p["frame"]["id"].as_str().map(str::to_owned);
                self.url = p["frame"]["url"].as_str().unwrap_or_default().to_owned()
                    + p["frame"]["urlFragment"].as_str().unwrap_or_default();
            }
            "Page.navigatedWithinDocument"
                if p["frameId"].as_str() == self.main_frame.as_deref() =>
            {
                self.url = p["url"].as_str().unwrap_or_default().to_owned();
            }
            "Runtime.exceptionThrown" => {
                let message = first(&exception_message(&p["exceptionDetails"]));
                let step = self.current.clone();
                self.error(
                    json!({ "kind": "uncaught", "message": message, "at": now, "step": step }),
                );
            }
            "Runtime.consoleAPICalled" if p["type"] == "error" && p["executionContextId"] != 0 => {
                let text = p["args"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(preview)
                    .collect::<Vec<_>>()
                    .join(" ");
                self.console(first(&text), now);
            }
            "Log.entryAdded"
                if p["entry"]["level"] == "error" && p["entry"]["source"] != "worker" =>
            {
                let text = first(p["entry"]["text"].as_str().unwrap_or_default());
                self.console(text, now);
            }
            m if m.starts_with("Network.") => self.network(m, p),
            _ => {}
        }
    }

    fn console(&mut self, text: String, at: u64) {
        let step = self.current.clone();
        if let Some(list) = self.report["console"].as_array_mut() {
            list.push(json!({ "text": text, "at": at, "step": step }));
        }
    }

    fn chunk(&mut self, payload: &str) {
        let Ok(v) = serde_json::from_str::<Value>(payload) else {
            return;
        };
        if let Some(e) = v["error"].as_str() {
            self.encoder_error.get_or_insert_with(|| e.to_owned());
            return;
        }
        self.frames.push(Frame {
            at_ms: v["at"].as_u64().unwrap_or_default() / 1000,
            key: v["key"].as_bool().unwrap_or_default(),
            data: unbase64(v["data"].as_str().unwrap_or_default()),
        });
    }
}

fn pathname(url: &str) -> String {
    let rest = url.split_once("://").map_or(url, |r| r.1);
    let rest = rest.split(['?', '#']).next().unwrap_or_default();
    rest.find('/').map_or("/".into(), |i| rest[i..].to_owned())
}

fn preview(arg: &Value) -> String {
    match &arg["value"] {
        Value::String(s) => s.clone(),
        Value::Null if arg.get("value").is_none() => arg["description"]
            .as_str()
            .unwrap_or(arg["type"].as_str().unwrap_or_default())
            .to_owned(),
        v => v.to_string(),
    }
}

pub fn exception_message(d: &Value) -> String {
    let with_stack = match d.get("exception").filter(|e| e.is_object()) {
        Some(e) => e["description"]
            .as_str()
            .map(str::to_owned)
            .unwrap_or_else(|| match &e["value"] {
                Value::String(s) => s.clone(),
                v => v.to_string(),
            }),
        None => {
            let mut m = d["text"].as_str().unwrap_or_default().to_owned();
            for f in d["stackTrace"]["callFrames"]
                .as_array()
                .into_iter()
                .flatten()
            {
                let name = f["functionName"]
                    .as_str()
                    .filter(|n| !n.is_empty())
                    .unwrap_or("<anonymous>");
                m += &format!(
                    "\n    at {name} ({}:{}:{})",
                    f["url"].as_str().unwrap_or_default(),
                    f["lineNumber"],
                    f["columnNumber"]
                );
            }
            m
        }
    };
    let lines: Vec<&str> = with_stack.split('\n').collect();
    let named = match lines.iter().position(|l| l.starts_with("    at")) {
        Some(i) => lines[..i].join("\n"),
        None => with_stack.clone(),
    };
    match named.find(':') {
        Some(i) if i + 2 <= named.len() => named[i + 2..].to_owned(),
        _ => named,
    }
}

#[derive(Clone)]
pub struct Shared(pub Rc<RefCell<Seen>>);

impl Watcher for Shared {
    fn event(&mut self, e: &Value, out: &mut Outbox) -> bool {
        let mut s = self.0.borrow_mut();
        let method = e["method"].as_str().unwrap_or_default();
        let session = e["sessionId"].as_str();
        if session.is_some() && session == s.encoder.as_deref() {
            if method == "Runtime.bindingCalled" && e["params"]["name"] == "__deepChunk" {
                s.chunk(e["params"]["payload"].as_str().unwrap_or_default());
            }
            if method == "Fetch.requestPaused" {
                let body = "PCFkb2N0eXBlIGh0bWw+PHRpdGxlPmVuY29kZXI8L3RpdGxlPg==";
                let headers = json!([{ "name": "content-type", "value": "text/html" }]);
                out.push((s.encoder.clone(), "Fetch.fulfillRequest", json!({ "requestId": e["params"]["requestId"], "responseCode": 200, "responseHeaders": headers, "body": body })));
            }
            return !matches!(method, "Page.loadEventFired");
        }
        if session != Some(s.page.as_str()) {
            return true;
        }
        if matches!(
            method,
            "Page.loadEventFired" | "Emulation.virtualTimeBudgetExpired"
        ) {
            return false;
        }
        s.page_event(method, &e["params"], out);
        true
    }

    fn tick(&mut self, out: &mut Outbox) {
        self.0.borrow_mut().encode_due(out);
    }
}
