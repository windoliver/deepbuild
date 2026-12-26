//! A 2D film in the app's window under a look, and a switch of that look (issue #417;
//! tests/acceptance/417/README.md, "AC5's reports"): `{"call": "film2d", "doc", "look", "frames",
//! "fps"?, "events"?: [{"frame", "look"}]}`, a look an ID of a shipped look or a look@1, drawn in
//! its light theme. The document's 2D writer layers are drawn by Vello GPU into a GPU surface of
//! their own on the GPU layer's device and shown in the window through the handoff, over the page
//! in the look's ground, each frame at its own time on the film's clock (`fps`, 60 by default).
//! `from` opens the film at that frame with nothing drawn before it, and `hash` adds each frame's
//! `pixel_hash`, the hash of its surface (#430).
//!
//! Each frame answers `{frame, gpu_ms, cpu_ms}`. Its GPU time is the GPU layer's part, from the end
//! of encoding Vello GPU's passes to the device's report that they are done, read on the render
//! side (an upper bound: it holds the submit and the wait for the report too, since the device
//! writes no ordered timestamps around another renderer's passes); plus (#2742) what a composited
//! group's compositor submitted before that encode, the time the timestamp spans around its
//! submissions cover, each ended by a read of what it wrote (`deep_gpu::spans`: the CPU's time
//! between two counts in none, and work still running when the encode ends counts twice, which
//! keeps the bound), or, without timestamps or with a span left open, the wait timed from its
//! first submission instead; plus what GPUI's frame spent past the window's
//! own on the GPU (as `spike2d` takes it). Its CPU time is evaluating the frame's marks, encoding them on the render
//! side, and GPUI's latch and paint on the UI thread. A look event swaps the look from its frame
//! on: the motion program, compiled once, stays, and only the frame's marks and the page's ground
//! are made again in the new look's palette and type. Each switch answers `{frame, ms, ground}`:
//! `ms` from the request, when the event is applied, to the first frame drawn in the new look
//! presented in the window and read back from it, and `ground` that frame's pixel (4, 4).
//! `--planted stops_at_request` stops the clock at the request and reads the window before the
//! swap, so its ground is the old look's.
//!
//! #462: `looks` names the looks the document's shots and regions take, by name; the call's
//! `look` stays the document's. A frame in a shot draws the shot's look, and a region of that
//! shot whose mask (a rect or circle item, its shape in page u) is in view draws its look over
//! what the mask holds: each look draws the whole frame into its own target and one composite
//! pass mixes them into the slot by coverage that sums to one (`regions.rs`). The check refuses
//! a frame outside every transition window where three looks would draw, naming its shot and
//! time, before any frame draws.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use deep_canvas_drawn::medium::Lamp;
use deep_canvas_marks::drawn::{self, View};
use deep_canvas_marks::hand;
use deep_canvas_marks::look::{self, Distance};
use deep_canvas_marks::scene::{self, Drawn, Palette, Record, Rgb, Type};
use deep_canvas_motion::eval;
use deep_canvas_motion::motif::Motifs;
use deep_canvas_motion::program::{Program, State};
use deep_gpu::ring::Mark as RingMark;
use deep_gpu::spans::Spans;
use serde_json::{json, Map, Value};

use crate::drawn::Page;
use crate::groups::Clock;
use crate::marks2d::{close2, open2, show, Frame2, Marks2, Mix2};
use crate::marks2d_call::{drawn_type, packs_of, page_of};
use crate::regions::{Seen, Volume};
use crate::view3d_reply::{png, write_named};
use crate::{frames, parity, refused, App, Planted};

const FLICKS_PER_SECOND: i64 = 705_600_000;

/// When the frame's Vello GPU passes finished encoding, and (#468) the fills and glyph runs its
/// marks encoded into them, set by the surface's module; and (#2742) the spans the GPU-layer
/// compositor's submissions are timed in while the module composes the frame's groups.
#[derive(Clone)]
pub struct Encoded {
    pub at: Arc<Mutex<Option<(Instant, u64)>>>,
    pub spans: Spans,
    /// #269: whether the frame's grid images are timed, and what its drawing's grid images did.
    pub grid_timings: bool,
    pub grids: Arc<Mutex<Option<deep_marks_render::grid_gpu::GridFrame>>>,
}

/// A look's light theme as the 2D marks read it: its roles and its type.
fn look_of(app: &App, def: &Value, doc: &Map<String, Value>) -> Result<(Palette, Type), Value> {
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    // A film played on its own holds the status distance only where it shows status, which the
    // check judges (The status-color rule).
    let resolved =
        look::resolve_in(def, &bundled, Distance::WhereStatusShows).map_err(|r| r.to_json())?;
    let bare = drawn_type(app, def, doc)?;
    let ty = Type {
        drawn: bare.drawn,
        first_rim: bare.first_rim,
        flat_ink: bare.flat_ink,
        ..resolved.light_type
    };
    Ok((resolved.light, ty))
}

/// The film's marks at `t` in a look, by writer layer, its ground, its camera, its lamps, its
/// evaluated items and (#462) its masks' volumes in page u, at their evaluated poses.
type Marked = (
    Vec<Vec<Arc<Drawn>>>,
    Rgb,
    Option<View>,
    Vec<Lamp>,
    Map<String, Value>,
    BTreeMap<String, Volume>,
);

