use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use deep_canvas_effects::fx::{self, Named};
use deep_canvas_effects::module::depth_child;
use deep_canvas_marks::scene::{self, Drawn, Frame, Record, Scope, Type};
use deep_canvas_motion::eval;
use deep_canvas_motion::program::Program;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate as evaluate3, Labels, Scene};
use deep_effects_render::frame::Settings;
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;
use deep_gpu::ring::Mark as RingMark;
use deep_gpu::surface::Path;
use deep_marks_render::gpu::{self, Options, Vello2d, MASK_LAYERS, RENDERER, SHADERS, VELLO_GPU};
use deep_marks_render::layer;
use deep_scene3d_render::status::{Guard, Mode};
use serde_json::{json, Map, Value};

use crate::drawn::Page;
use crate::groups::{self, Clock, Groups, Picture};
use crate::marks2d::{close2, open2, options_of, over, render2, show, Frame2};
use crate::session3::On;
use crate::view3d::FLICKS_PER_SECOND;
use crate::view3d_args::pair;
use crate::view3d_reply::{png, write_named};
use crate::{effects, frames, parity, refused, status, App, Planted};

struct Layer2 {
    id: String,
    three: bool,
    marks: Vec<Arc<Drawn>>,
}

struct Evaluated {
    size: [u32; 2],
    doc: Map<String, Value>,
    items: Map<String, Value>,
    record: Record,
    frame: Frame,
    layers: Vec<Layer2>,
    gpu: Option<(Arc<Scene>, Look3, Settings)>,
    clock: Clock,
    roles: Arc<BTreeMap<String, [f64; 3]>>,
    guard: Option<Guard>,
    packs: Arc<Vec<Named>>,
    page: Option<Arc<Page>>,
    store: Option<PathBuf>,
}

pub(crate) fn packs_of(call: &Value) -> Result<Vec<Named>, Value> {
    let mut out = Vec::new();
    for p in call["packs"].as_array().into_iter().flatten() {
        let dir = p.as_str().or(p["dir"].as_str());
        let dir = dir.ok_or_else(|| refused("bad_input", "a pack is a folder or {id, dir}"))?;
        let path = std::path::Path::new(dir).join("pack.json");
        let text = std::fs::read(&path).map_err(|e| refused("bad_input", format!("{dir}: {e}")))?;
        let manifest = serde_json::from_slice(&text)
            .map_err(|e| refused("bad_input", format!("{dir}: {e}")))?;
        out.extend(fx::named(&manifest));
    }
    Ok(out)
}

