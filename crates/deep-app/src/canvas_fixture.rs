//! Issue #1485: `deep-app --canvas <scenario.json>` (tests/acceptance/1485/README.md), in no shipped build: the app's
//! canvas panel alone in the app's real window on this Mac's screen, not focused, with no hub and no record. From its
//! first frame it asks for a frame every vsync for the scenario's `run_ms`, and hands each revision to the panel as
//! `follow` hands the hub's (`present`, then a refresh) right after the first frame that starts at or after the
//! revision's `at_ms`. Every picture decode first keeps its thread busy for the scenario's `decode_ms`, the planted
//! decode, and `DEEP_CANVAS_PLANT=decodes_in_place` selects the merge base's decode on the UI thread, read only here.
//! It prints one line: each frame's start, the UI thread's CPU from it to the next frame's start and the pictures it
//! painted, and the frame each revision was handed over after.
//!
//! Issue #2494 (tests/acceptance/2494/README.md): each frame also gives the GPU-layer slots the panel painted in it
//! and the read-back buffers the app's device had made when it started. The first frame to start at or after each of
//! the scenario's `capture_ms` is captured under `out`: the window as the compositor received it, and each slot's own
//! bytes. `DEEP_CANVAS_PLANT=reads_every_frame_back` selects a view that reads every frame it draws back.

use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::show::Presented;

/// The planted decode, ms.
static DECODE_MS: AtomicU64 = AtomicU64::new(0);

static ON_ASK: AtomicBool = AtomicBool::new(false);

thread_local! {
    // cache: entries one per frame drawn in the scenario's run_ms, bytes each frame's start and painted slots
    static WINDOW_DRAWS: RefCell<Vec<(Instant, Vec<Value>)>> = const { RefCell::new(Vec::new()) };
    // cache: entries one per call on the hub's canvas in the scenario's run_ms, bytes each call and its reply
    static CALLS: RefCell<(Option<Instant>, Vec<Value>)> = const { RefCell::new((None, Vec::new())) };
}

pub(crate) fn running() -> bool {
    CALLS.with_borrow(|(start, _)| start.is_some())
}

pub(crate) fn called(sent: Instant, call: &Value, reply: Option<&Value>) {
    CALLS.with_borrow_mut(|(start, calls)| {
        let Some(start) = start else {
            return;
        };
        let at_ms = sent.saturating_duration_since(*start).as_secs_f64() * 1e3;
        calls.push(serde_json::json!({"at_ms": at_ms, "call": call["call"], "reply": reply}));
    });
}

fn calls_from(start: Instant) {
    CALLS.set((Some(start), Vec::new()));
}

fn calls() -> Vec<Value> {
    CALLS.with_borrow_mut(|(_, calls)| std::mem::take(calls))
}

pub(crate) fn pose(camera: &deep_canvas_scene3d::scene::Camera) -> Value {
    use deep_canvas::ops::{asin, atan2};
    let d = [0, 1, 2].map(|i| camera.eye[i] - camera.target[i]);
    let distance = d.iter().map(|v| v * v).sum::<f64>().sqrt();
    serde_json::json!({
        "position": camera.eye,
        "target": camera.target,
        "azimuth": atan2(d[0], d[2]).to_degrees(),
        "elevation": asin((d[1] / distance).clamp(-1.0, 1.0)).to_degrees(),
    })
}

#[cfg(target_os = "macos")]
struct NewFrames {
    out: PathBuf,
    shown: Option<u64>,
    reading: Option<usize>,
    files: Vec<Value>,
}

#[cfg(target_os = "macos")]
impl NewFrames {
    fn take_read(&mut self, drawing: usize) {
        use crate::gpu_view::take_frame;
        let Some(k) = self.reading else {
            take_frame();
            return;
        };
        match take_frame() {
            Some(image) => {
                let file = self.out.join(format!("window-{k}.png"));
                if image.save(&file).is_ok() {
                    let file = file.display().to_string();
                    self.files
                        .push(serde_json::json!({"frame": k, "file": file}));
                }
                self.reading = None;
            }
            None => self.reading = Some(drawing),
        }
    }
}

#[cfg(target_os = "macos")]
thread_local! {
    static NEW_FRAMES: RefCell<Option<NewFrames>> = const { RefCell::new(None) };
}