/// How a 2D frame through `view` sees its page (#462).
fn seen_of(view: Option<&View>, size: [u32; 2]) -> Seen {
    let (s, offset) = view.copied().unwrap_or(View::NONE).to_world();
    Seen::Page {
        k: 1.0 / s,
        offset,
        size,
    }
}

/// A look a film draws: its palette and type, definition, indexed tables, motifs and paper.
#[derive(Clone, Copy)]
struct Drawing<'a> {
    look: &'a (Palette, Type),
    def: &'a Value,
    ix: &'a Option<deep_canvas_marks::print::Indexed>,
    motifs: Option<&'a Motifs>,
    page: Option<&'a Arc<Page>>,
}

/// #462: a look the document's shots and regions name, as the film draws it.
struct Named2 {
    look: (Palette, Type),
    def: Value,
    ix: Option<deep_canvas_marks::print::Indexed>,
    motifs: Option<Motifs>,
    page: Option<Arc<Page>>,
}

/// The film's own look as it draws it.
fn own<'a>(
    look: &'a (Palette, Type),
    def: &'a Value,
    ix: &'a Option<deep_canvas_marks::print::Indexed>,
    motifs: &'a Option<Motifs>,
    page: &'a Option<Arc<Page>>,
) -> Drawing<'a> {
    Drawing {
        look,
        def,
        ix,
        motifs: motifs.as_ref(),
        page: page.as_ref(),
    }
}

impl Named2 {
    fn drawing(&self) -> Drawing<'_> {
        Drawing {
            look: &self.look,
            def: &self.def,
            ix: &self.ix,
            motifs: self.motifs.as_ref(),
            page: self.page.as_ref(),
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn marks_at(
    doc: &Map<String, Value>,
    program: &Program,
    state: &mut State,
    t: i64,
    (palette, ty): &(Palette, Type),
    snap: Option<f64>,
    (motifs, reduced): (Option<&Motifs>, bool),
    planted: Option<Planted>,
    origin: Option<[u32; 2]>,
) -> Result<Marked, Value> {
    program.evaluate(t, eval::Validity::Full, state);
    let mut items = eval::items(doc, program, state);
    crate::grids2d::fill(doc, &mut items, t);
    // #451: graphs drawn as marks2d's items, and 2D particles as their dots along the curves as
    // laid out at t.
    let mixed = crate::flows2d::lower(doc, &mut items, t, planted, palette)?;
    let mut held;
    let palette = if mixed.is_empty() {
        palette
    } else {
        held = palette.clone();
        held.extend(mixed);
        &held
    };
    // #462: the masks at their evaluated poses, before any look moves them.
    let volumes = crate::regions::volumes_2d(&items);
    // #462: the look's motifs move the evaluated items a scene binds, never the document.
    if let Some(m) = motifs {
        m.apply(&mut items, t, reduced);
    }
    let lamps = match &ty.drawn {
        Some(look) => {
            drawn::screen_lamps(look, &items, palette).map_err(|r| refused(r.code, r.path))?
        }
        None => Vec::new(),
    };
    let mut view = drawn::view_of(doc, &mut items);
    // #464: an indexed look's camera snaps to whole target pixels.
    if let (Some(v), Some(scale)) = (view.as_mut(), snap) {
        for i in 0..2 {
            let origin = v.center[i] - v.target[i] * v.k;
            v.target[i] = (v.center[i] - (origin / scale).round() * scale) / v.k;
        }
    }
    // #463: a region's look drawn at its crop sees the frame from the crop's corner on.
    if let Some([x, y]) = origin {
        let mut v = view.unwrap_or(View::NONE);
        v.center[0] -= f64::from(x);
        v.center[1] -= f64::from(y);
        view = Some(v);
    }
    if let Some(v) = &view {
        drawn::through(v, &mut items);
    }
    let record = Record {
        pinned: t,
        ..Record::default()
    };
    crate::lightfx::stale(planted.and_then(Planted::composed), &mut items);
    let mut frame = scene::frame_planted(
        doc,
        &items,
        (palette, ty),
        &record,
        1.0,
        crate::lightfx::scene_plant(planted.and_then(Planted::composed))
            .unwrap_or(scene::Planted::None),
    )
    .map_err(|r| refused(r.code, r.path))?;
    let look = (ty.drawn.as_deref(), palette);
    hand::live(&mut frame, look, (doc, &items), view.as_ref(), (t, reduced))
        .map_err(|r| refused(r.code, r.path))?;
    let layers = frame
        .layers
        .iter()
        .map(|l| l.marks.iter().cloned().collect())
        .collect();
    Ok((layers, frame.ground, view, lamps, items, volumes))
}

fn hex(c: &image::Rgba<u8>) -> String {
    format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])
}

/// A rendered frame's encode ms and GPU ms, its fills and glyph runs, its hash when asked for, its
/// bytes when kept, and (#269) what its grid images did, with their GPU ms.
type Rendered = (
    f64,
    f64,
    u64,
    Option<String>,
    Option<Vec<u8>>,
    (
        deep_marks_render::grid_gpu::GridFrame,
        BTreeMap<String, f64>,
    ),
);