fn evaluate(app: &App, call: &Value) -> Result<Evaluated, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let mut doc = call["doc"]
        .as_object()
        .cloned()
        .ok_or_else(|| bad("doc is an object"))?;
    let size = pair(&doc["size"])
        .filter(|s| s[0] > 0 && s[1] > 0)
        .ok_or_else(|| bad("doc: size is [w, h]"))?;
    for (id, item) in doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let items = doc["items"].as_object().expect("just read");
        if let Some(child) = depth_child(items, id, item) {
            return Err(refused(
                "operator_kind_rule",
                format!("items/{child}/parent"),
            ));
        }
    }
    let t = call["t"].as_i64().unwrap_or(0);
    let frames = [t.max(0) as u64];
    crate::grids2d::bake(&mut doc, call, (&frames, FLICKS_PER_SECOND), app.planted)?;
    let record = Record {
        pinned: t,
        ..deep_marks_render::record(call.as_object().expect("a call is an object"))
            .ok_or_else(|| bad("states"))?
    };
    let program = Program::compile(&doc).map_err(|r| refused(r.code, r.path))?;
    let mut state = program.state();
    program.evaluate(t, eval::Validity::Full, &mut state);
    let mut items = eval::items(&doc, &program, &state);
    crate::grids2d::fill(&doc, &mut items, t);
    let view = deep_canvas_marks::drawn::view_of(&doc, &mut items);
    if let Some(v) = &view {
        deep_canvas_marks::drawn::through(v, &mut items);
    }
    if let Some((pass, collection)) = deep_canvas_effects::module::foreign_read(&doc) {
        return Err(refused(
            "collection_other_writer",
            format!("items/{pass}: reads another writer's collection {collection}"),
        ));
    }
    let flat: Map<String, Value> = items
        .iter()
        .filter(|(_, v)| !parity::three_d(v))
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    let mut flat_doc = doc.clone();
    if let Some(Value::Object(listed)) = flat_doc.get_mut("items") {
        listed.retain(|_, v| !parity::three_d(v));
    }
    let ty = drawn_type(app, &call["look"], &doc)?;
    let three: Vec<&str> = items
        .values()
        .filter(|v| parity::three_d(v))
        .filter_map(|v| v["layer"].as_str())
        .collect();
    let role_map = call["look"].get("light").is_some() && call["look"].get("roles").is_none();
    let distance = match doc.contains_key("status_bindings") {
        true => deep_canvas_marks::look::Distance::Everywhere,
        false => deep_canvas_marks::look::Distance::WhereStatusShows,
    };
    let drawing = call["look"]["basis"] == "drawing" && call["look"].get("id").is_some();
    let (palette, look3) = if three.is_empty() {
        let at = if drawing {
            distance
        } else {
            deep_canvas_marks::look::Distance::Everywhere
        };
        (
            layer::palette_where(&palette_look(app, &call["look"]), "light", at)?,
            None,
        )
    } else if role_map {
        let palette = layer::palette(&call["look"], "light")?;
        let look = Look3::from_roles(palette.clone());
        (palette, Some((look, call["look"].clone())))
    } else {
        let themed = crate::status::themed(&call["look"], "light");
        let look = Look3::read(&themed).map_err(|e| bad(&format!("look: {e}")))?;
        (look.roles.clone(), Some((look, themed)))
    };
    let planted = match app.planted {
        Some(Planted::SectorsSourceOver) => scene::Planted::SectorsSourceOver,
        _ => crate::lightfx::scene_plant(app.composed()).unwrap_or(scene::Planted::None),
    };
    let mut frame = scene::frame_planted(&flat_doc, &flat, (&palette, &ty), &record, 1.0, planted)
        .map_err(|r| refused(r.code, r.path))?;
    let store = call["store"].as_str().map(PathBuf::from);
    gpu::pages(&mut frame, store.as_deref())?;
    let layers = frame
        .layers
        .iter()
        .map(|l| Layer2 {
            id: l.id.clone(),
            three: three.contains(&l.id.as_str()),
            marks: l.marks.iter().cloned().collect(),
        })
        .filter(|l| {
            l.three || !l.marks.is_empty() || flat.values().any(|v| v["layer"] == l.id.as_str())
        })
        .collect();
    let gpu = match look3 {
        Some((look, themed)) => {
            let whole = Value::Object(doc.clone());
            let scene = evaluate3(&whole, t, &look, &mut Labels::sharing(app.memo.clone()))
                .map_err(|r| refused(r.code, r.path))?;
            let seed = deep_canvas::document::seed(&doc);
            let settings = effects::settings(
                &scene,
                &themed,
                &look,
                &[],
                t as f64 / 705_600_000.0,
                seed,
                effects::Seeding::Item,
            );
            Some((Arc::new(scene), look, settings))
        }
        None => None,
    };
    let roles: BTreeMap<String, [f64; 3]> = palette
        .iter()
        .map(|(k, c)| (k.clone(), c.map(|v| f64::from(v) / 255.0)))
        .collect();
    let page = page_of(&ty, view.as_ref(), &doc, &roles, call)?;
    let guard = match doc.contains_key("status_bindings") {
        true => layer::status_map(&call["look"])?,
        false => None,
    };
    Ok(Evaluated {
        size,
        guard: guard.map(|s| status::guard_of(&s, s.min_distance, Mode::Line)),
        packs: Arc::new(packs_of(call)?),
        clock: Clock::of(&doc, t),
        doc,
        items,
        record,
        frame,
        layers,
        gpu,
        roles: Arc::new(roles),
        page,
        store,
    })
}

fn palette_look<'a>(app: &App, look: &'a Value) -> std::borrow::Cow<'a, Value> {
    if app.planted != Some(Planted::ProfileAdmitsZeroBreaks) {
        return std::borrow::Cow::Borrowed(look);
    }
    let mut look = look.clone();
    let lines = look.get_mut("lines").and_then(Value::as_object_mut);
    for line in lines.into_iter().flat_map(|m| m.values_mut()) {
        if let Some(profile) = line.get_mut("profile").and_then(Value::as_object_mut) {
            profile.remove("breaks");
        }
    }
    std::borrow::Cow::Owned(look)
}

