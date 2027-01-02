use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, Mutex};

use deep_canvas::columns::baked::Arrays;
use deep_canvas_scene3d::hit::Hit;
use deep_canvas_scene3d::label::PAGE;
use deep_canvas_scene3d::lod::Choice;
use deep_canvas_scene3d::mapped_lens::bends;
use deep_canvas_scene3d::module::{GEOMETRY_PASS, LENS_RESAMPLE_PASS, OUTPUT_PASS};
use deep_canvas_scene3d::scene::{Overlay, Scene};
use deep_canvas_scene3d::shore::Field;
use deep_canvas_scene3d::spans::{Kept, Span};
use deep_canvas_scene3d::strokes::Dab;
use deep_effects_render::frame::Effects;
use deep_effects_render::reference::{f16_to_f32, f32_to_f16};
use deep_scene3d_render::status::{COLORS_PASS, GUARD_PASS};
use deep_scene3d_render::surface::{OUTLINE_PASS, SHARPEN_PASS, UPSCALE_PASS};
use deep_scene3d_render::{Counts, SHADOW_PASS};
use image::ImageEncoder as _;
use serde_json::{json, Map, Value};

use crate::frames::hex;
use crate::refusal::Refusal;
use crate::session3::{self, lock, Drawn};
use crate::view3d_args::Args;
use crate::{refused, App, Planted};

#[derive(Default)]
pub(crate) struct Row(Map<String, Value>);

pub(crate) struct Shows {
    pub(crate) mode: &'static str,
    pub(crate) shows: i64,
    pub(crate) window: Vec<i64>,
    pub(crate) rendered: Vec<i64>,
}

pub(crate) enum Notice {
    MotionBlurCapped(u32),
    VelocityTopology(String),
    FragmentsCapped(u64),
    LightResponseRange(String, f64),
    OffsetClamped(String, f64),
    NormalInvalid(String, String, u32, f64),
    LightsOverBudget(Vec<String>, Vec<String>),
    ClusterOverBudget(Vec<[u32; 3]>, Vec<String>),
    Posed(Value),
    Fallback(String, String),
}

impl Notice {
    fn row(&self) -> Value {
        match self {
            Notice::MotionBlurCapped(cap) => json!({"code": "motion_blur_capped", "samples": cap}),
            Notice::VelocityTopology(item) => json!({"code": "velocity_topology", "item": item}),
            Notice::FragmentsCapped(n) => json!({"code": "fragments_capped", "fragments": n}),
            Notice::LightResponseRange(op, t) => {
                json!({"code": "light_response.range", "op": op, "t": t})
            }
            Notice::OffsetClamped(op, t) => {
                json!({"code": "operator.offset_clamped", "op": op, "t": t})
            }
            Notice::NormalInvalid(op, item, vertex, t) => {
                json!({"code": "operator.normal_invalid", "op": op, "item": item, "vertex": vertex, "t": t})
            }
            Notice::LightsOverBudget(lights, shadows) => {
                json!({"code": "lights_over_budget", "lights": lights, "shadows": shadows})
            }
            Notice::ClusterOverBudget(clusters, dropped) => {
                json!({"code": "cluster_over_budget", "clusters": clusters, "dropped": dropped})
            }
            Notice::Posed(row) => row.clone(),
            Notice::Fallback(item, code) => json!({"code": code, "item": item}),
        }
    }
}

pub(crate) struct Edges {
    derived: Map<String, Value>,
    spans: [Map<String, Value>; 3],
    segments: Map<String, Value>,
}

impl Edges {
    pub(crate) fn of(scene: &Scene, composed: &Value, kept: &mut Kept) -> Edges {
        let derived = scene
            .layers
            .iter()
            .flat_map(|l| &l.lines)
            .filter_map(|l| Some((l.id.clone(), json!(u32::from(l.edges.as_ref()?.derived)))))
            .collect();
        let mut spans = [Map::new(), Map::new(), Map::new()];
        for l in scene.layers.iter().flat_map(|l| &l.lines) {
            let Some(r) = deep_canvas_scene3d::spans::report(scene, l, kept) else {
                continue;
            };
            let rows = |list: &[Span]| -> Value {
                let row = |s: &Span| json!({"edge": s.edge, "from": s.from, "to": s.to, "hidden": s.hidden});
                list.iter().map(row).collect()
            };
            spans[0].insert(l.id.clone(), rows(&r.spans));
            spans[1].insert(l.id.clone(), rows(&r.dashes));
            spans[2].insert(l.id.clone(), json!(u32::from(r.computed)));
        }
        let segments = scene
            .layers
            .iter()
            .flat_map(|l| &l.lines)
            .filter(|l| l.edges.is_some())
            .map(|l| {
                (
                    l.id.clone(),
                    json!(l.segments.iter().map(|s| [s.a, s.b]).collect::<Vec<_>>()),
                )
            })
            .chain(crate::fed::segments(scene, composed))
            .collect();
        Edges {
            derived,
            spans,
            segments,
        }
    }
}

pub(crate) struct Counted<'a> {
    pub(crate) counts: &'a Counts,
    pub(crate) composed: (&'a Value, &'a Arrays),
    pub(crate) baked: u32,
    pub(crate) compute_passes: u64,
    pub(crate) axes_mapped: &'a [String],
    pub(crate) tiles_selected: usize,
    pub(crate) compiled: &'a [&'static str],
    pub(crate) edges: Edges,
}

impl Row {
    pub(crate) fn put(&mut self, key: &str, v: impl Into<Value>) {
        self.0.insert(key.into(), v.into());
    }

    pub(crate) fn operator_notices(&mut self, c: &Counts, functions: Option<&Value>) {
        for (op, t) in &c.light_response_range {
            self.notice(Notice::LightResponseRange(op.clone(), *t));
        }
        for (op, t) in &c.offset_clamped {
            self.notice(Notice::OffsetClamped(op.clone(), *t));
        }
        for (op, item, vertex, t) in &c.normal_invalid {
            self.notice(Notice::NormalInvalid(op.clone(), item.clone(), *vertex, *t));
        }
        if let Some(rows) = functions {
            self.put("light_functions", rows.clone());
        }
    }

    pub(crate) fn mapped(
        &mut self,
        memo: &RefCell<deep_canvas_scene3d::contributed::Memo>,
        asks: (bool, bool),
    ) -> Vec<String> {
        crate::fed::mapped(memo, asks, &mut self.0)
    }