/// Frame `n` encoded and submitted on the render side and waited for there: the encode's CPU ms,
/// the GPU layer's ms from the end of the encode to the work done, and the fills and glyph runs
/// the encode held.
fn render(app: &App, n: u64, encoded: &Encoded, hash: bool, keep: bool) -> Result<Rendered, Value> {
    let encoded = encoded.clone();
    app.worker
        .run(move |state| -> Result<Rendered, String> {
            let view = state.view2d.as_mut().ok_or("no 2D surface")?;
            let mut waits = 0;
            let (drawn, encode) = loop {
                let started = Instant::now();
                if let Some(d) = view.render(n)? {
                    break (d, started.elapsed());
                }
                view.wait_free(&mut waits)?;
            };
            view.wait_done(drawn.slot);
            let (at, fills) = encoded
                .at
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .take()
                .ok_or("the frame's passes weren't encoded")?;
            let done = view.times(drawn.slot).ok_or("the frame has no times")?;
            // #2742: the compositor submits before the encode ends; its spans add what they cover,
            // and without timestamps the wait is timed from its first submission instead.
            let since = |from: Instant| {
                done.render_done
                    .saturating_duration_since(from)
                    .as_secs_f64()
                    * 1e3
            };
            let gpu = match encoded.spans.covered_ms() {
                Some(ms) => since(at) + ms,
                None => since(encoded.spans.first().map_or(at, |f| f.min(at))),
            };
            let bytes = (hash || keep).then(|| view.read(drawn.slot)).flatten();
            let pixels = bytes.as_ref().filter(|_| hash).map(|b| frames::hex(b));
            let kept = bytes.filter(|_| keep);
            let grids = encoded
                .grids
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .take();
            let grids = grids.unwrap_or_default();
            let device = state.gpu.device();
            let draw_ms = grids.draw_ms(&device.device, &device.queue);
            let ms = encode.as_secs_f64() * 1e3;
            Ok((ms, gpu, fills, pixels, kept, (grids, draw_ms)))
        })
        .map_err(|e| refused("render_failed", e))
}

pub fn film2d(app: &mut App, out: &str, call: &Value) -> Value {
    match run(app, out, call) {
        Ok(v) | Err(v) => v,
    }
}