pub(crate) fn drawn_type(app: &App, look: &Value, doc: &Map<String, Value>) -> Result<Type, Value> {
    let size = pair(&doc["size"]).unwrap_or([0, 0]).map(f64::from);
    let shipped;
    let def = match look {
        Value::String(id) => match deep_canvas_marks::look::shipped(id) {
            Some(d) => {
                shipped = d;
                &shipped
            }
            None => return Ok(Type::default()),
        },
        other => other,
    };
    if def.get("roles").is_none() {
        return Ok(Type::default());
    }
    let unguarded = app.planted == Some(Planted::ProfileAdmitsZeroBreaks);
    let drawn = deep_canvas_marks::drawn::read_look_in(def, size, unguarded)
        .map_err(|r| json!({"ok": false, "code": r.code, "path": r.path, "reason": r.path}))?;
    Ok(Type {
        drawn,
        first_rim: app.planted == Some(Planted::RimKeepsFirst),
        flat_ink: app.planted == Some(Planted::InkFillFlat),
        ..Type::default()
    })
}

pub(crate) fn page_of(
    ty: &Type,
    view: Option<&deep_canvas_marks::drawn::View>,
    doc: &Map<String, Value>,
    roles: &BTreeMap<String, [f64; 3]>,
    call: &Value,
) -> Result<Option<Arc<Page>>, Value> {
    let Some(look) = &ty.drawn else {
        return Ok(None);
    };
    let view = view
        .copied()
        .unwrap_or(deep_canvas_marks::drawn::View::NONE);
    let empty = Map::new();
    let assets = call["assets"].as_object().unwrap_or(&empty);
    Ok(Some(Arc::new(Page::of(look, &view, doc, roles, assets)?)))
}

fn missing(item: &str) -> Value {
    json!({"ok": false, "code": "module_missing", "path": format!("items/{item}")})
}

fn path_of(app: &App, l: &Layer2) -> Value {
    if l.three {
        return json!("gpu_layer");
    }
    let marks = || l.marks.iter().map(|m| &**m);
    let Some(item) = layer::gpui_lacks(marks()) else {
        return json!("gpui");
    };
    if !app.vello.enabled {
        return missing(&item);
    }
    gpu::refusal(marks()).unwrap_or_else(|| json!("gpu_layer"))
}

#[derive(Default)]
struct Asks {
    options: Options,
    base: Option<image::RgbaImage>,
    keep: bool,
    other: Option<image::RgbaImage>,
}

fn vello_picture(
    app: &App,
    ev: &Evaluated,
    marks: Vec<Arc<Drawn>>,
    asks: Asks,
) -> Result<Picture, Value> {
    let (size, clock, roles, planted) = (ev.size, ev.clock, ev.roles.clone(), app.planted);
    let (guard, packs) = (ev.guard.clone(), ev.packs.clone());
    let page = ev.page.clone();
    app.worker.run(move |state| {
        let device = state.gpu.recover().map_err(|e| refused("no_device", e))?;
        let vello = state
            .vello2d
            .get_or_insert_with(|| Vello2d::new(&device.device, wgpu::TextureFormat::Rgba8Unorm));
        let Asks {
            options,
            base,
            keep,
            other,
        } = asks;
        if base.is_none() && !keep && !groups::composited(marks.iter().map(|m| &**m)) {
            let marks: Vec<&Drawn> = marks.iter().map(|m| &**m).collect();
            let image = vello.picture(&device.device, &device.queue, &marks, size, options)?;
            return Ok(Picture {
                image,
                floats: None,
                inputs: Vec::new(),
                costs: Vec::new(),
            });
        }
        let layer = groups::Layer {
            layers: &[&marks],
            size,
            options,
            clock,
            roles: &roles,
            packs: &packs,
            canonical: true,
            base: base.as_ref(),
            keep,
            planted: planted.and_then(Planted::composed),
            guard: guard.as_ref(),
            other: other.as_ref(),
            page: page.as_deref(),
            ground: false,
        };
        state
            .groups
            .get_or_insert_with(|| Groups::new(&device.device))
            .picture(&device, vello, &layer)
    })
}

fn ground_row(app: &App, out: &str, ev: &Evaluated) -> Result<Option<Value>, Value> {
    let Some(page) = ev.page.clone() else {
        return Ok(None);
    };
    let size = ev.size;
    let picture = app.worker.run(move |state| {
        let device = state.gpu.recover().map_err(|e| refused("no_device", e))?;
        state
            .groups
            .get_or_insert_with(|| Groups::new(&device.device))
            .ground(&device, &page, size)
    })?;
    let Some(p) = picture else {
        return Ok(None);
    };
    let mut side = json!({"png": write_png(out, &p.image)?});
    kept(out, &mut side, &p)?;
    Ok(Some(
        json!({"layer": "ground", "dim": "2d", "drawn": {"gpu_layer": side}}),
    ))
}

