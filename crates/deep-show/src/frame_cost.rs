use std::collections::BTreeMap;
use std::time::Instant;

use deep_gpu::others;
use serde_json::{json, Map, Value};

use crate::hub::{flicks, Hub, Planted};
use crate::kit::lease::{GpuLease, Mode};

const WINDOW: u64 = 120;

pub fn request(c: &Map<String, Value>) -> Option<Value> {
    let of = match c.get("of")? {
        Value::String(track) if is_sha256(track) => json!({"track": track}),
        Value::String(t) => time(t)?,
        Value::Object(o) if o.len() == 1 => time(o.get("t")?.as_str()?)?,
        _ => return None,
    };
    let at = match c.get("at") {
        None | Some(Value::Number(_)) => "step",
        Some(Value::Array(a)) if a.len() == 1 => frame_unit(&a[0])?,
        Some(a) => frame_unit(a)?,
    };
    let window = match c.get("window") {
        None => WINDOW,
        Some(w) => w.as_u64().filter(|&w| w > 0)?,
    };
    let against = match c.get("against") {
        None => Value::Null,
        Some(r) => json!(r.as_u64()?),
    };
    let trace = match c.get("trace") {
        None => false,
        Some(t) => t.as_bool()?,
    };
    Some(json!({"of": of, "at": at, "window": window, "against": against, "trace": trace}))
}

const ITEMS_PER_PASS: usize = 3;
const STEP: i64 = deep_canvas::camera::FLICKS_PER_SECOND / 60;
const ESTIMATES: &str = "saves_ms, and an item row's share, are the cost model's estimates; every other time is measured";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Twin {
    AnyMachine,
    RanksByEstimate,
}

pub(crate) fn planted(name: &str) -> Option<Planted> {
    match name {
        "frame_cost_any_machine" => Some(Planted::FrameCost(Twin::AnyMachine)),
        "frame_cost_ranks_by_estimate" => Some(Planted::FrameCost(Twin::RanksByEstimate)),
        _ => None,
    }
}

struct Window {
    passes: BTreeMap<String, Vec<f64>>,
    cpu: Vec<f64>,
    gpu: Vec<f64>,
}

impl Hub<'_> {
    pub(crate) fn frame_cost(&mut self, rev: u64, doc: &Value, request: Value) -> Value {
        let machine = deep_gpu::machine::this_machine();
        let any_machine = self.scenario.planted == Some(Planted::FrameCost(Twin::AnyMachine));
        let mut out = json!({"rev": rev, "machine": machine,
                             "profile": crate::costs::build()["profile"].clone(), "read": request});
        let read = out["read"].clone();
        let said = |out: &mut Value, status: &str, why: String| {
            out["status"] = json!(status);
            out["why"] = json!(why);
            out.clone()
        };
        if let Some(why) = deep_gpu::machine::why_not_reference(&machine).filter(|_| !any_machine) {
            return said(&mut out, "INCONCLUSIVE", why);
        }
        let Some(t) = read["of"]["t"].as_str().and_then(flicks) else {
            return said(
                &mut out,
                "BLOCKED",
                "frame_cost reads a track by its hash in a later part".into(),
            );
        };
        if !read["against"].is_null() || read["trace"] == true {
            return said(
                &mut out,
                "BLOCKED",
                "frame_cost's against and trace come in a later part".into(),
            );
        }
        let step = if read["at"] == "step" { STEP } else { 1 };
        let window = read["window"].as_u64().unwrap_or(WINDOW);
        let planted = self.scenario.module_planted.clone();
        let lease = GpuLease::take(
            Mode::Exclusive,
            "deep-show frame_cost",
            None,
            planted.as_deref(),
        );
        if !lease.held() {
            let why = lease.reply()["why"]
                .as_str()
                .unwrap_or("the GPU lease wasn't held")
                .to_string();
            return said(&mut out, "BLOCKED", why);
        }
        let mark = others::mark();
        let measured = self.measure(doc, t, step, window);
        let shared = others::since(&mark, false);
        drop(lease);
        let window = match measured {
            Ok(w) => w,
            Err(why) => return said(&mut out, "BLOCKED", why),
        };
        match shared {
            Err(why) if !any_machine => return said(&mut out, "INCONCLUSIVE", why),
            Ok(o) if o.share > others::LINE && !any_machine => {
                let who = o.command.unwrap_or_else(|| "another process".into());
                let why = format!("the GPU's other users drew {:.2} of the window, past the frame budget check's line of {}: {who}", o.share, others::LINE);
                return said(&mut out, "INCONCLUSIVE", why);
            }
            _ => {}
        }
        let by_estimate = self.scenario.planted == Some(Planted::FrameCost(Twin::RanksByEstimate));
        let e = self.pass_estimate(doc);
        out["status"] = json!("MEASURED");
        out["estimates"] = json!(ESTIMATES);
        out["frame"] =
            json!({"cpu_ms": percentiles(&window.cpu), "gpu_ms": percentiles(&window.gpu)});
        out["rows"] = json!(rows(&window, &e, by_estimate));
        out
    }

    fn measure(&mut self, doc: &Value, t: i64, step: i64, window: u64) -> Result<Window, String> {
        let size = crate::snapshot::px([0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(1.0)));
        let expanded = self.expanded3d(doc);
        let doc = expanded.as_ref().unwrap_or(doc);
        let mut w = Window {
            passes: BTreeMap::new(),
            cpu: Vec::new(),
            gpu: Vec::new(),
        };
        for k in 0..window as i64 {
            let at = t + k * step;
            let posed = crate::film::posed(doc, at).unwrap_or_else(|| doc.clone());
            let began = Instant::now();
            let frame = self.evaluate3d(&posed, at, size).map_err(|u| {
                format!("the frame at {at} wasn't evaluated: {} {}", u.code, u.path)
            })?;
            w.cpu.push(began.elapsed().as_secs_f64() * 1e3);
            let gpu = self.gpu3().ok_or("no GPU to draw the frame on")?;
            let ms = gpu
                .timed_passes(&frame)
                .filter(|ms| !ms.is_empty())
                .ok_or("the GPU gave no pass timings")?;
            w.gpu.push(ms.values().sum());
            for (pass, v) in ms {
                w.passes.entry(pass).or_default().push(v);
            }
        }
        Ok(w)
    }

    fn pass_estimate(&mut self, doc: &Value) -> deep_canvas::cost::Estimate {
        let sizes = self.asset_sizes(doc);
        let sealed = &self.startup.sealed;
        let checked = deep_canvas::document::check_sized(doc, sealed, &self.packs, &sizes);
        deep_canvas::cost::estimate_sized(&checked.lowered, sealed, &sealed.costs, &sizes)
    }
}