fn run(app: &mut App, out: &str, call: &Value) -> Result<Value, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let mut doc = call["doc"]
        .as_object()
        .cloned()
        .ok_or_else(|| bad("doc is an object"))?;
    let held = crate::effects::authored::assets_of(call);
    let read = |sha: &str| std::fs::read(held.get(sha)?).ok();
    deep_canvas_marks::data::geo::inlined(&mut doc, &read).map_err(|r| refused(r.code, r.path))?;
    let size = crate::view3d_args::pair(&doc["size"])
        .filter(|s| s[0] > 0 && s[1] > 0)
        .ok_or_else(|| bad("doc: size is [w, h]"))?;
    let is_camera = |i: &Value| i["kind"].as_str().is_some_and(|k| k.starts_with("camera@"));
    if doc["items"]
        .as_object()
        .is_some_and(|items| items.values().any(|i| parity::three_d(i) && !is_camera(i)))
    {
        return Err(bad("film2d plays a 2D film; the document holds a 3D item"));
    }
    if let Some((pass, collection)) = deep_canvas_effects::module::foreign_read(&doc) {
        return Err(refused(
            "collection_other_writer",
            format!("items/{pass}: reads another writer's collection {collection}"),
        ));
    }
    let count = call["frames"]
        .as_u64()
        .filter(|n| *n > 0)
        .ok_or_else(|| bad("frames is a count"))?;
    let fps = call
        .get("fps")
        .map_or(Some(60), Value::as_u64)
        .filter(|f| *f > 0)
        .ok_or_else(|| bad("fps"))? as i64;
    let from = call["from"].as_u64().unwrap_or(0);
    let hash = call["hash"] == true;
    // #269: each frame's grid image uploads, and their draws timed.
    let (counts, timings) = (call["counts"] == true, call["timings"] == true);
    // #464: the targets a captured frame writes beside its final PNG, reduced motion and the
    // flicker check over the frames played.
    let targets: Vec<&str> = call["targets"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    if let Some(t) = targets
        .iter()
        .find(|t| !["final", "linear", "indices"].contains(t))
    {
        return Err(bad(&format!(
            "targets are final, linear and indices; {t} isn't one"
        )));
    }
    let wants_linear = targets.contains(&"linear");
    let wants_indices = targets.contains(&"indices");
    let reduced_motion = call["reduced_motion"] == true;
    let checks_flicker = call["flicker"] == true;
    let seed = deep_canvas::document::seed(&doc) as u32;
    // #463: a look by ID may be one of the call's packs' looks.
    let manifests = crate::op_transition::manifests(call)?;
    let plant = app.planted;
    let def_of = |v: &Value| crate::look_ops::def_of(v, &manifests, plant);
    let mut events = Vec::new();
    for e in call["events"].as_array().into_iter().flatten() {
        let frame = e["frame"]
            .as_u64()
            .filter(|f| *f > 0 && *f < count)
            .ok_or_else(|| bad("an event names a frame after the first, within the film"))?;
        let d = def_of(&e["look"])?;
        events.push((frame, (look_of(app, &d, &doc)?, d)));
    }
    events.sort_by_key(|(f, _)| *f);
    let mut events = events.into_iter().peekable();
    let mut def = def_of(&call["look"])?;
    let mut look = look_of(app, &def, &doc)?;
    // #463: each look's operator finish, checked and compiled before any frame draws, by its
    // definition; a frame that mixes looks draws none (a 2D region's sides composite on the GPU).
    let mut finishes = BTreeMap::new();
    finishes.insert(def.to_string(), finish_of(&def, &look, &manifests)?);
    for (_, (l, d)) in events.clone() {
        finishes.insert(d.to_string(), finish_of(&d, &l, &manifests)?);
    }
    let profiler = finishes
        .values()
        .any(|f| !f.is_empty())
        .then(|| crate::look_ops::profiler(app))
        .flatten();
    // #462: the document's revision hash as the film opened it, and the document it holds.
    let opened_hash = revision(&doc)?;
    let mut held = doc.clone();
    // #269: the document's logic items run from the call's assets through the film's last frame.
    let last = [from + count - 1];
    crate::grids2d::bake(&mut doc, call, (&last, fps as u64), app.planted)?;
    let capture: Vec<u64> = call["capture"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_u64)
        .collect();
    let export = call["export"].is_object();
    let black = app.planted == Some(Planted::DrawsBlack);
    let asked: Vec<String> = call["particles"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect();
    let stops_at_request = app.planted == Some(Planted::StopsAtRequest);

    // Compiled once: no look enters the motion program.
    let program = Program::compile(&doc).map_err(|r| refused(r.code, r.path))?;
    // #462: each look's motifs bound through the document's slots, refused at check.
    let motifs_of =
        |def: &Value| Motifs::compile(def, &doc, &program).map_err(|r| refused(r.code, r.path));
    let mut motifs = motifs_of(&def)?;
    for (_, (_, d)) in events.clone() {
        motifs_of(&d)?;
    }
    let writes_document = app.planted == Some(Planted::MotifsWriteDocument);
    let mut state = program.state();
    let at = |n: u64| n as i64 * FLICKS_PER_SECOND / fps;
    let roles = |look: &(Palette, Type)| -> Arc<BTreeMap<String, [f64; 3]>> {
        Arc::new(
            look.0
                .iter()
                .map(|(k, c)| (k.clone(), c.map(|v| f64::from(v) / 255.0)))
                .collect(),
        )
    };
    let planted = app.planted;
    // The look's print finish for frame `n`, refused at check before any frame is drawn.
    let printing_at = |n: u64,
                       def: &Value,
                       look: &(Palette, Type),
                       items: &Map<String, Value>,
                       view: Option<&View>,
                       ground: Rgb|
     -> Result<Option<Arc<crate::print2d::Printing>>, Value> {
        let placed = view.map_or_else(Default::default, |v| {
            let (scale, offset) = v.to_world();
            deep_scene3d_render::print::Placed { scale, offset }
        });
        crate::print2d::printing(
            def,
            &look.0,
            f64::from(size[0]),
            seed,
            at(n),
            reduced_motion,
            items,
            placed,
            ground,
            planted,
        )
        .map(|p| p.map(Arc::new))
        .map_err(|r| {
            let mut v = refused(r.code, r.path);
            for (k, x) in r.extra {
                v[k] = x;
            }
            v
        })
    };
    // #464: an indexed look, its tables checked before any frame is drawn.
    let indexed = |def: &Value, look: &(Palette, Type)| {
        deep_canvas_marks::print::indexed(def, &look.0).map_err(|r| {
            let mut v = refused(r.code, r.path);
            for (k, x) in r.extra {
                v[k] = x;
            }
            v
        })
    };
    let mut ix = indexed(&def, &look)?;
    for (_, (l, d)) in events.clone() {
        indexed(&d, &l)?;
    }
    let index_frame = |ix: &Option<deep_canvas_marks::print::Indexed>,
                       layers: &[Vec<Arc<Drawn>>],
                       items: &Map<String, Value>| {
        ix.as_ref().map(|ix| {
            let marks: Vec<Arc<Drawn>> = layers.iter().flatten().cloned().collect();
            let plant = match planted {
                Some(crate::Planted::PartialCoverage) => {
                    Some(crate::indexed::Plant::PartialCoverage)
                }
                Some(crate::Planted::PuffFullOpacity) => {
                    Some(crate::indexed::Plant::PuffFullOpacity)
                }
                Some(crate::Planted::LightAfterUpscale) => {
                    Some(crate::indexed::Plant::LightAfterUpscale)
                }
                Some(crate::Planted::PixelFontOutlined) => {
                    Some(crate::indexed::Plant::PixelFontOutlined)
                }
                _ => None,
            };
            Arc::new(crate::indexed::frame(ix, &marks, items, "ground", plant))
        })
    };
    let snap =
        |ix: &Option<deep_canvas_marks::print::Indexed>| ix.as_ref().map(|i| f64::from(i.scale));
    // #462: the looks the document's shots and regions name, and its timeline of them, checked
    // before any frame draws.
    let mut named: BTreeMap<String, Named2> = BTreeMap::new();
    for (name, v) in call["looks"].as_object().into_iter().flatten() {
        let d = def_of(v)?;
        let l = look_of(app, &d, &doc)?;
        named.insert(
            name.clone(),
            Named2 {
                ix: indexed(&d, &l)?,
                motifs: motifs_of(&d)?,
                look: l,
                def: d,
                page: None,
            },
        );
    }
    let timeline = crate::regions::timeline_of(&Value::Object(doc.clone()), |n| {
        named.get(n).map(|x| &x.def)
    })?;
    if let Some(tl) = &timeline {
        let mut st = program.state();
        crate::regions::check(tl, |t| {
            program.evaluate(t, eval::Validity::Full, &mut st);
            let mut items = eval::items(&doc, &program, &st);
            let volumes = crate::regions::volumes_2d(&items);
            let view = drawn::view_of(&doc, &mut items);
            Ok((seen_of(view.as_ref(), size), volumes))
        })?;
    }
    let independent = app.planted == Some(Planted::RegionSidesClipIndependently);
    let (_, ground, view, ..) = marks_at(
        &doc,
        &program,
        &mut state,
        at(from),
        &look,
        snap(&ix),
        (motifs.as_ref(), reduced_motion),
        planted,
        None,
    )?;
    // The paper's fields hold still; only where the pixels land moves with the camera.
    let mut page = page_of(&look.1, view.as_ref(), &doc, &roles(&look), call)?;
    // #463: each look a switch takes draws on its own paper, built before any frame plays.
    let mut pages = BTreeMap::from([(def.to_string(), page.clone())]);
    for (_, (l, d)) in events.clone() {
        pages.insert(
            d.to_string(),
            page_of(&l.1, view.as_ref(), &doc, &roles(&l), call)?,
        );
    }
    for n in named.values_mut() {
        n.page = page_of(&n.look.1, view.as_ref(), &doc, &roles(&n.look), call)?;
    }

    app.window(size)?;
    {
        let win = app.window.as_ref().expect("opened above");
        let mut p = win.paint.borrow_mut();
        p.page = (32, vec![ground]);
        p.view = [0, 0];
        p.size = size;
        p.card = None;
        p.waits_on_gpu = false;
        p.overlays.clear();
        p.pairs_newest = false;
        p.ui = None;
        p.pictures = Default::default();
    }
    let baseline = frames::baseline_ns(app);
    let packs = Arc::new(packs_of(call)?);
    // #2053: the store the film's images and normal pages are read from.
    let store = call["store"].as_str().map(std::path::PathBuf::from);
    let frame2 =
        |layers, n, look: &(Palette, Type), page: Option<Arc<Page>>, print, indexed| Frame2 {
            indexed,
            layers,
            clock: Clock::of(&doc, at(n)),
            roles: roles(look),
            guard: None,
            packs: packs.clone(),
            page,
            print,
            mix: None,
            store: store.clone(),
        };
    // The frame at `n`: drawn in its first side's look (`own`, the film's, outside every shot),
    // with each other look it mixes (#462) drawn as a frame of its own; its ground and its
    // evaluated items.
    let mut build =
        |n: u64, own: Drawing<'_>| -> Result<(Frame2, Rgb, Map<String, Value>), Value> {
            let t = at(n);
            let sides = timeline.as_ref().map(|tl| tl.sides(tl.position(t)));
            let pick = |key: Option<&str>| key.map_or(own, |l| named[l].drawing());
            type One = (
                Frame2,
                Rgb,
                Map<String, Value>,
                Option<View>,
                BTreeMap<String, Volume>,
            );
            let mut one = |d: Drawing<'_>, origin: Option<[u32; 2]>| -> Result<One, Value> {
                let (mut drawn, ground, view, lamps, items, volumes) = marks_at(
                    &doc,
                    &program,
                    &mut state,
                    t,
                    d.look,
                    snap(d.ix),
                    (d.motifs, reduced_motion),
                    planted,
                    origin,
                )?;
                // #2053: each lit image's normal page, read as stored.
                for layer in &mut drawn {
                    for m in layer.iter_mut() {
                        let paged = deep_marks_render::gpu::paged(m, store.as_deref())?;
                        if let Some(p) = paged {
                            *m = Arc::new(p);
                        }
                    }
                }
                let print = printing_at(n, d.def, d.look, &items, view.as_ref(), ground)?;
                let index = index_frame(d.ix, &drawn, &items);
                let page = d
                    .page
                    .map(|p| Arc::new(p.seen_through(view.as_ref(), lamps)));
                let frame = frame2(drawn, n, d.look, page, print, index);
                Ok((frame, ground, items, view, volumes))
            };
            let (mut frame, ground, items, view, volumes) =
                one(pick(sides.as_ref().and_then(|s| s[0].look)), None)?;
            if let (Some(tl), Some(sides)) = (&timeline, &sides) {
                let seen = seen_of(view.as_ref(), size);
                let mut mix = crate::regions::mix(tl, sides, &seen, &volumes, t, independent)?;
                if mix.keys.len() > 1 {
                    let mut frames = Vec::new();
                    for (j, key) in mix.keys.clone().iter().enumerate().skip(1) {
                        // #463: a region's look draws its frame inside where it can show alone,
                        // unless a print finish reads the whole frame's pixels (grain, vignette).
                        let d = pick(key.as_deref());
                        let prints =
                            deep_canvas_marks::print::read(d.def, &d.look.0, f64::from(size[0]))
                                .is_ok_and(|p| !p.is_identity());
                        let crop = match prints {
                            true => None,
                            false => crate::regions::crop_2d(sides, &seen, &volumes, key)?,
                        };
                        if let Some([x, y, ..]) = crop {
                            mix.set_origin(j, [x, y]);
                        }
                        let f = one(d, crop.map(|c| [c[0], c[1]]))?.0;
                        frames.push((Arc::new(f), crop.map(|c| [c[2], c[3]])));
                    }
                    frame.mix = Some(Arc::new(Mix2 { frames, mix }));
                }
            }
            Ok((frame, ground, items))
        };
    let (first, ..) = build(from, own(&look, &def, &ix, &motifs, &page))?;
    let marks: Marks2 = Arc::new(Mutex::new(Arc::new(first)));
    let encoded = Encoded {
        at: Arc::new(Mutex::new(None)),
        spans: app
            .worker
            .call(|state| Spans::new(&state.gpu.device()))
            .map_err(|e| refused("render_thread", e))?,
        grid_timings: timings,
        grids: Arc::new(Mutex::new(None)),
    };
    let taps = crate::print2d::Taps::default();
    *taps.want_linear.lock().unwrap_or_else(|e| e.into_inner()) = wants_linear;
    let (ui, error) = open2(
        app,
        marks.clone(),
        size,
        Some(encoded.clone()),
        taps.clone(),
    )?;
    app.window.as_ref().expect("opened").paint.borrow_mut().ui = Some(ui.clone());
    ui.record(false);
    ui.take_record();
    ui.record(true);

    let mut listed = Vec::with_capacity(count as usize);
    let mut lumas: Vec<Vec<f32>> = Vec::new();
    // #161: each frame's marks and time, and the packs' operators, for the reseed rule.
    let mut seen: Vec<crate::reseed::Seen> = Vec::new();
    let mut named = Arc::new(Vec::new());
    let mut switches = Vec::new();
    let mut movie = Movie::new(out, export, size);
    let played = (|| -> Result<(), Value> {
        for k in 0..count {
            let mut request = None;
            let n = from + k;
            while let Some((_, next)) = events.next_if(|(f, _)| *f == k) {
                let asked = Instant::now();
                if stops_at_request {
                    let ms = asked.elapsed().as_secs_f64() * 1e3;
                    let win = app.window.as_ref().expect("opened");
                    let image = win
                        .capture(&mut app.cx)
                        .map_err(|e| refused("no_capture", e))?;
                    switches
                        .push(json!({"frame": n, "ms": ms, "ground": hex(image.get_pixel(4, 4))}));
                } else {
                    request = Some(asked);
                }
                (look, def) = next;
                page = pages.get(&def.to_string()).cloned().flatten();
                ix = indexed(&def, &look)?;
                motifs = motifs_of(&def)?;
            }
            let started = Instant::now();
            let (frame, ground, items) = build(n, own(&look, &def, &ix, &motifs, &page))?;
            let finish = finishes
                .get(&def.to_string())
                .filter(|f| !f.is_empty() && frame.mix.is_none());
            // #462's planted twin writes each moved item's evaluated place into the document.
            if writes_document && motifs.is_some() {
                write_places(&mut held, &items);
            }
            // #1619: what the look's finish pass is given for this frame, on any backend.
            let finish_hash = frame.print.as_ref().map(|p| p.finish_hash(size));
            if checks_flicker {
                seen.push((frame.layers.clone(), at(n)));
                named = frame.packs.clone();
            }
            *marks.lock().unwrap_or_else(|e| e.into_inner()) = Arc::new(frame);
            {
                let win = app.window.as_ref().expect("opened");
                let mut p = win.paint.borrow_mut();
                if p.page.1 != [ground] {
                    p.page = (32, vec![ground]);
                }
            }
            let built = started.elapsed().as_secs_f64() * 1e3;
            let keep = export || checks_flicker || capture.contains(&n);
            let (encode_ms, layer_gpu_ms, fills, mut pixels, mut bytes, grids) = render(
                app,
                k,
                &encoded,
                hash && finish.is_none(),
                keep || finish.is_some(),
            )?;
            // #463: the look's operator finish over the frame as its picture shows it.
            let mut finish_ms = 0.0;
            if let Some((f, raw)) = finish.and_then(|f| Some((f, bytes.take()?))) {
                let mut image = picture(&raw, size, ground, false);
                finish_ms = crate::look_ops::apply(
                    f,
                    app,
                    profiler.clone(),
                    "",
                    &mut image,
                    size,
                    &[],
                    false,
                )?
                .unwrap_or(0.0);
                if hash {
                    pixels = Some(frames::hex(&image));
                }
                bytes = keep.then_some(image);
            }
            if let Some(e) = error.lock().unwrap_or_else(|e| e.into_inner()).take() {
                return Err(e.into());
            }
            let win = app.window.as_ref().expect("opened");
            win.present(&mut app.cx);
            let ui_time = win.paint.borrow().ui_time + ui.take_committed();
            frames::gpui_idle();
            let recorded = ui.take_record();
            let cb = recorded.iter().find_map(|m| match m {
                RingMark::Sampled { frame, buffer, .. } if *frame == k => Some(*buffer),
                _ => None,
            });
            let window_gpu_ns = cb
                .and_then(|cb| {
                    recorded.iter().find_map(|m| match m {
                        RingMark::Completed { buffer, gpu_ns } if *buffer == cb => Some(*gpu_ns),
                        _ => None,
                    })
                })
                .unwrap_or(0)
                .saturating_sub(baseline);
            let mut row = json!({
                "frame": n,
                "gpu_ms": layer_gpu_ms + window_gpu_ns as f64 / 1e6 + finish_ms,
                "cpu_ms": built + encode_ms + ui_time.as_secs_f64() * 1e3,
                "fills": fills,
            });
            if hash {
                row["pixel_hash"] = json!(pixels);
            }
            if let Some(h) = finish_hash {
                row["finish_hash"] = json!(h);
            }
            crate::grids2d::report(&mut row, &items, &grids.0, &grids.1, (counts, timings));
            // #451: each asked 2D particles item's evaluated data at the frame's time.
            if !asked.is_empty() {
                row["particles"] = crate::flows2d::report(&doc, &program, at(n), &asked, planted)?;
            }
            if let Some(bytes) = bytes {
                let image = if finish.is_some() {
                    blackened(bytes, black)
                } else {
                    picture(&bytes, size, ground, black)
                };
                if capture.contains(&n) {
                    row["final"] = json!(write_named(out, &png(&image, size)?, "png")?);
                    if wants_linear {
                        row["linear"] = json!(linear_of(app, out, &taps, &image, size)?);
                    }
                    if wants_indices && ix.is_some() {
                        row["indices"] = json!(indices_of(app, out, &taps)?);
                    }
                }
                if checks_flicker {
                    lumas.push(crate::print2d::luminance(&image));
                }
                movie.add(&image, at(n))?;
            }
            listed.push(row);
            if let Some(asked) = request {
                if app.window.as_ref().expect("opened").paint.borrow().shown != Some(k) {
                    show(app, k)?;
                }
                let image = app
                    .window
                    .as_ref()
                    .expect("opened")
                    .capture(&mut app.cx)
                    .map_err(|e| refused("no_capture", e))?;
                let ground = hex(image.get_pixel(4, 4));
                let ms = asked.elapsed().as_secs_f64() * 1e3;
                switches.push(json!({"frame": k, "ms": ms, "ground": ground}));
            }
        }
        Ok(())
    })();
    ui.record(false);
    close2(app, &ui);
    played?;
    let mut reply = json!({"size": size, "frames": listed, "switches": switches,
        "document": {"opened": opened_hash, "played": revision(&held)?}});
    if let Some(ix) = &ix {
        let palette: Vec<&str> = ix.palette.iter().map(|(r, _)| r.as_str()).collect();
        reply["indexed"] = json!({"operator": crate::indexed::OPERATOR,
            "class": crate::indexed::class(), "palette": palette, "size": ix.size,
            "target_bytes": crate::indexed::target_bytes(ix.size)});
    }
    if checks_flicker {
        reply["flicker"] = crate::print2d::flicker(&lumas, fps as f64);
        let reseed = crate::reseed::reseeded(&seen, &lumas, &named);
        if !reseed.is_empty() {
            reply["flicker"]["verdict"] = json!("FAIL");
            reply["flicker"]["reseed"] = json!(reseed);
        }
    }
    if export {
        reply["export"] = movie.finish()?;
    }
    Ok(reply)
}

