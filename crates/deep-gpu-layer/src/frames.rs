//! The `frames` call (README: Calls): a scene's frames on a virtual clock in the window. Each
//! frame the render thread draws scene frame n into a free slot; the clock waits for the GPU (off
//! the UI thread), then the window presents it in the view over the page. And `render`: a
//! canonical render, an export's frame or a snapshot, which never uses a settling frame.

use std::collections::BTreeSet;
use std::sync::mpsc;
use std::time::{Duration, Instant};

use deep_gpu::device::Backend;
use deep_gpu::encode::Encode;
#[cfg(feature = "test-pool")]
use deep_gpu::encode::Finish;
use deep_gpu::failed::{PlantedBuffer, Status};
use deep_gpu::ring::Mark;
use deep_gpu::surface::Path;
use deep_gpu::view::{DrawTimes, FrameFailed, Ui};
use image::ImageEncoder as _;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::window::Card;
use crate::worker::WORKERS;
use crate::{refused, App, Planted};

/// Planted timing faults (#3617): omit the largest part, or sleep 2 ms in encode on the pool.
pub const PLANTED: [&str; 8] = [
    "leaves_out_part",
    "sleeps_in_encode",
    "trusts_work_done",
    "reads_ignoring_status",
    "reads_last_buffer_only",
    "reads_fence_only",
    "poll_stops_at_first_unfinished",
    "frees_abandoned_at_once",
];

pub fn hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

#[derive(Clone, Debug)]
pub enum Capture {
    None,
    Every,
    Frames(BTreeSet<u64>),
}

impl Capture {
    pub fn wants(&self, n: u64) -> bool {
        match self {
            Capture::None => false,
            Capture::Every => true,
            Capture::Frames(f) => f.contains(&n),
        }
    }
}

#[derive(Clone, Debug)]
pub struct Args {
    pub scene: String,
    pub from: u64,
    pub count: u64,
    pub path: Option<Path>,
    pub layer: bool,
    pub card: Option<Card>,
    pub capture: Capture,
    pub window_hash: bool,
    pub resize: bool,
    pub lose_at: Option<u64>,
    pub fences: bool,
    pub timings: bool,
    pub workers: usize,
    #[cfg(feature = "test-pool")]
    pub pool: Option<Finish>,
    /// Hash each slot (off for the conformance runs that only read the fences or the times).
    pub hash: bool,
    /// The planted allocator (#1413, test-faults): slot allocations at a new size to fail.
    pub fail_resize: u32,
    pub plant_buffers: Vec<(u64, Vec<PlantedBuffer>)>,
    pub over_limit_at: Option<u64>,
}

fn plants_of(call: &Value) -> Result<Vec<(u64, Vec<PlantedBuffer>)>, Value> {
    let Some(plants) = call.get("plant_buffers").filter(|p| !p.is_null()) else {
        return Ok(Vec::new());
    };
    if !cfg!(feature = "test-faults") {
        return Err(refused(
            "bad_input",
            "plant_buffers is a test-faults build's",
        ));
    }
    let status = |s: &Value| match s.as_str() {
        Some("completed") => Some(Status::Completed),
        Some("error") => Some(Status::Error),
        Some("running") => Some(Status::Running),
        _ => None,
    };
    let buffer = |b: &Value| {
        let statuses = match &b["status"] {
            Value::Array(list) => list.iter().map(status).collect::<Option<Vec<_>>>()?,
            one => vec![status(one)?],
        };
        let label = b["label"].as_str()?.to_string();
        (!statuses.is_empty()).then_some(PlantedBuffer { label, statuses })
    };
    let plant = |p: &Value| {
        let buffers = p["buffers"].as_array()?.iter().map(buffer);
        Some((p["frame"].as_u64()?, buffers.collect::<Option<Vec<_>>>()?))
    };
    plants
        .as_array()
        .and_then(|plants| plants.iter().map(plant).collect::<Option<Vec<_>>>())
        .ok_or_else(|| {
            refused(
                "bad_input",
                "plant_buffers is [{frame, buffers: [{label, status}]}], each status completed, error or running, or a list of them",
            )
        })
}

fn over_limit_of(given: bool) -> Result<(), Value> {
    if given && !cfg!(feature = "test-faults") {
        return Err(refused(
            "bad_input",
            "the over-limit pass is a test-faults build's",
        ));
    }
    Ok(())
}