#[cfg(target_os = "macos")]
pub(crate) fn drew_window() {
    if ON_ASK.load(Ordering::Relaxed) {
        let k = WINDOW_DRAWS.with_borrow_mut(|draws| {
            draws.push((Instant::now(), Vec::new()));
            draws.len() - 1
        });
        NEW_FRAMES.with_borrow_mut(|n| n.as_mut().map(|n| n.take_read(k)));
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn painted_slot(layer: &str, view: &crate::scene_view::SceneView) {
    let Some(frame) = view.latched.filter(|_| ON_ASK.load(Ordering::Relaxed)) else {
        return;
    };
    let path = crate::scene_view::PATH.name();
    let slot = serde_json::json!({"layer": layer, "frame_seq": frame, "path": path,
                                  "t": view.drawn_at(frame).map(|(t, _)| t), "view_t": view.latched_at});
    let k = WINDOW_DRAWS.with_borrow_mut(|draws| {
        if let Some((_, slots)) = draws.last_mut() {
            slots.push(slot);
        }
        draws.len().saturating_sub(1)
    });
    NEW_FRAMES.with_borrow_mut(|n| {
        let Some(n) = n.as_mut().filter(|n| n.shown != Some(frame)) else {
            return;
        };
        n.shown = Some(frame);
        n.reading = Some(k);
        deep_shell::ui::layer_colorspace::read_next_frame();
    });
}

/// Whether `DEEP_CANVAS_PLANT` selects the merge base's decode on the UI thread.
pub(crate) fn in_place() -> bool {
    std::env::var("DEEP_CANVAS_PLANT").is_ok_and(|p| p == "decodes_in_place")
}

/// #2494: whether `DEEP_CANVAS_PLANT` selects the view that reads every frame it draws back.
#[cfg(target_os = "macos")]
pub(crate) fn reads_back() -> bool {
    std::env::var("DEEP_CANVAS_PLANT").is_ok_and(|p| p == "reads_every_frame_back")
}

#[cfg(target_os = "macos")]
fn planted(name: &str) -> bool {
    std::env::var("DEEP_CANVAS_PLANT").is_ok_and(|p| p == name)
}

#[cfg(target_os = "macos")]
pub(crate) fn view_plant() -> Option<&'static str> {
    let plant = std::env::var("DEEP_CANVAS_PLANT").ok()?;
    let plants = [
        "arms_every_refresh",
        "sleeps_past_valid_until",
        "waits_for_its_timer",
    ];
    plants.into_iter().find(|p| *p == plant)
}

#[cfg(target_os = "macos")]
pub(crate) fn keeps_own_clock() -> bool {
    planted("keeps_own_clock")
}

pub(crate) fn keeps_old_picture() -> bool {
    std::env::var("DEEP_CANVAS_PLANT").is_ok_and(|p| p == "keeps_old_picture")
}

pub(crate) fn drops_camera_from_shot_items() -> bool {
    std::env::var("DEEP_CANVAS_PLANT").is_ok_and(|p| p == "drops_camera_from_shot_items")
}

pub(crate) fn paints_nothing_for_the_layer() -> bool {
    std::env::var("DEEP_CANVAS_PLANT").is_ok_and(|p| p == "paints_nothing_for_the_layer")
}

pub(crate) fn records_nothing() -> bool {
    std::env::var("DEEP_CANVAS_PLANT").is_ok_and(|p| p == "paints_reason_records_nothing")
}

#[cfg(target_os = "macos")]
pub(crate) fn draws_default_look() -> bool {
    planted("draws_in_default_look")
}

#[cfg(target_os = "macos")]
pub(crate) fn drawn_look(mut look: Value) -> Value {
    if let Some(look) = look
        .as_object_mut()
        .filter(|_| planted("drops_color_transform"))
    {
        look.remove("color_transform");
    }
    look
}

#[cfg(target_os = "macos")]
pub(crate) fn draws_clean(plant: &str) -> bool {
    planted(plant)
}

#[cfg(target_os = "macos")]
pub(crate) fn draws_first_camera() -> bool {
    planted("draws_at_first_camera")
}

#[cfg(target_os = "macos")]
pub(crate) fn ignores_the_rate() -> bool {
    planted("ignores_the_rate")
}

#[cfg(target_os = "macos")]
pub(crate) fn leaves_insets_out() -> bool {
    planted("leaves_insets_out")
}

#[cfg(target_os = "macos")]
pub(crate) fn draws_items_at_zero() -> bool {
    planted("draws_items_at_zero")
}

#[cfg(target_os = "macos")]
fn files(folder: &Path, into: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(folder).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.is_dir() && entry.file_name() != "node_modules" {
            files(&path, into);
        } else if path.is_file() {
            into.push(path);
        }
    }
}

#[cfg(target_os = "macos")]
fn documents(folder: &Path, into: &mut Vec<PathBuf>) {
    let mut held = Vec::new();
    files(folder, &mut held);
    into.extend(
        held.into_iter()
            .filter(|p| p.extension().is_some_and(|e| e == "json")),
    );
}