/// The canvas core's revision hash of a document (`deep-canvas canonical`'s `sha256`).
fn revision(doc: &Map<String, Value>) -> Result<String, Value> {
    deep_canvas::document::canonical(&Value::Object(doc.clone()))
        .map(|c| c.sha256)
        .map_err(|e| refused("out_of_range", e.path))
}

/// The planted wrong program's write: each item's evaluated `at` copied into the document.
fn write_places(doc: &mut Map<String, Value>, items: &Map<String, Value>) {
    for (id, item) in items {
        if let (Some(at), Some(Value::Object(own))) = (
            item.get("at"),
            doc.get_mut("items").and_then(|i| i.get_mut(id)),
        ) {
            own.insert("at".into(), at.clone());
        }
    }
}

/// A captured frame's linear target, `<sha256>.f32`: the print finish's, read back, or the
/// frame's own pixels decoded where nothing printed it.
fn linear_of(
    app: &App,
    out: &str,
    taps: &crate::print2d::Taps,
    image: &[u8],
    size: [u32; 2],
) -> Result<String, Value> {
    let written = taps.linear.lock().unwrap_or_else(|e| e.into_inner()).take();
    let bytes = match written {
        Some((texture, at)) if at == size => app
            .worker
            .run(move |state| {
                let d = state.gpu.device();
                crate::print2d::read_f32(&d.device, &d.queue, &texture, size)
            })
            .map_err(|e| refused("no_read_back", e))?,
        _ => image
            .as_chunks::<4>()
            .0
            .iter()
            .flat_map(|p| {
                let lin =
                    |c: u8| deep_canvas_marks::finish::srgb_decode(f64::from(c) / 255.0) as f32;
                [lin(p[0]), lin(p[1]), lin(p[2]), 1.0]
            })
            .flat_map(f32::to_le_bytes)
            .collect(),
    };
    write_named(out, &bytes, "f32")
}

