use crate::act::{act, expect_one, failure};
use crate::driver::{Driver, Fail};
use deep_journey_cdp::png::{decode, differs};
use deep_journey_cdp::route::{changed, describe, refusal, route_of, since, spanning, unbase64};
use serde_json::{json, Value};
use std::time::{Duration, Instant};

fn mask_boxes(d: &mut Driver) -> Value {
    let masks = d.job["masks"].as_array().cloned().unwrap_or_default();
    let mut out = Vec::new();
    for m in masks {
        let p = d
            .dj("probe", &m)
            .ok()
            .flatten()
            .unwrap_or_else(|| json!({ "count": 0 }));
        let count = p["count"].as_u64().unwrap_or_default();
        let b = if refusal(&m, count).is_some() {
            Value::Null
        } else {
            p["box"].clone()
        };
        out.push(json!({ "selector": describe(&m), "box": b, "count": count }));
    }
    Value::Array(out)
}

fn settled(d: &mut Driver, name: &str, masks: &Value) -> (Value, bool, Value, Value) {
    let _ = d.js("__deepJourney.ready()", Duration::from_secs(5));
    let boxes: Vec<[i64; 4]> = masks
        .as_array()
        .into_iter()
        .flatten()
        .filter(|m| m["box"].is_object())
        .map(|m| ["x", "y", "width", "height"].map(|k| m["box"][k].as_i64().unwrap_or_default()))
        .collect();
    let until =
        Instant::now() + Duration::from_millis(d.job["settleMs"].as_u64().unwrap_or(3000).max(300));
    let file = format!("{name}.png");
    let (mut last, mut last_pix, mut unstable) = (None::<String>, None, Value::Null);
    let mut frames = Vec::new();
    while Instant::now() < until {
        let Some(data) = d.capture() else { break };
        frames.push(d.js_or("__deepJourney.elements()", json!([])));
        let pix = decode(&unbase64(&data));
        if let (Some(a), Some(b)) = (&last_pix, &pix) {
            unstable = differs(a, b, &boxes);
            if unstable.is_null() {
                let kept = d
                    .keep(name, &data)
                    .map(|_| json!(file))
                    .unwrap_or(Value::Null);
                return (
                    kept,
                    true,
                    Value::Null,
                    spanning(&frames[frames.len() - 2..]),
                );
            }
        }
        last = Some(data);
        last_pix = pix;
        d.idle(120);
    }
    let kept = last
        .and_then(|data| d.keep(name, &data))
        .map_or(Value::Null, |_| json!(file));
    (kept, false, unstable, spanning(&frames))
}

fn locator_of(e: &Value) -> Value {
    if e["testId"].as_str().is_some_and(|t| !t.is_empty()) {
        return json!({ "testId": e["testId"] });
    }
    match e["name"].as_str().filter(|n| !n.is_empty()) {
        Some(n) => json!({ "role": e["role"], "name": n }),
        None => json!({ "role": e["role"] }),
    }
}

fn layout_facts(d: &mut Driver, used: Value) -> Value {
    let read = d.js_or("__deepJourney.layout()", Value::Null);
    if read.is_null() {
        return Value::Null;
    }
    let list = |k: &str| read[k].as_array().cloned().unwrap_or_default();
    let controls: Vec<Value> = list("controls")
        .iter()
        .map(|c| json!({ "locator": locator_of(c), "name": c["name"], "box": c["box"], "rects": c["rects"], "inside": c["inside"] }))
        .collect();
    let texts: Vec<Value> = list("texts")
        .iter()
        .filter(|t| !t["ink"].is_null())
        .map(|t| json!({ "locator": locator_of(t), "box": t["box"], "text": t["text"], "name": t["label"], "clipped": t["clipped"], "ink": t["ink"], "fills": t["fills"] }))
        .collect();
    json!({ "viewport": read["viewport"], "used": used, "controls": controls, "texts": texts })
}

fn mark(d: &mut Driver, animations: bool) -> Value {
    let fallback = json!({ "controls": [], "now": 0, "animations": [] });
    d.js_or(&format!("__deepJourney.mark({animations})"), fallback)
}