#[cfg(target_os = "macos")]
fn by_hash(folder: &Path) -> std::collections::BTreeMap<String, PathBuf> {
    use sha2::{Digest, Sha256};
    let mut held = Vec::new();
    if planted("count_reads_json_assets_only") {
        documents(folder, &mut held);
    } else {
        files(folder, &mut held);
    }
    let hashed = |file: PathBuf| {
        let bytes = std::fs::read(&file).ok()?;
        Some((format!("{:x}", Sha256::digest(&bytes)), file))
    };
    held.into_iter().filter_map(hashed).collect()
}

#[cfg(target_os = "macos")]
pub fn count(tree: &Path) -> Value {
    let mut files = Vec::new();
    for folder in ["packs/examples", "tests/acceptance"] {
        documents(&tree.join(folder), &mut files);
    }
    files.sort();
    let mut counted = 0_u64;
    let mut refused = std::collections::BTreeMap::<String, Vec<String>>::new();
    let stores = std::cell::RefCell::new(std::collections::BTreeMap::new());
    for file in files {
        let read = std::fs::read(&file).ok();
        let Some(doc) = read.and_then(|b| serde_json::from_slice::<Value>(&b).ok()) else {
            continue;
        };
        if !doc.is_object() || !deep_canvas_scene3d::scene::has_3d(&doc) {
            continue;
        }
        counted += 1;
        let path = file.strip_prefix(tree).unwrap_or(&file);
        let depth = if path.starts_with("tests") { 3 } else { 2 };
        let beside = tree.join(path.components().take(depth).collect::<PathBuf>());
        let asset = |sha: &str| {
            let mut stores = stores.borrow_mut();
            let store = (stores.entry(beside.clone())).or_insert_with(|| by_hash(&beside));
            std::fs::read(store.get(sha)?).ok()
        };
        if let Some(why) = crate::scene_view::undrawn(doc, &asset) {
            let listed = refused.entry(why.recorded).or_default();
            listed.push(path.to_string_lossy().into_owned());
        }
    }
    serde_json::json!({"counted": counted, "refused": refused})
}

/// The planted decode: the thread decoding a picture stays busy for `decode_ms` first, spinning, never sleeping.
pub(crate) fn planted_decode() {
    let until = Instant::now() + Duration::from_millis(DECODE_MS.load(Ordering::Relaxed));
    while Instant::now() < until {
        std::hint::spin_loop();
    }
}

/// What a run draws: the evidence store, the window in points, the planted decode, how long it runs, how often it reads
/// the app's footprint (#1431) and each revision with the time it's handed over from.
pub struct Scenario {
    evidence: PathBuf,
    window: [f32; 2],
    decode_ms: u64,
    run_ms: f64,
    read_every_ms: Option<f64>,
    revisions: Vec<(f64, Presented)>,
    /// #2494: the times frames are captured from, and the folder their files go under.
    capture_ms: Vec<f64>,
    out: PathBuf,
    replies: Vec<(f64, Value)>,
    inputs: Vec<(f64, Value)>,
    follow: bool,
    on_ask: bool,
    resizes: Vec<(f64, [f32; 2])>,
    displays: Vec<(f64, f64)>,
    at_steps: Vec<(i64, Value)>,
    run_steps: Option<i64>,
    capture_steps: Vec<i64>,
}

pub(crate) fn opened(mut open: Value) -> Value {
    open["rows"] = true.into();
    open["plant"] = json!(std::env::var("DEEP_CANVAS_PLANT").ok());
    if open["plant"] == "records-in-memory" {
        open["saves"] = Value::Null;
    }
    open
}

