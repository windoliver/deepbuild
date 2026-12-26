use std::borrow::Cow;
use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Instant;

use deep_canvas_input::track::Track;
use deep_canvas_marks::scene::{self, Palette, Type};
use deep_canvas_motion::eval;
use deep_canvas_motion::program::Program;
use deep_canvas_physics::doc::Refusal;
use deep_canvas_physics::track::read;
use deep_canvas_scene3d::skinning::solve::from_euler_degrees;
use deep_canvas_scene3d::skinning::tracks::quat_angle;
use deep_gpu::others;
use deep_gpu::spans::Spans;
use deep_groups_render::frame2::Frames2;
use serde_json::{json, Map, Value};
use sha2::Digest;

use deep_logic::piece::Piece;
use deep_logic::world::{Record, World};
use deep_physics_rapier::runner::{Live, Run as Physics};
use deep_physics_rapier::scene::Scene;
use deep_play::derive::track_of;
use deep_play::logic::reach;
use deep_play::slowed::{copy_rates, Slowed};

use crate::hub::{flicks, Hub, Planted};
use crate::kit::lease::{GpuLease, Mode};
use crate::maps::Programs;
use crate::over3d::in_look;
use crate::physics::kept;
use crate::played::{frame_form, reads, with_track};
use crate::snapshot::Unfit;
use crate::stepped::steps_of;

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
const STILL: f64 = 1e-4;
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

struct Play {
    logic: Option<crate::logic::Played>,
    logic_end: i64,
    worlds: Vec<Stepping>,
    doc: Value,
    board: Option<Value>,
    size: [u16; 2],
}

struct Run {
    play: Play,
    board: Option<Board>,
    programs: Programs,
    began: Instant,
    window: Window,
}

