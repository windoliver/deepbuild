use std::collections::BTreeMap;
use std::time::Instant;

use deep_canvas_input::track::Track;
use deep_canvas_marks::scene::{self, Palette, Type};
use deep_canvas_motion::eval;
use deep_canvas_motion::program::Program;
use deep_gpu::others;
use deep_gpu::spans::Spans;
use deep_groups_render::frame2::Frames2;
use serde_json::{json, Map, Value};
use sha2::Digest;

use deep_logic::piece::Piece;
use deep_logic::world::{Record, World};

use crate::hub::{flicks, Hub, Planted};
use crate::kit::lease::{GpuLease, Mode};

const WINDOW: u64 = 120;
const PAGE_BYTES: usize = 3_000;
const BOARD_PASS: &str = "marks2d.frame";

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
        Some(w) => w.as_u64().filter(|&w| w > 0 && spans(w))?,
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

fn spans(window: u64) -> bool {
    i64::try_from(window).is_ok_and(|w| w.checked_mul(STEP).is_some())
}

const ITEMS_PER_PASS: usize = 3;
const STEP: i64 = deep_canvas::camera::FLICKS_PER_SECOND / 60;
const ESTIMATES: &str = "saves_ms, and an item row's share, are the cost model's estimates; every other time is measured";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Twin {
    AnyMachine,
    RanksByEstimate,
    OtherTrack,
}

pub(crate) fn planted(name: &str) -> Option<Planted> {
    match name {
        "frame_cost_any_machine" => Some(Planted::FrameCost(Twin::AnyMachine)),
        "frame_cost_ranks_by_estimate" => Some(Planted::FrameCost(Twin::RanksByEstimate)),
        "frame_cost_other_track" => Some(Planted::FrameCost(Twin::OtherTrack)),
        _ => None,
    }
}

#[derive(Default)]
struct Window {
    passes: BTreeMap<String, Vec<f64>>,
    cpu_rows: BTreeMap<(&'static str, String), Vec<f64>>,
    fuel: BTreeMap<String, Vec<f64>>,
    cpu: Vec<f64>,
    gpu: Vec<f64>,
    spans: Vec<Value>,
}

struct Run {
    logic: Option<crate::logic::Played>,
    doc: Value,
    board: Option<Board>,
    size: [u16; 2],
    began: Instant,
    window: Window,
}

struct Board {
    program: Program,
    spans: Spans,
    look: (Palette, Type),
    doc: Map<String, Value>,
}

enum Posed {
    Scene(Box<crate::scene3d::Frame3d>),
    Board(Map<String, Value>),
}

impl Hub<'_> {
    pub(crate) fn frame_cost(
        &mut self,
        doc_id: &str,
        rev: u64,
        doc: &Value,
        request: Value,
        cursor: usize,
    ) -> Value {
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
        let held = self
            .tracks
            .get(doc_id)
            .map_or_else(|| Track::default().hash(), Track::hash);
        let t = match read["of"]["track"].as_str() {
            None => read["of"]["t"].as_str().and_then(flicks),
            Some(of) => (of == held).then_some(0),
        };
        let Some(t) = t else {
            let why = format!("frame_cost reads the document's held track, {held}, from its start, and holds no other");
            return said(&mut out, "BLOCKED", why);
        };
        let track = self.played_track(doc_id);
        let against = match read["against"].as_u64() {
            None => None,
            Some(r) => match self.query_doc(doc_id, Some(r)) {
                Some((_, d)) => Some(d),
                None => return said(&mut out, "BLOCKED", format!("revision {r} isn't held")),
            },
        };
        let mut after_track = track.clone();
        if self.scenario.planted == Some(Planted::FrameCost(Twin::OtherTrack)) {
            after_track.push(json!({"t": 0, "control": "frame_cost.other_track", "value": 1}));
        }
        let after_hash = track_hash(&after_track);
        if against.is_some() && track_hash(&track) != after_hash {
            out["code"] = json!("track_mismatch");
            out["tracks"] = json!({"before": held, "after": after_hash});
            let why = format!("against replays track {after_hash}, not the read's track {held}, so the two runs aren't the same play");
            return said(&mut out, "INVALID", why);
        }
        let step = if read["at"] == "step" { STEP } else { 1 };
        let window = read["window"].as_u64().unwrap_or(WINDOW);
        let frames = i64::try_from(window - 1).ok();
        let last = frames.and_then(|n| t.checked_add(n.checked_mul(step)?));
        if last.is_none() {
            let why = "the window runs past the last flick".to_string();
            return said(&mut out, "BLOCKED", why);
        }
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
        let mut plays = vec![(doc, track.as_slice())];
        plays.extend(against.as_ref().map(|d| (d, after_track.as_slice())));
        let measured = self.measure(&plays, t, step, window);
        let shared = others::since(&mark, false);
        drop(lease);
        let mut windows = match measured {
            Ok(w) => w.into_iter(),
            Err(why) => return said(&mut out, "BLOCKED", why),
        };
        let (window, after) = (windows.next().unwrap_or_default(), windows.next());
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
        out["frame"] = json!({"cpu_ms": frame_ms(&window.cpu), "gpu_ms": frame_ms(&window.gpu)});
        out["rows"] = json!(rows(&window, &e, by_estimate));
        if let Some(after) = &after {
            out["against"] = json!(compared(&window, after));
        }
        if read["trace"] == true {
            let trace = json!({"traceEvents": window.spans, "displayTimeUnit": "ms",
                               "otherData": {"machine": out["machine"], "profile": out["profile"], "rev": rev}});
            match crate::evidence::put(&self.scenario.evidence, trace.to_string().as_bytes()) {
                Ok(sha) => out["trace"] = json!(sha),
                Err(e) => {
                    return said(&mut out, "BLOCKED", format!("the trace wasn't stored: {e}"))
                }
            }
        }
        self.stamp(&mut out);
        paged(&mut out, cursor);
        out
    }