impl Args {
    pub fn new(scene: &str, count: u64) -> Args {
        Args {
            scene: scene.to_string(),
            from: 0,
            count,
            path: None,
            layer: true,
            card: None,
            capture: Capture::None,
            window_hash: false,
            resize: false,
            lose_at: None,
            fences: false,
            timings: false,
            workers: WORKERS,
            #[cfg(feature = "test-pool")]
            pool: None,
            hash: true,
            fail_resize: 0,
            plant_buffers: Vec::new(),
            over_limit_at: None,
        }
    }

    fn parse(call: &Value) -> Result<Args, Value> {
        let scene = call["scene"]
            .as_str()
            .ok_or_else(|| refused("bad_input", "no scene"))?;
        let mut a = Args::new(scene, 0);
        a.from = call["from"].as_u64().unwrap_or(0);
        a.path = match call["path"].as_str() {
            None => None,
            Some("zero_copy") => Some(Path::ZeroCopy),
            Some("copy") => Some(Path::Copy),
            Some(_) => return Err(refused("bad_input", "path is zero_copy or copy")),
        };
        a.layer = call["layer"].as_bool().unwrap_or(true);
        a.card = card_of(call);
        a.capture = match &call["capture"] {
            Value::String(s) if s == "every" => Capture::Every,
            Value::Array(f) => Capture::Frames(f.iter().filter_map(Value::as_u64).collect()),
            _ => Capture::None,
        };
        a.window_hash = call["window_hash"].as_bool().unwrap_or(false);
        a.resize = call["resize"].as_bool().unwrap_or(false);
        a.lose_at = call["lose_device_at"].as_u64();
        if let Some(n) = call["fail_resize"].as_u64() {
            if !cfg!(feature = "test-faults") {
                return Err(refused("bad_input", "fail_resize is a test-faults build's"));
            }
            a.fail_resize = u32::try_from(n).unwrap_or(u32::MAX);
        }
        a.plant_buffers = plants_of(call)?;
        a.over_limit_at = call["over_limit_at"].as_u64();
        over_limit_of(a.over_limit_at.is_some())?;
        a.fences = call["fences"].as_bool().unwrap_or(false);
        a.timings = call["timings"].as_bool().unwrap_or(false);
        a.hash = call["hash"].as_bool().unwrap_or(true);
        a.workers = call["workers"]
            .as_u64()
            .map_or(WORKERS, |w| w.clamp(1, 64) as usize);
        if call.get("pool").is_some_and(|p| !p.is_null()) {
            #[cfg(feature = "test-pool")]
            {
                a.pool = Some(match call["pool"]["order"].as_str() {
                    Some("reverse") => Finish::Reverse,
                    Some("seeded") => Finish::Seeded(call["pool"]["seed"].as_u64().unwrap_or(0)),
                    _ => return Err(refused("bad_input", "pool order is reverse or seeded")),
                });
            }
            #[cfg(not(feature = "test-pool"))]
            return Err(refused(
                "bad_input",
                "the test pool is in test-pool builds only",
            ));
        }
        Ok(a)
    }
}

pub struct Frame {
    pub frame: u64,
    /// Whether the view drew this frame into a slot, and the frame its view shows after it
    /// (#1413); `false` and `None` with no view.
    pub drawn: bool,
    pub shown_frame: Option<u64>,
    pub size: [u32; 2],
    pub path: Path,
    pub pixel_hash: Option<String>,
    pub settling: bool,
    pub window: Option<String>,
    pub window_hash: Option<String>,
    /// The capture's RGBA pixels, kept when the caller asked for them.
    pub image: Option<image::RgbaImage>,
    /// Whether the capture is blank or black, as the blank guard reads it.
    pub blank: Option<bool>,
    pub handoff_ms: Option<f64>,
    pub ui_ms: Option<f64>,
    pub draw_ms: Option<f64>,
    pub draw_parts_ms: Option<[f64; 4]>,
    pub omits_part: bool,
    pub encodes: Option<Vec<Encode>>,
    /// The device it drew on, and every scene pipeline it drew with the epoch of the device that
    /// compiled it (#140).
    pub device_epoch: u64,
    pub pipelines: Vec<(String, u64)>,
    pub over_limit_ms: Option<f64>,
}