/// A captured frame's index target as the operator wrote it, `<sha256>.u16`.
fn indices_of(app: &App, out: &str, taps: &crate::print2d::Taps) -> Result<String, Value> {
    let written = taps
        .indices
        .buffer
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take();
    let Some((buffer, size)) = written else {
        return Err(refused(
            "no_read_back",
            "the frame's index target wasn't written",
        ));
    };
    let bytes = app
        .worker
        .run(move |state| {
            let d = state.gpu.device();
            deep_gpu::readback::submit_to_host(&d.device, &d.queue);
            crate::indexed::read_indices(&d.device, &buffer, size)
        })
        .map_err(|e| refused("no_read_back", e))?;
    write_named(out, &bytes, "u16")
}

/// #463: a look's operator finish, its roles the look's.
fn finish_of(
    def: &Value,
    look: &(Palette, Type),
    manifests: &[Value],
) -> Result<crate::look_ops::Finish, Value> {
    let roles = look
        .0
        .iter()
        .map(|(k, c)| (k.clone(), c.map(|v| f64::from(v) / 255.0)))
        .collect();
    crate::look_ops::of(def, manifests, &roles)
}

/// A finished picture, blacked out under the planted `draws_black`.
fn blackened(mut picture: Vec<u8>, black: bool) -> Vec<u8> {
    if black {
        picture
            .as_chunks_mut::<4>()
            .0
            .iter_mut()
            .for_each(|p| p[..3].fill(0));
    }
    picture
}