    fn played_track(&self, doc_id: &str) -> Vec<Value> {
        let Some(track) = self.tracks.get(doc_id) else {
            return Vec::new();
        };
        (0..track.len())
            .filter_map(|i| track.get(i))
            .map(|e| e.to_json())
            .filter(|e| e.get("present").is_none() && e.get("rewind").is_none())
            .collect()
    }

    fn measure(
        &mut self,
        plays: &[(&Value, &[Value])],
        t: i64,
        step: i64,
        window: u64,
    ) -> Result<Vec<Window>, String> {
        let mut runs = Vec::new();
        for (doc, track) in plays {
            runs.push(self.cost_run(doc, track, t)?);
        }
        for k in 0..window as i64 {
            for run in &mut runs {
                self.cost_frame(run, t + k * step)?;
            }
        }
        Ok(runs.into_iter().map(|run| run.window).collect())
    }

    fn cost_run(&mut self, doc: &Value, track: &[Value], t: i64) -> Result<Run, String> {
        let size = crate::snapshot::px([0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(1.0)));
        let mut logic = self
            .logic_world(doc, track, &mut Record::default())
            .map_err(|v| format!("the logic items weren't played: {v}"))?;
        if let Some((_, world, _)) = &mut logic {
            world.run_through(t - 1, &mut Record::default());
        }
        let doc = self.expanded3d(doc).unwrap_or_else(|| doc.clone());
        let board = match deep_canvas_scene3d::scene::has_3d(&doc) {
            true => None,
            false => Some(self.board(&doc)?),
        };
        let first = self.posed(&doc, board.as_ref(), t, size, &mut BTreeMap::new())?;
        self.gpu_passes(first, board.as_ref(), t, size)?;
        Ok(Run {
            logic,
            doc,
            board,
            size,
            began: Instant::now(),
            window: Window::default(),
        })
    }