impl Frame {
    fn json(&self) -> Value {
        let mut f = json!({
            "frame": self.frame,
            "drawn": self.drawn,
            "shown_frame": self.shown_frame,
            "size": self.size,
            "path": self.path.name(),
            "pixel_hash": self.pixel_hash,
            "settling": self.settling,
            "device_epoch": self.device_epoch,
            "pipelines": self.pipelines.iter().map(|(key, epoch)| json!({"key": key, "device_epoch": epoch})).collect::<Vec<_>>(),
        });
        let o = f.as_object_mut().expect("an object");
        if let Some(w) = &self.window {
            o.insert("window".into(), json!(w));
        }
        if let Some(w) = &self.window_hash {
            o.insert("window_hash".into(), json!(w));
        }
        if let Some(t) = self.handoff_ms {
            o.insert("handoff_ms".into(), json!(t));
        }
        if let Some(t) = self.over_limit_ms {
            o.insert("over_limit_ms".into(), json!(t));
        }
        if let Some(t) = self.ui_ms {
            o.insert("ui_ms".into(), json!(t));
        }
        if let Some(t) = self.draw_ms {
            o.insert("draw_ms".into(), json!(t));
        }
        if let Some([encode, submit, gpu, wait]) = self.draw_parts_ms {
            let entries = [
                ("encode", encode),
                ("submit", submit),
                ("gpu", gpu),
                ("wait", wait),
            ];
            let drop_idx = self.omits_part.then(|| {
                entries
                    .iter()
                    .enumerate()
                    .max_by(|(_, a), (_, b)| a.1.total_cmp(&b.1))
                    .map_or(0, |(i, _)| i)
            });
            let mut map = serde_json::Map::new();
            for (i, (k, v)) in entries.into_iter().enumerate() {
                if drop_idx != Some(i) {
                    map.insert(k.into(), json!(v));
                }
            }
            o.insert("draw_parts_ms".into(), Value::Object(map));
        }
        if let Some(e) = &self.encodes {
            let list: Vec<Value> = e.iter().map(|e| json!({"layer": e.layer, "completed": e.completed, "submitted": e.submitted})).collect();
            o.insert("encodes".into(), json!(list));
        }
        f
    }
}

pub struct Run {
    pub frames: Vec<Frame>,
    pub marks: Vec<Mark>,
    pub losses: u64,
    pub buffer_errors: Vec<FrameFailed>,
}

/// The fence record in the README's words: `render`, `gpu_done`, `show`, `gpui_done`, `release`.
pub fn fences(marks: &[Mark]) -> Vec<Value> {
    let mut out = Vec::new();
    for m in marks {
        let e = match *m {
            Mark::Drawn { frame, slot } => json!({"event": "render", "slot": slot, "frame": frame}),
            Mark::GpuDone { frame, slot } => {
                json!({"event": "gpu_done", "slot": slot, "frame": frame})
            }
            Mark::Shown { .. } => continue,
            Mark::Sampled {
                frame,
                slot,
                buffer,
            } => json!({"event": "show", "slot": slot, "frame": frame, "cb": buffer.to_string()}),
            Mark::Completed { buffer, .. } => {
                json!({"event": "gpui_done", "cb": buffer.to_string()})
            }
            Mark::Released { slot } => json!({"event": "release", "slot": slot}),
            Mark::Abandoned { frame, slot } => {
                json!({"event": "abandon", "slot": slot, "frame": frame})
            }
            Mark::Dropped { .. } | Mark::Skipped { .. } => continue,
        };
        out.push(e);
    }
    for (seq, e) in out.iter_mut().enumerate() {
        e.as_object_mut()
            .expect("an object")
            .insert("seq".into(), json!(seq));
    }
    out
}

type Answer = (Drawn, Duration, Vec<FrameFailed>);

/// What the render thread answers for one frame.
enum Drawn {
    Shown {
        settling: bool,
        pixel_hash: Option<String>,
        handoff: Duration,
        draw: Option<DrawTimes>,
        encodes: Vec<Encode>,
        device_epoch: u64,
        pipelines: Vec<(String, u64)>,
    },
    /// The device was lost while it drew.
    Lost,
    /// Its slot's storage couldn't be made on a healthy device: nothing drawn, the slot given
    /// back, and the next frame tries again (#1413).
    Failed,
}

#[cfg(target_os = "macos")]
fn ledger() -> (u64, u64, u64) {
    let l = deep_shell::ui::gpu_ledger::read();
    (l.committed, l.completed, l.gpu_ns)
}
#[cfg(not(target_os = "macos"))]
fn ledger() -> (u64, u64, u64) {
    (0, 0, 0)
}