/// A frame's surface as a picture: its premultiplied BGRA over the page's ground, RGBA rows.
fn picture(bytes: &[u8], size: [u32; 2], ground: Rgb, black: bool) -> Vec<u8> {
    let mut out = Vec::with_capacity((size[0] * size[1] * 4) as usize);
    for p in bytes.as_chunks::<4>().0 {
        let under = |c: u8| u32::from(c) * (255 - u32::from(p[3]));
        let over = |s: u8, g: u8| (u32::from(s) + (under(g) + 127) / 255).min(255) as u8;
        out.extend_from_slice(&[
            over(p[2], ground[0]),
            over(p[1], ground[1]),
            over(p[0], ground[2]),
            255,
        ]);
    }
    if black {
        out.as_chunks_mut::<4>()
            .0
            .iter_mut()
            .for_each(|p| p[..3].fill(0));
    }
    out
}

/// A film's frames on their way to the encode tool: I420 files beside the output.
struct Movie {
    on: bool,
    dir: std::path::PathBuf,
    out: String,
    size: [u32; 2],
    files: Vec<String>,
    pts: Vec<i64>,
}

/// The encode's time base: flicks reduced to a timescale the MP4 holds.
const TIMESCALE: i64 = 90_000;

impl Movie {
    fn new(out: &str, on: bool, size: [u32; 2]) -> Movie {
        Movie {
            on,
            dir: std::path::Path::new(out).join("frames.i420"),
            out: out.to_string(),
            size,
            files: Vec::new(),
            pts: Vec::new(),
        }
    }