    pub(crate) fn shade(
        &mut self,
        app: &App,
        bakes: &mut crate::probes::Bakes,
        scene: &mut Scene,
    ) -> Result<crate::probes::Shown, Value> {
        let shown = bakes.shade(app, scene)?;
        if shown.rows.iter().any(|r| r["ready"] == json!(false)) {
            self.put("settling", true);
        }
        Ok(shown)
    }

    pub(crate) fn probes(
        &mut self,
        app: &App,
        args: &Args,
        shown: &crate::probes::Shown,
        scene: &Scene,
    ) -> Result<(), Value> {
        let asked = (args.probes, args.probe_points.as_deref());
        crate::probes::report(app, &mut self.0, asked, shown, scene)
    }

    pub(crate) fn volumes(
        &mut self,
        app: &App,
        args: &Args,
        scene: &Scene,
        noop: bool,
    ) -> Result<(), Value> {
        if args.volumes {
            let key = session3::volumes_key(app).unwrap_or_default();
            let items: Map<String, Value> =
                key.items.into_iter().map(|(k, v)| (k, json!(v))).collect();
            let fog = if key.fog.is_empty() { "none" } else { key.fog };
            let mut volumes = json!({"on": key.on, "fog": fog, "march": key.march, "items": items, "media": crate::medium::media(scene)});
            let steps = if noop {
                None
            } else {
                session3::smoke_steps(app)?
            };
            if let Some([read, skipped]) = steps {
                volumes["smoke_steps"] = json!({"read": read, "skipped": skipped});
            }
            self.put("volumes", volumes);
        }
        if let Some(at) = &args.fog_points {
            let read = if noop {
                vec![[0.0, 0.0, 0.0, 1.0]; at.len()]
            } else {
                session3::fog_points(app, at.clone(), args.size)?
            };
            let points: Vec<Value> = at
                .iter()
                .zip(read)
                .map(|(p, r)| json!({"at": p, "transmittance": [r[3], r[3], r[3]], "in_scatter": [r[0], r[1], r[2]]}))
                .collect();
            self.put("fog_points", points);
        }
        Ok(())
    }

    pub(crate) fn breakables(&mut self, drawn: &Map<String, Value>, t: i64) {
        crate::physics::report(drawn, t, &mut self.0);
    }

    pub(crate) fn carried(&mut self, carried: Option<Value>) {
        if let Some(c) = carried.filter(|c| c.as_object().is_some_and(|m| !m.is_empty())) {
            self.0.insert("carried".into(), c);
        }
    }

    pub(crate) fn timed(&mut self, counts: &Counts) {
        crate::fed::timed(&mut self.0, counts);
    }

    pub(crate) fn samples(&mut self, drawn: u32, settling: bool) {
        self.0.insert(
            "samples".into(),
            json!({"drawn": drawn, "settling": settling}),
        );
    }

    pub(crate) fn overlays(&mut self, overlays: &[Overlay]) {
        let row = |o: &Overlay| {
            let mut row = json!({"id": o.id, "at": o.origin});
            if let Some(l) = &o.leader {
                let to = l.points.as_ref().and_then(|p| p.last());
                row["leader"] = to.map_or(Value::Null, |to| json!({"to": to}));
            }
            if let Some(e) = &o.edge {
                row["edge"] = json!(u8::from(e.clamped));
                row["edge_angle"] = json!(e.angle);
            }
            row
        };
        let rows = Value::Array(overlays.iter().map(row).collect());
        self.0.insert("overlays".into(), rows);
    }

    pub(crate) fn history(&mut self, s: Shows) {
        self.0.insert(
            "history".into(),
            json!({"mode": s.mode, "shows": s.shows, "window": s.window, "rendered": s.rendered}),
        );
    }

    pub(crate) fn notices(&mut self, notices: &[Notice]) {
        if !notices.is_empty() {
            let rows = notices.iter().map(Notice::row).collect();
            self.0.insert("notices".into(), Value::Array(rows));
        }
    }

    pub(crate) fn notice(&mut self, notice: Notice) {
        self.0
            .entry("notices")
            .or_insert_with(|| json!([]))
            .as_array_mut()
            .expect("a list")
            .push(notice.row());
    }

    pub(crate) fn sides(
        &mut self,
        sides: Vec<(String, Value)>,
        mut read: impl FnMut(&Value) -> Result<Value, Value>,
    ) -> Result<(), Value> {
        if sides.is_empty() {
            return Ok(());
        }
        let rows = (sides.into_iter())
            .map(|(shot, doc)| Ok(json!({"shot": shot, "values": read(&doc)?})))
            .collect::<Result<Vec<Value>, Value>>()?;
        self.0.insert("sides".into(), Value::Array(rows));
        Ok(())
    }

    pub(crate) fn sway(&mut self, rows: Vec<(String, Option<f32>, Vec<[f64; 3]>)>) {
        let rows: Map<String, Value> = rows
            .into_iter()
            .map(|(id, gust, positions)| (id, json!({"gust": gust, "positions": positions})))
            .collect();
        self.0.insert("sway".into(), Value::Object(rows));
    }

    pub(crate) fn preskin(&mut self, rows: Vec<(String, Value)>) {
        self.0
            .insert("preskin".into(), Value::Object(rows.into_iter().collect()));
    }

