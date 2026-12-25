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
use crate::physics::kept;
use crate::played::{frame_form, reads, with_track};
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
        let (doc, motion) = self.frame_of(play, at);
        std::mem::swap(self.programs.get_mut(), programs);
        cpu.insert(("module", "motion".into()), ms_since(began));
        let began = Instant::now();
        let frame = self
            .evaluate3d_held(&doc, at, play.size, motion)
            .map_err(|u| format!("the frame at {at} wasn't evaluated: {} {}", u.code, u.path))?;
        drop(doc);
        cpu.insert(("module", "scene3d".into()), ms_since(began));
        Ok(Posed::Scene(Box::new(frame)))
    }

    fn frame_of<'p>(&self, play: &'p Play, at: i64) -> (Cow<'p, Value>, Option<Arc<Program>>) {
        let shown = frame_form(&play.doc, at);
        let (posed, motion) = self.posed3d(&shown, at, play.size);
        (posed.map_or(shown, Cow::Owned), motion)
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
mod tests {
    use std::path::Path;

    use super::*;
    use deep_canvas::cost::{Estimate, ItemCost};
    use deep_logic::track::Entry;

    const DOC: &str = "01JC5876W00000000000000001";

    fn on_a_hub<T>(root: &Path, calls: Vec<Value>, then: impl FnOnce(&mut Hub<'_>) -> T) -> T {
        let full = crate::BuildSet::Full;
        let sealed = crate::assemble(full, crate::modules(full))
            .seal()
            .expect("the shipped set seals");
        let startup = crate::tests::startup_of(sealed);
        let line = json!({
            "evidence": root,
            "sessions": {"s": {"thread": "t", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
            "panels": {"main": {"rect": [0, 0, 1200, 800]}},
            "docs": {DOC: {"panel": "main"}},
            "calls": calls,
        });
        let (_, scenario) = crate::read_line(&line.to_string()).expect("a scenario");
        let mut hub = Hub::new(&scenario, &startup);
        for reply in hub.run_calls() {
            assert_eq!(reply["outcome"], "presented", "{reply}");
        }
        then(&mut hub)
    }

    #[test]
    fn a_world_and_the_logic_beside_it_end_as_the_bake_and_the_won_game_do() {
        let root = std::env::temp_dir().join(format!("deep-5876-fires-{}", std::process::id()));
        let program = include_bytes!("../gallery/physics_04_breakout.wasm");
        crate::evidence::put(&root, program).expect("the program");
        let bricks: Value =
            serde_json::from_str(include_str!("../gallery/physics_04_breakout.json"))
                .expect("the example");
        let track = [
            json!({"t": 87 * STEP, "control": "move", "value": 1.46, "writer": "you", "player": 1, "seq": 0}),
        ];
        let show = json!({"call": "deep_show", "session": "s", "doc": DOC, "document": bricks});
        let (baked, hash, arrays) = on_a_hub(&root, vec![show], |hub| {
            let baked = hub.physics_bake(&crate::physics::Bake {
                doc: DOC.into(),
                world: "court".into(),
                track: track.to_vec(),
            });
            let (_, doc) = hub.query_doc(DOC, None).expect("the shown revision");
            let play = hub
                .cost_play(&doc, &track, 3_600 * STEP, 3_600 * STEP)
                .expect("the game plays to its end");
            let (piece, game, _) = play.logic.expect("the game's logic");
            let arrays = crate::picks::arrays_of(&game, &piece);
            (baked, play.worlds[0].live.hash(), arrays)
        });
        std::fs::remove_dir_all(&root).ok();
        let inputs = baked["inputs"].as_array().expect("the bake's inputs");
        assert!(
            inputs.iter().any(|i| i["from"] == "logic:game"),
            "the game fires into the court: {inputs:?}"
        );
        let hashes = baked["step_hashes"].as_array().expect("the step hashes");
        assert_eq!(hashes.last(), Some(&json!(hash)));
        assert_eq!(
            (&arrays["game.bricks"], &arrays["game.won"]),
            (&json!([0]), &json!([1])),
            "the game reads the contacts that clear its wall"
        );
    }

    fn falling() -> Value {
        let item = |id: &str, order: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": order, "kind": kind, "params": params});
        let mut ball = item(
            "ball",
            "a1",
            "mark.sphere@1",
            json!({"size": [0.2, 0.2, 0.2], "paint": {"fill": {"role": "ink"}}}),
        );
        ball["at"] = json!({"pos": [0, 2, 0]});
        json!({"format": 1, "profile": "scene", "title": "Falling", "description": "A ball that falls.",
            "size": [320, 180], "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
            "requires": {"modules": {"scene3d": "^1"}},
            "items": {"ball": ball, "cam": item("cam", "a0", "camera@1",
                json!({"projection": "perspective", "position": [0, 1, 8], "target": [0, 1, 0], "fov": 40}))},
            "worlds": {"drop": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
                "backend": {"name": "rapier3d", "version": "=0.36.1"},
                "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
                "contact_materials": {"m": {"density": 100}}, "shapes": {"ball": {"kind": "sphere", "radius": 0.1}},
                "bodies": {"ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}], "pose": {"pos": [0, 2, 0]}}},
                "outputs": {"fell": {"from": "ball", "read": "pose", "to": "items/ball/at"}}}}})
    }

    #[test]
    fn a_frame_draws_a_body_where_its_worlds_steps_leave_it() {
        let root = std::env::temp_dir().join(format!("deep-5876-moved-{}", std::process::id()));
        let at = 30 * STEP;
        let (doc, motion) = on_a_hub(&root, Vec::new(), |hub| {
            let play = hub
                .cost_play(&falling(), &[], at - STEP, at)
                .expect("the ball falls");
            let (doc, motion) = hub.frame_of(&play, at);
            (
                doc.into_owned(),
                motion.expect("the scene's motion compiles"),
            )
        });
        std::fs::remove_dir_all(&root).ok();
        let mut state = motion.state();
        motion.evaluate(at, eval::Validity::Full, &mut state);
        let items = eval::items(doc.as_object().expect("the frame's form"), &motion, &state);
        let drawn = items["ball"]["at"]["pos"][1].as_f64().expect("a height");
        let fallen = 9.81 * 0.5 * 0.5 / 2.0;
        assert!(
            (drawn - (2.0 - fallen)).abs() < 0.06,
            "half a second down from 2 m: {drawn}"
        );
    }

    #[test]
    fn a_frame_shows_the_tracks_toggle_and_leaves_out_an_entry_of_no_control() {
        let root = std::env::temp_dir().join(format!("deep-5876-toggle-{}", std::process::id()));
        let mut lidded = falling();
        lidded["controls"] = json!({"lid": {"kind": "toggle", "class": "document", "label": "Lid", "role": "switch",
            "default": true, "binds": ["items/ball/visible"]}});
        let entry = |t: i64, control: &str, value: Value| json!({"t": t, "control": control, "value": value, "writer": "you", "player": 1, "seq": 0});
        let track = [
            json!({"t": 0, "profile": {"best": 3}}),
            entry(10 * STEP, "lid", json!(false)),
        ];
        let [before, after] = on_a_hub(&root, Vec::new(), |hub| {
            let play = hub
                .cost_play(&lidded, &track, 0, 10 * STEP)
                .expect("the entry nothing reads is left out");
            [9 * STEP, 10 * STEP].map(|at| hub.frame_of(&play, at).0["items"]["ball"].clone())
        });
        std::fs::remove_dir_all(&root).ok();
        assert_eq!(before["visible"], true, "before the entry: {before}");
        assert_eq!(after["visible"], false, "from the entry on: {after}");
    }

    fn following(path: &str) -> Value {
        json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
            "contact_materials": {"m": {"density": 100}}, "shapes": {"slab": {"kind": "box", "half": [1, 0.1, 1]}},
            "bodies": {"paddle": {"kind": "kinematic", "shapes": [{"shape": "slab", "contact_material": "m"}],
                "pose": {"pos": [0, 2, 0]}, "follow": path}}})
    }

    #[test]
    fn a_world_that_follows_what_another_world_moves_is_refused_by_name() {
        let root = std::env::temp_dir().join(format!("deep-5876-follows-{}", std::process::id()));
        let followed = |item: &str| {
            let mut doc = falling();
            doc["items"]["handle"] = json!({"id": "handle", "name": "handle", "order": "a2", "kind": "mark.box@1",
                "params": {"size": [0.1, 0.1, 0.1], "paint": {"fill": {"role": "ink"}}}, "parent": "ball"});
            doc["worlds"]["hall"] = following(&format!("items/{item}/at/pos"));
            doc
        };
        let mut still = followed("handle");
        still["items"]["ball"]["at"] = json!({"pos": [0, 2.1, 0]});
        still["worlds"]["drop"]["bodies"]["ball"]["kind"] = json!("static");
        still["worlds"]["drop"]["bodies"]["ball"]["pose"] = json!({"pos": [0, 2.1, 0]});
        let [moved, ridden, still] = on_a_hub(&root, Vec::new(), |hub| {
            [followed("ball"), followed("handle"), still]
                .map(|doc| hub.cost_play(&doc, &[], STEP, 30 * STEP).err())
        });
        std::fs::remove_dir_all(&root).ok();
        for why in [moved, ridden] {
            let why = why.expect("a follower isn't stepped");
            assert!(why.starts_with("world hall reads other values"), "{why}");
        }
        assert_eq!(still, None, "the ball the paddle follows never moves");
    }

    #[test]
    fn a_followed_pose_is_the_same_however_its_turn_is_written() {
        let pose = |x: f64, turn: [f64; 3]| json!({"values": [[[x, 2.0, 0.0, turn[0], turn[1], turn[2]]]]});
        let still = pose(0.0, [0.0, 120.0, 0.0]);
        assert!(alike(&still, &pose(0.0, [180.0, 60.0, 180.0])));
        assert!(!alike(&still, &pose(0.0, [0.0, 121.0, 0.0])), "a degree on");
        assert!(!alike(&still, &pose(0.01, [180.0, 60.0, 180.0])), "1 cm on");
        let motor = |turn: f64| json!({"values": [[[turn]]]});
        assert!(
            !alike(&motor(120.0), &motor(60.0)),
            "one angle a motor reads"
        );
    }

    const COUNTS_PRESSES: &str = "0061736d0100000001050160017e0003030200000504010101010617047f004180080b7f004180100b7f0141000b7f0141000b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a290202000b2400230241016a240223034180082802006a2403418010230236020041881023033602000b0028046e616d65020e020001000473656564010100016b07110202057374657073030770726573736573";

    const EMITS_ITS_PRESSES: &str = "0061736d0100000001050160017e0003030200000504010101010618047f004180080b7f004180100b7f004180180b7f0141000b073a06066d656d6f727902000872656164735f61740300097772697465735f6174030108656d6974735f6174030204696e69740000047374657000010a220202000b1d00230341016a240341801023033602004180184180082802003602000b";

    fn counting(root: &Path) -> Value {
        running(root, COUNTS_PRESSES)
    }

    fn running(root: &Path, program: &str) -> Value {
        let program: Vec<u8> = (0..program.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&program[i..i + 2], 16).expect("hex"))
            .collect();
        let program = crate::evidence::put(root, &program).expect("the program");
        json!({"format": 1, "profile": "board", "title": "Presses", "description": "A press counter.",
            "size": [64, 36], "transport": {"span": "2s", "frame_rate": [60, 1]}, "seed": 533,
            "markers": {"start": {"kind": "stage", "name": "Start", "t": "0s"}},
            "controls": {"press": {"kind": "press", "class": "document", "label": "Press", "role": "button"}},
            "rewind": {"stops": "counter.steps", "depth": 8},
            "items": {"counter": {"id": "counter", "kind": "logic@1", "name": "Counter", "order": "a1", "params": {
                "program": program, "step_rate": 60, "clock": "on_input", "reads": ["press"],
                "writes": {"steps": {"type": "i32"}, "presses": {"type": "i32"}}}}}})
    }

    fn pressed(frame: i64) -> Value {
        json!({"t": frame * STEP, "seq": 0, "control": "press", "value": 1, "writer": "you", "player": 1})
    }

    fn back_two(frame: i64) -> Value {
        json!({"t": frame * STEP, "seq": 0, "rewind": {"to": {"stop": 2}}, "writer": "you", "player": 1})
    }

    fn led(mut doc: Value, driver: Value) -> Value {
        doc["items"]["lead"] = json!({"id": "lead", "name": "lead", "order": "a2", "kind": "mark.box@1",
            "params": {"size": [0.1, 0.1, 0.1], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 0, 0]}});
        doc["drivers"] = json!({"up": driver});
        doc["items"]["counter"]["params"]["reads"] = json!(["press", "lab.walker.grounded"]);
        doc["worlds"] = json!({"lab": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 8, "particles": 0},
            "contact_materials": {"m": {"density": 100}},
            "shapes": {"capsule": {"kind": "capsule", "half_height": 0.6, "radius": 0.3}, "slab": {"kind": "box", "half": [1, 0.1, 1]}},
            "bodies": {
                "paddle": {"kind": "kinematic", "shapes": [{"shape": "slab", "contact_material": "m"}],
                    "pose": {"pos": [0, 0, 0]}, "follow": "items/lead/at/pos"},
                "walker": {"kind": "character", "shapes": [{"shape": "capsule", "contact_material": "m"}],
                    "pose": {"pos": [0, 1.01, 0]}, "character": {"platform": {"carry": false}}}},
            "outputs": {"stands": {"from": "walker", "read": "grounded"}}}});
        doc
    }

    fn last_standing(entries: &[Entry]) -> (i64, Option<f64>) {
        let stands = |e: &&Entry| e.control == "lab.walker.grounded";
        let last = entries.iter().rev().find(stands).expect("a reading");
        (last.t, last.to_json()["value"].as_f64())
    }

    #[test]
    fn logic_reads_worlds_that_its_own_events_have_not_moved_as_its_bake_does() {
        let root = std::env::temp_dir().join(format!("deep-5876-emits-{}", std::process::id()));
        let drops = json!({"target": "items/lead/at/pos/1", "expr": "-10 * min(1, count(h))",
            "vars": {"h": {"list": "counter.occurrences"}}, "fallback": 0});
        let mut doc = led(running(&root, EMITS_ITS_PRESSES), drops);
        doc["items"]["counter"]["params"]["emits"] = json!({"hit": {}});
        doc["controls"]["hop"] = doc["controls"]["press"].clone();
        doc["worlds"]["lab"]["inputs"] =
            json!({"hop": {"kind": "jump", "targets": ["walker"], "on": {"control": "hop"}}});
        let play = on_a_hub(&root, Vec::new(), |hub| {
            hub.cost_play(&doc, &[pressed(40)], 0, 10 * STEP)
                .expect("the window ends before the press")
        });
        std::fs::remove_dir_all(&root).ok();
        let hits = play.doc["occurrences"]["counter.occurrences"].as_array();
        assert_eq!(hits.map(Vec::len), Some(1), "the press emits one event");
        let (t, stands) = last_standing(&play.logic.expect("the counter").2);
        assert_eq!(stands, Some(1.0), "still on its floor, read last at {t}");
    }

    #[test]
    fn a_window_plays_the_branch_its_frames_ran_on_and_none_a_rewind_falls_inside() {
        let root = std::env::temp_dir().join(format!("deep-5876-rewind-{}", std::process::id()));
        let doc = counting(&root);
        let mut track = [24, 36, 48, 60, 72].map(pressed);
        track[3] = back_two(60);
        let show = json!({"call": "deep_show", "session": "s", "doc": DOC, "document": doc});
        let [before, inside, after] = on_a_hub(&root, vec![show], |hub| {
            hub.track_call(DOC, Some(&track));
            let track = hub.played_track(DOC);
            [[50, 59], [58, 65], [80, 90]].map(|[until, end]| {
                let play = hub.cost_play(&doc, &track, until * STEP, end * STEP)?;
                let (piece, world, _) = play.logic.expect("the counter");
                let arrays = crate::picks::arrays_of(&world, &piece);
                let drawn = play.doc["track"].as_array().map_or(0, Vec::len);
                Ok::<_, String>((arrays["counter.presses"].clone(), drawn))
            })
        });
        std::fs::remove_dir_all(&root).ok();
        assert_eq!(before, Ok((json!([3]), 4)), "three presses had run");
        assert_eq!(
            after,
            Ok((json!([2]), 2)),
            "back to one press, and one more"
        );
        let why = inside.expect_err("no one play shows both sides of a rewind");
        assert!(why.starts_with("the rewind at flick"), "{why}");
    }

    #[test]
    fn a_rewind_no_step_has_taken_before_the_window_blocks_it_where_logic_steps() {
        let root = std::env::temp_dir().join(format!("deep-5876-untaken-{}", std::process::id()));
        let mut slow = counting(&root);
        let mut plain = slow.clone();
        slow["items"]["counter"]["params"]["step_rate"] = json!(10);
        plain["items"] = json!({});
        plain["rewind"].take();
        let track = [pressed(24), pressed(36), pressed(48), back_two(61)];
        let [slow, plain] = on_a_hub(&root, Vec::new(), |hub| {
            [slow, plain].map(|doc| hub.cost_play(&doc, &track, 62 * STEP, 65 * STEP).err())
        });
        std::fs::remove_dir_all(&root).ok();
        let why = slow.expect("the rewind is still to come");
        assert!(why.starts_with("the rewind at flick"), "{why}");
        assert_eq!(plain, None, "with no logic item nothing is rewound");
    }

    #[test]
    fn a_play_that_waits_steps_as_far_past_its_span_as_its_last_entry() {
        let root = std::env::temp_dir().join(format!("deep-5876-waits-{}", std::process::id()));
        let doc = counting(&root);
        let ends = on_a_hub(&root, Vec::new(), |hub| {
            [pressed(24), pressed(180)].map(|entry| {
                let play = hub.cost_play(&doc, &[entry], 150 * STEP, 160 * STEP);
                play.expect("the counter plays").logic_end
            })
        });
        std::fs::remove_dir_all(&root).ok();
        assert_eq!(ends, [120 * STEP - 1, 300 * STEP - 1]);
    }

    #[test]
    fn a_rewind_still_to_come_moves_no_end_and_refuses_the_frames_that_wait_for_it() {
        let root = std::env::temp_dir().join(format!("deep-5876-later-{}", std::process::id()));
        let mut doc = counting(&root);
        doc["items"]["counter"]["params"]["clock"] = json!("fixed");
        let track = [pressed(60), back_two(180)];
        let [within, past] = on_a_hub(&root, Vec::new(), |hub| {
            [[100, 119], [125, 155]].map(|[until, end]| {
                let play = hub.cost_play(&doc, &track, until * STEP, end * STEP);
                play.map(|play| play.logic_end)
            })
        });
        std::fs::remove_dir_all(&root).ok();
        assert_eq!(within, Ok(120 * STEP - 1), "the document's own end");
        let why = past.expect_err("a play that waits for the rewind steps on to it");
        assert!(why.starts_with("the frames after flick"), "{why}");
    }

    fn lifted(root: &Path, height: &str) -> Value {
        let mut doc = counting(root);
        doc["controls"]["lift"] = json!({"kind": "slider", "class": "document", "label": "Lift", "range": [0, 1], "default": 0});
        let driver = json!({"target": "items/lead/at/pos/1", "expr": height, "vars": {"v": "controls/lift/value"}});
        led(doc, driver)
    }

    fn lifted_then_back() -> [Value; 2] {
        let mut lift = pressed(40);
        lift["control"] = json!("lift");
        let mut back = back_two(60);
        back["rewind"] = json!({"to": {"step": 0}});
        [lift, back]
    }

    #[test]
    fn after_a_rewind_logic_reads_the_worlds_its_bake_stepped() {
        let root = std::env::temp_dir().join(format!("deep-5876-dropped-{}", std::process::id()));
        let doc = lifted(&root, "-10 * v");
        let entries = on_a_hub(&root, Vec::new(), |hub| {
            let play = hub.cost_play(&doc, &lifted_then_back(), 70 * STEP, 80 * STEP);
            play.expect("the counter plays").logic.expect("its logic").2
        });
        std::fs::remove_dir_all(&root).ok();
        let (t, stands) = last_standing(&entries);
        assert!(
            t > 40 * STEP && stands == Some(0.0),
            "the floor it stood on dropped at 40: {stands:?} at {t}"
        );
    }

    #[test]
    fn logic_steps_as_far_as_its_bake_where_a_worlds_last_reading_is_past_the_span() {
        let root = std::env::temp_dir().join(format!("deep-5876-reading-{}", std::process::id()));
        let mut doc = counting(&root);
        doc["transport"]["span"] = json!("1.01s");
        doc["items"]["counter"]["params"]["clock"] = json!("fixed");
        doc["items"]["counter"]["params"]["reads"] = json!(["lab.walker.yaw"]);
        doc["worlds"] = json!({"lab": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 8, "particles": 0},
            "contact_materials": {"m": {"density": 100}},
            "shapes": {"capsule": {"kind": "capsule", "half_height": 0.6, "radius": 0.3}},
            "bodies": {"walker": {"kind": "character", "shapes": [{"shape": "capsule", "contact_material": "m"}],
                "pose": {"pos": [0, 1, 0]}, "character": {}}},
            "outputs": {"turn": {"from": "walker", "read": "yaw"}}}});
        let play = on_a_hub(&root, Vec::new(), |hub| {
            hub.cost_play(&doc, &[], 0, STEP).expect("the walk plays")
        });
        std::fs::remove_dir_all(&root).ok();
        assert_eq!(play.logic_end, 712_656_000 - 1, "the document's own end");
        let steps = play.doc["arrays"]["counter.steps"]["steps"].as_array();
        let baked = steps.and_then(|s| s.last()).expect("a baked step");
        assert_eq!(baked["step"], play.logic_end / STEP, "{baked}");
    }

    #[test]
    fn a_world_that_follows_what_a_rewound_control_moved_is_timed_as_its_bake_ran() {
        let root = std::env::temp_dir().join(format!("deep-5876-lifted-{}", std::process::id()));
        let mut doc = lifted(&root, "v");
        doc["items"]["counter"]["params"]["reads"] = json!(["press"]);
        doc["worlds"] = json!({"hall": following("items/lead/at/pos")});
        let play = on_a_hub(&root, Vec::new(), |hub| {
            hub.cost_play(&doc, &lifted_then_back(), 70 * STEP, 80 * STEP)
        });
        std::fs::remove_dir_all(&root).ok();
        let play = play.expect("its bake read the move the rewind closed");
        assert_eq!(
            play.doc["track"],
            json!([]),
            "and its frames draw none of it"
        );
    }

    #[test]
    fn a_world_of_a_document_with_no_end_is_refused_by_name() {
        let root = std::env::temp_dir().join(format!("deep-5876-open-{}", std::process::id()));
        let spans = [json!("open"), json!("auto"), json!(0), Value::Null];
        let refused = on_a_hub(&root, Vec::new(), |hub| {
            spans.map(|span| {
                let mut doc = falling();
                match span {
                    Value::Null => doc["transport"] = json!({"frame_rate": [60, 1]}),
                    span => doc["transport"]["span"] = span,
                }
                hub.cost_play(&doc, &[], STEP, 30 * STEP).err()
            })
        });
        std::fs::remove_dir_all(&root).ok();
        for why in refused {
            let why = why.expect("its bake steps no world");
            assert!(why.starts_with("world drop has no end"), "{why}");
        }
    }

    #[test]
    fn a_world_that_steps_at_a_logic_items_rate_is_refused_by_name() {
        let root = std::env::temp_dir().join(format!("deep-5876-slowed-{}", std::process::id()));
        let doc = json!({
            "transport": {"span": "4s", "frame_rate": [60, 1]}, "items": {},
            "worlds": {"lab": {"kind": "physics.world@1",
                "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
                "shapes": {"ball": {"kind": "sphere", "radius": 0.5}}, "contact_materials": {"m": {"density": 100}},
                "bodies": {"ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}]}}}},
            "time_remaps": {"slow": {"target": "lab", "map": {"logic": {"rate": "rules.rate"}}}}});
        let mut settled = doc.clone();
        settled["arrays"] = json!({"rules.rate": {"type": "f64", "count": 1, "every": STEP, "linear": false,
            "steps": [{"step": 0, "changed": [[0, 1]], "values": [[0, [0.25]]]}]}});
        let refused = on_a_hub(&root, Vec::new(), |hub| {
            hub.worlds_played(&doc, &settled, &[], [STEP; 2]).err()
        });
        std::fs::remove_dir_all(&root).ok();
        let why = refused.expect("a slowed world isn't timed");
        assert!(
            why.contains("world lab steps at a logic item's rate"),
            "{why}"
        );
    }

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