fn rows(w: &Window, e: &deep_canvas::cost::Estimate, by_estimate: bool) -> Vec<Value> {
    let frame = median(&w.gpu);
    let share = |ms: f64| if frame > 0.0 { ms / frame } else { 0.0 };
    let mut own: BTreeMap<&str, f64> = BTreeMap::new();
    for p in &e.passes {
        *own.entry(p.id.as_str()).or_default() += p.gpu_ns;
    }
    let mut charged: BTreeMap<&str, Vec<(String, f64)>> = BTreeMap::new();
    for (p, items) in &e.by_pass {
        charged
            .entry(p.as_str())
            .or_default()
            .extend(items.iter().cloned());
    }
    let mut passes: Vec<(f64, Option<f64>, Value)> = w
        .passes
        .iter()
        .map(|(pass, times)| {
            let gpu_ms = median(times);
            let items = charged.get(pass.as_str()).map(Vec::as_slice).unwrap_or_default();
            let saves = own.get(pass.as_str()).map(|ns| (ns + items.iter().map(|(_, n)| n).sum::<f64>()) / 1e6);
            let row = json!({"kind": "pass", "id": pass, "gpu_ms": round(gpu_ms), "share": round(share(gpu_ms)),
                             "saves_ms": saves.map(round)});
            (gpu_ms, saves, row)
        })
        .collect();
    let key = |m: f64, s: Option<f64>| if by_estimate { s.unwrap_or(0.0) } else { m };
    passes.sort_by(|a, b| key(b.0, b.1).total_cmp(&key(a.0, a.1)));
    let mut out: Vec<Value> = passes.iter().map(|(_, _, r)| r.clone()).collect();
    let mut items: Vec<(f64, Value)> = passes
        .iter()
        .flat_map(|(_, _, r)| {
            let pass = r["id"].as_str().unwrap_or_default();
            let mut top = charged.get(pass).cloned().unwrap_or_default();
            top.sort_by(|a, b| b.1.total_cmp(&a.1));
            top.into_iter().take(ITEMS_PER_PASS).map(move |(id, ns)| {
                let ms = ns / 1e6;
                (ms, json!({"kind": "item", "id": id, "pass": pass, "share": round(share(ms)), "saves_ms": round(ms)}))
            })
        })
        .collect();
    items.sort_by(|a, b| b.0.total_cmp(&a.0));
    out.extend(items.into_iter().map(|(_, r)| r));
    out
}