    /// BT.709 limited range, 4:2:0, as the encode job takes it.
    fn add(&mut self, rgba: &[u8], t: i64) -> Result<(), Value> {
        if !self.on {
            return Ok(());
        }
        std::fs::create_dir_all(&self.dir).map_err(|e| refused("not_written", e.to_string()))?;
        let [w, h] = self.size.map(|v| v as usize);
        let mut i420 = Vec::with_capacity(w * h * 3 / 2);
        let px = |x: usize, y: usize| {
            let o = (y * w + x) * 4;
            [rgba[o], rgba[o + 1], rgba[o + 2]].map(f64::from)
        };
        for y in 0..h {
            for x in 0..w {
                let [r, g, b] = px(x, y);
                i420.push((16.0 + (0.1826 * r + 0.6142 * g + 0.0620 * b)).round() as u8);
            }
        }
        for plane in 0..2 {
            for y in (0..h).step_by(2) {
                for x in (0..w).step_by(2) {
                    let [r, g, b] = px(x, y);
                    let v = if plane == 0 {
                        128.0 - 0.1006 * r - 0.3386 * g + 0.4392 * b
                    } else {
                        128.0 + 0.4392 * r - 0.3989 * g - 0.0403 * b
                    };
                    i420.push(v.round() as u8);
                }
            }
        }
        let path = self.dir.join(format!("{}.i420", self.files.len()));
        std::fs::write(&path, i420).map_err(|e| refused("not_written", e.to_string()))?;
        self.files.push(path.to_string_lossy().into_owned());
        self.pts.push(t * TIMESCALE / FLICKS_PER_SECOND);
        Ok(())
    }

    fn finish(self) -> Result<Value, Value> {
        let exe = std::env::current_exe().map_err(|e| refused("no_encoder", e.to_string()))?;
        let out = std::path::Path::new(&self.out).join("export.mp4");
        let caps = deep_codecs::Caps::default();
        let mut tool = deep_codecs::Helper::start(&exe, deep_codecs::ENCODE_TOOL, &caps, None)
            .map_err(|e| refused("no_encoder", e.to_string()))?;
        let reply = tool
            .ask(&json!({
                "op": "encode", "frames": self.files, "pts": self.pts, "timescale": TIMESCALE,
                "size": self.size, "out": out.to_string_lossy(),
            }))
            .unwrap_or_else(|e| json!({"error": e}));
        std::fs::remove_dir_all(&self.dir).ok();
        let Some(sha) = reply["sha256"].as_str() else {
            return Err(refused("encode_failed", reply.to_string()));
        };
        let named = std::path::Path::new(&self.out).join(format!("{sha}.mp4"));
        std::fs::rename(&out, named).map_err(|e| refused("not_written", e.to_string()))?;
        Ok(json!({"file": sha, "codec": "h264", "frames": self.files.len()}))
    }
}