impl Scenario {
    pub fn read(path: &Path) -> Result<Scenario, String> {
        let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
        let v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        let side = |i: usize| v["window"][i].as_f64().map(|n| n as f32);
        let revisions = (v["revisions"].as_array().into_iter().flatten())
            .map(|r| Some((r["at_ms"].as_f64()?, Presented::from_json(&r["presented"])?)))
            .collect::<Option<Vec<_>>>()
            .ok_or("each revision is {at_ms, presented}")?;
        Ok(Scenario {
            evidence: PathBuf::from(v["evidence"].as_str().ok_or("evidence is a folder")?),
            window: [side(0), side(1)]
                .map(|s| s.ok_or("window is [w, h]"))
                .into_iter()
                .collect::<Result<Vec<_>, _>>()?
                .try_into()
                .map_err(|_| "window is [w, h]")?,
            decode_ms: v["decode_ms"].as_u64().ok_or("decode_ms is ms")?,
            run_ms: v["run_ms"].as_f64().ok_or("run_ms is ms")?,
            read_every_ms: match &v["read_every_ms"] {
                Value::Null => None,
                every => Some(
                    every
                        .as_f64()
                        .filter(|ms| *ms > 0.0)
                        .ok_or("read_every_ms is ms")?,
                ),
            },
            revisions,
            capture_ms: (v["capture_ms"].as_array().into_iter().flatten())
                .filter_map(Value::as_f64)
                .collect(),
            out: PathBuf::from(v["out"].as_str().unwrap_or_default()),
            replies: (v["replies"].as_array().into_iter().flatten())
                .map(|r| Some((r["at_ms"].as_f64()?, r["reply"].clone())))
                .collect::<Option<Vec<_>>>()
                .ok_or("each reply is {at_ms, reply}")?,
            at_steps: (v["inputs"].as_array().into_iter().flatten())
                .filter_map(|i| Some((i["at_step"].as_i64()?, i["event"].clone())))
                .collect(),
            run_steps: v["run_steps"].as_i64(),
            capture_steps: (v["capture_steps"].as_array().into_iter().flatten())
                .filter_map(Value::as_i64)
                .collect(),
            inputs: (v["inputs"].as_array().into_iter().flatten())
                .filter(|i| i["at_step"].is_null())
                .map(|i| Some((i["at_ms"].as_f64()?, i["event"].clone())))
                .collect::<Option<Vec<_>>>()
                .ok_or("each input is {at_ms, event}")?,
            follow: v["follow"].as_bool().unwrap_or(false),
            on_ask: match v["draws"].as_str() {
                None | Some("every_vsync") => false,
                Some("on_ask") => true,
                Some(_) => return Err("draws is on_ask or every_vsync".into()),
            },
            resizes: (v["resizes"].as_array().into_iter().flatten())
                .map(|r| {
                    let side = |i: usize| Some(r["window"].get(i)?.as_f64()? as f32);
                    Some((r["at_ms"].as_f64()?, [side(0)?, side(1)?]))
                })
                .collect::<Option<Vec<_>>>()
                .ok_or("each resize is {at_ms, window: [w, h]}")?,
            displays: (v["displays"].as_array().into_iter().flatten())
                .map(|d| {
                    Some((
                        d["at_ms"].as_f64()?,
                        d["scale"].as_f64().filter(|s| *s > 0.0)?,
                    ))
                })
                .collect::<Option<Vec<_>>>()
                .ok_or("each display is {at_ms, scale}")?,
        })
    }
}

#[cfg(target_os = "macos")]
pub use live::run;

#[cfg(target_os = "macos")]
mod live {
    use std::collections::VecDeque;
    use std::path::PathBuf;
    use std::sync::atomic::Ordering;
    use std::time::Instant;

    use deep_shell::ui::layer_colorspace;
    use deep_shell::ui::*;
    use objc2_app_kit::{NSEvent, NSEventMask, NSView, NSWindowOcclusionState};
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    use serde_json::{json, Value};

    use super::{Scenario, DECODE_MS};
    use crate::show::{CanvasPanel, Presented};

    /// This thread's CPU time, in ms.
    fn thread_cpu_ms() -> f64 {
        // SAFETY: a zeroed timespec for clock_gettime to fill.
        let mut t: libc::timespec = unsafe { std::mem::zeroed() };
        unsafe { libc::clock_gettime(libc::CLOCK_THREAD_CPUTIME_ID, &mut t) };
        t.tv_sec as f64 * 1e3 + t.tv_nsec as f64 / 1e6
    }

    /// A run under way: the panel, the revisions not handed over yet, the first frame's start, the last frame's start
    /// with the UI thread's CPU and the device's read-back buffers then, and what it reports. #2494: the capture
    /// times not reached yet, the folder captures go under, and whether the last frame is being captured.
    struct Run {
        panel: Entity<CanvasPanel>,
        revisions: VecDeque<(f64, Presented)>,
        run_ms: f64,
        start: Instant,
        last: (f64, f64, u64),
        frames: Vec<Value>,
        handed: Vec<Value>,
        /// #1431: how often the app's footprint is read, when the next reading is due, and the readings.
        read_every: Option<f64>,
        read_next: f64,
        readings: Vec<Value>,
        captures: VecDeque<f64>,
        out: PathBuf,
        capturing: bool,
        replies: VecDeque<(f64, Value)>,
        inputs: VecDeque<(f64, Value)>,
        pointer: (Point<Pixels>, Option<MouseButton>),
        follows: bool,
        displays: VecDeque<(f64, f64)>,
        moved: Vec<Value>,
        at_steps: VecDeque<(i64, Value)>,
        run_steps: Option<i64>,
        capture_steps: VecDeque<i64>,
        capturing_steps: Vec<i64>,
        step_captures: Vec<Value>,
    }