fn percentiles(v: &[f64]) -> Value {
    json!({"p50": round(quantile(v, 0.5)), "p95": round(quantile(v, 0.95))})
}

fn median(v: &[f64]) -> f64 {
    quantile(v, 0.5)
}

fn quantile(v: &[f64], q: f64) -> f64 {
    let mut s = v.to_vec();
    s.sort_by(f64::total_cmp);
    s.get(((s.len() as f64 - 1.0) * q).round() as usize)
        .copied()
        .unwrap_or(0.0)
}

fn round(ms: f64) -> f64 {
    (ms * 1e3).round() / 1e3
}

fn time(t: &str) -> Option<Value> {
    flicks(t)?;
    Some(json!({"t": t}))
}

fn frame_unit(a: &Value) -> Option<&'static str> {
    match a.as_str()? {
        "step" => Some("step"),
        "flick" => Some("flick"),
        _ => None,
    }
}

fn is_sha256(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas::cost::{Estimate, ItemCost};

    fn window() -> Window {
        Window {
            passes: BTreeMap::from([
                ("cheap.but.slow".to_string(), vec![6.0, 5.0, 7.0]),
                ("dear.but.fast".to_string(), vec![1.0, 1.0, 1.0]),
            ]),
            cpu: vec![2.0, 2.0, 2.0],
            gpu: vec![7.0, 6.0, 8.0],
        }
    }

    fn estimate() -> Estimate {
        let pass = |id: &str, ns: f64| ItemCost {
            id: id.into(),
            cpu_ns: 0.0,
            gpu_ns: ns,
            bytes: 0.0,
        };
        Estimate {
            passes: vec![pass("cheap.but.slow", 0.5e6), pass("dear.but.fast", 4e6)],
            by_pass: vec![
                (
                    "cheap.but.slow".into(),
                    vec![("plane".into(), 0.25e6), ("box".into(), 0.1e6)],
                ),
                ("dear.but.fast".into(), vec![]),
            ],
            ..Estimate::default()
        }
    }

    #[test]
    fn passes_rank_by_measured_time_with_the_estimate_beside_them() {
        let r = rows(&window(), &estimate(), false);
        let ids: Vec<&str> = r.iter().map(|r| r["id"].as_str().unwrap()).collect();
        assert_eq!(ids, ["cheap.but.slow", "dear.but.fast", "plane", "box"]);
        assert_eq!(r[0]["gpu_ms"], 6.0);
        assert_eq!(r[0]["saves_ms"], 0.85);
        assert_eq!(r[0]["share"], 0.857);
        assert_eq!(
            r[2],
            json!({"kind": "item", "id": "plane", "pass": "cheap.but.slow", "share": 0.036, "saves_ms": 0.25})
        );
    }

    #[test]
    fn the_planted_read_ranks_by_the_estimate_and_puts_the_slow_pass_second() {
        let r = rows(&window(), &estimate(), true);
        assert_eq!(r[0]["id"], "dear.but.fast");
        assert_eq!(r[1]["id"], "cheap.but.slow");
    }

    #[test]
    fn a_pass_the_cost_model_does_not_price_has_no_saving() {
        let mut w = window();
        w.passes.insert("scene3d.glass".into(), vec![9.0]);
        let r = rows(&w, &estimate(), false);
        assert_eq!(r[0]["id"], "scene3d.glass");
        assert_eq!(r[0]["saves_ms"], Value::Null);
    }

    #[test]
    fn two_modules_charging_one_pass_add_up() {
        let mut e = estimate();
        e.passes.push(ItemCost {
            id: "cheap.but.slow".into(),
            cpu_ns: 0.0,
            gpu_ns: 0.15e6,
            bytes: 0.0,
        });
        e.by_pass
            .push(("cheap.but.slow".into(), vec![("glass".into(), 0.5e6)]));
        let r = rows(&window(), &e, false);
        assert_eq!(r[0]["saves_ms"], 1.5);
        assert_eq!(r[2]["id"], "glass");
    }

    #[test]
    fn percentiles_read_the_median_and_the_ninety_fifth() {
        let v: Vec<f64> = (1..=100).map(f64::from).collect();
        assert_eq!(percentiles(&v), json!({"p50": 51.0, "p95": 95.0}));
    }
}
