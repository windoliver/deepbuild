//! The `view3d` call (issue #378; tests/acceptance/378/README.md, The view3d call): a document's
//! 3D writer layers drawn by scene3d's render module through a GPU-layer view, frame n at
//! t = n ÷ fps on a virtual clock, with the writers' patches applied before the frames they name.
//! With a window, the view sits over a flat page and its 2D writer layers anchored to 3D items
//! draw over it from the evaluated data of the `frame_seq` the shown slot carries. Items that
//! open deeper documents by reference load them as they come on screen (#383), and with
//! `timings` each frame reports its GPU time and the GPU memory the device holds. A moving live
//! view draws through frame history's window (#173, `history`).

mod history;
mod pixels;
mod views;

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas_scene3d::contributed::Fills;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::Backend;
use deep_scene3d_render::status::Mode;

use crate::frames::hex;
use crate::levels::Levels;
use crate::particles::evaluate_sourced;
use crate::refusal::Refusal;
use crate::regions::{self, Key, Seen};
use crate::session3::{self, lock};
use crate::status;
use crate::view3d_args::{self, Prepared, Sub};
use crate::view3d_reply::{self, Counted, Edges, Notice, Played, Row};
use crate::window::{OverlayPicture, RenderImage};
use crate::{blur, effects, App, Planted};
use deep_scene3d_render::surface;

pub const FLICKS_PER_SECOND: u64 = 705_600_000;

use pixels::{crop_share, depth_hits, dirt_target, leaders_over, mean, pick, Part};

