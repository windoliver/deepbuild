use crate::driver::{Driver, Fail, ANSWER};
use deep_journey_cdp::route::{describe, first, q, refusal, resolve_url};
use serde_json::{json, Map, Value};
use std::time::{Duration, Instant};

pub fn failure(step: &Value, line: &Value, assertion: bool, message: &str, extra: Value) -> Value {
    let mut f = Map::new();
    f.insert("step".into(), step["id"].clone());
    let line = if line.is_null() {
        step["line"].clone()
    } else {
        line.clone()
    };
    f.insert("line".into(), line);
    f.insert("assertion".into(), json!(assertion));
    f.insert("message".into(), json!(first(message)));
    if let Value::Object(extra) = extra {
        f.extend(extra);
    }
    Value::Object(f)
}

fn probe(d: &mut Driver, l: &Value) -> Result<Value, Fail> {
    Ok(d.dj("probe", l)?.unwrap_or_else(|| json!({ "count": 0 })))
}

fn count(p: &Value) -> u64 {
    p["count"].as_u64().unwrap_or_default()
}

fn ready(
    d: &mut Driver,
    l: &Value,
    timeout: u64,
    want: &str,
) -> Result<Result<Value, String>, Fail> {
    let got = d.poll(timeout, |d| {
        let p = probe(d, l)?;
        if let Some(why) = refusal(l, count(&p)).filter(|_| count(&p) > 1) {
            return Ok(Some(Err(why)));
        }
        Ok((count(&p) == 1 && p["visible"] == true && p[want] == true).then_some(Ok(p)))
    })?;
    Ok(got.unwrap_or_else(|| Err(format!("Timeout {timeout}ms exceeded."))))
}

fn mouse(d: &mut Driver, kind: &str, x: f64, y: f64, click: bool) -> Result<(), Fail> {
    let mut p = json!({ "type": kind, "x": x, "y": y, "button": if click { "left" } else { "none" }, "buttons": 0, "modifiers": 0 });
    if click {
        p["clickCount"] = json!(1);
        p["buttons"] = json!(i32::from(kind == "mousePressed"));
    }
    d.call("Input.dispatchMouseEvent", p, ANSWER).map(|_| ())
}

fn pointed(d: &mut Driver, l: &Value, timeout: u64) -> Result<Result<(f64, f64), String>, Fail> {
    if let Err(why) = ready(d, l, timeout, "enabled")? {
        return Ok(Err(why));
    }
    let got = d.poll(timeout, |d| {
        let p = d.dj("point", l)?.unwrap_or_default();
        Ok((p["hit"] == true).then(|| {
            (
                p["x"].as_f64().unwrap_or_default(),
                p["y"].as_f64().unwrap_or_default(),
            )
        }))
    })?;
    Ok(got.ok_or_else(|| format!("Timeout {timeout}ms exceeded.")))
}

fn key(name: &str) -> (String, String, u32, Option<String>) {
    let named: &[(&str, u32, Option<&str>)] = &[
        ("Enter", 13, Some("\r")),
        ("Tab", 9, None),
        ("Escape", 27, None),
        ("Backspace", 8, None),
        ("Delete", 46, None),
        ("ArrowUp", 38, None),
        ("ArrowDown", 40, None),
        ("ArrowLeft", 37, None),
        ("ArrowRight", 39, None),
        ("Home", 36, None),
        ("End", 35, None),
        ("PageUp", 33, None),
        ("PageDown", 34, None),
        ("Space", 32, Some(" ")),
    ];
    if let Some((k, code, text)) = named.iter().find(|n| n.0 == name) {
        let k = if *k == "Space" { " " } else { k };
        return (k.into(), (*name).into(), *code, text.map(str::to_owned));
    }
    let c = name.chars().next().unwrap_or(' ');
    let code = if c.is_ascii_alphabetic() {
        format!("Key{}", c.to_ascii_uppercase())
    } else if c.is_ascii_digit() {
        format!("Digit{c}")
    } else {
        String::new()
    };
    (
        name.into(),
        code,
        c.to_ascii_uppercase() as u32,
        Some(name.into()),
    )
}