struct Stepping {
    id: String,
    live: Live,
    last: u64,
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
                Some(held) => Some(held),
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
        let Some(last) = frames.and_then(|n| t.checked_add(n.checked_mul(step)?)) else {
            let why = "the window runs past the last flick".to_string();
            return said(&mut out, "BLOCKED", why);
        };
        let mut documents = vec![(rev, doc, track.as_slice())];
        documents.extend(
            against
                .as_ref()
                .map(|(r, d)| (*r, d, after_track.as_slice())),
        );
        let plays: Result<Vec<(u64, Play)>, String> = documents
            .into_iter()
            .map(|(rev, doc, track)| {
                let play = self.cost_play(doc, track, t - step, last);
                play.map(|play| (rev, play)).map_err(of_revision(rev))
            })
            .collect();
        let plays = match plays {
            Ok(plays) => plays,
            Err(why) => return said(&mut out, "BLOCKED", why),
        };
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
        let measured = self.measure(plays, t, step, window);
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
            .filter(|e| e.get("present").is_none())
            .collect()
    }

    fn measure(
        &mut self,
        plays: Vec<(u64, Play)>,
        t: i64,
        step: i64,
        window: u64,
    ) -> Result<Vec<Window>, String> {
        let mut runs = Vec::new();
        for (rev, play) in plays {
            let run = self.cost_run(play, t).map_err(of_revision(rev))?;
            runs.push((rev, run));
        }
        for k in 0..window as i64 {
            for (rev, run) in &mut runs {
                self.cost_frame(run, t + k * step)
                    .map_err(of_revision(*rev))?;
            }
        }
        Ok(runs.into_iter().map(|(_, run)| run.window).collect())
    }

    fn cost_run(&mut self, play: Play, t: i64) -> Result<Run, String> {
        let board = match &play.board {
            None => None,
            Some(written) => Some(self.board(written)?),
        };
        let mut programs = Programs::default();
        let cpu = &mut BTreeMap::new();
        let first = self.posed(&play, board.as_ref(), &mut programs, t, cpu)?;
        self.gpu_passes(first, board.as_ref(), t, play.size)?;
        Ok(Run {
            play,
            board,
            programs,
            began: Instant::now(),
            window: Window::default(),
        })
    }

    fn cost_play(
        &self,
        doc: &Value,
        track: &[Value],
        until: i64,
        end: i64,
    ) -> Result<Play, String> {
        let at = |e: &Value| e["t"].as_i64().unwrap_or(0);
        let rewinds = |e: &Value| e.get("rewind").is_some();
        let given = track;
        let track = track.iter().filter(|e| !rewinds(e) || at(e) <= end);
        let track = &track.cloned().collect::<Vec<Value>>()[..];
        let size = crate::snapshot::px([0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(1.0)));
        let written = self.expanded3d(doc).unwrap_or_else(|| doc.clone());
        let board = (!deep_canvas_scene3d::scene::has_3d(&written)).then_some(written);
        let (doc, _) = self.drawing_form(doc);
        let entries = track.iter().filter(|e| reads(&doc, e)).cloned();
        let mut doc = with_track(&doc, &entries.collect::<Vec<_>>());
        if doc.get("track").is_none() {
            doc["track"] = json!([]);
        }
        let drawn = self
            .baked_form(doc.clone(), track)
            .map_err(|v| format!("the document wasn't baked: {v}"))?;
        let mut logic = self
            .logic_of_baked(&drawn, track, &mut Record::default())
            .map_err(|v| format!("the logic items weren't played: {v}"))?;
        let closed = deep_canvas_media::doc::time(&drawn, drawn.pointer("/transport/span"));
        let read = deep_logic::track::entries_read_by_logic(&drawn);
        let ends = |track: &[Value]| reach(&drawn, &[track, &read[..]].concat()) - 1;
        let logic_end = match (closed, &logic) {
            (Some(span), Some(_)) if span > 0 => ends(track),
            _ => i64::MAX,
        };
        if logic_end < end.min(ends(given)) {
            let latest = given.iter().map(at).max().unwrap_or(0);
            return Err(format!(
                "the frames after flick {logic_end} wait for the rewind at flick {latest}, so the window isn't timed"
            ));
        }
        if let Some((_, world, _)) = &mut logic {
            world.run_through(until.min(logic_end), &mut Record::default());
            let taken = world.branches.taken;
            if let Some(back) = track.iter().filter(|e| rewinds(e)).nth(taken) {
                return Err(format!(
                    "the rewind at flick {} isn't taken before the window, and no one play shows both its sides",
                    at(back)
                ));
            }
        }
        let mut played = drawn.clone();
        played["track"] = doc["track"].clone();
        let worlds = self.worlds_played(&doc, &played, track, [until, end])?;
        Ok(Play {
            logic,
            logic_end,
            worlds,
            doc: drawn,
            board,
            size,
        })
    }

    fn worlds_played(
        &self,
        doc: &Value,
        settled: &Value,
        track: &[Value],
        [until, end]: [i64; 2],
    ) -> Result<Vec<Stepping>, String> {
        let planted = self.physics_planted();
        let physics = Physics::new(None)
            .expect("the unplanted runner")
            .planting(planted);
        let mut scene = self.sourced(doc).into_owned();
        copy_rates(settled, &mut scene);
        if let Some(fires) = settled.get("logic_fires") {
            scene["logic_fires"] = fires.clone();
        }
        let played = self.sourced(settled);
        let span =
            deep_canvas_media::doc::time(&scene, scene.pointer("/transport/span")).unwrap_or(0);
        let mut worlds = Vec::new();
        for (id, world) in scene["worlds"].as_object().into_iter().flatten() {
            if span <= 0 {
                return Err(format!(
                    "world {id} has no end to step to, as the document's span gives none above 0, so it isn't timed"
                ));
            }
            let mut live = physics
                .live(&json!({"scene": scene, "world": id}))
                .map_err(|e| format!("world {id} wasn't built to step: {e}"))?;
            let h = live.step_flicks();
            let steps = steps_of(&scene, world, span, h);
            if Slowed::of(&scene, id, live.world(), h, steps, planted).is_some() {
                return Err(format!(
                    "world {id} steps at a logic item's rate, which this read doesn't time"
                ));
            }
            let shown = steps.min(end.saturating_add(h - 1) / h);
            let seen = |form: &Value| {
                let read = Scene::read(form, id, live.world());
                read.map_or(Value::Null, |scene| scene.key_reads(shown as u64))
            };
            if !alike(&seen(&scene), &seen(&played)) {
                return Err(format!(
                    "world {id} reads other values once its scene is baked, so it isn't timed"
                ));
            }
            let refused =
                |r: Box<Refusal>| format!("world {id} refused its inputs: {} {}", r.code, r.path);
            let kept = kept(&scene, id, live.world(), track, planted).map_err(refused)?;
            let inputs = read(live.world(), &track_of(&kept), false).map_err(refused)?;
            live.inputs(inputs);
            let mut world = Stepping {
                id: id.clone(),
                live,
                last: steps as u64,
            };
            world_stepped(&mut world, until)?;
            worlds.push(world);
        }
        Ok(worlds)
    }

    fn cost_frame(&mut self, run: &mut Run, at: i64) -> Result<(), String> {
        let w = &mut run.window;
        let frame_began = Instant::now();
        let mut cpu: BTreeMap<(&'static str, String), f64> = BTreeMap::new();
        let mut steps = Vec::new();
        if let Some((piece, world, _)) = &mut run.play.logic {
            let at = at.min(run.play.logic_end);
            stepped(piece, world, at, &mut cpu, &mut w.fuel, &mut steps)?;
        }
        for world in &mut run.play.worlds {
            let ran = cpu.entry(("world", world.id.clone())).or_default();
            for ms in world_stepped(world, at)? {
                *ran += ms;
                steps.push(("world", world.id.clone(), ms));
            }
        }
        let (play, board) = (&run.play, run.board.as_ref());
        let posed = self.posed(play, board, &mut run.programs, at, &mut cpu)?;
        let cpu_ms = ms_since(frame_began);
        w.cpu.push(cpu_ms);
        let ts = frame_began.duration_since(run.began).as_secs_f64() * 1e6;
        w.spans
            .push(span(&format!("frame {at}"), "frame", ts, cpu_ms, 1));
        let mut step_at = ts;
        for (kind, id, ms) in steps {
            let mut ran = span(&id, "step", step_at, ms, 1);
            ran["args"] = json!({"id": id, "kind": kind});
            w.spans.push(ran);
            step_at += ms * 1e3;
        }
        for (row, ms) in cpu {
            w.cpu_rows.entry(row).or_default().push(ms);
        }
        let ms = self.gpu_passes(posed, run.board.as_ref(), at, run.play.size)?;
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
        play: &Play,
        board: Option<&Board>,
        programs: &mut Programs,
        at: i64,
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
        std::mem::swap(self.programs.get_mut(), programs);
        let framed = self.frame_of(play, at);
        std::mem::swap(self.programs.get_mut(), programs);
        let (doc, motion) =
            framed.map_err(|u| format!("the frame at {at} wasn't posed: {} {}", u.code, u.path))?;
        cpu.insert(("module", "motion".into()), ms_since(began));
        let began = Instant::now();
        let frame = self
            .evaluate3d_held(&doc, at, play.size, motion.as_deref())
            .map_err(|u| format!("the frame at {at} wasn't evaluated: {} {}", u.code, u.path))?;
        drop(doc);
        cpu.insert(("module", "scene3d".into()), ms_since(began));
        Ok(Posed::Scene(Box::new(frame)))
    }

    fn frame_of<'p>(
        &mut self,
        play: &'p Play,
        at: i64,
    ) -> Result<(Cow<'p, Value>, Option<Arc<Program>>), Unfit> {
        let shown = frame_form(&play.doc, at);
        let shown = match self.looks3d(&play.doc)? {
            Some(looks) => Cow::Owned(in_look(&shown, looks.shown(at))),
            None => shown,
        };
        let (posed, motion) = self.posed3d(&shown, (at, at), play.size);
        Ok((posed.map_or(shown, Cow::Owned), motion))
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

fn of_revision(rev: u64) -> impl Fn(String) -> String {
    move |why| format!("revision {rev}: {why}")
}

fn ms_since(began: Instant) -> f64 {
    began.elapsed().as_secs_f64() * 1e3
}

fn span(name: &str, cat: &str, ts: f64, ms: f64, tid: u32) -> Value {
    json!({"name": name, "cat": cat, "ph": "X", "ts": ts, "dur": ms * 1e3, "pid": 1, "tid": tid})
}

fn placed(read: &[Value]) -> Option<([f64; 3], [f64; 4])> {
    let read: Vec<f64> = read.iter().map(Value::as_f64).collect::<Option<_>>()?;
    match read[..] {
        [x, y, z, a, b, c] => Some(([x, y, z], from_euler_degrees([a, b, c]))),
        [x, y, z, a, b, c, d] => Some(([x, y, z], [a, b, c, d])),
        _ => None,
    }
}

fn alike(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Array(a), Value::Array(b)) => match (placed(a), placed(b)) {
            (Some((p, q)), Some((r, s))) => {
                p.iter().zip(r).all(|(p, r)| (p - r).abs() <= STILL) && quat_angle(q, s) <= STILL
            }
            _ => a.len() == b.len() && a.iter().zip(b).all(|(a, b)| alike(a, b)),
        },
        (Value::Object(a), Value::Object(b)) => {
            a.len() == b.len() && a.iter().all(|(k, a)| b.get(k).is_some_and(|b| alike(a, b)))
        }
        _ => match (a.as_f64(), b.as_f64()) {
            (Some(a), Some(b)) => (a - b).abs() <= STILL,
            _ => a == b,
        },
    }
}

fn world_stepped(world: &mut Stepping, at: i64) -> Result<Vec<f64>, String> {
    let Stepping { id, live, last } = world;
    let step = live.step_flicks();
    let mut each = Vec::new();
    while live.steps < *last && (live.steps as i64) * step < at {
        let began = Instant::now();
        live.step()
            .map_err(|e| format!("world {id} refused step {}: {e}", live.steps + 1))?;
        each.push(ms_since(began));
    }
    Ok(each)
}

fn stepped(
    piece: &Piece,
    world: &mut World,
    at: i64,
    cpu: &mut BTreeMap<(&'static str, String), f64>,
    fuel: &mut BTreeMap<String, Vec<f64>>,
    steps: &mut Vec<(&'static str, String, f64)>,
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
        steps.push(("logic", piece.items[i].id.clone(), ms));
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
                "world" => None,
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
mod tests;