pub(crate) fn play(
    app: &mut App,
    out: &str,
    prep: Prepared,
    sub: &mut Option<Sub>,
) -> Result<Played, Refusal> {
    let Prepared {
        mut args,
        started,
        named,
        timeline,
        op_passes,
        finishes,
        text_floor,
        packs,
        operators,
        images,
        shown,
        mut bakes,
        breakables,
    } = prep;
    // #463: a look's operator finish over a render's bytes (BGRA), status boxes kept, its GPU
    // time added to the frame's.
    let finish = |app: &App,
                  key: &Key,
                  bytes: &mut Vec<u8>,
                  size: [u32; 2],
                  timing: Option<&mut (f64, BTreeMap<String, f64>)>,
                  profiler: Option<deep_scene3d_render::Profiler>,
                  keep: &[[f64; 4]]|
     -> Result<(), Refusal> {
        // #422's planted draws_black leaves nothing in the final target, the finish's either.
        let black = app.planted == Some(Planted::DrawsBlack);
        let Some(f) = finishes.get(key).filter(|f| !f.is_empty() && !black) else {
            return Ok(());
        };
        let prefix = key.as_ref().map_or_else(String::new, |k| format!("{k}/"));
        let ms = crate::look_ops::apply(f, app, profiler, &prefix, bytes, size, keep, true)?;
        if let (Some(ms), Some((gpu_ms, passes))) = (ms, timing) {
            *gpu_ms += ms;
            passes.insert(format!("{prefix}look.finish"), ms);
        }
        Ok(())
    };
    let mut drawn_k = 0usize;
    // The frames the call draws and how each is reached (#173), the ones logic runs at first.
    let reached = history::order(args.from, args.frames, &args.seeks, &args.history, args.fps);
    let order: Vec<u64> = reached.iter().map(|(n, _)| *n).collect();
    let packed = view3d_args::packed(&args.doc);
    let mut lowered_doc = if packed {
        Some(view3d_args::lowered(&args.doc, &packs)?)
    } else {
        if crate::paint::painted(&args.doc) {
            view3d_args::paint_checked(&args.doc, &packs)?;
        }
        None
    };
    let mut paint = match app.backend {
        Backend::Noop => None,
        _ => crate::paint::Paint::open(&args.doc, &args.paint, app.planted)?,
    };
    let mut logic = crate::fed::bake(&mut args.doc, &args.assets, (&order, args.fps), app.planted)?;
    if let Some(p) = &paint {
        p.release(&mut args.doc);
    }
    let reached: Vec<(u64, history::Reach)> = match &paint {
        Some(p) => reached
            .into_iter()
            .flat_map(|(n, r)| {
                let fresh = matches!(r, history::Reach::Open | history::Reach::Seek);
                std::iter::repeat_n((n, r), if fresh { p.chunks_at(n, args.fps) } else { 1 })
            })
            .collect(),
        None => reached,
    };
    let noop = app.backend == Backend::Noop;
    if noop && !args.clicks.is_empty() {
        return Err(Refusal::new(
            "bad_input",
            "a click reads the object-ID target, which the noop backend doesn't draw",
        ));
    }
    // Status can show in a view3d call exactly when the document has a status binding (the
    // status-color rule's first case); then its data roles keep the look's distance (#382).
    let mut bindings = status::bindings(&args.doc)?;
    let bound = !bindings.is_empty();
    // The planted guard runs (and shows a legend) where status can't show: the bug AC1 catches.
    let shows = bound || app.planted == Some(Planted::GuardEverywhere);
    let status = if shows {
        let status = args
            .status
            .clone()
            .ok_or_else(|| Refusal::new("status_unmapped", "look: status"))?;
        if bound {
            if let Some(r) =
                status::clash(&args.doc, &args.look_json, &args.look, &status, &args.theme)
            {
                return Err(r.into());
            }
            // #462: every look a shot or region draws keeps the document's status distance.
            for n in named.values() {
                if let Some(r) = status::clash(&args.doc, &n.json, &n.look, &status, &args.theme) {
                    return Err(r.into());
                }
            }
        }
        Some(status)
    } else {
        None
    };
    let size = args.size;
    let timings = args.timings && !noop;
    let opening = std::time::Instant::now();
    // Frame history's temporal upscale rebuilds the pixels from one sample each (#173).
    let upscales = args.look.history.mode == deep_canvas_scene3d::history::Mode::Upscale;
    let samples = (upscales && !args.export).then_some(1);
    let opened = session3::open_doc(app, size, timings, shows, &operators, images, samples)?;
    session3::surface(app, args.surface)?;
    if args.cull_on_cpu {
        session3::cull_on_cpu(app);
    }
    session3::set_switches(app, !args.occlusion_off, !args.effects_off);
    // The core targets the document's operators read, built only then (#431); the planted core
    // builds both for every frame.
    let builds_all = app.planted == Some(Planted::BuildsUnreadTargets);
    // #458: naming the velocity target in `targets` is a read of it.
    let want = deep_scene3d_render::targets::Want {
        velocity: builds_all
            || args.targets.contains("velocity")
            || deep_canvas_effects::module::reads_core(&args.doc, "velocity"),
        emission: builds_all || deep_canvas_effects::module::reads_core(&args.doc, "emission"),
        normal: app.relation_reads.contains("geometry_normal"),
    };
    session3::core_targets(app, want)?;
    let opening = opening.elapsed();
    let mut build_ms = None;
    let (ui, fx) = (opened.ui.clone(), opened.fx.clone());
    // What the view compiled as it opened, before its first frame (#854).
    let mut cold = args.cold.then(|| (session3::pipelines(app), None));
    let mut text = status::Text::default();
    let mut report = None;
    let mut moved: Option<u32> = None;
    let doc_seed = deep_canvas::document::seed(&args.doc);
    if let Some(w) = &args.window {
        crate::window::watch(&ui);
        app.window(w.size)?;
        let win = app.window.as_ref().expect("opened above");
        let mut p = win.paint.borrow_mut();
        p.page = (32, vec![w.page]);
        p.view = w.view;
        p.size = size;
        p.card = w.card.clone();
        p.hdr = false;
        p.waits_on_gpu = false;
        p.overlays.clear();
        p.pairs_newest = app.planted == Some(Planted::PairsNewestSlot);
        p.ui = Some(ui.clone());
    }
    let mut labels = Labels::sharing(app.memo.clone());
    // #226: what the axes' deform mapped, kept between frames; the planted host keeps nothing.
    let memo = std::cell::RefCell::new(deep_canvas_scene3d::contributed::Memo::default());
    let mut axes_mapped: Vec<String> = Vec::new();
    labels.fixed_em = app.planted == Some(Planted::LabelMask);
    let mut frames = Vec::new();
    let mut strokes = false;
    // Held slots, each with the frame whose present releases it.
    let mut held: Vec<(u64, usize)> = Vec::new();
    let wants_targets = [
        "linear",
        "ids",
        "pre_tone",
        "pre_curve",
        "backdrop",
        "depth",
        "reflection",
        "foam",
        "normal",
        "coc",
        "checks",
        "velocity",
    ]
    .iter()
    .any(|t| args.targets.contains(*t))
        || !app.relation_reads.is_empty();
    // The bloom's lens dirt (#418): a PNG the assets name, its red channel ÷ 255, or seeded, made
    // once for the whole call; and as the `dirt` target, sampled at each pixel of the frame.
    let dirt = match &args.dirt {
        None => None,
        Some(sha) => Some(Arc::new(view3d_args::dirt_png(&args.assets, sha)?)),
    };
    let mut dirt_file: Option<String> = None;
    let mut levels = Levels::new(
        std::mem::take(&mut args.docs),
        app.planted == Some(Planted::LoadsEverything),
    );
    // An asset's bytes by hash, and a JSON glTF's external files as `<sha>/<uri>` (#423).
    let (assets, uris) = (args.assets.clone(), args.uris.clone());
    let read = move |key: &str| -> Option<Vec<u8>> {
        let sha = match key.split_once('/') {
            Some((gltf, uri)) => uris.get(gltf)?.get(uri)?.as_str(),
            None => key,
        };
        std::fs::read(assets.get(sha)?).ok()
    };
    let fn_rows = crate::particles::light_fn::rows(&args.doc, &args.call, &read, app.planted)?;
    // Each import's report; every image's path by hash for the decode worker and paper (#1871).
    let mut map_paths = args.assets.clone();
    // #428's planted import: dispersion dropped from each report and drawn as 0.
    let drops_dispersion = app.planted == Some(Planted::DropsDispersion);
    let import_report = crate::textures::imports(
        &args.doc,
        &read,
        &args.licenses,
        args.store.as_ref(),
        &mut map_paths,
        drops_dispersion,
    )?;
    let mut receipt = None;
    let mut videos = crate::video::Session::new(map_paths.clone(), args.fps, args.export);
    // #506: the pictures insets draw, in the look's roles, their images from the assets.
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let look_type = deep_canvas_marks::look::light_type(&args.look_json, &bundled);
    let mut pictures = crate::insets::Pictures::new(
        &args.assets,
        (args.look.roles.clone(), look_type.unwrap_or_default()),
        app.planted == Some(Planted::InsetPremultipliedAsStraight),
    );
    // Level of detail and the light cut, chosen from each frame's view (#425).
    let mut selection = crate::lod::Selection::of(app.planted, &args.doc, &args.assets)?;
    // #1381: the compute passes drawing began before this frame, and every horizon table a frame
    // has drawn, held so a table baked anew is never one seen before.
    let mut passes_before = deep_gpu::counted::compute_passes();
    let mut horizons: Vec<Arc<deep_canvas_scene3d::horizon::Horizon>> = Vec::new();
    let drawn_scale = if args.surface.scale < 1.0 && !noop {
        args.surface.scale
    } else {
        1.0
    };
    // Whether the key sun drew its cascades in any frame: the shadow pass the reply lists (#424).
    let mut casts = false;
    // #419: the document's reading holds, its worlds' bakes (whose step hashes the reply reports),
    // the samples a live view holds while it settles at rest, and the viewer's session state.
    let mut holds = deep_canvas_scene3d::samples::holds(&args.doc);
    let mut worlds = view3d_args::worlds(&args.doc)?;
    let mut settle: Vec<(f64, Part)> = Vec::new();
    let mut settled_on: Option<Scene> = None;
    // #173: frame history while the live view moves, your hand's turn, and each frame's
    // 128-bit pixel hash where the determinism check reads it.
    let mut hist = match args.export || noop {
        true => None,
        false => history::Run::of(&args.look, args.history.cap, args.fps, app.planted)?,
    };
    let mut azimuth = 0.0;
    let mut hashes: BTreeMap<u64, String> = BTreeMap::new();
    // The scene the session drew last, which #431's planted velocity target reads.
    let mut last_drawn: Option<Arc<Scene>> = None;
    let mut hover: Option<String> = None;
    let mut edges = None;
    let mut viewer_selection: Vec<String> = Vec::new();
    // #462: at most two looks in one frame outside a transition window, checked before any
    // frame draws; status draws in the document's look whatever look a shot or region takes.
    if let Some(tl) = &timeline {
        let outlines = deep_canvas_scene3d::contributed::Fills::of(
            view3d_args::pack_sealed()?,
            crate::axes::plant_name(app.planted),
        );
        tl.check(|t| {
            let sc = evaluate_sourced(&args.doc, t, &args.look, &mut labels, &read, outlines)?;
            Ok((Seen::Camera(sc.camera.clone()), sc.volumes.clone()))
        })?;
    }
    let (doc_look, doc_look_json) = (args.look.clone(), args.look_json.clone());
    // #462's planted strokes: the camera the frame before drew through.
    let mut last_camera: Option<deep_canvas_scene3d::scene::Camera> = None;
    // #1993: how many times `lose_device_at` forced the device lost.
    let mut device_losses = 0u64;
    let mut look_key: Key = None;
    let result = (|| -> Result<(), Refusal> {
        // The lights the policy last left out: a change is reported once, by ID (#421).
        let mut left_out: Vec<String> = Vec::new();
        let mut dropped: Vec<String> = Vec::new();
        let mut touched = crate::touches::Started::default();
        // The clusters last reported past their cap (#1634).
        let mut clusters_over: Vec<deep_scene3d_render::fill::Over> = Vec::new();
        // #1640's wrong programs for mesh-edge lines, by their planted names.
        let edge_plant = match app.planted {
            Some(Planted::CreaseBelowAngle) => Some("crease_below_angle"),
            Some(Planted::EdgesDeriveEveryFrame) => Some("edges_derive_every_frame"),
            Some(Planted::EdgesDashOtherSpace) => Some("edges_dash_other_space"),
            Some(Planted::Named(name)) => Some(name),
            _ => None,
        };
        // #1782: the spans this run holds from frame to frame, for what it reports of them.
        let mut kept_spans = deep_canvas_scene3d::spans::Kept::default();
        for &(n, reach) in &reached {
            let frame_started = std::time::Instant::now();
            if args.lose_at == Some(n) && device_losses == 0 {
                session3::lose_device(app);
                device_losses += 1;
            }
            // A seek applies every patch up to the frame it opens at.
            let mut patched = false;
            for (k, (frame, writer, ops)) in args.patches.iter().enumerate() {
                if *frame == n || (n == args.from && *frame < n) {
                    view3d_args::apply_patch(&mut args.doc, writer, ops, k)?;
                    patched = true;
                }
            }
            // Viewer-only input (#419): the hover and selection are session state; a readout's
            // text changes as its template's bound value would.
            for v in &args.viewer {
                if v.frame != n && !(n == args.from && v.frame < n) {
                    continue;
                }
                if let Some(h) = &v.hover {
                    hover.clone_from(h);
                }
                if let Some(sel) = &v.selection {
                    viewer_selection.clone_from(sel);
                }
                if let Some((item, text)) = &v.readout {
                    view3d_args::set_template(&mut args.doc, item, text)?;
                    patched = true;
                }
            }
            if patched {
                deep_canvas_effects::effect::lower(&mut args.doc);
                holds = deep_canvas_scene3d::samples::holds(&args.doc);
            }
            // The patched document's bindings are the ones drawn (a slice op can't add or
            // remove one, only leave one dangling, which refuses), and its roles keep the
            // distance.
            if patched {
                if packed {
                    lowered_doc = Some(view3d_args::lowered(&args.doc, &packs)?);
                }
                bindings = status::bindings(&args.doc)?;
                if let Some(status) = status.as_ref().filter(|_| bound) {
                    if let Some(r) =
                        status::clash(&args.doc, &doc_look_json, &doc_look, status, &args.theme)
                    {
                        return Err(r.into());
                    }
                }
            }
            let t = (n * FLICKS_PER_SECOND / args.fps) as i64;
            // #462: the frame's sides; its first side's look draws the frame's own render.
            let sides = timeline.as_ref().map(|tl| tl.sides(t));
            if let Some(sides) = &sides {
                let base = sides[0].look.map(|l| &named[l]);
                args.look = base.map_or_else(|| doc_look.clone(), |n| n.look.clone());
                args.look_json = base.map_or_else(|| doc_look_json.clone(), |n| n.json.clone());
                look_key = sides[0].look.map(str::to_string);
            }
            levels.collect();
            let (mut composed, resident) =
                levels.compose(lowered_doc.as_ref().unwrap_or(&args.doc));
            if !args.hidden.is_empty() {
                composed = view3d_args::without_layers(&composed, &args.hidden);
            }
            deep_canvas_physics::written::write(&mut composed, t, None);
            logic.settle(&mut composed, t, &memo);
            let mut row = Row::default();
            if app.planted == Some(Planted::AxesModMapsEveryFrame) {
                *memo.borrow_mut() = Default::default();
            }
            let plant = crate::axes::plant_name(app.planted);
            // #298: the view values its drivers read, bound on the frame's document.
            let composed = view3d_args::edged(composed, t, app.planted, &mut edges)?;
            let outlines = deep_canvas_scene3d::contributed::Fills {
                memo: Some(&memo),
                logic: Some(logic.columns()),
                ..deep_canvas_scene3d::contributed::Fills::of(view3d_args::pack_sealed()?, plant)
            };
            let mut scene =
                evaluate_sourced(&composed, t, &args.look, &mut labels, &read, outlines)?;
            // #450: mesh particles draw through an instancer's columns, read off the scene.
            if let Some(fed) =
                crate::particles::meshes(&composed, &scene, t as f64 / 705_600_000.0, app.planted)?
            {
                scene = evaluate_sourced(&fed, t, &args.look, &mut labels, &read, outlines)?;
            }
            // #265's planted trails through a linear array's stored steps.
            if app.planted == Some(Planted::TrailReadsStoredSteps) {
                let stored = crate::trails::stored(&composed);
                let held = evaluate_sourced(&stored, t, &args.look, &mut labels, &read, outlines)?;
                crate::trails::take_trails(&mut scene, &held);
            }
            axes_mapped = row.mapped(&memo, (args.counts, args.timings));
            if args.axes {
                row.put("axes", crate::axes::report(&scene, &composed, t, plant)?);
            }
            if !args.world.is_empty() {
                row.put("world", crate::axes::world(&scene, &args.world));
            }
            if drops_dispersion {
                scene.plant_drops_dispersion();
            }
            let selected = (&mut args.selection, &mut viewer_selection);
            let doc = (&composed, logic.columns());
            let presented = crate::fed::framed(&mut scene, doc, t, selected, app.planted);
            if build_ms.is_none() {
                build_ms = Some(started.elapsed().saturating_sub(opening).as_secs_f64() * 1e3);
            }
            // #173: the determinism check's played side evaluates every frame, drawing one.
            if args.history.draw_only.is_some_and(|d| d != n) {
                continue;
            }
            // Your hand's orbit, view input in session state (#173).
            azimuth = history::hand(&args.history, n, args.from, azimuth);
            view3d_args::turn(&composed, &mut scene, t, azimuth)?;
            let values = if args.evaluate.is_empty() {
                None
            } else {
                let at = (&read as deep_canvas_scene3d::scene::Assets<'_>, app.planted);
                Some(crate::fed::values(
                    (&composed, logic.columns()),
                    &scene,
                    t,
                    &args.evaluate,
                    at,
                )?)
            };
            // #468: the call's world points through the camera this frame draws.
            let projected = (!args.project.is_empty()).then(|| {
                let at = |p: &[f64; 3]| scene.camera.project(*p).map(|q| [q[0], q[1]]);
                args.project.iter().map(at).collect::<Vec<_>>()
            });
            // Its maps, made ready in the decode worker once per run and held to the
            // document's decoded-image cap (#423), and its videos' frames at t there (#503).
            let (texels, made) = crate::textures::prepare(app, &composed, &scene, &map_paths)?;
            scene.texels = videos.at(app, &composed, n, &scene, texels)?;
            if let Some(p) = paint.as_mut() {
                let wants = args.capture.wants(n);
                let at = crate::paint::At {
                    n,
                    t,
                    fresh: matches!(reach, history::Reach::Open | history::Reach::Seek),
                    jump: matches!(reach, history::Reach::Scrub | history::Reach::Release),
                    read: wants,
                    keys: args.read.clone(),
                    pictures: wants && ["final", "scene"].iter().any(|k| args.targets.contains(*k)),
                    window: app.window.is_some(),
                    timings: args.timings,
                };
                p.frame(app, &at, &args.look, &mut scene, &mut row, out)?;
            }
            let pointer = (args.viewer.iter())
                .filter(|v| v.frame <= n && v.pointer.is_some())
                .max_by_key(|v| v.frame)
                .and_then(|v| v.pointer.flatten());
            let floor = text_floor[&look_key];
            args.look.lens =
                view3d_args::lensed(&mut pictures, pointer, floor, &composed, &mut scene)?;
            crate::emission::attach_insets(
                &mut scene,
                &composed,
                crate::axes::plant_name(app.planted),
            )?;
            videos.clouds(app, &fx, &scene)?;
            // Over a window's flat page the view shows the page where nothing draws, so what it
            // lays over the page (a shadow catcher's alpha) composites in linear light (#424).
            if let Some(w) = &args.window {
                scene.ground = w.page;
            }
            // The view's cutaway, in session state, over the document's (#424).
            if let Some(c) = &args.cutaway {
                let look = &args.look;
                let mut cut = deep_canvas_scene3d::cut::cutaway(
                    "view",
                    c,
                    "cutaway",
                    |r| {
                        look.role(r).map(|c| {
                            c.map(|v| deep_canvas::color::srgb_decode(f64::from(v) / 255.0))
                        })
                    },
                    look.basis == deep_canvas_scene3d::look::Basis::Physical,
                )
                .map_err(|r| Refusal::new(r.code, r.path))?;
                if let Some(doc) = composed.as_object() {
                    cut.resolve(doc, "cutaway")
                        .map_err(|r| Refusal::new(r.code, r.path))?;
                }
                scene.set_cutaway(Some(cut));
            }
            if n == args.from {
                receipt = Some(crate::textures::listed(
                    made,
                    &scene,
                    &import_report,
                    app.planted,
                ));
            }
            // #420 AC6's wrong programs: mesh edges unwelded, or drawn over their faces.
            scene.plant_edges(
                app.planted == Some(Planted::EdgesUnwelded),
                app.planted == Some(Planted::EdgesSkipDepth),
                (edge_plant, &app.memo),
            );
            // #268's wrong field: the shore measured from each item's centre.
            if app.planted == Some(Planted::ShoreFieldFromCentre) {
                scene
                    .plant_shore_from_centre(&composed, &app.memo, &crate::particles::clock_ms)
                    .map_err(|r| Refusal::new(r.code, r.path))?;
            }
            // #2017's planted plate: each tile shades from its level's own vertex normals.
            if app.planted == Some(Planted::TerrainShadesOwnLevelNormals) {
                deep_canvas_scene3d::terrain::plant_level_normals(&mut scene);
            }
            let tiles = args
                .ground_points
                .as_ref()
                .map(|(item, _)| crate::lod::tiles_of(&scene, item));
            let (choices, mut cut) = selection.apply(&mut scene, drawn_scale, noop);
            // #458's planted policy: a point or spot light is shaded only while its illuminance
            // at the eye, (power ÷ 4π) ÷ d², is at least 0.05 lx.
            if app.planted == Some(Planted::LightCutAbsoluteIlluminance) {
                use deep_canvas_scene3d::light::LightKind;
                let eye = scene.camera.eye;
                let lit = |l: &deep_canvas_scene3d::light::Light| {
                    let d2: f64 = (0..3).map(|k| (l.pos[k] - eye[k]).powi(2)).sum();
                    !matches!(l.kind, LightKind::Point | LightKind::Spot)
                        || l.intensity / d2 >= 0.05
                };
                let (kept, dark): (Vec<_>, Vec<_>) = cut
                    .shaded
                    .iter()
                    .copied()
                    .partition(|&(i, _)| lit(&scene.lights[i]));
                cut.left_out
                    .extend(dark.iter().map(|&(i, _)| scene.lights[i].id.clone()));
                cut.shaded = kept;
                scene.light_cut = Some(cut.clone());
            }
            // #506's planted core: a view overlay shaded with the main view's light cut.
            if let (Some(s), Some(Planted::OneLightCutPerFrame)) = (sub.as_ref(), app.planted) {
                let main = Fills {
                    logic: None,
                    ..outlines
                };
                let main =
                    evaluate_sourced(&s.main, t, &args.look, &mut labels.twin(), &read, main)?;
                scene.light_cut = Some(deep_canvas_scene3d::light::policy(
                    &scene.lights,
                    &main.camera,
                ));
            }
            let edge_rows = Edges::of(&scene, &composed, &mut kept_spans);
            // A stroke binding draws its outline around the object, exact (#386).
            if let Some(status) = status.as_ref().filter(|_| bound) {
                status::strokes(&mut scene, status, &bindings, &args.states)?;
            }
            // #166: each mirror part's lookup, read back as the `reflection` target.
            scene.read_reflection = args.targets.contains("reflection");
            // #268: the water's foam share, read back as the `foam` target.
            scene.read_foam = args.targets.contains("foam");
            // #968: the water's shaded normal, read back as the `normal` target.
            scene.read_normal = args.targets.contains("normal");
            let shore = (args.shore)
                .then(|| {
                    let w = scene.water.as_ref()?;
                    let f = w.shore.as_ref()?.field.clone()?;
                    Some((w.material.clone(), f))
                })
                .flatten();
            // #3033: the planted sea, then the water's wave table as the receipt lists it.
            crate::sea::plant(&mut scene, app.planted);
            if n == args.from {
                view3d_reply::water(&mut receipt, crate::sea::table(&scene));
            }
            // #2760: the planted rings, then the rings the frame draws, as it lists them.
            crate::touches::plant(&mut scene, app.planted, t, &mut touched);
            let rings = (args.rings).then(|| crate::touches::rows(&scene));
            strokes |= scene
                .layers
                .iter()
                .flat_map(|l| &l.solids)
                .any(|s| s.stroke.is_some());
            // #450: the planted trail, then each asked trail as it draws.
            crate::trails::plant(&mut scene, app.planted, t);
            crate::trails::plant_wake(&mut scene, app.planted, t);
            let trails = crate::trails::report(&scene, args.trails.as_deref());
            let probes_shown = row.shade(&mut bakes, &mut scene)?;
            let scene = Arc::new(scene);
            // #1381: the horizon tables this frame's build baked: those no earlier frame drew.
            let mut baked = 0u32;
            for h in scene
                .layers
                .iter()
                .flat_map(|l| &l.solids)
                .filter_map(|s| s.mesh.as_ref()?.horizon.clone())
            {
                if !horizons.iter().any(|seen| Arc::ptr_eq(seen, &h)) {
                    horizons.push(h);
                    baked += 1;
                }
            }
            let selected = levels.select(&composed, &scene);
            let settled = levels.settle(&selected);
            let seeding = effects::seeding(app.planted, n.wrapping_sub(args.from));
            // #420 AC1's wrong program steps the operators' clock from the last frame drawn,
            // so a seek starts it again at zero; the shipped one reads t itself.
            let fx_t = match app.planted {
                Some(Planted::ParticlesIntegrate) => (n - args.from) as f64 / args.fps as f64,
                // #508's wrong program: the film effects' clock is the wall clock, its
                // milliseconds read as seconds, so an effect that holds still between strikes
                // (an arc at 12 a second) still moves between any two draws.
                Some(Planted::EffectReadsWallClock) => {
                    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH);
                    now.map_or(0.0, |d| (d.as_millis() % 1_000_000) as f64)
                }
                _ => n as f64 / args.fps as f64,
            };
            let mut settings = effects::settings(
                &scene,
                &args.look_json,
                &args.look,
                &args.selection,
                fx_t,
                doc_seed,
                seeding,
            );
            // #462: the strokes the frame lays, reported where asked; the planted twin draws and
            // reports them where the previous frame's camera put their anchors.
            let mut stroke_rows = None;
            if let Some(s) = &args.look.strokes {
                let planted = app.planted == Some(Planted::StrokesFromPreviousFrame);
                let place = match (&last_camera, planted) {
                    (Some(c), true) => c.clone(),
                    _ => scene.camera.clone(),
                };
                let laid = deep_canvas_scene3d::strokes::lay(&scene, s, &place);
                if planted {
                    settings.strokes = Some(Arc::new(effects::gpu_strokes(&laid)));
                }
                stroke_rows = Some(laid);
            }
            last_camera = Some(scene.camera.clone());
            let particles = crate::particles::frame(
                &mut settings,
                &args.doc,
                &scene,
                fx_t,
                &args.call,
                app.planted,
            )?;
            // #508: each film effect's footprint this frame, and each plume's haze over its own.
            let footprints = crate::particles::effects(
                &mut settings,
                &args.doc,
                &scene,
                fx_t,
                app.planted,
                seeding,
            )?;
            settings.checks = args.capture.wants(n) && args.targets.contains("checks") && !noop;
            if dirt.is_some() {
                settings.dirt = dirt.clone();
            }
            if args.targets.contains("dirt") && dirt_file.is_none() {
                if let Some(d) = &settings.dirt {
                    dirt_file = Some(view3d_reply::write_named(
                        out,
                        &dirt_target(d, size),
                        "f32",
                    )?);
                }
            }
            {
                let mut fx = lock(&fx);
                fx.settings = settings;
            }
            if args.look.drawn.is_some() {
                *lock(&opened.drawn) = crate::drawn::frame3(
                    &args.doc,
                    &args.look,
                    &args.paper,
                    &scene,
                    app.composed(),
                )?;
            }
            let label_report = if args.labels {
                Some(view3d_reply::labels_json(&scene, out)?)
            } else {
                None
            };
            if let Some(win) = app.window.as_ref().filter(|_| args.window.is_some()) {
                // #506: each overlay frame drawn whole (its text and images too) for GPUI to
                // paint over the view, straight BGRA on a whole pixel.
                let mut shown = Vec::new();
                for (_, at, picture) in pictures.frames(&composed, &scene.overlays)? {
                    let (w, h) = picture.dimensions();
                    let mut bgra = picture.as_raw().clone();
                    crate::insets::straight(&mut bgra);
                    for px in bgra.as_chunks_mut::<4>().0 {
                        px.swap(0, 2);
                    }
                    let Some(frame) = image::RgbaImage::from_raw(w, h, bgra) else {
                        continue;
                    };
                    shown.push(OverlayPicture {
                        at,
                        size: [
                            w.min(u32::from(u16::MAX)) as u16,
                            h.min(u32::from(u16::MAX)) as u16,
                        ],
                        image: Arc::new(RenderImage::new([crate::window::frame(frame)])),
                    });
                }
                // #468: each overlay's leader over it.
                for l in scene.overlays.iter().filter_map(|o| o.leader.as_ref()) {
                    shown.extend(
                        deep_canvas_scene3d::overlay::leader_picture(l).and_then(|p| {
                            let mut bgra = p.rgba;
                            for px in bgra.as_chunks_mut::<4>().0 {
                                px.swap(0, 2);
                            }
                            let (w, h) = (u32::from(p.size[0]), u32::from(p.size[1]));
                            let image = image::RgbaImage::from_raw(w, h, bgra)?;
                            Some(OverlayPicture {
                                at: p.at,
                                size: p.size,
                                image: Arc::new(RenderImage::new([crate::window::frame(image)])),
                            })
                        }),
                    );
                }
                let pictures = shown;
                let mut p = win.paint.borrow_mut();
                p.overlays.insert(n, pictures);
                p.current = n;
            }
            let delay = if args.latency.is_empty() {
                0
            } else {
                args.latency[(n as usize) % args.latency.len()]
            };
            let capture = args.capture.wants(n);
            let clicks: Vec<[f64; 2]> = args
                .clicks
                .iter()
                .filter(|(f, _)| *f == n)
                .map(|(_, at)| *at)
                .collect();
            let read_targets = (capture && wants_targets || !clicks.is_empty()) && !noop;
            // #177: whether this frame presents through the HDR surface, and the headroom it
            // rolls off to; an export, a render-back or a golden never does.
            let hdr_headroom = if args.export {
                crate::hdr::export_headroom(app.planted)
            } else {
                args.hdr.frame(n, scene.sky.is_some(), app.planted)
            };
            if !noop {
                crate::hdr::present(app, hdr_headroom, size)?;
            }
            if let Some(win) = app.window.as_ref() {
                win.paint.borrow_mut().hdr = hdr_headroom.is_some() && !args.export;
            }
            // The planted wrong program reads the one pixel under the pointer (#424).
            let margin = if app.planted == Some(Planted::SinglePixelPick) {
                0
            } else {
                args.hit_margin
            };
            if let (Some(status), Some(stage)) = (&status, &opened.stage) {
                // #462's planted twin draws status in the look under it, its own status map.
                let own = view3d_args::in_look_status(app.planted, &args.look_json)?;
                let (layer, marks, legend) = status::layer(
                    &scene,
                    &doc_look,
                    doc_look.role("ink").unwrap_or([0, 0, 0]),
                    own.as_ref().unwrap_or(status),
                    &bindings,
                    &args.states,
                    &mut text,
                )?;
                let distance = match app.planted {
                    Some(Planted::GuardHalfDistance) => status.min_distance / 2.0,
                    _ => status.min_distance,
                };
                let mode = match app.planted {
                    Some(Planted::GuardToGrey) => Mode::Grey,
                    _ => Mode::Line,
                };
                let mut st = lock(stage);
                st.guard = Some(status::guard_of(status, distance, mode));
                st.layer = Some(layer);
                if n == args.from {
                    report = Some((marks, legend));
                }
            }
            let evaluated = scene.clone();
            // The pipelines compiled while drawing this frame, for `counts` (#424).
            let compiled_before = session3::pipelines(app).len();
            // #419: the frame's sub-samples (Look: samples; Motion blur). Each is the pure
            // evaluation at its own time with its own offset, both from its index alone.
            let looks = &args.look.samples;
            let fps = args.fps as f64;
            let in_hold = holds.iter().any(|(a, b)| t >= *a && t <= *b);
            // `vary: time` spreads the look's own samples over a 180° shutter (Look: samples).
            let time_only = deep_canvas_scene3d::samples::Blur {
                samples: 1,
                ..Default::default()
            };
            let blur = args
                .look
                .blur
                .as_ref()
                .or(looks.vary.time.then_some(&time_only))
                .filter(|_| !in_hold && !noop);
            let shutter = blur.map_or(0.0, |b| b.shutter_s(fps) * FLICKS_PER_SECOND as f64);
            let edges = (
                app.planted == Some(Planted::EdgesUnwelded),
                app.planted == Some(Planted::EdgesSkipDepth),
                edge_plant,
            );
            let sea_plant = app.planted;
            let at_time = |tk: i64, labels: &mut Labels| -> Result<Scene, Refusal> {
                let mut sc = evaluate_sourced(&composed, tk, &args.look, labels, &read, outlines)?;
                if drops_dispersion {
                    sc.plant_drops_dispersion();
                }
                crate::sea::plant(&mut sc, sea_plant);
                sc.texels.clone_from(&scene.texels);
                sc.ground = scene.ground;
                sc.set_cutaway(scene.cutaway.clone());
                sc.plant_edges(edges.0, edges.1, (edges.2, labels.memo()));
                if let Some(status) = status.as_ref().filter(|_| bound) {
                    status::strokes(&mut sc, status, &bindings, &args.states)?;
                }
                Ok(sc)
            };
            // A live view at rest (its frame draws as the one before it does) with `settle`
            // adds samples frame by frame until it holds the export's; frame history turns settle
            // on, and while the view moves draws through its window instead (#173).
            let settling_view = !args.export && (looks.settle || hist.is_some()) && !noop;
            let planned = match hist.as_mut() {
                Some(h) => {
                    let mut still = |tk: i64, step: i64| -> Result<bool, Refusal> {
                        let before = at_time(tk - step, &mut labels)?;
                        Ok(blur::draws_same(&before, &at_time(tk, &mut labels)?))
                    };
                    Some(h.plan(t, reach, azimuth, &mut still)?)
                }
                None => None,
            };
            let windowed = planned
                .as_ref()
                .is_some_and(|(_, p)| !matches!(p, deep_canvas_scene3d::history::Plan::Plain));
            let at_rest = match &planned {
                Some(_) => settling_view && !windowed && reach != history::Reach::Scrub,
                None => {
                    settling_view && {
                        let prev = at_time(
                            t - (FLICKS_PER_SECOND as f64 / fps).round() as i64,
                            &mut labels,
                        )?;
                        blur::draws_same(&prev, &scene)
                    }
                }
            };
            if app.planted == Some(Planted::SettleResetsEachFrame)
                || !at_rest
                || settled_on
                    .as_ref()
                    .is_some_and(|s| !blur::draws_same(s, &scene))
            {
                settle.clear();
            }
            let pixel = if args.export {
                looks.export
            } else if at_rest {
                (settle.len() as u32 + 1).min(looks.export)
            } else {
                looks.live
            };
            // Motion blur by samples: its shutter times, unless nothing travels half a pixel.
            let mut notices: Vec<Notice> = Vec::new();
            let mut blur_n = 0;
            let mut timed: Vec<Scene> = Vec::new();
            if let Some(b) =
                blur.filter(|b| b.method == deep_canvas_scene3d::samples::Method::Samples)
            {
                let mut n_b = b.samples;
                if !args.export {
                    if let Some(cap) = b.preview_cap.filter(|c| *c < n_b) {
                        n_b = cap;
                        notices.push(Notice::MotionBlurCapped(cap));
                    }
                }
                let n_all = n_b.max(pixel);
                let plan = deep_canvas_scene3d::samples::plan(n_all, pixel, looks, true);
                let times: Vec<i64> = plan
                    .iter()
                    .map(|s| t + (s.time * shutter).round() as i64)
                    .collect();
                for tk in &times {
                    let mut sc = at_time(*tk, &mut labels)?;
                    if app.planted == Some(Planted::SamplerHoldsCamera) {
                        sc.camera = scene.camera.clone();
                    }
                    // `exclude`: those items keep their frame-time evaluation.
                    for l in sc.layers.iter_mut() {
                        for s in l.solids.iter_mut().filter(|s| b.exclude.contains(&s.id)) {
                            if let Some(f) = scene
                                .layers
                                .iter()
                                .flat_map(|l| &l.solids)
                                .find(|f| f.id == s.id)
                            {
                                *s = f.clone();
                            }
                        }
                    }
                    timed.push(sc);
                }
                let moves = match (timed.first(), timed.last()) {
                    (Some(a), Some(z)) if b.adaptive => blur::travel(a, z) >= 0.5,
                    (Some(a), Some(z)) => !blur::draws_same(a, z),
                    _ => false,
                };
                if moves {
                    blur_n = n_all;
                    // #419 AC5's wrong program steps each world to each sample's time.
                    if app.planted == Some(Planted::SamplerStepsWorld) {
                        for w in worlds.values_mut() {
                            for tk in &times {
                                let x = *tk as f64 / FLICKS_PER_SECOND as f64 * w.step_hz;
                                let k = (x.floor().max(0.0) as usize).min(w.states.len() - 1);
                                let dt = (x - k as f64) / w.step_hz;
                                w.states[k] = w.step(&w.states[k], dt);
                            }
                        }
                    }
                } else {
                    timed.clear();
                }
            }
            let n_all = if blur_n > 0 { blur_n } else { pixel };
            let plan = deep_canvas_scene3d::samples::plan(n_all, pixel, looks, blur_n > 0);
            let velocity_on =
                blur.is_some_and(|b| b.method == deep_canvas_scene3d::samples::Method::Velocity);
            // #458: a relation's lighting-only side draws the scene on a white albedo.
            let mut moving = if app.relation_reads.contains("lighting") {
                Arc::new(deep_scene3d_render::white(&scene))
            } else {
                scene.clone()
            };
            // #458's planted view: an orthographic camera's place in its own plane snaps to a
            // 0.1 m grid before the view is built.
            if app.planted == Some(Planted::OrthoCameraSnapsToGrid) && !moving.camera.perspective {
                let mut sc = (*moving).clone();
                let cam = &mut sc.camera;
                for axis in [cam.right, cam.up] {
                    let along: f64 = (0..3).map(|k| cam.target[k] * axis[k]).sum();
                    let by = (along / 0.1).round() * 0.1 - along;
                    for (k, a) in axis.iter().enumerate() {
                        cam.eye[k] += by * a;
                        cam.target[k] += by * a;
                    }
                }
                moving = Arc::new(sc);
            }
            // Motion blur by velocity: the renderer's velocity target reads the evaluations at
            // t ± s/2, never an earlier frame.
            if let (true, Some(b)) = (velocity_on, blur) {
                let open = at_time(t - (shutter / 2.0).round() as i64, &mut labels)?;
                let close = at_time(t + (shutter / 2.0).round() as i64, &mut labels)?;
                let pairing = match app.planted {
                    Some(Planted::VelocityFromTransform) => blur::Pairing::TransformOnly,
                    Some(Planted::VelocityPairsByIndex) => blur::Pairing::ByIndex,
                    _ => blur::Pairing::Shipped,
                };
                let (motion, topology) = blur::motion(&scene, &open, &close, pairing, b);
                for item in &topology {
                    notices.push(Notice::VelocityTopology(item.clone()));
                }
                let mut sc = (*scene).clone();
                sc.motion = Some(Arc::new(motion));
                moving = Arc::new(sc);
            }
            // The core's velocity target (#431): the evaluations at t ± s/2 an operator reads,
            // never an earlier frame, the shutter the look's or 180° without one; the planted
            // target reads the scene the session drew last instead.
            if want.velocity {
                let s = args
                    .look
                    .blur
                    .as_ref()
                    .map_or(0.5 / fps, |b| b.shutter_s(fps));
                let half = (s * FLICKS_PER_SECOND as f64 / 2.0).round() as i64;
                let (open, close) = match last_drawn.as_ref() {
                    Some(prev) => ((**prev).clone(), (*scene).clone()),
                    None => (
                        at_time(t - half, &mut labels)?,
                        at_time(t + half, &mut labels)?,
                    ),
                };
                let (motion, _) = blur::motion(
                    &scene,
                    &open,
                    &close,
                    blur::Pairing::Shipped,
                    &Default::default(),
                );
                let mut sc = (*moving).clone();
                sc.velocity = Some(Arc::new(motion));
                moving = Arc::new(sc);
            }
            last_drawn =
                (app.planted == Some(Planted::VelocityFromPreviousFrame)).then(|| scene.clone());
            let noise_from_frame = app.planted == Some(Planted::SoftNoiseFromFrame);
            let sub_scene = |k: usize| -> Arc<Scene> {
                let from = timed.get(k).unwrap_or(moving.as_ref());
                let mut turn = (plan.len() > 1).then(|| {
                    deep_canvas_scene3d::samples::r2(k as u32 + 13)[0] * std::f64::consts::TAU
                });
                if noise_from_frame {
                    turn = Some(n as f64 * 2.399963);
                }
                let light = looks.vary.light.then_some(k as u32);
                let sample = (plan[k].offset, turn, light.unwrap_or(from.light_sample));
                let drawn = (from.jitter, from.sample_turn, from.light_sample);
                if timed.is_empty() && drawn == sample {
                    return Arc::clone(&moving);
                }
                let mut sc = from.clone();
                (sc.jitter, sc.sample_turn, sc.light_sample) = sample;
                Arc::new(sc)
            };
            // The viewer's marks draw over the frame, never in it: its selection, hover and
            // readouts, from one more draw at sample 0 laid over the resolved frame.
            let mut over_selection = args.selection.clone();
            over_selection.extend(viewer_selection.iter().cloned());
            over_selection.extend(hover.iter().cloned());
            let overlay = !scene.readouts.is_empty() || over_selection.len() > args.selection.len();
            let mut drawn_over = None;
            if overlay {
                let mut sc = (*sub_scene(0)).clone();
                deep_scene3d_render::readouts_as_labels(&mut sc);
                let plain = lock(&fx).settings.clone();
                let mut with = plain.clone();
                with.selection = effects::settings(
                    &scene,
                    &args.look_json,
                    &args.look,
                    &over_selection,
                    fx_t,
                    doc_seed,
                    effects::Seeding::Item,
                )
                .selection;
                lock(&fx).settings = with;
                let d = session3::draw(
                    app,
                    &opened,
                    Arc::new(sc),
                    args.look.clone(),
                    n,
                    0,
                    false,
                    false,
                );
                lock(&fx).settings = plain;
                drawn_over = Some(d?);
                let _ = ui.latch();
            }
            // The samples drawn now: all but sample 0 first, then sample 0, the frame's own draw;
            // or, settling, the one sample this frame adds (sample 0 again once settled).
            let settling_now = at_rest && !args.export;
            let new_k: usize = if settling_now {
                settle.len().min(n_all as usize - 1)
            } else {
                0
            };
            let mut subs: Vec<(f64, Part)> = Vec::new();
            if !settling_now && !windowed {
                for (k, step) in plan[..n_all as usize].iter().enumerate().skip(1) {
                    subs.push((
                        step.weight,
                        Part::of(&session3::draw(
                            app,
                            &opened,
                            sub_scene(k),
                            args.look.clone(),
                            n,
                            0,
                            true,
                            false,
                        )?),
                    ));
                    // Shown and passed over, so its slot frees for the next.
                    let _ = ui.latch();
                }
            }
            // #462: each other look the frame's sides draw, rendered after the frame's own (#463).
            let mut others: Vec<(Key, Vec<u8>)> = Vec::new();
            // #463: what the other sides' renders spent on the GPU, by look, counted in the frame.
            let mut others_ms: BTreeMap<String, f64> = BTreeMap::new();
            // Their passes, each by look, for the frame's report.
            let mut others_passes: BTreeMap<String, f64> = BTreeMap::new();
            let keep: Vec<[f64; 4]> = opened
                .stage
                .as_ref()
                .and_then(|st| lock(st).layer.as_ref().map(|l| l.covers.clone()))
                .unwrap_or_default();
            // A frame's CPU: its evaluation, up to handing the scene to the render side.
            let cpu_ms = frame_started.elapsed().as_secs_f64() * 1e3;
            // #506's planted cores: a view overlay drawn after the main view in the same frame,
            // keeping the backdrop copy or the mirror's picture that one left.
            let keeps = match app.planted {
                Some(Planted::OneBackdropPerFrame) => [true, false],
                Some(Planted::OneMirrorPerFrame) => [false, true],
                _ => [false, false],
            };
            let keeping = sub.is_some() && keeps.contains(&true);
            let anchored = scene.overlays.clone();
            if let (Some(s), true) = (sub.as_ref(), keeping) {
                let main = s.main_at(size);
                let bare = Fills {
                    logic: None,
                    ..outlines
                };
                let mut first =
                    evaluate_sourced(&main, t, &args.look, &mut labels.twin(), &read, bare)?;
                first.texels.clone_from(&scene.texels);
                session3::draw(
                    app,
                    &opened,
                    Arc::new(first),
                    args.look.clone(),
                    n,
                    0,
                    false,
                    false,
                )?;
                session3::keep_first(app, keeps[0], keeps[1]);
            }
            let mut drawn = match (hist.as_mut(), &planned) {
                (Some(h), Some((_, plan))) if windowed => {
                    // Each window frame is the evaluation at its own grid step, drawn as any
                    // frame at that step is, so a frame reached by a seek equals one played.
                    let mut frame_at = |_: &mut App, tk: i64| -> Result<Arc<Scene>, Refusal> {
                        let mut sc = at_time(tk, &mut labels)?;
                        view3d_args::turn(&composed, &mut sc, tk, azimuth)?;
                        let _ = selection.apply(&mut sc, drawn_scale, noop);
                        let mut settings = effects::settings(
                            &sc,
                            &args.look_json,
                            &args.look,
                            &args.selection,
                            tk as f64 / FLICKS_PER_SECOND as f64,
                            doc_seed,
                            effects::Seeding::Item,
                        );
                        if dirt.is_some() {
                            settings.dirt = dirt.clone();
                        }
                        lock(&fx).settings = settings;
                        Ok(Arc::new(sc))
                    };
                    let read = (read_targets || overlay, shows && n == args.from);
                    h.draw(
                        app,
                        &opened,
                        &args.look,
                        n,
                        plan,
                        args.surface,
                        &mut frame_at,
                        read,
                    )?
                }
                _ => session3::draw(
                    app,
                    &opened,
                    sub_scene(if settling_now && settle.len() < n_all as usize {
                        new_k
                    } else {
                        0
                    }),
                    args.look.clone(),
                    n,
                    delay,
                    read_targets || overlay,
                    shows && n == args.from,
                )?,
            };
            // The frame's wall time, from its start (before a seek's restore) until its pixels
            // are read back (#252).
            let wall_ms = frame_started.elapsed().as_secs_f64() * 1e3;
            let plain0 = drawn.bytes.clone();
            if settling_now {
                if settle.len() < n_all as usize {
                    settle.push((plan[new_k].weight, Part::of(&drawn)));
                    settled_on = Some((*scene).clone());
                }
                let parts: Vec<(f64, &Part)> = settle.iter().map(|(w, d)| (*w, d)).collect();
                mean(&mut drawn, &parts);
            } else if !subs.is_empty() {
                let first = Part::of(&drawn);
                let mut parts: Vec<(f64, &Part)> = vec![(plan[0].weight, &first)];
                parts.extend(subs.iter().map(|(w, d)| (*w, d)));
                mean(&mut drawn, &parts);
            }
            let drawn_samples = if settling_now {
                settle.len() as u32
            } else {
                n_all
            };
            let samples_report = (drawn_samples, settling_now && drawn_samples < looks.export);
            // #463: the frame's own look's operator finish, and the other sides' GPU time.
            if let Some(bytes) = drawn.bytes.as_mut() {
                let key = sides.as_ref().and_then(|s| s[0].look.map(str::to_string));
                let profiler = opened.profiler.clone();
                finish(
                    app,
                    &key,
                    bytes,
                    size,
                    drawn.timing.as_mut(),
                    profiler,
                    &keep,
                )?;
            }
            // #463: each other look the frame's sides draw, after the frame's own: a region's look
            // inside the bounds where its regions cover pixels of the frame's own depth (grown by
            // what its finish and effects read around a pixel), not at all where they cover none,
            // and a side's own look whole.
            let mut region_mix = None;
            let mut region_depth = None;
            // Where any look but the frame's own has a share, px, when no side's own look but
            // the first mixes in: the composite runs inside it alone.
            let mut region_within: Option<[u32; 4]> = None;
            if let (Some(sides), false) = (&sides, noop) {
                let base_key = sides[0].look.map(str::to_string);
                let seen = Seen::Camera(scene.camera.clone());
                let keys: Vec<Key> = regions::keys_in_view(sides, &seen, &scene.volumes)?
                    .into_iter()
                    .filter(|k| *k != base_key)
                    .collect();
                let mut found = Vec::new();
                if let (Some(tl), false) = (&timeline, keys.is_empty()) {
                    let depth = session3::view_depth(app)?
                        .filter(|d| d.len() == 4 * size[0] as usize * size[1] as usize);
                    let mix = regions::mix(
                        tl,
                        sides,
                        &seen,
                        &scene.volumes,
                        t,
                        app.planted == Some(Planted::RegionSidesClipIndependently),
                    )?;
                    if let Some(z) = depth.clone() {
                        let m = mix.clone();
                        found = app
                            .worker
                            .run(move |state| {
                                let d = state.gpu.device();
                                regions::bounds_read_back(
                                    &d.device,
                                    &d.queue,
                                    state.regions.get_or_insert_with(Default::default),
                                    &m,
                                    &z,
                                    size,
                                )
                            })
                            .map_err(|e| Refusal::new("render_failed", e))?;
                    }
                    region_mix = Some(mix);
                    region_depth = depth;
                }
                if sides.len() == 1 {
                    let mut union: Option<[u32; 4]> = None;
                    for b in found.iter().flatten() {
                        union = Some(union.map_or(*b, |u| {
                            [
                                u[0].min(b[0]),
                                u[1].min(b[1]),
                                u[2].max(b[2]),
                                u[3].max(b[3]),
                            ]
                        }));
                    }
                    region_within = union.map(|u| [u[0], u[1], u[2] + 1 - u[0], u[3] + 1 - u[1]]);
                }
                for key in keys {
                    let whole = sides.iter().any(|s| s.look.map(str::to_string) == key);
                    let at = region_mix
                        .as_ref()
                        .and_then(|m: &regions::Mix| m.keys.iter().position(|k| *k == key))
                        .and_then(|j| found.get(j).copied());
                    let crop = match (whole, at) {
                        (false, Some(None)) => continue,
                        (false, Some(Some(b))) => Some(crop_share(b, size)),
                        _ => None,
                    };
                    let (look_k, json_k) = match &key {
                        Some(l) => (named[l].look.clone(), named[l].json.clone()),
                        None => (doc_look.clone(), doc_look_json.clone()),
                    };
                    let mut sc =
                        evaluate_sourced(&composed, t, &look_k, &mut labels, &read, outlines)?;
                    sc.camera = scene.camera.clone();
                    sc.texels.clone_from(&scene.texels);
                    if args.window.is_some() {
                        sc.ground = scene.ground;
                    }
                    sc.set_cutaway(scene.cutaway.clone());
                    sc.crop = crop;
                    if let Some(status) = status.as_ref().filter(|_| bound) {
                        status::strokes(&mut sc, status, &bindings, &args.states)?;
                    }
                    let mut settings = effects::settings(
                        &sc,
                        &json_k,
                        &look_k,
                        &args.selection,
                        fx_t,
                        doc_seed,
                        effects::Seeding::Item,
                    );
                    if dirt.is_some() {
                        settings.dirt = dirt.clone();
                    }
                    // A glow's or ambient occlusion's blur reads past any margin: such a look draws
                    // whole.
                    if settings.bloom.is_some() || look_k.ao.is_some() || look_k.edges.is_some() {
                        sc.crop = None;
                    }
                    let kept_fx = std::mem::replace(&mut lock(&fx).settings, settings);
                    let drawn_k =
                        crate::drawn::frame3(&args.doc, &look_k, &args.paper, &sc, app.composed())?;
                    let kept_drawn = std::mem::replace(&mut *lock(&opened.drawn), drawn_k);
                    let mut kept_layer = None;
                    if let (Some(own), Some(stage), Some(status)) = (
                        view3d_args::in_look_status(app.planted, &json_k)?,
                        &opened.stage,
                        &status,
                    ) {
                        let _ = status;
                        let (layer, _, _) = status::layer(
                            &sc,
                            &doc_look,
                            doc_look.role("ink").unwrap_or([0, 0, 0]),
                            &own,
                            &bindings,
                            &args.states,
                            &mut text,
                        )?;
                        kept_layer = Some(lock(stage).layer.replace(layer));
                    }
                    let d = session3::draw(app, &opened, Arc::new(sc), look_k, n, 0, false, false);
                    let _ = ui.latch();
                    lock(&fx).settings = kept_fx;
                    *lock(&opened.drawn) = kept_drawn;
                    if let (Some(kept), Some(stage)) = (kept_layer, &opened.stage) {
                        lock(stage).layer = kept;
                    }
                    let d = d?;
                    let mut timing = d.timing;
                    if let Some(mut bytes) = d.bytes {
                        let profiler = opened.profiler.clone();
                        finish(
                            app,
                            &key,
                            &mut bytes,
                            size,
                            timing.as_mut(),
                            profiler,
                            &keep,
                        )?;
                        others.push((key.clone(), bytes));
                    }
                    if let Some((ms, passes)) = timing {
                        let name = key.as_deref().unwrap_or("document");
                        others_ms.insert(format!("{name}/look"), ms);
                        others_passes
                            .extend(passes.into_iter().map(|(p, v)| (format!("{name}/{p}"), v)));
                    }
                }
            }
            if let Some((gpu_ms, passes)) = drawn.timing.as_mut() {
                *gpu_ms += others_ms.values().sum::<f64>();
                passes.extend(others_ms);
                passes.extend(others_passes);
            }
            // #462: the frame mixed from its looks' renders by their coverage, on the device.
            let operator = timeline
                .as_ref()
                .and_then(|tl| tl.operator_at(t))
                .and_then(|(w, p)| {
                    Some((format!("transition/{}", w.id), op_passes.get(&w.id)?, p))
                });
            // #468: the transition's declared cost this frame, by its pass's label.
            let mut op_declared = None;
            if let (Some((label, tr, p)), Some(sides), Some(bytes)) =
                (operator, &sides, drawn.bytes.as_mut())
            {
                // #466: the pass over the outgoing side's finished render and the incoming one's,
                // on the GPU, its time counted in the frame's (#468).
                let incoming = sides
                    .get(1)
                    .and_then(|s| others.iter().find(|(k, _)| k.as_deref() == s.look))
                    .map(|(_, b)| b.clone())
                    .unwrap_or_else(|| bytes.clone());
                let outgoing = std::mem::take(bytes);
                let (out, ms) = crate::op_transition::draw(
                    app,
                    opened.profiler.clone(),
                    &label,
                    tr,
                    outgoing,
                    incoming,
                    p,
                    size,
                )?;
                *bytes = out;
                if let (Some(ms), Some((gpu_ms, passes))) = (ms, drawn.timing.as_mut()) {
                    *gpu_ms += ms;
                    passes.insert(label.clone(), ms);
                }
                op_declared = Some((label, tr.declared_ms(size)));
            } else if let (Some(sides), Some(bytes)) = (&sides, drawn.bytes.as_mut()) {
                if let (false, Some(mix)) = (others.is_empty(), region_mix.take()) {
                    // #463: the frame's own depth, read before the other sides drew.
                    let depth = region_depth.take();
                    let base_key = sides[0].look.map(str::to_string);
                    let renders: Vec<Vec<u8>> = mix
                        .keys
                        .iter()
                        .map(|k| match others.iter().find(|(o, _)| o == k) {
                            Some((_, b)) if *k != base_key => b.clone(),
                            _ => bytes.clone(),
                        })
                        .collect();
                    let profiler = opened.profiler.clone();
                    let (mixed, ms) = app
                        .worker
                        .run(move |state| {
                            let d = state.gpu.device();
                            let refs: Vec<&[u8]> = renders.iter().map(Vec::as_slice).collect();
                            regions::mix_read_back(
                                &d.device,
                                &d.queue,
                                state.regions.get_or_insert_with(Default::default),
                                &mix,
                                &refs,
                                depth.as_deref(),
                                size,
                                profiler,
                                region_within,
                            )
                        })
                        .map_err(|e| Refusal::new("render_failed", e))?;
                    *bytes = mixed;
                    // #463: the composite's GPU time counts in the frame's.
                    if let (Some(ms), Some((gpu_ms, passes))) = (ms, drawn.timing.as_mut()) {
                        *gpu_ms += ms;
                        passes.insert(regions::COMPOSITE_PASS.into(), ms);
                    }
                }
            }
            if keeping {
                session3::keep_first(app, false, false);
            }
            let scene_bytes = drawn.bytes.clone();
            // The viewer's marks laid over the resolved frame where they drew.
            if let (Some(over), Some(plain), Some(bytes)) =
                (&drawn_over, &plain0, drawn.bytes.as_mut())
            {
                if let Some(ob) = &over.bytes {
                    deep_scene3d_render::lay_over(bytes, ob, plain);
                }
            }
            // #506: each view overlay's frame over its rect; a view overlay's own run keeps its
            // frames for its host.
            if let Some(bytes) = drawn.bytes.as_mut() {
                pictures.frames_over(&composed, &anchored, bytes, size)?;
                leaders_over(&anchored, bytes, size);
                views::composite(&shown, drawn_k, bytes, size);
                if let Some(s) = sub.as_mut() {
                    s.keep(bytes)?;
                }
            }
            drawn_k += 1;
            casts |= !drawn.counts.shadow_maps.is_empty();
            let compiled: Vec<&'static str> = session3::pipelines(app)
                .into_iter()
                .skip(compiled_before)
                .collect();
            if n == args.from {
                moved = drawn.moved;
                // The first frame is settled once drawn: its time from the spawn, then which
                // pipelines it compiled.
                if let Some((before, report)) = cold.as_mut() {
                    let ms = crate::spawn::since_spawn_ms();
                    let pipelines = session3::pipelines(app);
                    *report = Some(view3d_reply::cold(ms, &pipelines, before, build_ms));
                }
            }
            // A material operator that can't draw refuses the frame, never drawn without it.
            if let Some((op, why)) = drawn.counts.operators_refused.first() {
                return Err(Refusal::new("operator_compile", format!("{op}: {why}")));
            }
            if delay > 0 {
                held.push((n + delay, drawn.slot));
            }
            // A held slot turns ready when the frame its hold names is presented.
            let due: Vec<usize> = held
                .iter()
                .filter(|(f, _)| *f == n)
                .map(|(_, s)| *s)
                .collect();
            held.retain(|(f, _)| *f != n);
            if !due.is_empty() {
                app.worker.run(move |state| {
                    if let Some(s) = state.scene3d.as_mut() {
                        for slot in due {
                            s.view.release(slot);
                        }
                    }
                });
            }
            row.put("frame", n);
            row.breakables(&breakables, t);
            row.put("settled", settled);
            let fx2 = fx.clone();
            let carried = app.worker.run(move |_| {
                let fx = lock(&fx2);
                fx.docops.as_ref().map(crate::effects::authored::seen)
            });
            let (carried, behind) = carried.unzip();
            row.carried(carried);
            if behind == Some(true) {
                row.put("settling", true);
            }
            if args.timings {
                row.put("wall_ms", wall_ms);
                row.timed(&drawn.counts);
            }
            row.samples(samples_report.0, samples_report.1);
            if args.overlays {
                row.overlays(&anchored);
            }
            row.history(match (&hist, &planned) {
                (Some(h), Some((k, plan))) => h.report(t, *k, plan),
                _ => history::plain(t),
            });
            if let (true, Some(bytes)) = (args.history.hashes(app.planted), &drawn.bytes) {
                let hash = history::hash128(app, bytes, size)?;
                row.put("pixel_hash128", hash.clone());
                hashes.insert(n, hash);
            }
            row.notices(&notices);
            row.put("resident", resident);
            if !args.sway.is_empty() {
                row.sway(session3::sway(app, scene.clone(), args.sway.clone()));
            }
            if let Some(values) = values {
                row.put("values", values);
            }
            if let Some(p) = projected {
                row.put("projected", p);
            }
            if let Some(p) = particles {
                row.put("particles", p);
            }
            if args.footprints {
                row.put("footprints", footprints);
            }
            if let Some(p) = trails {
                row.put("trails", p);
            }
            if args.strokes {
                row.strokes(stroke_rows.iter().flatten());
            }
            row.put("selection", presented);
            if let Some(bytes) = drawn.gpu_bytes {
                row.put("gpu_bytes", bytes);
            }
            let hdr_texels = hdr_headroom.and_then(|_| crate::hdr::read(app));
            if args.export {
                if let (Some(t), Some(b)) = (&hdr_texels, drawn.bytes.as_mut()) {
                    crate::hdr::to_sdr(t, b);
                }
            }
            let live_hdr = hdr_texels.as_ref().filter(|_| !args.export);
            if let Some(h) = live_hdr.and(hdr_headroom) {
                crate::hdr::shown(h);
            }
            row.hdr(
                live_hdr.is_some(),
                live_hdr.and(hdr_headroom).unwrap_or(1.0),
            );
            let (frame_seq, window_name) = match (&args.window, app.window.as_ref()) {
                (Some(w), Some(win)) => {
                    win.present(&mut app.cx);
                    let shown = win.paint.borrow().shown;
                    let name = if capture {
                        let image = win
                            .capture(&mut app.cx)
                            .map_err(|e| Refusal::new("no_capture", e))?;
                        if args.targets.contains("window_linear") {
                            let under = live_hdr.map(|t| (&t[..], w.view, size));
                            let linear = crate::hdr::composite(&image, under, app.planted);
                            row.put(
                                "window_linear",
                                view3d_reply::write_named(out, &linear, "f32")?,
                            );
                        }
                        let png =
                            view3d_reply::png(image.as_raw(), [image.width(), image.height()])?;
                        Some(view3d_reply::write_named(out, &png, "png")?)
                    } else {
                        None
                    };
                    (shown, name)
                }
                _ => (ui.latch().map(|(_, f)| f), None),
            };
            if let (true, true, Some(bgra)) =
                (capture, args.targets.contains("surface"), &drawn.bytes)
            {
                let surface = crate::hdr::surface_json(out, live_hdr.map(|t| &t[..]), bgra)?;
                row.put("surface", surface);
            }
            row.put("frame_seq", frame_seq.unwrap_or(n));
            row.put("pixel_hash", drawn.bytes.as_ref().map(|b| hex(b)));
            if capture {
                view3d_reply::captured(
                    &mut row,
                    app,
                    out,
                    size,
                    &args,
                    &drawn,
                    &scene,
                    &scene_bytes,
                    &dirt_file,
                    &rings,
                    &shore,
                    &fx,
                    &evaluated,
                    noop,
                    window_name,
                )?;
            }
            if let Some((labels, pages)) = label_report {
                row.put("labels", labels);
                row.put("pages", pages);
            }
            if drawn.counts.fragments_capped {
                row.notice(Notice::FragmentsCapped(drawn.counts.fragments));
            }
            row.operator_notices(&drawn.counts, fn_rows.as_ref());
            let c = &drawn.counts;
            if c.lights_left_out != left_out || c.shadows_dropped != dropped {
                left_out.clone_from(&c.lights_left_out);
                dropped.clone_from(&c.shadows_dropped);
                row.notice(Notice::LightsOverBudget(left_out.clone(), dropped.clone()));
            }
            if c.clusters_over != clusters_over {
                clusters_over.clone_from(&c.clusters_over);
                let dropped: BTreeSet<&String> =
                    clusters_over.iter().flat_map(|o| &o.dropped).collect();
                if !clusters_over.is_empty() {
                    let clusters: Vec<[u32; 3]> = clusters_over.iter().map(|o| o.cluster).collect();
                    let dropped = dropped.into_iter().cloned().collect();
                    row.notice(Notice::ClusterOverBudget(clusters, dropped));
                }
            }
            if args.counts {
                row.counts(Counted {
                    counts: &drawn.counts,
                    composed: (&composed, logic.columns()),
                    baked,
                    compute_passes: deep_gpu::counted::compute_passes() - passes_before,
                    axes_mapped: &axes_mapped,
                    tiles_selected: selection.tiles_selected,
                    compiled: &compiled,
                    edges: edge_rows,
                });
            }
            if args.lod {
                row.put("lod", selection.rows(&choices));
            }
            passes_before = deep_gpu::counted::compute_passes();
            view3d_reply::ground_reports(
                &mut row,
                &args,
                &scene,
                app,
                &drawn,
                tiles.as_ref(),
                &choices,
            );
            if args.cull_report && capture && !noop {
                row.cull(app, out)?;
            }
            if args.light_cut {
                row.put("light_cut", crate::lod::cut_json(&evaluated, &cut));
            }
            view3d_reply::light_reports(
                &mut row, app, out, &args, &drawn, &choices, capture, noop,
            )?;
            if velocity_on {
                view3d_reply::motion_targets(&mut row, app);
            }
            row.probes(app, &args, &probes_shown, &evaluated)?;
            let fx_size = match args.surface.scale < 1.0 {
                true => surface::scaled(size, args.surface.scale),
                false => size,
            };
            view3d_reply::timed(&mut row, &drawn, &fx, fx_size, cpu_ms, op_declared);
            if !clicks.is_empty() {
                let ids = drawn.targets.as_ref().map(|(_, ids)| ids.as_slice());
                let answered: Vec<_> = clicks
                    .iter()
                    .map(|at| {
                        let p = ids.and_then(|ids| {
                            pick(
                                &evaluated,
                                ids,
                                drawn.depth.as_ref(),
                                &drawn.picks,
                                size,
                                *at,
                                margin,
                            )
                        });
                        let mut hit = p.as_deref().map_or_else(Vec::new, |p| {
                            deep_canvas_scene3d::hit::hits(&evaluated, *at, &[p])
                        });
                        if app.planted == Some(Planted::HitFromDepth) {
                            let depth = drawn.view_depth.as_deref();
                            depth_hits(&mut hit, &evaluated.camera, depth, size, *at);
                        }
                        (*at, p, hit)
                    })
                    .collect();
                row.clicks(&answered);
            }
            frames.push(row.reported(app, out, &args.targets, &drawn.counts)?);
        }
        Ok(())
    })();
    if args.window.is_some() {
        crate::window::unwatch(&ui);
        if let Some(win) = app.window.as_ref() {
            let mut p = win.paint.borrow_mut();
            p.ui = None;
            p.overlays.clear();
        }
    }
    let (msaa, render_targets, mirror_px) = session3::render_targets(app);
    session3::close(app);
    if let Err(r) = result {
        return Err(view3d_reply::with_imports(r, args.imports, &import_report));
    }
    let below = args.surface.scale < 1.0 && !noop;
    let early = below && app.planted == Some(Planted::StatusBeforeUpscale);
    let internal = if below {
        surface::scaled(size, args.surface.scale)
    } else {
        size
    };
    let (scale, upscale) = hist
        .as_ref()
        .and_then(history::Run::surface)
        .unwrap_or(if below {
            (args.surface.scale, args.surface.upscale.name())
        } else {
            (1.0, "none")
        });
    Ok(Played {
        frames,
        fx,
        casts,
        shows,
        below,
        early,
        strokes,
        status_rows: report,
        min_distance: status.as_ref().map(|s| s.min_distance),
        moved,
        scale,
        upscale,
        sharpen: args.surface.sharpen,
        size,
        internal,
        targets: (msaa, render_targets, mirror_px),
        layers: view3d_args::layers_report(&args.doc, &args.hidden),
        device_losses: args.lose_at.map(|_| device_losses),
        worlds,
        imports: args.imports.then_some(import_report),
        receipt: args.receipt.then(|| receipt.unwrap_or_default()),
        cold: cold.map(|(_, r)| r.unwrap_or_default()),
        timings,
        hashes,
        azimuth,
        doc: args.doc,
    })
}