fn press(d: &mut Driver, name: &str) -> Result<(), Fail> {
    let (k, code, vk, text) = key(name);
    let mut down = json!({ "type": if text.is_some() { "keyDown" } else { "rawKeyDown" }, "key": k, "code": code, "windowsVirtualKeyCode": vk });
    if let Some(t) = &text {
        down["text"] = json!(t);
        down["unmodifiedText"] = json!(t);
    }
    d.call("Input.dispatchKeyEvent", down, ANSWER)?;
    d.call(
        "Input.dispatchKeyEvent",
        json!({ "type": "keyUp", "key": k, "code": code, "windowsVirtualKeyCode": vk }),
        ANSWER,
    )?;
    Ok(())
}

pub fn goto(d: &mut Driver, to: &str, deadline: u64) -> Result<(), Fail> {
    let url = resolve_url(d.job["url"].as_str().unwrap_or_default(), to);
    let _ = d.browser.pipe.events();
    let nav = d.call(
        "Page.navigate",
        json!({ "url": url }),
        Duration::from_millis(deadline),
    )?;
    if let Some(e) = nav["errorText"].as_str() {
        return Err(Fail::Plain(format!("{e} at {url}")));
    }
    if d.virtual_time {
        let page = d.page.clone();
        for _ in 0..(deadline / 100).max(1) {
            d.advance(100);
            if d.js("document.readyState", ANSWER)? == "complete" {
                let _ = d
                    .browser
                    .pipe
                    .wait(Some(&page), "Page.loadEventFired", ANSWER);
                let _ = d.js("__deepSeek()", ANSWER);
                return Ok(());
            }
        }
        return Err(Fail::Overran);
    }
    d.wait_event("Page.loadEventFired", Duration::from_millis(deadline))
        .map(|_| ())
}

fn first_frame(d: &mut Driver, l: &Value, timeout: u64) -> Value {
    let page = d.page.clone();
    let expression = format!("__deepJourney.firstFrame({l})");
    let params = json!({ "expression": expression, "returnByValue": true, "awaitPromise": true });
    let Ok(id) = d.browser.pipe.send(Some(&page), "Runtime.evaluate", params) else {
        return Value::Null;
    };
    let _ = d.js(
        &format!(
            "window.__deepAnchor = Math.round(performance.now()) - (window.__deepSkew || 0); __deepJourney.scrollTo({l})"
        ),
        ANSWER,
    );
    let until = Instant::now() + Duration::from_millis(timeout.min(8000));
    let mut advanced = 0;
    while Instant::now() < until {
        let wait = if d.virtual_time && advanced < timeout {
            d.advance(16);
            advanced += 16;
            ANSWER.min(Duration::from_millis(250))
        } else {
            Duration::from_millis(50)
        };
        if let Ok(r) = d.browser.pipe.reply(id, "Runtime.evaluate", wait) {
            if d.virtual_time {
                let skew = format!(
                    "window.__deepSkew = (window.__deepSkew || 0) + {advanced}; __deepSeek()"
                );
                let _ = d.js(&skew, ANSWER);
            }
            return r["result"]["value"].clone();
        }
    }
    Value::Null
}

pub fn act(
    d: &mut Driver,
    step: &Value,
    a: &Value,
    timeout: u64,
    index: usize,
) -> Result<(), Fail> {
    act_inner(d, step, a, timeout, index).map_err(|e| match e {
        Fail::Plain(m) => refused(step, a, timeout, m),
        e => e,
    })
}

fn target_of(a: &Value) -> Option<Value> {
    ["click", "fill", "hover", "scrollIntoView"]
        .iter()
        .map(|k| &a[*k])
        .find(|t| t.is_object())
        .cloned()
}