fn gate(app: &App, marks: &[Arc<Drawn>]) -> Result<(), Value> {
    if !app.vello.enabled {
        return Err(json!({"ok": false, "code": "vello_gpu_off", "path": "spike"}));
    }
    gpu::refusal(marks.iter().map(|m| &**m)).map_or(Ok(()), Err)
}

fn draw2(
    app: &mut App,
    renderer: &str,
    marks: &[Arc<Drawn>],
    ev: &Evaluated,
) -> Result<image::RgbaImage, Value> {
    let size = ev.size;
    match renderer {
        "vello_cpu" => layer::vello(marks, size),
        "gpu_layer" => {
            gate(app, marks)?;
            let options = options_of(app.planted);
            let asks = Asks {
                options,
                ..Asks::default()
            };
            Ok(vello_picture(app, ev, marks.to_vec(), asks)?.image)
        }
        _ => {
            if let Some(item) = layer::gpui_lacks(marks.iter().map(|m| &**m)) {
                return Err(missing(&item));
            }
            gpui2(app, marks, size, ev.store.as_deref())
        }
    }
}

#[cfg(target_os = "macos")]
fn gpui2(
    app: &mut App,
    marks: &[Arc<Drawn>],
    size: [u32; 2],
    store: Option<&std::path::Path>,
) -> Result<image::RgbaImage, Value> {
    let planted = layer::Planted {
        shifts_glyphs: app.planted == Some(Planted::ShiftsGlyphQuads),
        paths_apart: app.planted == Some(Planted::SectorsSourceOver),
    };
    layer::gpui(&mut app.cx, marks, size, planted, store)
}

#[cfg(not(target_os = "macos"))]
fn gpui2(
    _: &mut App,
    _: &[Arc<Drawn>],
    _: [u32; 2],
    _: Option<&std::path::Path>,
) -> Result<image::RgbaImage, Value> {
    Err(refused(
        "unsupported_platform",
        "GPUI draws a 2D writer layer on its Metal renderer, on macOS",
    ))
}

fn write_png(out: &str, image: &image::RgbaImage) -> Result<String, Value> {
    write_named(
        out,
        &png(image.as_raw(), [image.width(), image.height()])?,
        "png",
    )
}

fn kept(out: &str, side: &mut Value, p: &Picture) -> Result<(), Value> {
    if let Some(floats) = &p.floats {
        side["f32"] = json!(write_named(out, floats, "f32")?);
        let mut listed = Vec::new();
        for i in &p.inputs {
            listed.push(json!({
                "group": i.group, "mode": i.mode,
                "backdrop": write_named(out, &i.backdrop, "f32")?,
                "source": write_named(out, &i.source, "f32")?,
            }));
        }
        side["blend_inputs"] = json!(listed);
    }
    Ok(())
}

fn other_writers(app: &App, l: &Layer2, ev: &Evaluated) -> Result<Option<image::RgbaImage>, Value> {
    if app.planted != Some(Planted::BackdropReadsOtherWriter) {
        return Ok(None);
    }
    let mut under = image::RgbaImage::new(ev.size[0], ev.size[1]);
    for below in ev.layers.iter().take_while(|b| b.id != l.id) {
        image::imageops::overlay(&mut under, &layer::vello(&below.marks, ev.size)?, 0, 0);
    }
    Ok(Some(under))
}

fn side(
    app: &mut App,
    out: &str,
    renderer: &str,
    l: &Layer2,
    ev: &Evaluated,
    float: bool,
) -> Value {
    let mut run = || -> Result<Value, Value> {
        if l.three {
            if renderer != "gpu_layer" {
                return Err(
                    json!({"ok": false, "code": "layer_3d", "path": format!("layers/{}", l.id)}),
                );
            }
            let picture = draw3(app, ev, l, float)?;
            let mut side = json!({"png": write_png(out, &picture.image)?, "runs": []});
            kept(out, &mut side, &picture)?;
            return Ok(side);
        }
        let other = other_writers(app, l, ev)?;
        let (picture, whole) = if renderer == "gpu_layer" && (float || other.is_some()) {
            gate(app, &l.marks)?;
            let asks = Asks {
                keep: float,
                other,
                ..Asks::default()
            };
            let p = vello_picture(app, ev, l.marks.clone(), asks)?;
            (p.image.clone(), Some(p))
        } else {
            (draw2(app, renderer, &l.marks, ev)?, None)
        };
        let mut runs = Vec::new();
        for r in layer::runs(&l.marks) {
            let mask = draw2(app, renderer, &r.marks, ev)?;
            runs.push(json!({"id": r.id, "kind": r.kind, "png": write_png(out, &mask)?}));
        }
        let mut side = json!({"png": write_png(out, &picture)?, "runs": runs});
        if let Some(p) = &whole {
            kept(out, &mut side, p)?;
            side["target_costs"] = json!(p.costs);
        }
        Ok(side)
    };
    match run() {
        Ok(v) | Err(v) => v,
    }
}