    fn cost_frame(&mut self, run: &mut Run, at: i64) -> Result<(), String> {
        let w = &mut run.window;
        let frame_began = Instant::now();
        let mut cpu: BTreeMap<(&'static str, String), f64> = BTreeMap::new();
        let mut steps = Vec::new();
        if let Some((piece, world, _)) = &mut run.logic {
            stepped(piece, world, at, &mut cpu, &mut w.fuel, &mut steps)?;
        }
        let posed = self.posed(&run.doc, run.board.as_ref(), at, run.size, &mut cpu)?;
        let cpu_ms = ms_since(frame_began);
        w.cpu.push(cpu_ms);
        let ts = frame_began.duration_since(run.began).as_secs_f64() * 1e6;
        w.spans
            .push(span(&format!("frame {at}"), "frame", ts, cpu_ms, 1));
        let mut step_at = ts;
        for (id, ms) in steps {
            w.spans.push(span(&id, "step", step_at, ms, 1));
            step_at += ms * 1e3;
        }
        for (row, ms) in cpu {
            w.cpu_rows.entry(row).or_default().push(ms);
        }
        let ms = self.gpu_passes(posed, run.board.as_ref(), at, run.size)?;
        w.gpu.push(ms.values().sum());
        let mut pass_at = ts + cpu_ms * 1e3;
        for (pass, v) in &ms {
            w.spans.push(span(pass, "pass", pass_at, *v, 2));
            pass_at += v * 1e3;
        }
        for (pass, v) in ms {
            w.passes.entry(pass).or_default().push(v);
        }
        Ok(())
    }

    fn board(&mut self, doc: &Value) -> Result<Board, String> {
        let map = doc.as_object().cloned().unwrap_or_default();
        let program = Program::compile(&map)
            .map_err(|r| format!("the board's motion didn't compile: {} {}", r.code, r.path))?;
        let device = self
            .gpu3()
            .ok_or("no GPU to draw the frame on")?
            .device()
            .clone();
        Ok(Board {
            program,
            spans: Spans::new(&device),
            look: (self.look.light.clone(), self.look.light_type.clone()),
            doc: map,
        })
    }

    fn posed(
        &mut self,
        doc: &Value,
        board: Option<&Board>,
        at: i64,
        size: [u16; 2],
        cpu: &mut BTreeMap<(&'static str, String), f64>,
    ) -> Result<Posed, String> {
        let began = Instant::now();
        if let Some(b) = board {
            let mut state = b.program.state();
            b.program.evaluate(at, eval::Validity::Full, &mut state);
            let items = eval::items(&b.doc, &b.program, &state);
            cpu.insert(("module", "motion".into()), ms_since(began));
            let began = Instant::now();
            let record = scene::Record {
                pinned: at,
                ..Default::default()
            };
            let look = (&b.look.0, &b.look.1);
            scene::frame_planted(&b.doc, &items, look, &record, 1.0, scene::Planted::None)
                .map_err(|r| format!("the frame at {at} wasn't laid out: {} {}", r.code, r.path))?;
            cpu.insert(("module", "marks2d".into()), ms_since(began));
            return Ok(Posed::Board(items));
        }
        let posed = crate::film::posed(doc, at).unwrap_or_else(|| doc.clone());
        cpu.insert(("module", "motion".into()), ms_since(began));
        let began = Instant::now();
        let frame = self
            .evaluate3d(&posed, at, size)
            .map_err(|u| format!("the frame at {at} wasn't evaluated: {} {}", u.code, u.path))?;
        cpu.insert(("module", "scene3d".into()), ms_since(began));
        Ok(Posed::Scene(Box::new(frame)))
    }

    fn gpu_passes(
        &mut self,
        posed: Posed,
        board: Option<&Board>,
        at: i64,
        size: [u16; 2],
    ) -> Result<BTreeMap<String, f64>, String> {
        let gpu = self.gpu3().ok_or("no GPU to draw the frame on")?;
        let ms = match (posed, board) {
            (Posed::Scene(frame), _) => gpu.timed_passes(&frame),
            (Posed::Board(items), Some(b)) => {
                let device = gpu.device().clone();
                let frames2 = gpu.frames2.get_or_insert_with(|| Frames2::new(&device));
                let armed = b.spans.arm();
                let look = (&b.look.0, &b.look.1);
                let drawn =
                    frames2.draw(&device, &b.doc, items, look, None, at, size.map(u32::from));
                drop(armed);
                drawn.map_err(|(code, path)| {
                    format!("the frame at {at} wasn't drawn: {code} {path}")
                })?;
                b.spans
                    .covered_ms()
                    .filter(|ms| *ms > 0.0)
                    .map(|ms| BTreeMap::from([(BOARD_PASS.to_string(), ms)]))
            }
            (Posed::Board(_), None) => None,
        };
        ms.filter(|ms| !ms.is_empty())
            .ok_or_else(|| "the GPU gave no pass timings".into())
    }

    fn pass_estimate(&mut self, doc: &Value) -> deep_canvas::cost::Estimate {
        let sizes = self.asset_sizes(doc);
        let sealed = &self.startup.sealed;
        let checked = deep_canvas::document::check_sized(doc, sealed, &self.packs, &sizes);
        deep_canvas::cost::estimate_sized(&checked.lowered, sealed, &sealed.costs, &sizes)
    }
}

fn ms_since(began: Instant) -> f64 {
    began.elapsed().as_secs_f64() * 1e3
}

fn span(name: &str, cat: &str, ts: f64, ms: f64, tid: u32) -> Value {
    json!({"name": name, "cat": cat, "ph": "X", "ts": ts, "dur": ms * 1e3, "pid": 1, "tid": tid})
}

fn stepped(
    piece: &Piece,
    world: &mut World,
    at: i64,
    cpu: &mut BTreeMap<(&'static str, String), f64>,
    fuel: &mut BTreeMap<String, Vec<f64>>,
    steps: &mut Vec<(String, f64)>,
) -> Result<(), String> {
    let mut rec = Record::default();
    rec.ns = Some(Vec::new());
    let began = Instant::now();
    world.run_through(at, &mut rec);
    let all = ms_since(began);
    if let Some(trap) = rec.traps.first() {
        return Err(format!("a logic item trapped in the window: {trap}"));
    }
    if rec.ns.as_ref().is_some_and(Vec::is_empty) && !rec.fuel.is_empty() {
        return Err(
            "this host steps the logic items at once, so no item's step time is measured".into(),
        );
    }
    for item in &piece.items {
        cpu.insert(("logic", item.id.clone()), 0.0);
    }
    let mut all_steps = 0.0;
    for (i, ns) in rec.ns.take().unwrap_or_default() {
        let ms = ns as f64 / 1e6;
        all_steps += ms;
        steps.push((piece.items[i].id.clone(), ms));
        *cpu.entry(("logic", piece.items[i].id.clone())).or_default() += ms;
    }
    cpu.insert(("module", "logic".into()), (all - all_steps).max(0.0));
    for (i, item) in piece.items.iter().enumerate() {
        let used = rec
            .fuel
            .get(&i)
            .map_or(0, |f| f.iter().map(|(_, f)| f).sum::<i64>());
        fuel.entry(item.id.clone()).or_default().push(used as f64);
    }
    Ok(())
}

fn cpu_rows(w: &Window, e: &deep_canvas::cost::Estimate) -> Vec<(f64, Option<f64>, Value)> {
    let frame = mean(&w.cpu);
    let share = |ms: f64| if frame > 0.0 { ms / frame } else { 0.0 };
    let module_saves = |module: &str| {
        let ops = e
            .by_op
            .iter()
            .filter(|(key, _)| key.split('.').next() == Some(module));
        ops.map(|(_, ms)| *ms).reduce(|a, b| a + b)
    };
    w.cpu_rows
        .iter()
        .map(|((kind, id), times)| {
            let cpu_ms = mean(times);
            let saves = match *kind {
                "logic" => e.items.iter().find(|i| &i.id == id).map(|i| i.cpu_ns / 1e6),
                _ => module_saves(id),
            };
            let mut row = json!({"kind": kind, "id": id, "cpu_ms": round(cpu_ms),
                                 "share": round(share(cpu_ms)), "saves_ms": saves.map(round)});
            if let Some(f) = w.fuel.get(id).filter(|_| *kind == "logic") {
                row["fuel"] = json!(median(f));
            }
            (cpu_ms, saves, row)
        })
        .collect()
}

fn rows(w: &Window, e: &deep_canvas::cost::Estimate, by_estimate: bool) -> Vec<Value> {
    let frame = mean(&w.gpu);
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
    let passes: Vec<(f64, Option<f64>, Value)> = w
        .passes
        .iter()
        .map(|(pass, times)| {
            let gpu_ms = mean(times);
            let items = charged.get(pass.as_str()).map(Vec::as_slice).unwrap_or_default();
            let saves = own.get(pass.as_str()).map(|ns| (ns + items.iter().map(|(_, n)| n).sum::<f64>()) / 1e6);
            let row = json!({"kind": "pass", "id": pass, "gpu_ms": round(gpu_ms), "share": round(share(gpu_ms)),
                             "saves_ms": saves.map(round)});
            (gpu_ms, saves, row)
        })
        .collect();
    let key = |m: f64, s: Option<f64>| if by_estimate { s.unwrap_or(0.0) } else { m };
    let ranked = |mut rows: Vec<(f64, Option<f64>, Value)>| {
        rows.sort_by(|a, b| key(b.0, b.1).total_cmp(&key(a.0, a.1)));
        rows.into_iter().map(|(_, _, r)| r)
    };
    let mut out: Vec<Value> = ranked(passes.clone())
        .chain(ranked(cpu_rows(w, e)))
        .collect();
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

fn track_hash(track: &[Value]) -> String {
    let bytes = serde_json::to_vec(track).unwrap_or_default();
    deep_canvas::canon::hex(&sha2::Sha256::digest(bytes))
}

fn samples(w: &Window) -> BTreeMap<(&'static str, String), Vec<f64>> {
    let passes = w
        .passes
        .iter()
        .map(|(id, v)| (("pass", id.clone()), v.clone()));
    passes.chain(w.cpu_rows.clone()).collect()
}

fn compared(before: &Window, after: &Window) -> Vec<Value> {
    let (was, now) = (samples(before), samples(after));
    let zeros = |n: usize| vec![0.0; n];
    let mut keys: Vec<&(&str, String)> = was.keys().chain(now.keys()).collect();
    keys.sort();
    keys.dedup();
    let mut rows: Vec<(f64, Value)> = keys
        .into_iter()
        .map(|key| {
            let b = was
                .get(key)
                .cloned()
                .unwrap_or_else(|| zeros(before.cpu.len()));
            let a = now
                .get(key)
                .cloned()
                .unwrap_or_else(|| zeros(after.cpu.len()));
            let apart =
                quantile(&a, 0.95) < quantile(&b, 0.05) || quantile(&b, 0.95) < quantile(&a, 0.05);
            let before_ms = median(&b);
            (
                before_ms,
                json!({"kind": key.0, "id": key.1, "before_ms": round(before_ms),
                               "after_ms": round(median(&a)), "outside_spread": apart}),
            )
        })
        .collect();
    rows.sort_by(|x, y| y.0.total_cmp(&x.0));
    rows.into_iter().map(|(_, r)| r).collect()
}

fn frame_ms(v: &[f64]) -> Value {
    let mut ms = percentiles(v);
    ms["mean"] = json!(round(mean(v)));
    ms
}

fn percentiles(v: &[f64]) -> Value {
    json!({"p50": round(quantile(v, 0.5)), "p95": round(quantile(v, 0.95))})
}

fn mean(v: &[f64]) -> f64 {
    v.iter().sum::<f64>() / v.len().max(1) as f64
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

fn paged(out: &mut Value, cursor: usize) {
    let lists: Vec<(&str, Vec<Value>)> = ["rows", "against"]
        .into_iter()
        .filter_map(|k| Some((k, out.get_mut(k)?.as_array_mut().map(std::mem::take)?)))
        .collect();
    let len = lists.iter().map(|(_, l)| l.len()).max().unwrap_or(0);
    let room = PAGE_BYTES
        .saturating_sub(out.to_string().len() + r#","next":"""#.len() + len.to_string().len());
    let (mut end, mut size) = (cursor.min(len), 0);
    while end < len {
        let more: usize = lists
            .iter()
            .filter_map(|(_, l)| l.get(end))
            .map(|v| v.to_string().len() + 1)
            .sum();
        if size + more > room && end > cursor {
            break;
        }
        size += more;
        end += 1;
    }
    for (k, l) in lists {
        let page: Vec<Value> = l
            .into_iter()
            .skip(cursor)
            .take(end.saturating_sub(cursor))
            .collect();
        out[k] = json!(page);
    }
    if end < len {
        out["next"] = json!(end.to_string());
    }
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
            ..Window::default()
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

    fn played() -> Window {
        let mut w = window();
        w.cpu = vec![12.0, 12.0, 12.0];
        w.cpu_rows = BTreeMap::from([
            (("logic", "sorter".to_string()), vec![9.0, 8.0, 10.0]),
            (("logic", "ticker".to_string()), vec![0.5, 0.5, 0.5]),
            (("module", "scene3d".to_string()), vec![2.0, 2.0, 2.0]),
        ]);
        w.fuel = BTreeMap::from([
            ("sorter".to_string(), vec![900.0, 900.0, 900.0]),
            ("ticker".to_string(), vec![4.0, 4.0, 4.0]),
        ]);
        w
    }

    #[test]
    fn the_cpu_rows_rank_by_cpu_time_after_the_passes_with_the_logic_items_fuel() {
        let mut e = estimate();
        e.items.push(ItemCost {
            id: "sorter".into(),
            cpu_ns: 0.4e6,
            gpu_ns: 0.0,
            bytes: 0.0,
        });
        e.by_op.push(("scene3d.mesh".into(), 1.25));
        let r = rows(&played(), &e, false);
        let ids: Vec<&str> = r.iter().map(|r| r["id"].as_str().unwrap()).collect();
        assert_eq!(
            ids,
            [
                "cheap.but.slow",
                "dear.but.fast",
                "sorter",
                "scene3d",
                "ticker",
                "plane",
                "box"
            ]
        );
        assert_eq!(
            r[2],
            json!({"kind": "logic", "id": "sorter", "cpu_ms": 9.0, "share": 0.75, "saves_ms": 0.4, "fuel": 900.0})
        );
        assert_eq!(r[3]["saves_ms"], 1.25);
        assert_eq!(r[4]["saves_ms"], Value::Null);
    }

    #[test]
    fn a_module_row_carries_no_fuel() {
        let r = rows(&played(), &estimate(), false);
        let scene = r.iter().find(|r| r["id"] == "scene3d").unwrap();
        assert_eq!(scene["kind"], "module");
        assert!(scene.get("fuel").is_none(), "{scene}");
    }

    #[test]
    fn against_a_revision_without_a_pass_reads_it_outside_the_spread_and_the_rest_inside() {
        let mut before = played();
        before.passes.insert("veil".into(), vec![3.0, 3.2, 2.9]);
        let mut after = played();
        after.passes.get_mut("cheap.but.slow").unwrap().reverse();
        let rows = compared(&before, &after);
        let veil = rows.iter().find(|r| r["id"] == "veil").unwrap();
        assert_eq!(
            veil,
            &json!({"kind": "pass", "id": "veil", "before_ms": 3.0, "after_ms": 0.0, "outside_spread": true})
        );
        let moved: Vec<&Value> = rows
            .iter()
            .filter(|r| r["outside_spread"] == true)
            .collect();
        assert_eq!(moved, [veil]);
        assert_eq!(rows[0]["id"], "sorter");
    }

    #[test]
    fn a_window_against_itself_reads_nothing_outside_the_spread() {
        let rows = compared(&played(), &played());
        assert_eq!(rows.len(), 5);
        assert!(
            rows.iter().all(|r| r["outside_spread"] == false),
            "{rows:?}"
        );
    }

    #[test]
    fn a_step_that_slows_beyond_both_runs_spread_reads_outside_it() {
        let mut after = played();
        after
            .cpu_rows
            .insert(("logic", "sorter".into()), vec![10.5, 11.0, 12.0]);
        let rows = compared(&played(), &after);
        let sorter = rows.iter().find(|r| r["id"] == "sorter").unwrap();
        assert_eq!(sorter["outside_spread"], true, "{sorter}");
        assert_eq!(sorter["after_ms"], 11.0);
    }

    #[test]
    fn two_tracks_hash_apart_and_one_track_hashes_the_same() {
        let press = json!({"t": 0, "control": "jump", "value": 1});
        assert_eq!(
            track_hash(std::slice::from_ref(&press)),
            track_hash(std::slice::from_ref(&press))
        );
        assert_ne!(track_hash(&[press]), track_hash(&[]));
        assert_eq!(track_hash(&[]).len(), 64);
    }

    fn many(n: usize) -> Value {
        let row = |i: usize| json!({"kind": "logic", "id": format!("item{i:03}"), "cpu_ms": 0.123_456_789, "share": 0.012_345_678, "saves_ms": 0.0, "fuel": 1234.0});
        json!({"rev": 1, "status": "MEASURED", "rows": (0..n).map(row).collect::<Vec<_>>(),
               "against": (0..n).map(row).collect::<Vec<_>>()})
    }

    #[test]
    fn a_reply_past_a_page_keeps_its_first_rows_under_the_page_and_names_the_next() {
        let mut out = many(120);
        paged(&mut out, 0);
        assert!(
            out.to_string().len() <= PAGE_BYTES,
            "{} bytes",
            out.to_string().len()
        );
        let n = out["rows"].as_array().unwrap().len();
        assert!(n > 0 && n < 120, "{n} rows");
        assert_eq!(out["against"].as_array().unwrap().len(), n);
        assert_eq!(out["rows"][0]["id"], "item000");
        assert_eq!(out["next"], n.to_string());
    }

    #[test]
    fn following_next_reads_every_row_once_and_the_last_page_names_none() {
        let mut seen = Vec::new();
        let mut cursor = 0;
        loop {
            let mut out = many(120);
            paged(&mut out, cursor);
            assert!(out.to_string().len() <= PAGE_BYTES);
            seen.extend(
                out["rows"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|r| r["id"].clone()),
            );
            match out["next"].as_str() {
                Some(next) => cursor = next.parse().unwrap(),
                None => break,
            }
        }
        let all: Vec<Value> = (0..120).map(|i| json!(format!("item{i:03}"))).collect();
        assert_eq!(seen, all);
    }

    #[test]
    fn a_reply_that_fits_a_page_names_no_next() {
        let mut out = many(3);
        paged(&mut out, 0);
        assert_eq!(out["rows"].as_array().unwrap().len(), 3);
        assert!(out.get("next").is_none(), "{out}");
    }

    #[test]
    fn a_frames_mean_is_what_the_rows_of_an_item_that_rests_add_up_to() {
        let row = |kind, id: &str, ms: [f64; 4]| ((kind, id.to_string()), ms.to_vec());
        let rests = Window {
            cpu_rows: BTreeMap::from([
                row("logic", "tick", [1.0, 1.0, 0.0, 0.0]),
                row("module", "scene3d", [0.2; 4]),
            ]),
            cpu: vec![1.2, 1.2, 0.2, 0.2],
            ..Window::default()
        };
        let rows = cpu_rows(&rests, &Estimate::default());
        let sum: f64 = rows.iter().map(|(ms, ..)| ms).sum();
        let frame = frame_ms(&rests.cpu);
        assert!((sum - 0.7).abs() < 1e-9, "{sum}");
        assert_eq!(frame, json!({"p50": 1.2, "p95": 1.2, "mean": 0.7}));
    }

    #[test]
    fn a_window_no_clock_can_reach_is_no_request() {
        let asked = |window: u64| {
            let c = json!({"of": {"t": "0s"}, "at": "step", "window": window});
            request(c.as_object().expect("a call"))
        };
        assert_eq!(asked(120).expect("two seconds")["window"], 120);
        assert_eq!(asked(1 << 63), None, "past a signed count of frames");
        assert_eq!(asked(1 << 50), None, "past the last flick");
    }

    #[test]
    fn percentiles_read_the_median_and_the_ninety_fifth() {
        let v: Vec<f64> = (1..=100).map(f64::from).collect();
        assert_eq!(percentiles(&v), json!({"p50": 51.0, "p95": 95.0}));
    }
}