fn refused(step: &Value, a: &Value, timeout: u64, message: String) -> Fail {
    let action = a
        .as_object()
        .and_then(|o| {
            o.keys()
                .find(|k| !["line", "secret", "text"].contains(&k.as_str()))
                .cloned()
        })
        .unwrap_or_default();
    let selector = target_of(a).as_ref().map(describe);
    let what = selector
        .clone()
        .unwrap_or_else(|| a["goto"].as_str().unwrap_or_default().to_owned());
    let timed = message.to_lowercase().contains("timeout");
    let message = if timed {
        format!(
            "{action}() on {what} timed out after {timeout} ms: {}",
            first(&message)
        )
    } else {
        message
    };
    let extra = match &selector {
        Some(s) => json!({ "action": action, "selector": s }),
        None => json!({ "action": action }),
    };
    Fail::Failure(failure(step, &a["line"], false, &message, extra))
}

fn act_inner(
    d: &mut Driver,
    step: &Value,
    a: &Value,
    timeout: u64,
    index: usize,
) -> Result<(), Fail> {
    let line = a["line"].clone();
    let target = target_of(a);
    if let (true, Some(t), false) = (
        d.job["keys"].is_object(),
        &target,
        a["scrollIntoView"].is_object(),
    ) {
        return by_keys(d, step, a, t, timeout, index);
    }
    if let (true, Some(t)) = (d.job["layout"] == true, &target) {
        let fact = d.aside(|d| used(d, t, timeout))?;
        let reached = fact["count"].as_u64().unwrap_or_default() > 0;
        d.rep(|r| {
            r["steps"][index]["used"]
                .as_array_mut()
                .map(|u| u.push(fact))
        });
        if !reached {
            return Err(Fail::Unreached {
                line,
                message: format!("{} isn't on the page", describe(t)),
            });
        }
    }
    let refused = |m: String| refused(step, a, timeout, m);
    if let Some(to) = a["goto"].as_str() {
        let deadline = step["deadlineMs"].as_u64().unwrap_or(30_000);
        return goto(d, to, deadline).map_err(|e| match e {
            Fail::Plain(m) => refused(m),
            e => e,
        });
    }
    if let Some(ms) = a["wait"].as_u64() {
        d.sleep(ms.min(timeout));
        return Ok(());
    }
    if let Some(k) = a["press"].as_str() {
        return press(d, k);
    }
    let Some(t) = target else { return Ok(()) };
    if a["scrollIntoView"].is_object() {
        let p = probe(d, &t)?;
        if let Some(why) = refusal(&t, count(&p)) {
            return Err(Fail::Failure(failure(
                step,
                &line,
                false,
                &why,
                json!({ "selector": describe(&t) }),
            )));
        }
        let frame = d.aside(|d| first_frame(d, &t, timeout));
        d.rep(|r| r["steps"][index]["firstFrame"] = frame);
        return Ok(());
    }
    if a["click"].is_object() || a["hover"].is_object() {
        let (x, y) = pointed(d, &t, timeout)?.map_err(refused)?;
        mouse(d, "mouseMoved", x, y, false)?;
        if a["click"].is_object() {
            mouse(d, "mousePressed", x, y, true)?;
            mouse(d, "mouseReleased", x, y, true)?;
        }
        return Ok(());
    }
    let text = typed(d, step, a, &t)?;
    ready(d, &t, timeout, "editable")?.map_err(refused)?;
    if text.is_empty() {
        d.dj("empty", &t)?;
    } else {
        d.dj("clear", &t)?;
        d.call("Input.insertText", json!({ "text": text }), ANSWER)?;
    }
    Ok(())
}