pub fn layers(app: &mut App, out: &str, call: &Value) -> Value {
    let mut run = || -> Result<Value, Value> {
        let by: Vec<&str> = call["by"]
            .as_array()
            .ok_or_else(|| refused("bad_input", "by is a list"))?
            .iter()
            .map(|r| match r.as_str() {
                Some(r @ ("gpui" | "gpu_layer" | "vello_cpu")) => Ok(r),
                _ => Err(refused("bad_input", "by: gpui, gpu_layer or vello_cpu")),
            })
            .collect::<Result<_, _>>()?;
        let ev = evaluate(app, call)?;
        let mut listed = Vec::new();
        for l in &ev.layers {
            let mut drawn = Map::new();
            for r in &by {
                let float = call["float"] == true;
                drawn.insert(r.to_string(), side(app, out, r, l, &ev, float));
            }
            let edges = serde_json::to_vec(&layer::edges(&l.marks)?)
                .map_err(|e| refused("not_written", e.to_string()))?;
            listed.push(json!({
                "layer": l.id, "dim": if l.three { "3d" } else { "2d" }, "path": path_of(app, l),
                "edges": write_named(out, &edges, "json")?, "drawn": drawn,
            }));
        }
        if call["ground"] == true {
            listed.extend(ground_row(app, out, &ev)?);
        }
        let mut reply = json!({"layers": listed, "backends": backends()});
        if call["target_costs"] == true {
            let rows = listed_costs(&reply);
            reply["target_costs"] = json!(rows);
        }
        Ok(reply)
    };
    match run() {
        Ok(v) | Err(v) => v,
    }
}

fn listed_costs(reply: &Value) -> Vec<Value> {
    let rows = reply["layers"].as_array().into_iter().flatten();
    rows.flat_map(|l| {
        l["drawn"]["gpu_layer"]["target_costs"]
            .as_array()
            .cloned()
            .unwrap_or_default()
    })
    .collect()
}

fn backends() -> Value {
    deep_canvas_seams::json(&[
        ("gpu", deep_gpu::seam::BACKEND),
        ("fonts", deep_text::FONTS),
        ("cpu", deep_canvas_seams::cpu(std::env::consts::ARCH)),
    ])
}

pub fn renderer2d() -> Value {
    json!({
        "renderer": {"name": RENDERER, "version": VELLO_GPU},
        "mask_layers": MASK_LAYERS,
        "shaders": SHADERS,
    })
}

pub fn frames2d(app: &App, call: &Value) -> Value {
    let run = || -> Result<Value, Value> {
        let count = |k: &str| {
            call[k]
                .as_u64()
                .ok_or_else(|| refused("bad_input", format!("{k} is a count")))
        };
        let (warmup, frames) = (count("warmup")?, count("frames")?);
        let ev = evaluate(app, call)?;
        let l = ev
            .layers
            .iter()
            .find(|l| !l.three)
            .ok_or_else(|| refused("bad_input", "the document has no 2D writer layer"))?;
        let marks = l.marks.clone();
        let (size, options) = (ev.size, options_of(app.planted));
        let rows = app.worker.run(move |state| {
            let device = state.gpu.recover().map_err(|e| refused("no_device", e))?;
            frames2d_on(&device, &marks, size, options, warmup, frames)
        })?;
        Ok(json!({
            "renderer": {"name": RENDERER, "version": VELLO_GPU},
            "size": size,
            "frames": rows,
        }))
    };
    run().unwrap_or_else(|e| e)
}