    impl Run {
        /// #2494: the frame starting at `at` is captured when it is the first to start at or after a capture time:
        /// its drawable is read back as the window draws it.
        fn arm(&mut self, at: f64, step: Option<i64>) {
            while self.capture_steps.front().is_some_and(|n| step >= Some(*n)) {
                self.capturing_steps.extend(self.capture_steps.pop_front());
                self.capturing = true;
            }
            while self.captures.front().is_some_and(|due| *due <= at) {
                self.captures.pop_front();
                self.capturing = true;
            }
            if self.capturing {
                layer_colorspace::read_next_frame();
            }
        }
    }

    /// RGBA pixels written as a PNG: its path.
    fn png(file: PathBuf, rgba: Vec<u8>, [w, h]: [u32; 2]) -> Option<String> {
        image::RgbaImage::from_raw(w, h, rgba)?.save(&file).ok()?;
        Some(file.display().to_string())
    }

    pub fn run(scenario: Scenario, cx: &mut App) {
        DECODE_MS.store(scenario.decode_ms, Ordering::Relaxed);
        let [w, h] = scenario.window;
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds {
                origin: point(px(120.), px(120.)), // size-literal-exception: a #1485 check fixture, in no shipped build; review 2027-05-10
                size: size(px(w), px(h)),
            })),
            kind: WindowKind::PopUp,
            // It never takes the keyboard or the pointer, so nothing but its own frames redraws it.
            focus: false,
            show: false,
            ..Default::default()
        };
        let options = WindowOptions {
            inactive_frame_interval: options.inactive_frame_interval.filter(|_| !scenario.on_ask),
            ..options
        };
        let Scenario {
            evidence,
            revisions,
            run_ms,
            capture_ms,
            out,
            read_every_ms,
            replies,
            inputs,
            follow,
            on_ask,
            resizes,
            displays,
            at_steps,
            run_steps,
            capture_steps,
            ..
        } = scenario;
        takes_no_os_input();
        open_window(options, cx, move |window, cx| {
            window.on_next_frame(|window, _| {
                if let Some(native) = window_view(window).and_then(|view| view.window()) {
                    native.setIgnoresMouseEvents(true);
                    native.orderFrontRegardless();
                }
            });
            let panel = cx.new(|_| CanvasPanel::new(evidence));
            if follow {
                let socket = crate::hub::address();
                crate::record::install(crate::record::RecordReader::unopened_folded(&socket));
                crate::show::follow(panel.clone(), cx);
            }
            let run = Run {
                panel: panel.clone(),
                revisions: revisions.into(),
                run_ms,
                start: Instant::now(),
                last: (0.0, 0.0, 0),
                frames: Vec::new(),
                handed: Vec::new(),
                captures: capture_ms.into(),
                out,
                capturing: false,
                replies: replies.into(),
                inputs: inputs.into(),
                pointer: (point(px(0.), px(0.)), None),
                follows: follow,
                read_every: read_every_ms,
                read_next: 0.0,
                readings: Vec::new(),
                displays: displays.into(),
                moved: Vec::new(),
                at_steps: at_steps.into(),
                run_steps,
                capture_steps: capture_steps.into(),
                capturing_steps: Vec::new(),
                step_captures: Vec::new(),
            };
            if on_ask {
                let (shown, revisions) = (panel.clone(), run.revisions.into_iter().collect());
                let out = run.out;
                visible(window, 0, move |window, cx| {
                    asked(window, cx, shown, revisions, resizes, run_ms, out)
                });
                return panel;
            }
            visible(window, 0, move |window, _| {
                answered(window, 0, follow, move |window, _| {
                    let mut run = Run {
                        start: Instant::now(),
                        last: (0.0, thread_cpu_ms(), crate::scene_view::readback_buffers()),
                        ..run
                    };
                    super::calls_from(run.start);
                    run.arm(0.0, None);
                    next(window, run, 1);
                });
            });
            panel
        })
        .expect("open the window");
    }

    enum Step {
        Hand(Presented),
        Resize([f32; 2]),
        End,
    }

    fn asked(
        window: &mut Window,
        cx: &mut App,
        panel: Entity<CanvasPanel>,
        revisions: Vec<(f64, Presented)>,
        resizes: Vec<(f64, [f32; 2])>,
        run_ms: f64,
        out: PathBuf,
    ) {
        super::ON_ASK.store(true, Ordering::Relaxed);
        super::WINDOW_DRAWS.with_borrow_mut(Vec::clear);
        if !out.as_os_str().is_empty() {
            let files = Vec::new();
            let new_frames = super::NewFrames {
                out,
                shown: None,
                reading: None,
                files,
            };
            super::NEW_FRAMES.set(Some(new_frames));
            layer_colorspace::read_next_frame();
        }
        let start = Instant::now();
        let mut steps: Vec<(f64, Step)> = (revisions.into_iter())
            .map(|(at, p)| (at, Step::Hand(p)))
            .chain(resizes.into_iter().map(|(at, w)| (at, Step::Resize(w))))
            .chain([(run_ms, Step::End)])
            .collect();
        steps.sort_by(|a, b| a.0.total_cmp(&b.0));
        window
            .spawn(cx, async move |cx| {
                let ms = |at: Instant| at.saturating_duration_since(start).as_secs_f64() * 1e3;
                let (mut handed, mut resized) = (Vec::new(), Vec::new());
                for (at, step) in steps {
                    let due = start + std::time::Duration::from_secs_f64(at / 1e3);
                    let wait = due.saturating_duration_since(Instant::now());
                    cx.background_executor().timer(wait).await;
                    let now = ms(Instant::now());
                    let _ = match step {
                        Step::Hand(p) => cx.update(|_, cx| {
                            handed.push(json!({"rev": p.rev, "at_ms": now}));
                            panel.update(cx, |panel, cx| panel.present(p, cx));
                            cx.refresh_windows();
                        }),
                        Step::Resize(w) => cx.update(|window, _| {
                            resized.push(json!({"at_ms": now, "window": w}));
                            window.resize(size(px(w[0]), px(w[1])));
                        }),
                        Step::End => cx.update(|window, cx| {
                            let draws = super::WINDOW_DRAWS.with_borrow_mut(std::mem::take);
                            let last = draws.len();
                            let new_frames = super::NEW_FRAMES.take().map(|mut n| {
                                n.take_read(last);
                                n.files
                            });
                            let frames: Vec<Value> = (draws.into_iter().enumerate())
                                .map(|(k, (at, slots))| json!({"frame": k, "at_ms": ms(at), "slots": slots}))
                                .collect();
                            let finished: Vec<Value> = (panel.read(cx).finished().into_iter())
                                .map(|(layer, frame, at)| json!({"layer": layer, "frame_seq": frame, "done_ms": ms(at)}))
                                .collect();
                            let refresh = window.refresh_interval(cx).map(|r| r.as_nanos() as u64);
                            println!("{}", json!({"canvas": 1485, "draws": "on_ask", "scale": window.scale_factor(),
                                "refresh_ns": refresh, "frames": frames, "finished": finished,
                                "handed": handed, "resized": resized, "captures": new_frames}));
                            cx.quit();
                        }),
                    };
                }
            })
            .detach();
    }

    fn input(
        event: &Value,
        (pointer, pressed): &mut (Point<Pixels>, Option<MouseButton>),
    ) -> Option<PlatformInput> {
        let at = |pos: &Value| {
            Some(point(
                px(pos.get(0)?.as_f64()? as f32),
                px(pos.get(1)?.as_f64()? as f32),
            ))
        };
        let button = match event["button"].as_str() {
            Some("secondary") => MouseButton::Right,
            _ => MouseButton::Left,
        };
        let modifiers = Modifiers::default();
        Some(match event["type"].as_str()? {
            "down" => {
                (*pointer, *pressed) = (at(&event["pos"])?, Some(button));
                PlatformInput::MouseDown(MouseDownEvent {
                    button,
                    position: *pointer,
                    modifiers,
                    click_count: 1,
                    first_mouse: false,
                })
            }
            "up" => {
                (*pointer, *pressed) = (at(&event["pos"])?, None);
                PlatformInput::MouseUp(MouseUpEvent {
                    button,
                    position: *pointer,
                    modifiers,
                    click_count: 1,
                })
            }
            "move" => {
                *pointer = at(&event["pos"])?;
                PlatformInput::MouseMove(MouseMoveEvent {
                    position: *pointer,
                    pressed_button: *pressed,
                    modifiers,
                })
            }
            "motion" => {
                *pointer = *pointer + at(&event["delta"])?;
                PlatformInput::MouseMove(MouseMoveEvent {
                    position: *pointer,
                    pressed_button: *pressed,
                    modifiers,
                })
            }
            "key" => {
                let mut mods = event["mods"].as_array().into_iter().flatten();
                let modifiers = Modifiers {
                    shift: mods.any(|m| m == "shift"),
                    ..modifiers
                };
                let key = key_of(event["code"].as_str()?)?;
                let keystroke = Keystroke {
                    modifiers,
                    key,
                    key_char: None,
                };
                match event["phase"].as_str()? {
                    "down" => PlatformInput::KeyDown(KeyDownEvent {
                        keystroke,
                        is_held: false,
                        prefer_character_input: false,
                    }),
                    _ => PlatformInput::KeyUp(KeyUpEvent { keystroke }),
                }
            }
            _ => return None,
        })
    }

    fn key_of(code: &str) -> Option<String> {
        let mut keys = deep_canvas_input::keys::physical_keys().into_iter();
        let (name, _, label) = keys.find(|(name, ..)| name == code)?;
        let arrow = name.strip_prefix("Arrow");
        let drawn = arrow.is_none() && label.chars().count() == 1;
        let key = if drawn {
            &label
        } else {
            arrow.unwrap_or(&name)
        };
        Some(key.to_lowercase())
    }

    fn pad_elements(event: &Value) -> Option<serde_json::Map<String, Value>> {
        use deep_canvas_input::pads::APP_BUTTONS;
        let button = event["button"].as_str()?;
        let held = f64::from(u8::from(event["phase"] == "down"));
        let element = APP_BUTTONS.iter().find(|(_, b)| *b == button);
        let (name, value) = match (element, button) {
            (Some((name, _)), _) => (*name, json!(held)),
            (None, "up") => ("dpad", json!([0.0, held])),
            (None, "down") => ("dpad", json!([0.0, -held])),
            (None, "left") => ("dpad", json!([-held, 0.0])),
            (None, "right") => ("dpad", json!([held, 0.0])),
            _ => return None,
        };
        Some(serde_json::Map::from_iter([(name.to_owned(), value)]))
    }

    fn hand(event: &Value, run: &mut Run, window: &mut Window, cx: &mut App) {
        if event["type"] == "pad" {
            let game = run.panel.read(cx).playing();
            if let Some((game, elements)) = game.zip(pad_elements(event)) {
                game.borrow().pad(elements);
            }
        } else if let Some(input) = input(event, &mut run.pointer) {
            window.dispatch_event(input, cx);
        }
    }

    fn takes_no_os_input() {
        let mask = NSEventMask::MouseMoved
            | NSEventMask::LeftMouseDragged
            | NSEventMask::RightMouseDragged
            | NSEventMask::OtherMouseDragged
            | NSEventMask::LeftMouseDown
            | NSEventMask::LeftMouseUp
            | NSEventMask::RightMouseDown
            | NSEventMask::RightMouseUp
            | NSEventMask::OtherMouseDown
            | NSEventMask::OtherMouseUp
            | NSEventMask::MouseEntered
            | NSEventMask::MouseExited
            | NSEventMask::ScrollWheel
            | NSEventMask::KeyDown
            | NSEventMask::KeyUp
            | NSEventMask::FlagsChanged;
        let swallow = block2::RcBlock::new(|_: std::ptr::NonNull<NSEvent>| std::ptr::null_mut());
        let monitor =
            unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(mask, &swallow) };
        std::mem::forget(monitor);
    }

    fn window_view(window: &Window) -> Option<&NSView> {
        let handle = HasWindowHandle::window_handle(window).ok()?;
        let RawWindowHandle::AppKit(handle) = handle.as_raw() else {
            panic!("an AppKit window");
        };
        // SAFETY: gpui's AppKit handle wraps its NSView, alive while the gpui window is.
        Some(unsafe { handle.ns_view.cast::<NSView>().as_ref() })
    }

    /// Runs `then` on the first frame after AppKit reports the window visible, or after 240 frames.
    fn visible(
        window: &mut Window,
        frames: u32,
        then: impl FnOnce(&mut Window, &mut App) + 'static,
    ) {
        window.refresh();
        window.on_next_frame(move |window, cx| {
            let shown = window_view(window)
                .and_then(|view| view.window())
                .is_some_and(|w| w.occlusionState().contains(NSWindowOcclusionState::Visible));
            if shown || frames > 240 {
                then(window, cx);
            } else {
                visible(window, frames + 1, then);
            }
        });
    }

    fn answered(
        window: &mut Window,
        frames: u32,
        follows: bool,
        then: impl FnOnce(&mut Window, &mut App) + 'static,
    ) {
        window.refresh();
        window.on_next_frame(move |window, cx| {
            let up = crate::record::read(std::time::Duration::ZERO);
            if !follows || up || frames > 600 {
                then(window, cx);
            } else {
                answered(window, frames + 1, follows, then);
            }
        });
    }

    /// Frame `k` starts: the revisions due are handed over after frame `k - 1`, whose record ends here, then the run
    /// asks for frame `k + 1`, or reports once `run_ms` has passed.
    fn next(window: &mut Window, mut run: Run, k: usize) {
        window.refresh();
        window.on_next_frame(move |window, cx| {
            if run.follows {
                crate::record::read(std::time::Duration::ZERO);
            }
            let (at, cpu, readbacks) = run.last;
            while run.revisions.front().is_some_and(|(due, _)| *due <= at) {
                let (_, p) = run.revisions.pop_front().expect("one is due");
                run.handed.push(json!({"rev": p.rev, "frame": k - 1}));
                run.panel.update(cx, |panel, cx| panel.present(p, cx));
                cx.refresh_windows();
            }
            while run.replies.front().is_some_and(|(due, _)| *due <= at) {
                let (_, reply) = run.replies.pop_front().expect("one is due");
                run.panel.update(cx, |panel, _| panel.took(&reply));
                cx.refresh_windows();
            }
            while run.inputs.front().is_some_and(|(due, _)| *due <= at) {
                let (_, event) = run.inputs.pop_front().expect("one is due");
                hand(&event, &mut run, window, cx);
            }
            let game = run.panel.read(cx).playing();
            let step = game.and_then(|game| game.borrow().step());
            while run.at_steps.front().is_some_and(|(due, _)| step >= Some(*due)) {
                let (_, event) = run.at_steps.pop_front().expect("one is due");
                hand(&event, &mut run, window, cx);
            }
            let now = (
                run.start.elapsed().as_secs_f64() * 1e3,
                thread_cpu_ms(),
                crate::scene_view::readback_buffers(),
            );
            while run.displays.front().is_some_and(|(due, _)| *due <= now.0) {
                let (_, scale) = run.displays.pop_front().expect("one is due");
                window.simulate_move_to_display_of_scale(scale);
                run.moved.push(json!({"at_ms": now.0, "scale": scale}));
            }
            let captured = std::mem::take(&mut run.capturing);
            let panel = run.panel.read(cx);
            let (painted, held) = (panel.painted.clone(), panel.held());
            let reasons: Vec<Value> = (panel.reasons.iter())
                .map(|(layer, reason)| json!({"layer": layer, "reason": reason}))
                .collect();
            // #2494: the slots frame `k - 1` painted; captured, each with its own bytes, and the window's drawable.
            let slots: Vec<Value> = (panel.slots().into_iter())
                .map(|(layer, frame, view)| {
                    let (t, camera) = view.borrow().drawn_at(frame).unzip();
                    let mut slot = json!({"layer": layer, "frame_seq": frame, "path": crate::scene_view::PATH.name(), "t": t});
                    if let Some(camera) = camera {
                        slot["camera"] = camera;
                    }
                    let pixels = captured.then(|| view.borrow().read(frame)).flatten();
                    let file = pixels.and_then(|(mut bgra, size)| {
                        for p in bgra.as_chunks_mut::<4>().0 {
                            p.swap(0, 2);
                        }
                        png(run.out.join(format!("slot-{}-{layer}.png", k - 1)), bgra, size)
                    });
                    if let Some(file) = file {
                        slot["pixels"] = json!(file);
                    }
                    slot
                })
                .collect();
            let mut frame = json!({"frame": k - 1, "at_ms": at, "cpu_ms": now.1 - cpu, "pictures": painted,
                                   "held": held, "slots": slots, "readback_buffers": readbacks, "reasons": reasons});
            let window_file = run.out.join(format!("window-{}.png", k - 1));
            let drawable = captured.then(crate::gpu_view::take_frame).flatten();
            run.capturing = captured && drawable.is_none();
            if drawable.is_some_and(|image| image.save(&window_file).is_ok()) {
                frame["capture"] = json!(window_file.display().to_string());
                let steps = run.capturing_steps.drain(..);
                let captured = steps.map(|step| json!({"step": step, "file": frame["capture"]}));
                run.step_captures.extend(captured);
            }
            run.frames.push(frame);
            run.last = now;
            // #1431: the app's footprint after the first frame starting at or after each whole `read_every_ms`.
            if let Some(every) = run.read_every.filter(|_| at >= run.read_next) {
                let reading = crate::footprint::read(window);
                run.readings.push(json!({"at_ms": at, "frame": k - 1, "reading": reading}));
                run.read_next = ((at / every).floor() + 1.0) * every;
            }
            let played = run.run_steps.is_some_and(|n| step >= Some(n));
            if now.0 >= run.run_ms || played && run.capture_steps.is_empty() && !run.capturing {
                let scale = window.scale_factor();
                let mut report = json!({"canvas": 1485, "scale": scale, "frames": run.frames, "handed": run.handed,
                                        "displays": run.moved, "calls": super::calls()});
                if run.read_every.is_some() {
                    report["readings"] = Value::Array(run.readings);
                }
                if let Some(game) = run.panel.read(cx).played() {
                    report["game"] = game;
                    report["captures"] = Value::Array(run.step_captures);
                }
                println!("{report}");
                cx.quit();
            } else {
                run.arm(now.0, step);
                next(window, run, k + 1);
            }
        });
    }
}