fn typed(d: &mut Driver, step: &Value, a: &Value, t: &Value) -> Result<String, Fail> {
    let name = a["secret"].as_str();
    let value = match name {
        Some(n) => std::env::var(format!("DEEP_JOURNEY_SECRET_{n}")).ok(),
        None => a["text"].as_str().map(str::to_owned),
    };
    if let (Some(n), None) = (name, &value) {
        let m = format!("the secret {n} isn't leased to this run");
        return Err(Fail::Failure(failure(
            step,
            &a["line"],
            false,
            &m,
            json!({ "outside": true }),
        )));
    }
    if let Some(n) = name {
        let kind = d.aside(|d| probe(d, t))?["type"]
            .as_str()
            .unwrap_or("text")
            .to_owned();
        let now = d.now();
        d.rep(|r| {
            r["secretTyped"] = json!(true);
            if kind != "password" && r["redaction"]["state"] == "complete" {
                r["redaction"] = json!({ "state": "incomplete", "since": step["id"], "sinceMs": now, "field": describe(t), "secret": n });
            }
        });
    }
    Ok(value.unwrap_or_default())
}

const SPACE_ROLES: [&str; 6] = [
    "checkbox",
    "radio",
    "switch",
    "option",
    "menuitemcheckbox",
    "menuitemradio",
];

fn has_focus(d: &mut Driver, t: &Value, attached: bool) -> Result<bool, Fail> {
    Ok(attached && d.dj("focused", t)? == Some(json!(true)))
}

fn tab_to(d: &mut Driver, t: &Value, timeout: u64, fact: &mut Value) -> Result<bool, Fail> {
    let attached = d
        .poll(timeout, |d| Ok((count(&probe(d, t)?) > 0).then_some(())))?
        .is_some();
    let unbounded = d.job["keys"]["unbounded"] == true;
    let bound = if unbounded {
        None
    } else {
        d.dj("tabbable", &Value::Null)?
            .and_then(|v| v.as_u64())
            .map(|n| n + 1)
            .or(Some(1))
    };
    fact["bound"] = json!(bound);
    if has_focus(d, t, attached)? {
        return Ok(true);
    }
    let mut stops = 0;
    while bound.is_none_or(|b| stops < b) {
        if d.overran() {
            return Err(Fail::Overran);
        }
        press(d, "Tab")?;
        stops += 1;
        fact["stops"] = json!(stops);
        if has_focus(d, t, attached)? {
            return Ok(true);
        }
    }
    Ok(false)
}

fn by_keys(
    d: &mut Driver,
    step: &Value,
    a: &Value,
    t: &Value,
    timeout: u64,
    index: usize,
) -> Result<(), Fail> {
    let mut fact = json!({ "locator": t, "line": a["line"], "stops": 0, "bound": null, "reached": false, "key": null });
    let walked = keys_walk(d, step, a, t, timeout, &mut fact);
    d.rep(|r| {
        r["steps"][index]["keys"]
            .as_array_mut()
            .map(|k| k.push(fact))
    });
    walked
}

fn keys_walk(
    d: &mut Driver,
    step: &Value,
    a: &Value,
    t: &Value,
    timeout: u64,
    fact: &mut Value,
) -> Result<(), Fail> {
    let reached = tab_to(d, t, timeout, fact)?;
    if !reached && d.job["keys"]["pointer"] == true && a["click"].is_object() {
        let (x, y) = pointed(d, t, timeout)?.map_err(|m| refused(step, a, timeout, m))?;
        mouse(d, "mouseMoved", x, y, false)?;
        mouse(d, "mousePressed", x, y, true)?;
        mouse(d, "mouseReleased", x, y, true)?;
        fact["reached"] = json!(true);
        return Ok(());
    }
    if !reached {
        return Err(Fail::Unreached {
            line: a["line"].clone(),
            message: format!(
                "{} took no focus after {} presses of Tab",
                describe(t),
                fact["stops"]
            ),
        });
    }
    fact["reached"] = json!(true);
    if a["click"].is_object() {
        let role = d.dj("role", t)?.unwrap_or_default();
        let key = if SPACE_ROLES.iter().any(|r| role == *r) {
            "Space"
        } else {
            "Enter"
        };
        fact["key"] = json!(key);
        press(d, key)?;
    } else if a["fill"].is_object() {
        let text = typed(d, step, a, t)?;
        d.dj("clear", t)?;
        if !text.is_empty() {
            d.call("Input.insertText", json!({ "text": text }), ANSWER)?;
        }
    }
    Ok(())
}