fn frames2d_on(
    device: &Device,
    marks: &[Arc<Drawn>],
    size: [u32; 2],
    options: Options,
    warmup: u64,
    frames: u64,
) -> Result<Vec<Value>, Value> {
    use deep_gpu::alloc;
    let d = &device.device;
    let format = wgpu::TextureFormat::Rgba8Unorm;
    let target = d.create_texture(&wgpu::TextureDescriptor {
        label: Some("frames2d"),
        size: wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
        view_formats: &[],
    });
    let view = target.counted_view(&Default::default());
    let period = device.timestamps.period_ns.map(f64::from);
    let query = period.map(|_| {
        let set = d.create_query_set(&wgpu::QuerySetDescriptor {
            label: Some("frames2d"),
            ty: wgpu::QueryType::Timestamp,
            count: 2,
        });
        let buffer = |usage| {
            d.create_buffer(&wgpu::BufferDescriptor {
                label: Some("frames2d"),
                size: 16,
                usage,
                mapped_at_creation: false,
            })
        };
        use wgpu::BufferUsages as B;
        (
            set,
            buffer(B::QUERY_RESOLVE | B::COPY_SRC),
            buffer(B::MAP_READ | B::COPY_DST),
        )
    });
    let mut vello = Vello2d::new(d, format);
    vello.time_frames(query.as_ref().map(|(set, ..)| set.clone()));
    let marks: Vec<&Drawn> = marks.iter().map(|m| &**m).collect();
    alloc::core_thread();
    let mut rows = Vec::with_capacity(frames as usize);
    for frame in 0..warmup + frames {
        let mut encoder = alloc::outside(|| d.create_command_encoder(&Default::default()));
        let timed = frame >= warmup;
        if timed {
            alloc::start();
        }
        let began = Instant::now();
        let drawn = vello.draw(
            d,
            &device.queue,
            &mut encoder,
            marks.iter().copied(),
            size,
            &view,
            options,
        );
        let cpu_ms = began.elapsed().as_secs_f64() * 1e3;
        let allocs = if timed { alloc::stop() } else { 0 };
        drawn?;
        alloc::outside(|| device.queue.submit([encoder.finish()]));
        deep_gpu::memory::drain(device);
        if let Some((set, resolve, read, ..)) = &query {
            alloc::outside(|| {
                let mut encoder = d.create_command_encoder(&Default::default());
                encoder.resolve_query_set(set, 0..2, resolve, 0);
                encoder.copy_buffer_to_buffer(resolve, 0, read, 0, 16);
                device.queue.submit([encoder.finish()]);
            });
        }
        let gpu_ms = match (&query, period) {
            (Some((.., read)), Some(period)) => {
                let slice = read.slice(..);
                slice.map_async(wgpu::MapMode::Read, |_| {});
                let _ = deep_gpu::wait::poll(d, "frames2d");
                let ms = match slice.get_mapped_range() {
                    Ok(data) => {
                        let tick = |b: &[u8]| u64::from_le_bytes(b.try_into().unwrap_or([0; 8]));
                        let (a, b) = (tick(&data[..8]), tick(&data[8..16]));
                        if b > a {
                            (b - a) as f64 * period / 1e6
                        } else {
                            f64::NAN
                        }
                    }
                    Err(_) => f64::NAN,
                };
                read.unmap();
                ms
            }
            _ => {
                let _ = deep_gpu::wait::poll(d, "frames2d");
                f64::NAN
            }
        };
        if timed {
            rows.push(json!({
                "frame": frame - warmup,
                "gpu_ms": gpu_ms,
                "cpu_ms": cpu_ms,
                "allocs": allocs,
            }));
        }
    }
    Ok(rows)
}

pub fn vello_gpu(app: &App) -> Value {
    json!({
        "renderer": {"name": RENDERER, "version": VELLO_GPU},
        "spike": app.vello.record, "enabled": app.vello.enabled, "mask_layers": MASK_LAYERS,
    })
}

fn draw3(app: &App, ev: &Evaluated, l: &Layer2, keep: bool) -> Result<Picture, Value> {
    let Some((scene, look, settings)) = &ev.gpu else {
        return Err(refused("bad_input", "a 3D layer with no scene"));
    };
    let on = On {
        worker: &app.worker,
        path: Path::Copy,
        backend: app.backend,
        planted: None,
    };
    let rgba = parity::offscreen3(&on, scene.clone(), look.clone(), settings, ev.size)?;
    let base = image::RgbaImage::from_raw(ev.size[0], ev.size[1], rgba)
        .ok_or_else(|| refused("no_read_back", "the 3D layer"))?;
    if keep || groups::composited(l.marks.iter().map(|m| &**m)) {
        let asks = Asks {
            base: Some(base),
            keep,
            other: other_writers(app, l, ev)?,
            ..Asks::default()
        };
        return vello_picture(app, ev, l.marks.clone(), asks);
    }
    let marks: Vec<&Drawn> = l.marks.iter().map(|m| &**m).collect();
    let image = over(&base, &marks, ev.size)?;
    Ok(Picture {
        image,
        floats: None,
        inputs: Vec::new(),
        costs: Vec::new(),
    })
}