pub fn run_step(d: &mut Driver, step: &Value, index: usize) -> bool {
    d.seen.borrow_mut().current = step["id"].clone();
    let (before, at) = match d.carried.take() {
        Some(c) => c,
        None => {
            let m = mark(d, false);
            (m["controls"].clone(), m["now"].as_f64().unwrap_or_default())
        }
    };
    let timeout = step["timeoutMs"].as_u64().unwrap_or(5000);
    let deadline_ms = step["deadlineMs"].as_u64().unwrap_or(30_000);
    let entry = json!({ "id": step["id"], "index": index, "startMs": d.now(), "endMs": null, "outcome": "passed", "failure": null, "route": null, "controls": null, "screenshot": null, "snapshot": "", "dom": [], "animations": [], "firstFrame": null, "masks": [], "still": true, "unstable": null, "expects": [], "elements": [], "reached": true, "used": [], "layout": null, "keys": [] });
    d.rep(|r| r["steps"].as_array_mut().map(|s| s.push(entry)));
    d.deadline = Some(Instant::now() + Duration::from_millis(deadline_ms));
    let body = (|| -> Result<(), Fail> {
        for a in step["actions"].as_array().cloned().unwrap_or_default() {
            d.own(|d| act(d, step, &a, timeout, index))?;
        }
        for e in step["expects"].as_array().cloned().unwrap_or_default() {
            d.own(|d| expect_one(d, step, &e, timeout, index))?;
        }
        Ok(())
    })();
    let overran = d.overran() || matches!(body, Err(Fail::Overran));
    d.deadline = None;
    let set = |d: &mut Driver, k: &str, v: Value| d.rep(|r| r["steps"][index][k] = v);
    let outcome = match body {
        _ if overran => {
            let m = format!(
                "step {} overran its deadline of {deadline_ms} ms",
                step["id"].as_str().unwrap_or_default()
            );
            set(
                d,
                "failure",
                failure(step, &Value::Null, false, &m, json!({})),
            );
            "overran"
        }
        Ok(()) => "passed",
        Err(Fail::Overran) => "overran",
        Err(Fail::Unreached { line, message }) => {
            set(d, "reached", json!(false));
            set(
                d,
                "failure",
                failure(step, &line, false, &message, json!({})),
            );
            "failed"
        }
        Err(Fail::Failure(f)) => {
            set(d, "failure", f);
            "failed"
        }
        Err(Fail::Plain(m)) => {
            set(
                d,
                "failure",
                failure(step, &Value::Null, false, &m, json!({})),
            );
            "failed"
        }
    };
    set(d, "outcome", json!(outcome));
    let url = d.seen.borrow().url.clone();
    set(d, "route", route_of(&url));
    let now = d.now();
    set(d, "endMs", json!(now));
    let name = format!(
        "step-{}-{}",
        index + 1,
        step["id"].as_str().unwrap_or_default()
    );
    if outcome == "overran" {
        set(
            d,
            "controls",
            json!({ "appeared": [], "left": [], "changed": [] }),
        );
        let file = d.shot(&name);
        set(d, "screenshot", json!(file));
        d.flush();
        return false;
    }
    let after = mark(d, true);
    let settle = d.job["settle"] == true;
    let file = if settle { None } else { d.shot(&name) };
    set(d, "controls", changed(&before, &after["controls"]));
    set(d, "animations", since(&after["animations"], at));
    d.carried = Some((
        after["controls"].clone(),
        after["now"].as_f64().unwrap_or_default(),
    ));
    if settle {
        let masks = mask_boxes(d);
        set(d, "masks", masks.clone());
        let (shot, still, unstable, elements) = settled(d, &name, &masks);
        set(d, "screenshot", shot);
        set(d, "still", json!(still));
        set(d, "unstable", unstable);
        set(d, "elements", elements);
        let dom = d.js_or("__deepJourney.dom()", json!([]));
        set(d, "dom", dom);
        let later = d
            .js("__deepJourney.mark(true)", Duration::from_secs(5))
            .unwrap_or(after);
        set(d, "controls", changed(&before, &later["controls"]));
        set(d, "animations", since(&later["animations"], at));
        d.carried = Some((
            later["controls"].clone(),
            later["now"].as_f64().unwrap_or_default(),
        ));
    } else {
        set(d, "screenshot", json!(file));
    }
    let reached = d.rep(|r| r["steps"][index]["reached"] == true);
    if d.job["layout"] == true && reached {
        let used = d.rep(|r| r["steps"][index]["used"].clone());
        let facts = layout_facts(d, used);
        set(d, "layout", facts);
    }
    d.flush();
    outcome == "passed"
}