fn used(d: &mut Driver, l: &Value, timeout: u64) -> Result<Value, Fail> {
    let got = d.poll(timeout, |d| {
        d.dj("used", l).map(|v| v.filter(|v| !v.is_null()))
    })?;
    let got = got.unwrap_or_else(|| json!({ "box": null, "reachable": null, "count": 0 }));
    Ok(
        json!({ "locator": l, "box": got["box"], "reachable": got["reachable"], "count": got["count"] }),
    )
}

pub fn expect_one(
    d: &mut Driver,
    step: &Value,
    e: &Value,
    timeout: u64,
    index: usize,
) -> Result<(), Fail> {
    let line = e["line"].clone();
    let selector = e["locator"].is_object().then(|| describe(&e["locator"]));
    let n = d.rep(|r| {
        let list = r["steps"][index]["expects"]
            .as_array_mut()
            .expect("expects");
        list.push(json!({ "line": line, "selector": selector, "outcome": "passed", "box": null }));
        list.len()
    });
    let fail = |d: &mut Driver, message: &str, assertion: bool, stack: Option<Value>| {
        d.rep(|r| r["steps"][index]["expects"][n - 1]["outcome"] = json!("failed"));
        let file = d.aside(|d| {
            d.shot(&format!(
                "expect-{}-{n}",
                step["id"].as_str().unwrap_or_default()
            ))
        });
        let b = d.rep(|r| r["steps"][index]["expects"][n - 1]["box"].clone());
        let mut extra = json!({ "selector": selector, "screenshot": file, "box": b });
        if let Some(s) = stack {
            extra["stack"] = s;
        }
        Fail::Failure(failure(step, &line, assertion, message, extra))
    };
    if e["until"].is_object() {
        let expr = json!(e["until"]["evaluate"].as_str().unwrap_or_default());
        let equals = json!(e["until"]["equals"]
            .as_str()
            .map_or_else(|| e["until"]["equals"].to_string(), str::to_owned));
        let started = Instant::now();
        let mut waited = 0;
        loop {
            let last = match d.js(&format!("__deepJourney.until({expr}, {equals})"), ANSWER) {
                Ok(v) if v["holds"] == true => return Ok(()),
                Ok(v) => (
                    true,
                    format!(
                        "expect.toPass: {expr} gave {}, expected {equals}",
                        v["gave"].as_str().unwrap_or("undefined")
                    ),
                    Value::Null,
                ),
                Err(Fail::Plain(m)) => (
                    false,
                    format!("expect.toPass: the last attempt threw {}", first(&m)),
                    json!(m),
                ),
                Err(other) => return Err(other),
            };
            let spent = if d.virtual_time {
                waited
            } else {
                started.elapsed().as_millis() as u64
            };
            if spent >= timeout {
                return Err(fail(d, &last.1, last.0, Some(last.2)));
            }
            d.sleep(100);
            waited += 100;
        }
    }
    let l = e["locator"].clone();
    let sel = selector.clone().unwrap_or_default();
    let hidden = e["visible"] == false;
    let got = d.poll(timeout, |d| {
        let p = probe(d, &l)?;
        if count(&p) > 1 {
            return Ok(Some(Err(refusal(&l, count(&p)).unwrap_or_default())));
        }
        let shown = count(&p) == 1 && p["visible"] == true;
        if hidden {
            return Ok((!shown).then_some(Ok(p)));
        }
        if !shown {
            return Ok(None);
        }
        Ok(Some(Ok(p)))
    })?;
    let p = match got {
        Some(Ok(p)) => p,
        Some(Err(why)) => return Err(fail(d, &why, true, None)),
        None => {
            let n = count(&probe(d, &l).unwrap_or_default());
            let why = format!("expect({sel}).toBe{}() failed: locator timed out after {timeout} ms ({n} matching)", if hidden { "Hidden" } else { "Visible" });
            return Err(fail(d, &why, true, None));
        }
    };
    let mut p = p;
    if let (false, Some(want)) = (hidden, e["text"].as_str()) {
        let started = Instant::now();
        let mut waited = 0;
        loop {
            let text = p["text"].as_str().unwrap_or_default().to_owned();
            if text.contains(want) {
                break;
            }
            let spent = if d.virtual_time {
                waited
            } else {
                started.elapsed().as_millis() as u64
            };
            if spent >= timeout {
                let found: String = text.trim().chars().take(80).collect();
                return Err(fail(
                    d,
                    &format!(
                        "expect({sel}).toContainText({}) failed: found {}",
                        q(want),
                        q(&found)
                    ),
                    true,
                    None,
                ));
            }
            d.sleep(100);
            waited += 100;
            p = probe(d, &l)?;
        }
    }
    let b = d.aside(|d| probe(d, &l).map(|p| p["box"].clone()))?;
    d.rep(|r| r["steps"][index]["expects"][n - 1]["box"] = b);
    Ok(())
}