fn picture_of(image: &image::RgbaImage) -> Arc<crate::window::RenderImage> {
    let mut bgra = image.clone();
    for p in bgra.pixels_mut() {
        p.0.swap(0, 2);
    }
    Arc::new(crate::window::RenderImage::new([crate::window::frame(
        bgra,
    )]))
}

pub fn window2d(app: &mut App, out: &str, call: &Value) -> Value {
    let run = |app: &mut App| -> Result<Value, Value> {
        let ev = evaluate(app, call)?;
        let mut paths = Vec::new();
        let (mut under, mut over, mut surface) = (Vec::new(), Vec::new(), None);
        let frame2 = |marks| Frame2 {
            layers: vec![marks],
            clock: ev.clock,
            roles: ev.roles.clone(),
            guard: ev.guard.clone(),
            packs: ev.packs.clone(),
            page: ev.page.clone(),
            print: None,
            indexed: None,
            mix: None,
            store: ev.store.clone(),
        };
        for l in &ev.layers {
            let path = path_of(app, l);
            paths.push(json!({"layer": l.id, "path": path}));
            match path.as_str() {
                Some("gpui") => {
                    let picture = picture_of(&gpui2(app, &l.marks, ev.size, ev.store.as_deref())?);
                    if surface.is_some() {
                        &mut over
                    } else {
                        &mut under
                    }
                    .push(picture);
                }
                Some("gpu_layer") if !l.three && surface.is_none() => {
                    surface = Some(status_in_backdrop(app, call, &ev, l.marks.clone())?)
                }
                Some(_) => {
                    return Err(refused(
                        "bad_input",
                        format!(
                            "window2d shows one 2D layer on the GPU layer; {} is another",
                            l.id
                        ),
                    ))
                }
                None => return Err(path),
            }
        }
        let mut status = status_picture(app, call, &ev)?;
        if app.planted == Some(Planted::LightEveryChild) {
            let marks = layer::status_marks(&ev.doc, &ev.items, &ev.record, &call["look"])?;
            let palette = layer::palette(&call["look"], "light")?;
            crate::lightfx::lit_status(&mut status, &marks, &ev.items, &palette);
        }
        over.push(picture_of(&status));
        app.window(ev.size)?;
        let opened = match surface {
            Some(marks) => Some(open2(
                app,
                Arc::new(Mutex::new(Arc::new(frame2(marks)))),
                ev.size,
                None,
                Default::default(),
            )?),
            None => None,
        };
        {
            let win = app.window.as_ref().expect("opened above");
            let mut p = win.paint.borrow_mut();
            p.page = (32, vec![ev.frame.ground]);
            p.view = [0, 0];
            p.size = ev.size;
            p.card = frames::card_of(call);
            p.waits_on_gpu = false;
            p.overlays.clear();
            p.pairs_newest = false;
            p.ui = opened.as_ref().map(|(ui, _)| ui.clone());
            p.pictures = [under, over];
        }
        let shown = match &opened {
            Some((_, error)) => {
                render2(app, 1)?;
                if let Some(e) = error.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    return Err(e.into());
                }
                show(app, 1).map_err(Value::from)
            }
            None => {
                app.window.as_ref().expect("opened").present(&mut app.cx);
                Ok(())
            }
        };
        let image = shown.and_then(|()| {
            app.window
                .as_ref()
                .expect("opened")
                .capture(&mut app.cx)
                .map_err(|e| refused("no_capture", e))
        });
        if let Some((ui, _)) = &opened {
            close2(app, ui);
        } else if let Some(win) = app.window.as_ref() {
            let mut p = win.paint.borrow_mut();
            p.pictures = Default::default();
            p.card = None;
        }
        let image = image?;
        Ok(json!({"window": write_png(out, &image)?, "layers": paths}))
    };
    match run(app) {
        Ok(v) | Err(v) => v,
    }
}

fn status_in_backdrop(
    app: &App,
    call: &Value,
    ev: &Evaluated,
    mut marks: Vec<Arc<Drawn>>,
) -> Result<Vec<Arc<Drawn>>, Value> {
    if app.planted != Some(Planted::BackdropReadsStatus) {
        return Ok(marks);
    }
    let status = layer::status_marks(&ev.doc, &ev.items, &ev.record, &call["look"])?;
    let at = marks
        .iter()
        .position(|d| {
            d.scopes
                .iter()
                .any(|s| matches!(s, Scope::Opacity { effect: Some(e), .. } if e.backdrop))
        })
        .unwrap_or(marks.len());
    for m in status {
        let mark = scene::Mark::Rect {
            item: m.item,
            bounds: m.bounds,
            radius: m.radius,
            fill: scene::Fill::Solid(m.color),
        };
        marks.insert(
            at,
            Arc::new(Drawn {
                mark,
                clip: None,
                scopes: Vec::new(),
            }),
        );
    }
    Ok(marks)
}