/// Waits (off the GPU layer's UI budget) until every GPUI frame command buffer completed.
/// A call's `card`: the shell's question card in its slot (`{question, options: [{label}], rect}`).
pub(crate) fn card_of(call: &Value) -> Option<Card> {
    call.get("card").filter(|c| c.is_object()).map(|c| Card {
        question: c["question"].as_str().unwrap_or_default().to_string(),
        options: c["options"]
            .as_array()
            .map(|o| {
                o.iter()
                    .filter_map(|x| x["label"].as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default(),
        rect: {
            let r: Vec<f32> = c["rect"]
                .as_array()
                .map(|r| r.iter().map(|v| v.as_f64().unwrap_or(0.) as f32).collect())
                .unwrap_or_default();
            [0, 1, 2, 3].map(|i| r.get(i).copied().unwrap_or(0.))
        },
    })
}

pub(crate) fn gpui_idle() {
    let started = Instant::now();
    loop {
        let (committed, completed, _) = ledger();
        if completed >= committed || started.elapsed() > Duration::from_secs(2) {
            return;
        }
        std::thread::sleep(Duration::from_micros(50));
    }
}

/// The session for the call's scene and handoff: made on the render thread, its side watched for
/// GPUI's surface reports.
fn session_ui(app: &mut App, key: &str, path: Path, workers: usize) -> Result<Ui, Value> {
    let scene = app.scene(key)?;
    let k = key.to_string();
    let ui = app
        .worker
        .run(move |state| state.session(&k, scene, path, workers).map(|s| s.view.ui()))
        .map_err(|e| refused("no_session", e))?;
    if !app.watched.get(key).is_some_and(|w| w.is(&ui)) {
        if let Some(old) = app.watched.insert(key.to_string(), ui.clone()) {
            crate::window::unwatch(&old);
        }
        crate::window::watch(&ui);
    }
    Ok(ui)
}

/// The GPU time of GPUI's frame of the window without the view: what a frame costs with no handoff.
pub(crate) fn baseline_ns(app: &mut App) -> u64 {
    let mut samples = Vec::new();
    for _ in 0..9 {
        gpui_idle();
        let (_, _, before) = ledger();
        if let Some(w) = app.window.as_ref() {
            w.present(&mut app.cx);
        }
        gpui_idle();
        let (_, _, after) = ledger();
        samples.push(after.saturating_sub(before));
    }
    samples.sort_unstable();
    samples[samples.len() / 2]
}

pub fn drive(
    app: &mut App,
    out: &str,
    args: &Args,
    keep: &dyn Fn(u64) -> bool,
) -> Result<Run, Value> {
    let scene = app.scene(&args.scene)?;
    let explicit = args.path.is_some();
    let path = args.path.unwrap_or(app.decision.path);
    let scale = if explicit {
        1.
    } else {
        app.decision.internal_scale
    };
    let ui = if args.layer {
        Some(session_ui(app, &args.scene, path, args.workers)?)
    } else {
        None
    };
    #[cfg(feature = "test-pool")]
    {
        let finish = args.pool.unwrap_or(deep_gpu::encode::Finish::AsDone);
        app.worker.run(move |state| {
            if let Some(s) = state.current() {
                s.view.pool_mut().finish_in(finish);
            }
        });
    }
    app.window(scene.window)?;
    let waits = app.planted == Some(Planted::WaitsOnGpu);
    {
        let w = app.window.as_ref().expect("opened above");
        let mut p = w.paint.borrow_mut();
        p.page = scene.page.clone();
        p.view = scene.view;
        p.size = scene.size;
        p.ui = None;
        p.card = args.card.clone();
        p.waits_on_gpu = waits;
        p.overlays.clear();
        p.pairs_newest = false;
    }
    let baseline = if args.timings && args.layer {
        baseline_ns(app)
    } else {
        0
    };
    if let Some(ui) = &ui {
        ui.record(false);
        ui.take_record();
        ui.record(true);
        app.window.as_ref().expect("opened").paint.borrow_mut().ui = Some(ui.clone());
    }
    if args.layer {
        let (key, fail, leaves, sleeps, timings) = (
            args.scene.clone(),
            args.fail_resize,
            app.planted == Some(Planted::ResizeLeavesRendering),
            app.planted == Some(Planted::Named("sleeps_in_encode")),
            args.timings,
        );
        let plants = args.plant_buffers.clone();
        let jobs = args
            .over_limit_at
            .map(|n| vec![(n, crate::over_limit::job())])
            .unwrap_or_default();
        app.worker.run(move |state| {
            if let Some(s) = state.sessions.get_mut(&key) {
                s.view.fail_resizes(fail);
                s.view.plant_buffers(plants);
                s.view.plant_jobs(jobs);
                s.view.record_timings(timings);
                s.sleeps_in_encode
                    .store(sleeps, std::sync::atomic::Ordering::Relaxed);
                if leaves {
                    s.view.plant_resize_leaves_rendering();
                }
            }
        });
    }
    let omits_part = app.planted == Some(Planted::Named("leaves_out_part"));
    let noop = app.backend == Backend::Noop;
    let mut run = Run {
        frames: Vec::new(),
        marks: Vec::new(),
        losses: 0,
        buffer_errors: Vec::new(),
    };
    for n in args.from..args.from + args.count {
        let size = scene.size_at(n, args.resize);
        let mut frame = Frame {
            frame: n,
            drawn: false,
            shown_frame: None,
            size,
            path,
            pixel_hash: None,
            settling: false,
            window: None,
            window_hash: None,
            image: None,
            blank: None,
            handoff_ms: None,
            ui_ms: None,
            draw_ms: None,
            draw_parts_ms: None,
            omits_part,
            encodes: None,
            device_epoch: 0,
            pipelines: Vec::new(),
            over_limit_ms: None,
        };
        let mut render_handoff = Duration::ZERO;
        let mut presented = false;
        if args.layer {
            let slot_size = size.map(|v| ((f64::from(v) * scale).round() as u32).max(1));
            let lose = args.lose_at == Some(n);
            let key = args.scene.clone();
            let hash = args.hash && !noop;
            let timings = args.timings;
            let (submitted_tx, submitted_rx) = if waits {
                let (tx, rx) = mpsc::channel::<()>();
                (Some(tx), Some(rx))
            } else {
                (None, None)
            };
            let answer = app.worker.send(move |state| -> Result<Answer, String> {
                let s = state.sessions.get_mut(&key).ok_or("no session")?;
                s.view.resize(slot_size);
                let mut waits = 0;
                let drawn = loop {
                    match s.view.render(n) {
                        Ok(Some(d)) => break d,
                        Ok(None) => s.view.wait_free(&mut waits)?,
                        Err(_) if !s.view.device().is_lost() => {
                            return Ok((Drawn::Failed, Duration::ZERO, Vec::new()))
                        }
                        Err(e) => return Err(e),
                    }
                };
                let submitted = Instant::now();
                if let Some(tx) = submitted_tx {
                    let _ = tx.send(());
                }
                if lose {
                    s.view.lose_device();
                }
                let done = s.view.wait_done(drawn.slot);
                let waited = submitted.elapsed();
                let failures = s.view.take_failed_frames();
                if !done {
                    return Ok((Drawn::Lost, waited, failures));
                }
                if s.view.failure(drawn.slot).is_some() {
                    return Ok((Drawn::Failed, waited, failures));
                }
                let device_epoch = s.view.device().epoch;
                let pipelines = s
                    .installed
                    .lock()
                    .map(|i| i.drawn.clone())
                    .unwrap_or_default();
                let handoff = s
                    .view
                    .times(drawn.slot)
                    .map_or(Duration::ZERO, |t| t.handoff());
                let draw = if timings {
                    s.view.resolve_gpu_time(drawn.slot);
                    s.view.draw_times(drawn.slot)
                } else {
                    None
                };
                let pixel_hash = hash
                    .then(|| s.view.read(drawn.slot).map(|b| hex(&b)))
                    .flatten();
                let shown = Drawn::Shown {
                    settling: drawn.settling,
                    pixel_hash,
                    handoff,
                    draw,
                    encodes: drawn.encodes,
                    device_epoch,
                    pipelines,
                };
                Ok((shown, waited, failures))
            });
            if let Some(rx) = submitted_rx {
                // The planted UI thread presents as soon as the frame is submitted, and its paint
                // waits on the frame's fence.
                let _ = rx.recv_timeout(deep_gpu::wait::CALL_LIMIT);
                let w = app.window.as_ref().expect("opened");
                w.paint.borrow_mut().size = size;
                w.present(&mut app.cx);
                presented = true;
            }
            let answer = answer
                .and_then(|answer| app.worker.answer(&answer))
                .map_err(|e| refused("no_render", e))?;
            let (drawn, waited, failures) = answer.map_err(|e| refused("render_failed", e))?;
            run.buffer_errors.extend(failures);
            if args.over_limit_at == Some(n) {
                frame.over_limit_ms = Some(waited.as_secs_f64() * 1e3);
            }
            match drawn {
                Drawn::Lost => {
                    run.losses += 1;
                    continue;
                }
                Drawn::Failed => {}
                Drawn::Shown {
                    settling,
                    pixel_hash,
                    handoff,
                    draw,
                    encodes,
                    device_epoch,
                    pipelines,
                } => {
                    frame.drawn = true;
                    frame.settling = settling;
                    frame.device_epoch = device_epoch;
                    frame.pipelines = pipelines;
                    frame.pixel_hash = pixel_hash;
                    render_handoff = handoff;
                    if let Some(d) = draw {
                        let ms = |t: Duration| t.as_secs_f64() * 1e3;
                        frame.draw_ms = Some(ms(d.total));
                        frame.draw_parts_ms = Some([
                            ms(d.parts.encode),
                            ms(d.parts.submit),
                            ms(d.parts.gpu),
                            ms(d.parts.wait),
                        ]);
                    }
                    #[cfg(feature = "test-pool")]
                    if args.pool.is_some() {
                        frame.encodes = Some(encodes.clone());
                    }
                    let _ = encodes;
                }
            }
        }
        let w = app.window.as_ref().expect("opened");
        if !presented {
            w.paint.borrow_mut().size = size;
            w.present(&mut app.cx);
        }
        frame.shown_frame = ui.as_ref().and_then(deep_gpu::view::Ui::shown_frame);
        let ui_time =
            w.paint.borrow().ui_time + ui.as_ref().map_or(Duration::ZERO, |u| u.take_committed());
        if args.capture.wants(n) || args.window_hash || keep(n) {
            let image = w
                .capture(&mut app.cx)
                .map_err(|e| refused("no_capture", e))?;
            frame.window_hash = Some(hex(image.as_raw()));
            frame.blank = Some(crate::compare::blank_rgba(image.as_raw()));
            if args.capture.wants(n) {
                let mut png = Vec::new();
                image::codecs::png::PngEncoder::new_with_quality(
                    &mut png,
                    image::codecs::png::CompressionType::Fast,
                    image::codecs::png::FilterType::Sub,
                )
                .write_image(
                    image.as_raw(),
                    image.width(),
                    image.height(),
                    image::ExtendedColorType::Rgba8,
                )
                .map_err(|e| refused("no_capture", e.to_string()))?;
                let name = hex(&png);
                std::fs::write(std::path::Path::new(out).join(format!("{name}.png")), &png)
                    .map_err(|e| refused("not_written", e.to_string()))?;
                frame.window = Some(name);
            }
            if keep(n) {
                frame.image = Some(image);
            }
        }
        if let Some(ui) = &ui {
            if args.timings {
                gpui_idle();
            }
            let marks = ui.take_record();
            if args.timings {
                // The GPU time GPUI's frame spent beyond the window's own: the composite of the slot.
                let cb = marks.iter().find_map(|m| match m {
                    Mark::Sampled {
                        frame: f, buffer, ..
                    } if *f == n => Some(*buffer),
                    _ => None,
                });
                let gpu = cb
                    .and_then(|cb| {
                        marks.iter().find_map(|m| match m {
                            Mark::Completed { buffer, gpu_ns } if *buffer == cb => Some(*gpu_ns),
                            _ => None,
                        })
                    })
                    .unwrap_or(0)
                    .saturating_sub(baseline);
                frame.ui_ms = Some(ui_time.as_secs_f64() * 1e3);
                frame.handoff_ms =
                    Some((render_handoff + ui_time).as_secs_f64() * 1e3 + gpu as f64 / 1e6);
            }
            if args.fences {
                run.marks.extend(marks);
            }
        }
        run.frames.push(frame);
    }
    if let Some(ui) = &ui {
        if args.fences {
            gpui_idle();
            run.marks.extend(ui.take_record());
        }
        ui.record(false);
    }
    Ok(run)
}

pub fn call(app: &mut App, out: &str, call: &Value) -> Value {
    let mut args = match Args::parse(call) {
        Ok(a) => a,
        Err(e) => return e,
    };
    let scene = match app.scene(&args.scene) {
        Ok(s) => s,
        Err(e) => return e,
    };
    args.count = call["count"].as_u64().unwrap_or(scene.frames);
    match drive(app, out, &args, &|_| false) {
        Ok(run) => {
            let mut reply = json!({
                "frames": run.frames.iter().map(Frame::json).collect::<Vec<_>>(),
                "device_losses": run.losses,
                "buffer_errors": run.buffer_errors.iter().map(|f| json!({
                    "view": args.scene,
                    "frame": f.frame,
                    "buffer": f.buffer.label,
                    "poll": f.buffer.poll,
                })).collect::<Vec<_>>(),
            });
            if args.fences {
                reply["fences"] = json!(fences(&run.marks));
            }
            reply
        }
        Err(e) => e,
    }
}

/// `render`: frame n of the scene as a canonical render, an export's frame or a snapshot. It draws
/// in a session of its own, offscreen, and takes the first frame that doesn't report settling.
pub fn render(app: &mut App, out: &str, call: &Value) -> Value {
    let (Some(scene_path), Some(n)) = (call["scene"].as_str(), call["frame"].as_u64()) else {
        return refused("bad_input", "render takes a scene and a frame");
    };
    if !matches!(
        call["purpose"].as_str(),
        Some("canonical" | "export" | "snapshot")
    ) {
        return refused("bad_input", "purpose is canonical, export or snapshot");
    }
    let scene = match app.scene(scene_path) {
        Ok(s) => s,
        Err(e) => return e,
    };
    let plants = match plants_of(call) {
        Ok(p) => p,
        Err(e) => return e,
    };
    let over_limit = call["over_limit"].as_bool().unwrap_or(false);
    if let Err(e) = over_limit_of(over_limit) {
        return e;
    }
    let jobs = if over_limit {
        vec![(n, crate::over_limit::job())]
    } else {
        Vec::new()
    };
    let ignores_status = app.planted == Some(Planted::Named("reads_ignoring_status"));
    let noop = app.backend == Backend::Noop;
    let path = app.decision.path;
    let key = format!("canonical:{scene_path}");
    let out = out.to_string();
    let answer = app.worker.run(move |state| -> Result<Value, String> {
        let current = state.current.clone();
        let s = state.session(&key, scene, path, WORKERS)?;
        s.view.plant_buffers(plants);
        s.view.plant_jobs(jobs);
        let ui = s.view.ui();
        let mut answer = None;
        for _ in 0..10_000 {
            let drawn = loop {
                if let Some(d) = s.view.render(n)? {
                    break d;
                }
                ui.retire();
            };
            s.view.wait_done(drawn.slot);
            s.view.take_failed_frames();
            let failure = s.view.failure(drawn.slot).cloned();
            if let Some(buffer) = failure.filter(|_| !ignores_status) {
                let slot = drawn.slot;
                let message = FrameFailed {
                    frame: n,
                    slot,
                    buffer,
                }
                .describe(&key);
                answer = Some(json!({"code": "gpu_failed", "message": message}));
            } else if !drawn.settling {
                let bytes = match (noop, ignores_status) {
                    (true, _) => None,
                    (false, true) => s.view.read_ignoring_status(drawn.slot),
                    (false, false) => s.view.read(drawn.slot),
                };
                answer = Some(settled(&out, n, bytes, drawn.size));
            }
            ui.retire();
            if answer.is_some() {
                break;
            }
        }
        state.current = current;
        answer.ok_or_else(|| "the scene never settled".to_string())
    });
    answer.unwrap_or_else(|e| refused("never_settled", e))
}

fn settled(out: &str, frame: u64, bytes: Option<Vec<u8>>, size: [u32; 2]) -> Value {
    let pixel_hash = bytes.as_deref().map(hex);
    let mut reply =
        json!({"frame": frame, "pixel_hash": pixel_hash, "settling": false, "settled": true});
    if let Some(bytes) = &bytes {
        match crate::view3d_reply::write_final(out, bytes, size) {
            Ok(name) => reply["file"] = json!(format!("{name}.png")),
            Err(refusal) => return refusal,
        }
    }
    reply
}