pub fn end_state(d: &mut Driver, c: &Value) {
    let selector = c["locator"].is_object().then(|| describe(&c["locator"]));
    let entry = json!({ "id": c["id"], "line": c["line"], "oracle": c["oracle"].as_str().unwrap_or("code"), "outcome": "passed", "selector": selector, "box": null, "screenshot": null, "message": null, "value": null, "snapshot": null });
    let i = d.rep(|r| {
        let list = r["endState"].as_array_mut().expect("endState");
        list.push(entry);
        list.len() - 1
    });
    let set = |d: &mut Driver, k: &str, v: Value| d.rep(|r| r["endState"][i][k] = v);
    if c["oracle"] == "model" || c["oracle"] == "person" {
        let snap = d.js_or("__deepJourney.snapshot()", json!(""));
        set(d, "snapshot", snap);
        set(d, "outcome", json!("reading"));
        d.flush();
        return;
    }
    let checked = (|| -> Result<(), String> {
        let l = c["locator"].clone();
        if !l.is_object() {
            return Err(format!("end_state {} names nothing to look at: a locator, or a readback for an API journey", c["id"].as_str().unwrap_or_default()));
        }
        let p = probe(d, &l).map_err(|_| "the page didn't answer".to_owned())?;
        if let Some(why) = refusal(&l, count(&p)) {
            return Err(why);
        }
        let hidden = c["visible"] == false;
        let got = d
            .poll(2000, |d| {
                let p = probe(d, &l)?;
                Ok(((p["visible"] == true) != hidden).then_some(p))
            })
            .map_err(|_| "the page didn't answer".to_owned())?;
        let p = got.ok_or_else(|| "locator.waitFor: Timeout 2000ms exceeded.".to_owned())?;
        set(d, "box", p["box"].clone());
        if let Some(want) = c["text"].as_str() {
            let text = p["text"].as_str().unwrap_or_default();
            let value: String = text.trim().chars().take(200).collect();
            set(d, "value", json!(value));
            if !text.contains(want) {
                return Err(format!(
                    "expect({}).toContainText({}) failed: found {}",
                    selector.clone().unwrap_or_default(),
                    q(want),
                    q(&value)
                ));
            }
        }
        Ok(())
    })();
    if let Err(m) = checked {
        set(d, "outcome", json!("failed"));
        set(d, "message", json!(first(&m)));
    }
    d.flush();
}