    pub(crate) fn strokes<'a>(&mut self, dabs: impl Iterator<Item = &'a Dab>) {
        let rows: Vec<Value> = dabs
            .map(|d| json!({"id": d.id, "item": d.item, "anchor": d.anchor, "at": d.at}))
            .collect();
        self.0.insert("strokes".into(), Value::Array(rows));
    }

    pub(crate) fn hdr(&mut self, on: bool, headroom: f32) {
        self.0.insert(
            "hdr".into(),
            json!({"state": if on { "on" } else { "off" }, "headroom": headroom}),
        );
    }

    pub(crate) fn counts(&mut self, k: Counted<'_>) {
        let frame = &mut self.0;
        let c = k.counts;
        let encoded: Vec<Value> = c
            .encoded
            .iter()
            .map(|(batch, items)| json!({"batch": batch, "items": items}))
            .collect();
        frame.insert("encoded".into(), json!(encoded));
        frame.insert("replayed".into(), json!(c.replayed));
        frame.insert("instances_written".into(), json!(c.instances_written));
        frame.insert("element_uploads".into(), json!(c.element_uploads));
        crate::fed::uploads(frame, k.composed, c);
        frame.insert("cpu_culled".into(), json!(c.cpu_culled));
        frame.insert("counts_read_back".into(), json!(c.counts_read_back));
        let draws: Vec<Value> = c
            .indirect
            .iter()
            .map(|(item, view, batch)| json!({"item": item, "view": view, "batch": batch}))
            .collect();
        frame.insert("indirect_draws".into(), json!(draws));
        let draws: Vec<Value> = (c.draws.iter())
            .map(|(of, mesh, material, instances)| {
                json!({"pass": "color", "of": of, "mesh": mesh, "material": material,
                    "instances": instances})
            })
            .collect();
        frame.insert("draws".into(), json!(draws));
        frame.insert("meshes_built".into(), json!(c.meshes_built));
        frame.insert("horizons_baked".into(), json!(k.baked));
        frame.insert("compute_passes".into(), json!(k.compute_passes));
        frame.insert("axes_mapped".into(), json!(k.axes_mapped));
        frame.insert("terrain_tiles_selected".into(), json!(k.tiles_selected));
        frame.insert("compiled".into(), json!(k.compiled));
        let Edges {
            derived,
            spans,
            segments,
        } = k.edges;
        frame.insert("segments".into(), Value::Object(segments));
        frame.insert("edge_sets_derived".into(), Value::Object(derived));
        let [spans, dashes, computed] = spans;
        frame.insert("spans".into(), Value::Object(spans));
        frame.insert("dashes".into(), Value::Object(dashes));
        frame.insert("edge_spans_computed".into(), Value::Object(computed));
    }

    pub(crate) fn cull(&mut self, app: &mut App, out: &str) -> Result<(), Value> {
        let mut rows = Vec::new();
        for r in session3::kept(app) {
            let bytes: Vec<u8> = r.ids.iter().flat_map(|w| w.to_le_bytes()).collect();
            let kept = write_named(out, &bytes, "u32")?;
            rows.push(json!({
                "item": r.item, "view": r.view, "batch": r.batch,
                "count": r.ids.len(), "kept": kept,
            }));
        }
        self.0.insert("cull".into(), json!(rows));
        let mut items = Vec::new();
        for (view, kept) in session3::kept_items(app) {
            let file = write_named(out, &serde_json::to_vec(&kept).unwrap_or_default(), "json")?;
            items.push(json!({"view": view, "count": kept.len(), "kept": file}));
        }
        self.0.insert("kept_items".into(), json!(items));
        Ok(())
    }

    pub(crate) fn timing(
        &mut self,
        (gpu_ms, cpu_ms, passes): (f64, f64, &BTreeMap<String, f64>),
        declared: &[(&'static str, f64)],
        effects_declared: &[(Arc<str>, f64)],
        op_declared: Option<(String, f64)>,
    ) {
        self.0.insert("gpu_ms".into(), json!(gpu_ms));
        self.0.insert("cpu_ms".into(), json!(cpu_ms));
        self.0.insert("passes_ms".into(), json!(passes));
        let declared: Map<String, Value> = declared
            .iter()
            .map(|(k, v)| (k.to_string(), json!(v)))
            .chain(
                effects_declared
                    .iter()
                    .map(|(k, v)| (k.to_string(), json!(v))),
            )
            .chain(op_declared.map(|(k, v)| (k, json!(v))))
            .collect();
        self.0.insert("declared_ms".into(), Value::Object(declared));
    }

    pub(crate) fn clicks(&mut self, answered: &[([f64; 2], Option<String>, Vec<Hit>)]) {
        let answered: Vec<Value> = answered
            .iter()
            .map(|(at, p, hit)| {
                let hit: Vec<Value> = hit
                    .iter()
                    .map(|h| {
                        json!({"item": h.item, "sub": h.sub, "point": h.point, "normal": h.normal, "distance": h.distance})
                    })
                    .collect();
                json!({"at": at, "pick": p, "hit": hit})
            })
            .collect();
        self.0.insert("clicks".into(), json!(answered));
    }

    pub(crate) fn reported(
        self,
        app: &App,
        out: &str,
        targets: &BTreeSet<String>,
        counts: &Counts,
    ) -> Result<Value, Value> {
        crate::hidden::reported(app, out, targets, counts, self.0)
    }
}

pub(crate) fn cold(
    since_spawn_ms: Option<f64>,
    pipelines: &[&'static str],
    before: &[&'static str],
    build_ms: Option<f64>,
) -> Value {
    let pipelines: Vec<Value> = pipelines
        .iter()
        .map(|p| json!({"name": p, "on_first_frame": !before.contains(p)}))
        .collect();
    json!({"since_spawn_ms": since_spawn_ms, "pipelines": pipelines, "build_ms": build_ms})
}

pub(crate) fn water(receipt: &mut Option<Value>, table: Option<Value>) {
    if let Some(table) = table {
        receipt.get_or_insert(Value::Null)["water"] = table;
    }
}

pub(crate) fn with_imports(r: Refusal, imports: bool, report: &[Value]) -> Refusal {
    let mut r = r.0;
    if imports && r["code"] == "over_budget" {
        r["imports"] = json!(report);
    }
    Refusal(r)
}

pub(crate) struct Played {
    pub(crate) frames: Vec<Value>,
    pub(crate) fx: Arc<Mutex<Effects>>,
    pub(crate) casts: bool,
    pub(crate) shows: bool,
    pub(crate) below: bool,
    pub(crate) early: bool,
    pub(crate) strokes: bool,
    pub(crate) status_rows: Option<(Value, Value)>,
    pub(crate) min_distance: Option<f64>,
    pub(crate) moved: Option<u32>,
    pub(crate) scale: f64,
    pub(crate) upscale: &'static str,
    pub(crate) sharpen: f64,
    pub(crate) size: [u32; 2],
    pub(crate) internal: [u32; 2],
    pub(crate) targets: (Value, Value, Value),
    pub(crate) layers: Value,
    pub(crate) doc: Value,
    pub(crate) device_losses: Option<u64>,
    pub(crate) worlds: BTreeMap<String, deep_canvas_scene3d::fixtures::World>,
    pub(crate) imports: Option<Vec<Value>>,
    pub(crate) receipt: Option<Value>,
    pub(crate) cold: Option<Value>,
    pub(crate) timings: bool,
    pub(crate) hashes: BTreeMap<u64, String>,
    pub(crate) azimuth: f64,
    pub(crate) lists: Map<String, Value>,
}

impl Played {
    pub(crate) fn reply(&self) -> Value {
        let effects = lock(&self.fx);
        let mut passes = Vec::new();
        if effects.settings.shadow.is_some() || self.casts {
            passes.push(json!({"name": SHADOW_PASS, "reads": [], "writes": ["shadow"]}));
        }
        passes.push(
            json!({"name": GEOMETRY_PASS, "reads": [], "writes": ["linear", "ids", "depth"]}),
        );
        if bends(&self.doc) {
            passes.push(json!({"name": LENS_RESAMPLE_PASS,
                "reads": ["linear", "depth", "ids"], "writes": ["linear", "ids", "depth"]}));
        }
        for p in effects.passes() {
            passes.push(
                json!({"name": p.name, "reads": p.reads, "writes": p.writes, "operator": p.operator}),
            );
        }
        passes.push(json!({"name": OUTPUT_PASS, "reads": ["linear"], "writes": ["final"]}));
        let (shows, below, early) = (self.shows, self.below, self.early);
        if shows {
            passes.push(json!({"name": GUARD_PASS, "reads": ["final"], "writes": ["final"]}));
        }
        let colors = json!({"name": COLORS_PASS, "reads": ["final", "depth"], "writes": ["final"]});
        if shows && early {
            passes.push(colors.clone());
        }
        if below {
            passes.push(json!({"name": UPSCALE_PASS, "reads": ["final"], "writes": ["upscaled"]}));
            passes.push(json!({"name": SHARPEN_PASS, "reads": ["upscaled"], "writes": ["final"]}));
        }
        if self.strokes || below {
            passes.push(json!({"name": OUTLINE_PASS, "reads": ["depth"], "writes": ["final"]}));
        }
        if shows && !early {
            passes.push(colors);
        }
        let (marks, legend) = self
            .status_rows
            .clone()
            .unwrap_or((Value::Array(Vec::new()), Value::Array(Vec::new())));
        let status_report = crate::status::report(
            shows,
            "document",
            self.min_distance,
            shows.then_some(self.moved),
            marks,
            legend,
        );
        let (msaa, render_targets, mirror_px) = &self.targets;
        let drew = json!({
            "internal_scale": self.scale,
            "upscale": self.upscale,
            "sharpen": self.sharpen,
            "size_px": self.size, "internal_px": self.internal, "mirror_px": mirror_px, "msaa": msaa,
        });
        let mut reply = json!({
            "frames": self.frames, "passes": passes, "status": status_report, "surface": drew,
            "render_targets": render_targets,
            "layers": self.layers,
        });
        crate::effects::authored::report(&self.doc, &mut reply);
        if let Some(n) = self.device_losses {
            reply["device_losses"] = json!(n);
        }
        if !self.worlds.is_empty() {
            reply["worlds"] = Value::Object(
                self.worlds
                    .iter()
                    .map(|(id, w)| (id.clone(), json!({"step_hashes": w.hashes()})))
                    .collect(),
            );
        }
        if let Some(i) = &self.imports {
            reply["imports"] = json!(i);
        }
        if let Some(r) = &self.receipt {
            reply["receipt"] = r.clone();
        }
        if let Some(c) = &self.cold {
            reply["cold"] = c.clone();
        }
        if self.timings {
            reply["profiler"] =
                json!({"name": "wgpu-profiler", "version": env!("DEEP_WGPU_PROFILER_VERSION")});
        }
        if !self.lists.is_empty() {
            reply["lists"] = Value::Object(self.lists.clone());
        }
        reply
    }
}

pub(crate) fn png(rgba: &[u8], size: [u32; 2]) -> Result<Vec<u8>, Value> {
    let mut out = Vec::new();
    image::codecs::png::PngEncoder::new_with_quality(
        &mut out,
        image::codecs::png::CompressionType::Fast,
        image::codecs::png::FilterType::Sub,
    )
    .write_image(rgba, size[0], size[1], image::ExtendedColorType::Rgba8)
    .map_err(|e| refused("not_written", e.to_string()))?;
    Ok(out)
}

pub(crate) fn write_final(out: &str, bgra: &[u8], size: [u32; 2]) -> Result<String, Value> {
    let mut rgba = bgra.to_vec();
    for p in rgba.as_chunks_mut::<4>().0 {
        p.swap(0, 2);
    }
    write_named(out, &png(&rgba, size)?, "png")
}

pub(crate) fn picks_json(picks: &[(String, u32)]) -> Value {
    Value::Object(
        picks
            .iter()
            .map(|(id, p)| (p.to_string(), json!(id)))
            .collect(),
    )
}

pub(crate) fn write_named(out: &str, bytes: &[u8], ext: &str) -> Result<String, Value> {
    let name = hex(bytes);
    std::fs::write(
        std::path::Path::new(out).join(format!("{name}.{ext}")),
        bytes,
    )
    .map_err(|e| refused("not_written", e.to_string()))?;
    Ok(name)
}

pub(crate) fn labels_json(scene: &Scene, out: &str) -> Result<(Value, Value), Value> {
    let mut labels = Vec::new();
    let mut sampled = BTreeSet::new();
    for l in scene.every_layer().flat_map(|layer| &layer.labels) {
        let glyphs: Vec<Value> = l
            .glyphs
            .iter()
            .map(|g| {
                let atlas = g.atlas.map(|a| {
                    sampled.insert(a.page);
                    json!({"page": a.page, "x": a.x, "y": a.y, "w": a.w, "h": a.h, "raster": g.raster})
                });
                json!({
                    "font": format!("crates/deep-text/fonts/{}", g.file), "size": g.size, "id": g.id,
                    "x": g.x, "y": g.y, "grapheme": g.grapheme, "atlas": atlas,
                })
            })
            .collect();
        labels.push(json!({"item": l.id, "glyphs": glyphs}));
    }
    let mut pages = Vec::new();
    for page in sampled {
        let bytes = &scene.pages[page as usize].bytes;
        let mut png = Vec::new();
        image::codecs::png::PngEncoder::new(&mut png)
            .write_image(bytes, PAGE, PAGE, image::ExtendedColorType::L8)
            .map_err(|e| refused("not_written", e.to_string()))?;
        pages.push(json!({"page": page, "png": write_named(out, &png, "png")?}));
    }
    Ok((json!(labels), json!(pages)))
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn light_reports(
    row: &mut Row,
    app: &mut App,
    out: &str,
    args: &Args,
    drawn: &Drawn,
    choices: &[Choice],
    scene: &Scene,
    capture: bool,
    noop: bool,
) -> Result<(), Value> {
    let frame = &mut row.0;
    if args.instances {
        frame.insert(
            "top_level".into(),
            json!({"instances": drawn.rays.instances}),
        );
    }
    if args.clusters && capture {
        let rows: Vec<Value> = session3::clusters(app)
            .into_iter()
            .map(|(cluster, lights)| {
                let lights: Vec<Value> = lights
                    .into_iter()
                    .map(|(light, weight)| json!({"light": light, "weight": weight}))
                    .collect();
                json!({"cluster": cluster, "lights": lights})
            })
            .collect();
        frame.insert("clusters".into(), json!(rows));
    }
    if args.atmosphere {
        let counts = &drawn.counts;
        let names = [
            "transmittance",
            "multiple_scattering",
            "sky_view",
            "aerial_perspective",
        ];
        let tables: Map<String, Value> = (counts.air.iter())
            .flat_map(|t| names.iter().zip(t))
            .map(|(name, (key, built))| {
                (
                    name.to_string(),
                    json!({"key": format!("{key:016x}"), "built": built}),
                )
            })
            .collect();
        let sun = (counts.air_sun.as_ref()).map(|(light, transmittance, illuminance)| {
            json!({"light": light, "transmittance": transmittance, "illuminance": illuminance})
        });
        frame.insert("atmosphere".into(), json!({"tables": tables, "sun": sun}));
    }
    if args.environment {
        let prefilters = drawn.counts.env_prefilters;
        let e = drawn.counts.environment.map(|(key, fast, built, hash)| {
            json!({"key": format!("{key:016x}"), "filter": if fast { "fast" } else { "ggx" },
                   "built": built, "pixel_hash": hash.map(|h| format!("{h:016x}")),
                   "prefilters": prefilters})
        });
        frame.insert("environment".into(), json!(e));
    }
    if args.masks && capture && !noop {
        let mut rows = Vec::new();
        for c in choices.iter().filter(|c| c.bands.len() == 2) {
            let shown = drawn.picks.iter().any(|(id, _)| *id == c.item);
            let Some(level) = c.blend.filter(|_| shown) else {
                continue;
            };
            for (pass, size, bytes) in session3::masks(app, &c.item, level) {
                let file = write_named(out, &bytes, "u8")?;
                rows.push(json!({"item": c.item, "pass": pass, "size": size, "file": file}));
            }
        }
        frame.insert("masks".into(), json!(rows));
    }
    if args.cascades {
        let maps: Vec<Value> = drawn
            .counts
            .shadow_maps
            .iter()
            .enumerate()
            .map(|(i, (key, texel, clip))| {
                let drawn = drawn.counts.cascades_drawn.contains(&(i as u32));
                json!({"key": format!("{key:016x}"), "texel_m": texel, "clip": clip, "drawn": drawn})
            })
            .collect();
        frame.insert(
            "cascades".into(),
            json!({"splits": drawn.counts.cascade_splits, "maps": maps}),
        );
    }
    if args.shadows {
        let counts = &drawn.counts;
        let texels: BTreeMap<String, Vec<u8>> = match capture && !noop {
            true => session3::map_texels(app).into_iter().collect(),
            false => BTreeMap::new(),
        };
        let mut passes = counts.cascades_drawn.len() as u32;
        let maps: Vec<Value> = counts
            .local_maps
            .iter()
            .map(|m| {
                passes += if m.drawn { m.faces } else { 0 };
                let kind = match m.faces {
                    1 => "spot",
                    5 => "area",
                    _ => "point",
                };
                let mut row = json!({"light": m.light, "kind": kind, "key": format!("{:016x}", m.key), "drawn": m.drawn});
                if m.size > 0 {
                    row["size"] = json!(m.size);
                    row["slots"] = json!(m.slots);
                }
                if m.size > 0 || texels.contains_key(&m.light) {
                    row["pixel_hash"] = json!(texels.get(&m.light).map(|t| hex(t)));
                }
                row
            })
            .collect();
        frame.insert("shadows".into(), json!({"passes": passes, "maps": maps}));
    }
    row.volumes(app, args, scene, noop)
}

pub(crate) fn motion_targets(row: &mut Row, app: &mut App) {
    let rows: Vec<Value> = session3::motion_targets(app)
        .into_iter()
        .map(|(target, size, device_bytes)| {
            json!({"target": target, "size": size, "device_bytes": device_bytes})
        })
        .collect();
    row.put("motion_targets", rows);
}

pub(crate) fn timed(
    row: &mut Row,
    drawn: &Drawn,
    fx: &Mutex<Effects>,
    fx_size: [u32; 2],
    cpu_ms: f64,
    op_declared: Option<(String, f64)>,
) {
    if let Some((gpu_ms, passes)) = &drawn.timing {
        let effects_declared = lock(fx).declared_ms(fx_size);
        row.timing(
            (*gpu_ms, cpu_ms, passes),
            &drawn.declared,
            &effects_declared,
            op_declared,
        );
        fill_lights(row, drawn);
    }
}

pub(crate) fn fill_lights(row: &mut Row, drawn: &Drawn) {
    let c = &drawn.counts;
    if c.lists_bytes > 0 {
        let lights = json!({"scoring_ms": c.scoring_ms, "lists_bytes": c.lists_bytes});
        row.0.insert("lights".into(), lights);
        let [gpu_ms, scoring_ms, lists_bytes] = c.light_estimate;
        let estimate =
            json!({"gpu_ms": gpu_ms, "scoring_ms": scoring_ms, "lists_bytes": lists_bytes});
        row.0.insert("estimate".into(), estimate);
    }
}

pub(crate) fn ground_reports(
    row: &mut Row,
    args: &Args,
    scene: &Scene,
    app: &App,
    drawn: &Drawn,
    tiles: Option<&crate::lod::Tiles>,
    choices: &[Choice],
) {
    if let Some((item, at)) = &args.cover_points {
        row.0.insert(
            "cover_points".into(),
            cover_points(scene, item, at, app.planted),
        );
    }
    if let (Some((item, at)), Some(tiles)) = (&args.ground_points, tiles) {
        let light = crate::lod::Light {
            scene,
            last_split: drawn.counts.cascade_splits.last().copied(),
            unbaked: app.planted == Some(Planted::TerrainNoHorizonBake),
            by_slope: app.planted == Some(Planted::TerrainOcclusionFromSlope),
        };
        row.0.insert(
            "ground_points".into(),
            crate::lod::ground_points(item, at, tiles, choices, &light),
        );
    }
}

fn cover_points(scene: &Scene, item: &str, at: &[[f64; 2]], planted: Option<Planted>) -> Value {
    use deep_canvas_scene3d::cover::Plant;
    let plant = match planted {
        Some(Planted::CoverKeepsPlanarUv) => Plant::PlanarUv,
        Some(Planted::TriplanarByShadedNormal) => Plant::ShadedNormal,
        _ => Plant::None,
    };
    let cover = scene.covers.iter().find(|c| c.plate == item);
    let rows = at.iter().map(|&[x, z]| {
        let Some(c) = cover else { return Value::Null };
        let m = deep_canvas_scene3d::cut::inverse(&c.model);
        let local = |r: usize| m[r][0] * x + m[r][2] * z + m[r][3];
        let Some(r) = c.reading(local(0), local(2), plant) else {
            return Value::Null;
        };
        let entry = |e: &deep_canvas_scene3d::cover::EntryAt| {
            json!({"weight": e.weight, "triplanar": e.triplanar})
        };
        json!({
            "at": [x, z],
            "curvature": r.curvature,
            "entries": r.entries.iter().map(entry).collect::<Vec<_>>(),
            "base_color": r.shading.base,
            "roughness": r.shading.roughness,
        })
    });
    Value::Array(rows.collect())
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn captured(
    row: &mut Row,
    app: &App,
    out: &str,
    size: [u32; 2],
    args: &Args,
    drawn: &Drawn,
    scene: &Scene,
    scene_bytes: &Option<Vec<u8>>,
    dirt_file: &Option<String>,
    rings: &Option<Vec<Value>>,
    shore: &Option<(String, Arc<Field>)>,
    fx: &Arc<Mutex<Effects>>,
    evaluated: &Scene,
    noop: bool,
    window_name: Option<String>,
) -> Result<(), Value> {
    let frame = &mut row.0;
    if let (Some(noise), Some(bgra), Some((linear, ids))) =
        (&args.noise, &drawn.bytes, &drawn.targets)
    {
        noise.borrow_mut().push(deep_canvas::registry::Frame {
            t: frame.get("frame").and_then(Value::as_i64).unwrap_or(0),
            size,
            linear: linear
                .as_chunks::<4>()
                .0
                .iter()
                .map(|b| f32::from_le_bytes(*b))
                .collect(),
            rgba: bgra
                .as_chunks::<4>()
                .0
                .iter()
                .flat_map(|p| [p[2], p[1], p[0], p[3]])
                .collect(),
            ids: ids
                .as_chunks::<4>()
                .0
                .iter()
                .map(|b| u32::from_le_bytes(*b))
                .collect(),
            picks: drawn.picks.iter().map(|(id, p)| (*p, id.clone())).collect(),
            ..Default::default()
        });
    }
    if let (Some(bgra), true) = (&drawn.bytes, args.targets.contains("final")) {
        frame.insert("final".into(), json!(write_final(out, bgra, size)?));
    }
    if let (Some(bgra), true) = (&scene_bytes, args.targets.contains("scene")) {
        frame.insert("scene".into(), json!(write_final(out, bgra, size)?));
    }
    if let (Some(levels), true) = (&drawn.backdrop, args.targets.contains("backdrop")) {
        let mut rows = Vec::new();
        for (size, texels) in levels {
            rows.push(json!({"size": size, "file": write_named(out, texels, "f32")?}));
        }
        if let Some(first) = rows.first().cloned() {
            frame.insert("backdrop".into(), json!({"format": "rgba16float", "size": first["size"], "file": first["file"], "levels": rows}));
        }
    }
    if let (Some(pre), true) = (&drawn.pre_tone, args.targets.contains("pre_tone")) {
        frame.insert("pre_tone".into(), json!(write_named(out, pre, "f32")?));
    }
    if let (Some(pre), true) = (
        drawn.toned.as_ref().or(drawn.pre_tone.as_ref()),
        args.targets.contains("pre_curve"),
    ) {
        let scale = scene.exposure.unwrap_or(args.look.exposure);
        let balance = args.look.grade.white_balance();
        let read: Vec<u8> = pre
            .as_chunks::<16>()
            .0
            .iter()
            .flat_map(|p| {
                let c = |k: usize| f32::from_le_bytes([p[k], p[k + 1], p[k + 2], p[k + 3]]);
                let lit = [0, 4, 8].map(|k| f64::from(c(k)) * scale);
                let rgb = deep_canvas_marks::finish::mul(&balance, lit);
                let e = |x: f64| (x as f32).to_le_bytes();
                [e(rgb[0]), e(rgb[1]), e(rgb[2]), c(12).to_le_bytes()].concat()
            })
            .collect();
        frame.insert("pre_curve".into(), json!(write_named(out, &read, "f32")?));
    }
    if let Some(name) = &dirt_file {
        frame.insert("dirt".into(), json!(name));
    }
    if let (Some(d), true) = (&drawn.view_depth, args.targets.contains("depth")) {
        frame.insert("depth".into(), json!(write_named(out, d, "f32")?));
    }
    if let (Some(r), true) = (&drawn.reflection, args.targets.contains("reflection")) {
        frame.insert("reflection".into(), json!(write_named(out, r, "f32")?));
    }
    if let Some(rings) = &rings {
        frame.insert("rings".into(), json!(rings));
    }
    if let (Some(f), true) = (&drawn.foam, args.targets.contains("foam")) {
        frame.insert("foam".into(), json!(write_named(out, f, "f32")?));
    }
    if let (Some(a), true) = (&drawn.ao, args.targets.contains("ao")) {
        frame.insert("ao".into(), json!(write_named(out, a, "f32")?));
    }
    if let (Some(n), true) = (&drawn.normal, args.targets.contains("normal")) {
        frame.insert("normal".into(), json!(write_named(out, n, "f32")?));
    }
    if let (Some(h), true) = (
        &drawn.reflection_hit,
        args.targets.contains("reflection_hit"),
    ) {
        frame.insert("reflection_hit".into(), json!(write_named(out, h, "f32")?));
    }
    if let Some(aov) = &drawn.aov {
        let mut named = serde_json::Map::new();
        for (output, texels) in aov.targets() {
            named.insert(output.into(), json!(write_named(out, texels, "f32")?));
        }
        frame.insert("aov".into(), named.into());
    }
    if let (Some(v), true) = (&drawn.velocity, args.targets.contains("velocity")) {
        frame.insert("velocity".into(), json!(write_named(out, v, "f32")?));
    }
    if let (Some(n), true) = (
        &drawn.geometry_normal,
        app.relation_reads.contains("geometry_normal"),
    ) {
        frame.insert("geometry_normal".into(), json!(write_named(out, n, "f32")?));
    }
    if let (Some(pre), true) = (&drawn.pre_tone, app.relation_reads.contains("exposed")) {
        let scale = if app.planted == Some(Planted::ExposureAfterToneMap) {
            1.0
        } else {
            scene.exposure.unwrap_or(args.look.exposure)
        };
        let half = app.planted == Some(Planted::ExposedHalfBeforeExposure);
        let exposed: Vec<u8> = pre
            .as_chunks::<16>()
            .0
            .iter()
            .flat_map(|p| {
                let c = |k: usize| f32::from_le_bytes([p[k], p[k + 1], p[k + 2], p[k + 3]]);
                let held = |k: usize| {
                    if half {
                        f16_to_f32(f32_to_f16(c(k)))
                    } else {
                        c(k)
                    }
                };
                let e = |k: usize| ((f64::from(held(k)) * scale) as f32).to_le_bytes();
                [e(0), e(4), e(8), c(12).to_le_bytes()].concat()
            })
            .collect();
        frame.insert("exposed".into(), json!(write_named(out, &exposed, "f32")?));
    }
    if let (Some(c), true) = (&drawn.coc, args.targets.contains("coc")) {
        frame.insert("coc".into(), json!(write_named(out, c, "f32")?));
    }
    if let Some((material, f)) = &shore {
        let bytes: Vec<u8> = f.cells.iter().flat_map(|c| c.to_le_bytes()).collect();
        frame.insert(
            "shore".into(),
            json!({
                "material": material,
                "key": f.key,
                "field": write_named(out, &bytes, "bin")?,
                "bake_ms": f.bake_ms,
            }),
        );
    }
    let done: Vec<String> = frame
        .get("read")
        .and_then(Value::as_object)
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default();
    let keys: Vec<String> = args
        .read
        .iter()
        .filter(|k| !done.contains(k))
        .cloned()
        .collect();
    if !keys.is_empty() {
        let (fx2, dir) = (fx.clone(), out.to_string());
        let models = crate::video::models(evaluated);
        let read = app.worker.run(move |state| -> Result<Value, Value> {
            let device = state.gpu.device();
            let fx = lock(&fx2);
            let ops = fx.docops.as_ref().ok_or_else(|| {
                refused(
                    "bad_input",
                    "read names an operator output, and the document runs no operator",
                )
            });
            let points = |k: &str| crate::video::read_points(&device, &fx, k, &models, &dir);
            let mut m = Map::new();
            for k in &keys {
                if let Some(r) = points(k) {
                    m.insert(k.clone(), r?);
                    continue;
                }
                let ops = ops.as_ref().map_err(Value::clone)?;
                let mut r = crate::opframe::read_one(&device, ops, &Default::default(), k, &dir)?;
                let item = k.split_once('.').map_or(k.as_str(), |(i, _)| i);
                if let (Some(o), Some(c)) = (r.as_object_mut(), ops.class_of(item)) {
                    o.insert("class".into(), json!(c.name()));
                }
                m.insert(k.clone(), r);
            }
            Ok(Value::Object(m))
        })?;
        let mut all = frame
            .get("read")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        all.extend(read.as_object().cloned().unwrap_or_default());
        frame.insert("read".into(), Value::Object(all));
    }
    if args.targets.contains("checks") && !noop {
        let fx2 = fx.clone();
        let color = app
            .worker
            .run(move |state| lock(&fx2).read_checks(&state.gpu.device()));
        let mut checks = Map::new();
        let parts = [
            ("color", color.as_deref()),
            ("ids", drawn.targets.as_ref().map(|(_, ids)| ids.as_slice())),
            ("depth", drawn.view_depth.as_deref()),
        ];
        for (name, bytes) in parts {
            if let Some(b) = bytes {
                checks.insert(name.into(), json!(write_named(out, b, "bin")?));
            }
        }
        frame.insert("checks".into(), Value::Object(checks));
    }
    if let Some((linear, ids)) = &drawn.targets {
        if args.targets.contains("linear") {
            frame.insert("linear".into(), json!(write_named(out, linear, "f32")?));
        }
        if args.targets.contains("ids") {
            frame.insert(
                "ids".into(),
                json!(write_named(out, &png(ids, size)?, "png")?),
            );
            frame.insert("picks".into(), picks_json(&drawn.picks));
        }
    }
    if let Some(name) = window_name {
        frame.insert("window".into(), json!(name));
    }
    if args.finite {
        let floats = (drawn.targets.iter().map(|(l, _)| l)).chain(&drawn.ao);
        let nonfinite = floats
            .flat_map(|b| b.as_chunks::<4>().0)
            .filter(|v| !f32::from_le_bytes(**v).is_finite())
            .count();
        frame.insert("nonfinite".into(), json!(nonfinite));
    }
    if let Some((dir, revision)) = &args.snapshots {
        let omits = app.planted == Some(Planted::Named(session3::SNAPSHOT_KEY_OMITS_LIGHT));
        let snapshot = snapshot(
            frame,
            out,
            (dir, revision),
            args,
            size,
            (!omits).then(|| drawn.rays.light()),
        )?;
        frame.insert("snapshot".into(), snapshot);
    }
    Ok(())
}

pub(crate) fn with_rays(asked: bool, receipt: Option<Value>, app: &App) -> Option<Value> {
    if !asked {
        return None;
    }
    let mut receipt = receipt.unwrap_or_default();
    let seen = session3::rays(app).unwrap_or_default();
    receipt["light"] = json!(seen.light());
    receipt["maps_kept"] = (seen.kept.iter())
        .map(|k| json!({"light": k.light, "item": k.item, "reason": k.reason}))
        .collect();
    if !seen.default_lobe.is_empty() {
        receipt["light_response"] = json!({"default_lobe": seen.default_lobe});
    }
    Some(receipt)
}

fn snapshot(
    frame: &mut Map<String, Value>,
    out: &str,
    (dir, revision): (&std::path::Path, &str),
    args: &Args,
    size: [u32; 2],
    light: Option<&str>,
) -> Result<Value, Value> {
    let failed = |e: std::io::Error| refused("not_written", e.to_string());
    let mut keyed = json!({"revision": revision, "look": args.look_json, "size": size,
        "frame": frame.get("frame"), "fps": args.fps, "targets": args.targets});
    if let Some(light) = light {
        keyed["light"] = json!(light);
    }
    let key = hex(&serde_json::to_vec(&keyed).unwrap_or_default());
    let stored = dir.join(format!("{key}.json"));
    let names = [("final", "png"), ("linear", "f32")];
    if let Ok(text) = std::fs::read_to_string(&stored) {
        let kept: Value =
            serde_json::from_str(&text).map_err(|e| refused("bad_input", e.to_string()))?;
        for (target, ext) in names {
            if let Some(name) = kept[target].as_str() {
                let file = format!("{name}.{ext}");
                std::fs::copy(dir.join(&file), std::path::Path::new(out).join(&file))
                    .map_err(failed)?;
                frame.insert(target.into(), json!(name));
            }
        }
        return Ok(json!({"key": key, "cached": true}));
    }
    let mut kept = Map::new();
    for (target, ext) in names {
        if let Some(name) = frame.get(target).and_then(Value::as_str) {
            let file = format!("{name}.{ext}");
            std::fs::copy(std::path::Path::new(out).join(&file), dir.join(&file))
                .map_err(failed)?;
            kept.insert(target.into(), json!(name));
        }
    }
    std::fs::write(&stored, Value::Object(kept).to_string()).map_err(failed)?;
    Ok(json!({"key": key, "cached": false}))
}

pub(crate) struct Skinned {
    posed: bool,
    rows: Vec<deep_scene3d_render::skins::Row>,
    steps: Vec<deep_scene3d_render::skins::StepsRow>,
    cpu_us: f64,
    gpu_ms: f64,
    palette_bytes: u64,
}

impl Skinned {
    pub(crate) fn of(scene: &Scene, timed: &[Scene], over: Option<&session3::Drawn>) -> Skinned {
        let posed = scene
            .posed
            .iter()
            .chain(timed.iter().flat_map(|s| &s.posed));
        let mut s = Skinned {
            posed: !scene.posed.is_empty(),
            rows: Vec::new(),
            steps: Vec::new(),
            cpu_us: posed.filter_map(|p| p.cpu_us).sum(),
            gpu_ms: 0.0,
            palette_bytes: 0,
        };
        if let Some(d) = over {
            s.add(&d.counts);
        }
        s
    }

    pub(crate) fn add(&mut self, c: &Counts) {
        self.rows.extend(c.skinning.iter().cloned());
        self.steps.extend(c.vertex_steps.iter().cloned());
        self.gpu_ms += c.skinning_gpu_ms;
        self.palette_bytes += c.palette_bytes;
    }

    pub(crate) fn read_back(
        mut self,
        app: &mut App,
        row: &mut Row,
        (scene, drawn): (&Arc<Scene>, &Counts),
        args: &Args,
    ) {
        if !args.sway.is_empty() {
            row.sway(session3::sway(app, scene.clone(), args.sway.clone()));
        }
        if !args.preskin.is_empty() {
            row.preskin(session3::preskin(app, scene.clone(), args.preskin.clone()));
        }
        for notice in scene.posed.iter().flat_map(|p| &p.notices) {
            row.notice(Notice::Posed(notice.clone()));
        }
        if !args.strands.is_empty() {
            let rows = session3::strand_roots(app, scene.clone(), args.strands.clone());
            row.0
                .insert("strands".into(), Value::Object(rows.into_iter().collect()));
        }
        self.add(drawn);
        if !self.posed && self.rows.is_empty() {
            return;
        }
        if args.counts {
            let rows: Vec<Value> = (self.rows.iter())
                .map(|r| json!({"pass": r.pass, "item": r.item, "vertices": r.vertices}))
                .collect();
            let steps: Vec<Value> = (self.steps.iter())
                .map(
                    |r| json!({"pass": r.pass, "item": r.item, "op": r.op, "vertices": r.vertices}),
                )
                .collect();
            row.0.insert(
                "counts".into(),
                json!({"skinning": rows, "vertex_steps": steps}),
            );
            let uploads: Vec<&str> = self.rows.iter().map(|r| r.item.as_str()).collect();
            row.0.insert("palette_uploads".into(), json!(uploads));
        }
        if args.timings {
            row.0.insert(
                "skinning".into(),
                json!({"cpu_us": self.cpu_us, "gpu_ms": self.gpu_ms,
                    "palette_bytes": self.palette_bytes}),
            );
        }
    }
}

pub(crate) fn plant_lists(
    app: &App,
    args: &Args,
    labels: &mut deep_canvas_scene3d::scene::Labels,
    read: deep_canvas_scene3d::scene::Assets<'_>,
) -> Result<Map<String, Value>, Refusal> {
    let outlines = deep_canvas_scene3d::contributed::Fills::of(
        crate::view3d_args::pack_sealed()?,
        crate::axes::plant_name(app.planted),
    );
    let mut evaluate = |t: i64| {
        crate::particles::evaluate_sourced(&args.doc, t, &args.look, labels, read, outlines)
    };
    Ok(
        deep_canvas_scene3d::skinning::tracks::plant_lists(&args.doc, read, &mut evaluate)
            .unwrap_or_default(),
    )
}