#[cfg(target_os = "macos")]
fn status_picture(app: &mut App, call: &Value, ev: &Evaluated) -> Result<image::RgbaImage, Value> {
    layer::status(
        &mut app.cx,
        &ev.doc,
        &ev.items,
        &ev.record,
        &call["look"],
        &ev.frame,
    )
}

#[cfg(not(target_os = "macos"))]
fn status_picture(_: &mut App, _: &Value, _: &Evaluated) -> Result<image::RgbaImage, Value> {
    Err(refused(
        "unsupported_platform",
        "GPUI draws status marks on macOS",
    ))
}

pub fn spike2d(app: &mut App, out: &str, call: &Value) -> Value {
    let _ = out;
    let run = |app: &mut App| -> Result<Value, Value> {
        let count = call["frames"]
            .as_u64()
            .filter(|n| *n > 0)
            .ok_or_else(|| refused("bad_input", "frames is a count"))?;
        let ev = evaluate(app, call)?;
        let l = ev
            .layers
            .iter()
            .find(|l| !l.three)
            .ok_or_else(|| refused("bad_input", "the document has no 2D writer layer"))?;
        app.window(ev.size)?;
        {
            let win = app.window.as_ref().expect("opened above");
            let mut p = win.paint.borrow_mut();
            p.page = (32, vec![ev.frame.ground]);
            p.view = [0, 0];
            p.size = ev.size;
            p.card = None;
            p.waits_on_gpu = false;
            p.overlays.clear();
            p.pairs_newest = false;
            p.ui = None;
        }
        let baseline = frames::baseline_ns(app);
        let frame = Frame2 {
            layers: vec![l.marks.clone()],
            clock: ev.clock,
            roles: ev.roles.clone(),
            guard: ev.guard.clone(),
            packs: ev.packs.clone(),
            page: ev.page.clone(),
            print: None,
            indexed: None,
            mix: None,
            store: ev.store.clone(),
        };
        let (ui, error) = open2(
            app,
            Arc::new(Mutex::new(Arc::new(frame))),
            ev.size,
            None,
            Default::default(),
        )?;
        app.window.as_ref().expect("opened").paint.borrow_mut().ui = Some(ui.clone());
        ui.record(false);
        ui.take_record();
        ui.record(true);
        let mut listed = Vec::with_capacity(count as usize);
        let timed = (|| -> Result<(), Value> {
            for n in 0..count {
                let (_, render_handoff) = render2(app, n)?;
                if let Some(e) = error.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    return Err(e.into());
                }
                let win = app.window.as_ref().expect("opened");
                win.present(&mut app.cx);
                let ui_time = win.paint.borrow().ui_time + ui.take_committed();
                frames::gpui_idle();
                let marks = ui.take_record();
                let cb = marks.iter().find_map(|m| match m {
                    RingMark::Sampled { frame, buffer, .. } if *frame == n => Some(*buffer),
                    _ => None,
                });
                let gpu = cb
                    .and_then(|cb| {
                        marks.iter().find_map(|m| match m {
                            RingMark::Completed { buffer, gpu_ns } if *buffer == cb => {
                                Some(*gpu_ns)
                            }
                            _ => None,
                        })
                    })
                    .unwrap_or(0)
                    .saturating_sub(baseline);
                let (render_ms, ui_ms) = (
                    render_handoff.as_secs_f64() * 1e3,
                    ui_time.as_secs_f64() * 1e3,
                );
                let gpu_ms = gpu as f64 / 1e6;
                listed.push(json!({
                    "frame": n, "handoff_ms": render_ms + ui_ms + gpu_ms,
                    "render_ms": render_ms, "ui_ms": ui_ms, "gpu_ms": gpu_ms,
                }));
            }
            Ok(())
        })();
        ui.record(false);
        close2(app, &ui);
        timed?;
        Ok(json!({
            "renderer": {"name": RENDERER, "version": VELLO_GPU},
            "size": ev.size, "frames": listed,
        }))
    };
    match run(app) {
        Ok(v) | Err(v) => v,
    }
}
