use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas_effects::paint::{self as rules, Bytes};
use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Affine3, Scene};
use deep_gpu::device::Device;
use serde_json::{json, Map, Value};
use web_time::Instant;

pub const PLANTED: [&str; 7] = [
    "paint_blends_growing_stamp",
    "paint_stores_last_stamp",
    "paint_coverage_before_order",
    "paint_folds_unconfirmed",
    "paint_refold_marks_partial_final",
    "paint_unwrap_padding_4",
    "paint_class_exact",
];

const FLICKS: i64 = 705_600_000;
const CHUNK: usize = 16_384;
const ROW: u32 = 65_535;
const DRY_SECS: f64 = 3.0;
const PICTURE_EVERY: u64 = 6;
const SOURCE: &str = include_str!("paint.wgsl");
pub struct Refusal {
    pub code: &'static str,
    pub reason: String,
}

impl Refusal {
    fn new(code: &'static str, reason: impl Into<String>) -> Refusal {
        Refusal {
            code,
            reason: reason.into(),
        }
    }
}

pub type GpuCall = Box<dyn FnOnce(&Device) -> Result<Done, String> + Send>;
pub type OnGpu<'a> = &'a mut dyn FnMut(GpuCall) -> Result<Result<Done, String>, String>;
pub type Rows = (Map<String, Value>, Map<String, Value>);

const TEAMS: [[f64; 3]; 4] = [
    [0.95, 0.45, 0.10],
    [0.10, 0.55, 0.95],
    [0.30, 0.85, 0.35],
    [0.85, 0.25, 0.75],
];

deep_gpu::paired! { stamp_u: "inset/paint.wgsl", Stamp;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct GpuStamp {
    pos: [f32; 3],
    radius: f32,
    shape: u32,
    seed: u32,
    pad: [u32; 2],
}
}

deep_gpu::paired! { shape_u: "inset/paint.wgsl", Shape;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct GpuShape {
    keys: [[f32; 4]; 4],
    count: u32,
    metres: u32,
    lobes: f32,
    stretch: f32,
    drip_len: f32,
    drip_secs: f32,
    specks: u32,
    pad: u32,
}
}

deep_gpu::paired! { chart_u: "inset/paint.wgsl", Chart;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct GpuChart {
    corner: [f32; 4],
    u: [f32; 4],
    v: [f32; 4],
    rect: [u32; 4],
}
}

deep_gpu::paired! { work_u: "inset/paint.wgsl", Work;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct GpuWork {
    stamp: u32,
    chart: u32,
    age: f32,
    word: u32,
    rect: [u32; 4],
    slot: u32,
    pad0: u32,
    tile: [u32; 2],
    pad1: [u32; 4],
}
}

deep_gpu::paired! { params_u: "inset/paint.wgsl", Params;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct GpuParams {
    size: u32,
    mode: u32,
    feather: f32,
    count: u32,
}
}

#[derive(Clone)]
struct Stamp {
    at: i64,
    step: i64,
    team: i64,
    tone: f64,
    pos: [f64; 3],
    radius: f64,
    shape: usize,
    seed: u32,
}

struct Chart {
    item: String,
    face: &'static str,
    rect: [u32; 4],
    centre: [f64; 3],
    x: [f64; 3],
    y: [f64; 3],
    n: [f64; 3],
    size: [f64; 2],
    texels: [u32; 2],
}

impl Chart {
    fn corner(&self) -> [f64; 3] {
        add(
            add(self.centre, scale(self.x, -self.size[0] / 2.0)),
            scale(self.y, self.size[1] / 2.0),
        )
    }

    fn step(&self) -> [f64; 2] {
        [
            self.size[0] / f64::from(self.texels[0]),
            self.size[1] / f64::from(self.texels[1]),
        ]
    }

    fn texel_of(&self, p: [f64; 3]) -> [u32; 2] {
        let d = sub(p, self.corner());
        let s = self.step();
        let i = (dot(d, self.x) / s[0])
            .floor()
            .clamp(0.0, f64::from(self.texels[0] - 1));
        let j = (-dot(d, self.y) / s[1])
            .floor()
            .clamp(0.0, f64::from(self.texels[1] - 1));
        [self.rect[0] + i as u32, self.rect[1] + j as u32]
    }

    fn reached(&self, p: [f64; 3], reach: f64) -> Option<[u32; 4]> {
        let d = sub(p, self.centre);
        if dot(d, self.n).abs() > reach {
            return None;
        }
        let c = sub(p, self.corner());
        let s = self.step();
        let (a, b) = (dot(c, self.x), -dot(c, self.y));
        let span = |at: f64, step: f64, most: u32| {
            let lo = ((at - reach) / step).floor().max(0.0);
            let hi = ((at + reach) / step).ceil().min(f64::from(most));
            (lo < hi).then_some((lo as u32, hi as u32))
        };
        let (i0, i1) = span(a, s[0], self.texels[0])?;
        let (j0, j1) = span(b, s[1], self.texels[1])?;
        Some([
            self.rect[0] + i0,
            self.rect[1] + j0,
            self.rect[0] + i1,
            self.rect[1] + j1,
        ])
    }

    fn gpu(&self) -> GpuChart {
        let s = self.step();
        let c = self.corner();
        let u = scale(self.x, s[0]);
        let v = scale(self.y, -s[1]);
        GpuChart {
            corner: [c[0] as f32, c[1] as f32, c[2] as f32, 0.0],
            u: [u[0] as f32, u[1] as f32, u[2] as f32, 0.0],
            v: [v[0] as f32, v[1] as f32, v[2] as f32, 0.0],
            rect: self.rect,
        }
    }

    fn at(&self) -> Affine3 {
        let r = |k: usize| [self.x[k], self.y[k], self.n[k], self.centre[k]];
        [r(0), r(1), r(2)]
    }
}

fn add(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn scale(a: [f64; 3], s: f64) -> [f64; 3] {
    [a[0] * s, a[1] * s, a[2] * s]
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn length(a: [f64; 3]) -> f64 {
    dot(a, a).sqrt()
}

fn faces_of(item: &str, model: &Affine3, density: f64) -> Vec<Chart> {
    let col = |k: usize| [model[0][k], model[1][k], model[2][k]];
    let origin = col(3);
    let mut out = Vec::new();
    for (k, face) in rules_faces() {
        let (axis, sign) = (k / 2, if k % 2 == 0 { 1.0 } else { -1.0 });
        let normal = scale(col(axis), sign);
        let n = scale(normal, 1.0 / length(normal));
        let centre = add(origin, scale(col(axis), 0.5 * sign));
        let across = if n[0].abs() > 0.99 {
            [0.0, 1.0, 0.0]
        } else {
            [1.0, 0.0, 0.0]
        };
        let others: Vec<usize> = (0..3).filter(|a| *a != axis).collect();
        let along = |a: usize| dot(scale(col(a), 1.0 / length(col(a))), across);
        let (b, c) = if along(others[0]).abs() >= along(others[1]).abs() {
            (others[0], others[1])
        } else {
            (others[1], others[0])
        };
        let x = scale(col(b), along(b).signum() / length(col(b)));
        let y = cross(n, x);
        let size = [length(col(b)), length(col(c))];
        let texels = size.map(|s| ((s * density - 1e-9).ceil().max(1.0)) as u32);
        out.push(Chart {
            item: item.to_string(),
            face,
            rect: [0; 4],
            centre,
            x,
            y,
            n,
            size,
            texels,
        });
    }
    out
}

fn rules_faces() -> [(usize, &'static str); 6] {
    [
        (0, "+x"),
        (1, "-x"),
        (2, "+y"),
        (3, "-y"),
        (4, "+z"),
        (5, "-z"),
    ]
}

fn lay_out(charts: &mut [Chart], size: u32, padding: u32) -> Result<(), String> {
    let mut order: Vec<usize> = (0..charts.len()).collect();
    order.sort_by_key(|&k| std::cmp::Reverse(charts[k].texels[1]));
    let (mut x, mut y, mut tall) = (padding, padding, 0u32);
    for k in order {
        let [w, h] = charts[k].texels;
        if x + w + padding > size {
            x = padding;
            y += tall + padding;
            tall = 0;
        }
        if x + w + padding > size || y + h + padding > size {
            return Err(format!(
                "the faces of {} at this density don't fit a {size}² layer",
                charts[k].item
            ));
        }
        charts[k].rect = [x, y, x + w, y + h];
        x += w + padding;
        tall = tall.max(h);
    }
    Ok(())
}

fn seed_of(step: i64, a: i64, b: i64) -> u32 {
    let mut h = (step as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    h ^= (a as u64).wrapping_mul(0xC2B2_AE3D_27D4_EB4F);
    h ^= (b as u64).wrapping_mul(0x1656_67B1_9E37_79F9);
    (h ^ (h >> 29)) as u32
}

fn stamps_of(rows: &Value, kind: &str, rate: i64, shapes: usize) -> Result<Vec<Stamp>, Refusal> {
    let bad = |k: usize, what: &str| Refusal::new("bad_input", format!("occurrence {k}: {what}"));
    let mut out = Vec::new();
    for (k, r) in rows.as_array().into_iter().flatten().enumerate() {
        if r["kind"].as_str() != Some(kind) {
            continue;
        }
        let step = r["step"]
            .as_i64()
            .ok_or_else(|| bad(k, "step is a whole number"))?;
        let pos = r["pos"]
            .as_array()
            .filter(|p| p.len() == 3)
            .and_then(|p| Some([p[0].as_f64()?, p[1].as_f64()?, p[2].as_f64()?]))
            .ok_or_else(|| bad(k, "pos is [x, y, z]"))?;
        let radius = r["radius"]
            .as_f64()
            .filter(|r| *r > 0.0)
            .ok_or_else(|| bad(k, "radius is above 0"))?;
        let shape = r["shape"]
            .as_u64()
            .map(|s| s as usize)
            .filter(|s| *s < shapes)
            .ok_or_else(|| bad(k, "shape indexes the layer's shapes"))?;
        out.push(Stamp {
            at: step * FLICKS / rate,
            step,
            team: r["team"].as_i64().unwrap_or(0),
            tone: r["tone"].as_f64().unwrap_or(0.5),
            pos,
            radius,
            shape,
            seed: seed_of(
                step,
                r["a"].as_i64().unwrap_or(0),
                r["b"].as_i64().unwrap_or(0),
            ),
        });
    }
    if out.windows(2).any(|w| w[1].step < w[0].step) {
        return Err(Refusal::new("bad_input", "occurrences are in step order"));
    }
    Ok(out)
}

struct Late {
    arrives: u64,
    step: i64,
    occurrences: Value,
}

struct Matched {
    behind: i64,
    late: Vec<Late>,
}

struct Job {
    queue: Vec<usize>,
    at: usize,
    started: Instant,
}

struct Gpu {
    fold: wgpu::ComputePipeline,
    copy: wgpu::ComputePipeline,
    layout: wgpu::BindGroupLayout,
    keys: wgpu::Buffer,
    stamps: wgpu::Buffer,
    shapes: wgpu::Buffer,
    charts: wgpu::Buffer,
    tiles: wgpu::Buffer,
}

struct Batch {
    size: u32,
    mode: u32,
    feather: f32,
    clear: bool,
    stamps: Option<Vec<GpuStamp>>,
    shapes: Vec<GpuShape>,
    charts: Vec<GpuChart>,
    folds: Vec<GpuWork>,
    copies: Vec<GpuWork>,
    tile_folds: Vec<GpuWork>,
    read: bool,
    read_tiles: u32,
    wait: bool,
}

pub struct Done {
    keys: Option<Vec<u32>>,
    tiles: Option<Vec<u32>>,
    ms: f64,
}

struct Run {
    id: String,
    rules: rules::Layer,
    rate: i64,
    stamps: Vec<Stamp>,
    charts: Vec<Chart>,
    gpu: Arc<Mutex<Option<Gpu>>>,
    upload: bool,
    done: usize,
    active: Vec<usize>,
    job: Option<Job>,
    last: Option<u64>,
    seq: Vec<u32>,
    pictured: Option<u64>,
    pictures: Vec<Picture>,
}

pub struct Paint {
    runs: Vec<Run>,
    planted: Option<&'static str>,
    reverse: bool,
    matched: Option<Matched>,
    probes: Vec<(String, [f64; 3])>,
}

pub struct At {
    pub n: u64,
    pub t: i64,
    pub fresh: bool,
    pub jump: bool,
    pub read: bool,
    pub keys: Vec<String>,
    pub pictures: bool,
    pub window: bool,
    pub timings: bool,
}

pub fn painted(doc: &Value) -> bool {
    doc["items"]
        .as_object()
        .into_iter()
        .flatten()
        .any(|(_, item)| item["kind"].as_str() == Some(rules::KIND))
}

impl Paint {
    pub fn open(
        doc: &Value,
        call: &Value,
        planted: Option<&'static str>,
    ) -> Result<Option<Paint>, Refusal> {
        let mut runs = Vec::new();
        for (id, item) in doc["items"].as_object().into_iter().flatten() {
            if item["kind"].as_str() != Some(rules::KIND) {
                continue;
            }
            let layer = rules::layer_of(doc, id, item).map_err(|r| Refusal::new(r.code, r.what))?;
            let logic = layer.list.trim_end_matches(".occurrences");
            let rate = doc["items"][logic]["params"]["step_rate"]
                .as_i64()
                .filter(|r| *r > 0)
                .unwrap_or(60);
            let stamps = stamps_of(
                &doc["occurrences"][&layer.list],
                &layer.kind,
                rate,
                layer.shapes.len(),
            )?;
            runs.push(Run {
                id: id.clone(),
                rules: layer,
                rate,
                stamps,
                charts: Vec::new(),
                gpu: Arc::default(),
                upload: true,
                done: 0,
                active: Vec::new(),
                job: None,
                last: None,
                seq: Vec::new(),
                pictured: None,
                pictures: Vec::new(),
            });
        }
        if runs.is_empty() {
            return Ok(None);
        }
        let reverse = match call["fold"].as_str() {
            None => false,
            Some("reverse") => true,
            Some(_) => {
                return Err(Refusal::new(
                    "bad_input",
                    "fold is \"reverse\" when it's given",
                ))
            }
        };
        let matched = match call.get("match").filter(|m| !m.is_null()) {
            None => None,
            Some(m) => {
                let behind = m["behind"].as_i64().filter(|b| *b >= 0).ok_or_else(|| {
                    Refusal::new(
                        "bad_input",
                        "match is {seats, behind, late?} with behind a step count",
                    )
                })?;
                let mut late = Vec::new();
                for l in m["late"].as_array().into_iter().flatten() {
                    let (Some(arrives), Some(step)) = (l["arrives"].as_u64(), l["step"].as_i64())
                    else {
                        return Err(Refusal::new(
                            "bad_input",
                            "a late entry is {arrives, step, occurrences}",
                        ));
                    };
                    late.push(Late {
                        arrives,
                        step,
                        occurrences: l["occurrences"].clone(),
                    });
                }
                Some(Matched { behind, late })
            }
        };
        let mut probes = Vec::new();
        for p in call["probe"]["paint"].as_array().into_iter().flatten() {
            let pos = p["pos"]
                .as_array()
                .filter(|a| a.len() == 3)
                .and_then(|a| Some([a[0].as_f64()?, a[1].as_f64()?, a[2].as_f64()?]));
            let (Some(face), Some(pos)) = (p["face"].as_str(), pos) else {
                return Err(Refusal::new(
                    "bad_input",
                    "a paint probe is {face, pos: [x, y, z]}",
                ));
            };
            probes.push((face.to_string(), pos));
        }
        let planted = planted.filter(|name| PLANTED.contains(name));
        Ok(Some(Paint {
            runs,
            planted,
            reverse,
            matched,
            probes,
        }))
    }

    pub fn release(&self, doc: &mut Value) {
        for run in &self.runs {
            doc["occurrences"][&run.rules.list] = Value::Array(Vec::new());
        }
    }

    fn plants(&self, name: &str) -> bool {
        self.planted == Some(name)
    }

    fn limits(&self, run: &Run, t: i64) -> (i64, i64) {
        let now = t * run.rate / FLICKS;
        let confirmed = match &self.matched {
            Some(m) if !self.plants("paint_folds_unconfirmed") => now - m.behind,
            _ => now,
        };
        (confirmed, now)
    }

    pub fn chunks_at(&self, n: u64, fps: u64) -> usize {
        let t = (n * FLICKS as u64 / fps) as i64;
        self.runs
            .iter()
            .map(|r| {
                let (confirmed, _) = self.limits(r, t);
                let k = r.stamps.partition_point(|s| s.step <= confirmed);
                k.div_ceil(CHUNK).max(1)
            })
            .max()
            .unwrap_or(1)
    }

    pub fn frame(
        &mut self,
        on_gpu: OnGpu<'_>,
        at: &At,
        look: &Look3,
        scene: &mut Scene,
        write: &dyn Fn(&[u8]) -> Result<String, String>,
    ) -> Result<Rows, Refusal> {
        let arrived: Vec<(i64, Value)> = match &self.matched {
            Some(m) => m
                .late
                .iter()
                .filter(|l| l.arrives == at.n)
                .map(|l| (l.step, l.occurrences.clone()))
                .collect(),
            None => Vec::new(),
        };
        let mut rows = Map::new();
        let mut reads = Map::new();
        for k in 0..self.runs.len() {
            let (report, read) = self.frame_of(k, on_gpu, at, scene, &arrived, write)?;
            rows.insert(self.runs[k].id.clone(), report);
            if let Some(r) = read {
                reads.insert(format!("{}.key", self.runs[k].id), r);
            }
        }
        self.lay(look, scene)?;
        Ok((rows, reads))
    }

    pub fn lay(&self, look: &Look3, scene: &mut Scene) -> Result<(), Refusal> {
        for p in self.runs.iter().flat_map(|r| &r.pictures) {
            let on = scene.layers.iter().enumerate().find_map(|(k, l)| {
                let parent = l.solids.iter().find(|s| s.id == p.item)?;
                Some((k, parent))
            });
            let Some((layer, parent)) = on else {
                continue;
            };
            let solid =
                deep_canvas_scene3d::inset::face_picture(parent, &p.id, p.at, p.size, &p.key, look)
                    .map_err(|r| Refusal::new(r.code, r.path))?;
            scene.texels.insert(p.key.clone(), p.texels.clone());
            scene.layers[layer].solids.push(solid);
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    fn frame_of(
        &mut self,
        k: usize,
        on_gpu: OnGpu<'_>,
        at: &At,
        scene: &Scene,
        arrived: &[(i64, Value)],
        write: &dyn Fn(&[u8]) -> Result<String, String>,
    ) -> Result<(Value, Option<Value>), Refusal> {
        let padding = if self.plants("paint_unwrap_padding_4") {
            4
        } else {
            rules::PADDING
        };
        let (confirmed, now) = self.limits(&self.runs[k], at.t);
        let mode = if self.plants("paint_blends_growing_stamp") {
            1
        } else if self.plants("paint_coverage_before_order") {
            2
        } else {
            0
        };
        let stores_last = self.plants("paint_stores_last_stamp");
        let marks_final = self.plants("paint_refold_marks_partial_final");
        let keeps_folded = self.plants("paint_folds_unconfirmed");
        let reverse = self.reverse;
        let matched = self.matched.is_some();
        let asked = self.probes.clone();
        let class = if self.plants("paint_class_exact") {
            "exact"
        } else {
            "same_machine"
        };
        let run = &mut self.runs[k];
        if run.charts.is_empty() {
            let mut charts = Vec::new();
            for item in &run.rules.onto {
                let solid = scene
                    .layers
                    .iter()
                    .flat_map(|l| &l.solids)
                    .find(|s| &s.id == item)
                    .ok_or_else(|| {
                        Refusal::new(
                            "paint.onto",
                            format!("{item} draws no box at the layer's first frame"),
                        )
                    })?;
                charts.extend(faces_of(item, &solid.model, run.rules.density));
            }
            lay_out(&mut charts, run.rules.size, padding)
                .map_err(|e| Refusal::new("paint.size", e))?;
            run.charts = charts;
        }
        let mut clear = false;
        let mut fold: Vec<usize> = Vec::new();
        for (step, occurrences) in arrived {
            let shapes = run.rules.shapes.len();
            run.stamps = stamps_of(
                &occurrences[&run.rules.list],
                &run.rules.kind,
                run.rate,
                shapes,
            )?;
            run.upload = true;
            let folded = run.stamps.partition_point(|s| s.step <= confirmed);
            if *step <= confirmed && !keeps_folded {
                clear = true;
                run.done = 0;
                run.active.clear();
            } else {
                run.done = run.done.min(folded);
                run.active = (0..run.done).collect();
            }
        }
        let age = |run: &Run, i: usize| age_of(&run.stamps[i], at.t);
        let k_confirmed = run.stamps.partition_point(|s| s.step <= confirmed);
        let k_born = run.stamps.partition_point(|s| s.step <= now);
        let mut settle_ms = None;
        let mut settling = false;
        let backward = run.last.is_some_and(|l| at.n < l);
        if at.fresh && run.job.is_none() && run.last != Some(at.n) {
            run.job = Some(Job {
                queue: (0..k_confirmed).collect(),
                at: 0,
                started: Instant::now(),
            });
            clear = true;
            run.active.clear();
            run.done = 0;
        }
        if let Some(mut job) = run.job.take() {
            let end = (job.at + CHUNK).min(job.queue.len());
            fold.extend_from_slice(&job.queue[job.at..end]);
            job.at = end;
            if end >= job.queue.len() {
                settle_ms = Some(job.started.elapsed().as_secs_f64() * 1e3);
                let active = growing(&run.stamps, &run.rules.shapes, at.t, job.queue);
                run.active = active;
                run.done = k_confirmed;
            } else {
                settling = true;
                run.job = Some(job);
            }
        } else if at.jump || backward || clear {
            clear = true;
            fold = (0..k_confirmed).collect();
            let active = growing(&run.stamps, &run.rules.shapes, at.t, fold.clone());
            run.active = active;
            run.done = k_confirmed;
        } else {
            run.active.extend(run.done..k_confirmed.max(run.done));
            run.done = run.done.max(k_confirmed);
            fold.clone_from(&run.active);
            let active = growing(
                &run.stamps,
                &run.rules.shapes,
                at.t,
                std::mem::take(&mut run.active),
            );
            run.active = active;
        }
        run.last = Some(at.n);
        if reverse {
            fold.reverse();
        }
        let feather = 1.0 / run.rules.density;
        let reach = |run: &Run, i: usize| {
            let s = &run.stamps[i];
            let shape = &run.rules.shapes[s.shape];
            shape.reach() * if shape.metres { 1.0 } else { s.radius } + feather
        };
        let word = |run: &mut Run, i: usize| -> u32 {
            if stores_last {
                run.seq.push(i as u32 + 1);
                run.seq.len() as u32
            } else {
                i as u32 + 1
            }
        };
        let mut folds = Vec::new();
        for &i in &fold {
            let w = word(run, i);
            let a = age(run, i) as f32;
            for (c, chart) in run.charts.iter().enumerate() {
                if let Some(rect) = chart.reached(run.stamps[i].pos, reach(run, i)) {
                    folds.push(work(i, c, a, w, rect, 0, [0, 0]));
                }
            }
        }
        let mut slots: BTreeMap<[u32; 2], u32> = BTreeMap::new();
        let mut tile_folds = Vec::new();
        if matched && !settling {
            for i in k_confirmed..k_born {
                let w = word(run, i);
                let a = age(run, i) as f32;
                for (c, chart) in run.charts.iter().enumerate() {
                    let Some(rect) = chart.reached(run.stamps[i].pos, reach(run, i)) else {
                        continue;
                    };
                    for ty in rect[1] / rules::TILE..rect[3].div_ceil(rules::TILE) {
                        for tx in rect[0] / rules::TILE..rect[2].div_ceil(rules::TILE) {
                            let next = slots.len() as u32 + 1;
                            if next > rules::MAX_TILES && !slots.contains_key(&[tx, ty]) {
                                continue;
                            }
                            let slot = *slots.entry([tx, ty]).or_insert(next);
                            let o = [tx * rules::TILE, ty * rules::TILE];
                            let r = [
                                rect[0].max(o[0]),
                                rect[1].max(o[1]),
                                rect[2].min(o[0] + rules::TILE),
                                rect[3].min(o[1] + rules::TILE),
                            ];
                            tile_folds.push(work(i, c, a, w, r, slot, o));
                        }
                    }
                }
            }
        }
        let copies: Vec<GpuWork> = slots
            .iter()
            .map(|(t, &slot)| {
                work(
                    0,
                    0,
                    0.0,
                    0,
                    [0; 4],
                    slot,
                    [t[0] * rules::TILE, t[1] * rules::TILE],
                )
            })
            .collect();
        let canonical = !settling || marks_final;
        let refresh = canonical
            && (at.pictures
                || (at.window
                    && run
                        .pictured
                        .is_none_or(|p| at.n.abs_diff(p) >= PICTURE_EVERY)));
        let read = at.read && (at.keys.contains(&format!("{}.key", run.id)) || !asked.is_empty())
            || refresh;
        let batch = Batch {
            size: run.rules.size,
            mode,
            feather: feather as f32,
            clear,
            stamps: run
                .upload
                .then(|| run.stamps.iter().map(gpu_stamp).collect()),
            shapes: run.rules.shapes.iter().map(gpu_shape).collect(),
            charts: run.charts.iter().map(Chart::gpu).collect(),
            folds,
            copies,
            tile_folds,
            read,
            read_tiles: if refresh { slots.len() as u32 } else { 0 },
            wait: at.timings,
        };
        run.upload = false;
        let gpu = run.gpu.clone();
        let done = on_gpu(Box::new(move |device| {
            let mut held = gpu.lock().unwrap_or_else(|e| e.into_inner());
            submit(device, &mut held, batch)
        }))
        .map_err(|e| Refusal::new("render_thread", e))?
        .map_err(|e| Refusal::new("render_failed", e))?;
        let decode = |k: u32| -> u32 {
            if k == 0 {
                0
            } else if mode == 2 {
                ((k & 0x00FF_FFFF) << 8) | (k >> 24)
            } else if stores_last {
                (run.seq[(k >> 8) as usize - 1] << 8) | (k & 255)
            } else {
                k
            }
        };
        let keys: Option<Vec<u32>> = done.keys.map(|k| k.into_iter().map(decode).collect());
        let mut read_entry = None;
        let mut probes = Vec::new();
        if let Some(keys) = &keys {
            let size = run.rules.size as usize;
            if at.read && at.keys.contains(&format!("{}.key", run.id)) {
                let bytes: Vec<u8> = keys.iter().flat_map(|k| k.to_le_bytes()).collect();
                let file = write(&bytes).map_err(|e| Refusal::new("not_written", e))?;
                read_entry = Some(json!({"file": file, "count": keys.len(), "class": class}));
            }
            if at.read {
                for (face, pos) in &asked {
                    let chart = run.charts.iter().filter(|c| c.face == face).min_by(|a, b| {
                        let da = dot(sub(*pos, a.centre), a.n).abs();
                        let db = dot(sub(*pos, b.centre), b.n).abs();
                        da.total_cmp(&db)
                    });
                    if let Some(c) = chart {
                        let texel = c.texel_of(*pos);
                        let key = keys[texel[1] as usize * size + texel[0] as usize];
                        probes.push(json!({"face": face, "texel": texel, "key": key}));
                    }
                }
            }
            if refresh {
                let tiles: Vec<u32> = done
                    .tiles
                    .unwrap_or_default()
                    .into_iter()
                    .map(decode)
                    .collect();
                run.pictures = pictures(run, keys, &slots, &tiles, at.t);
                run.pictured = Some(at.n);
            }
        }
        let b = Bytes::of(run.rules.size, run.stamps.len());
        let report = json!({
            "step": now,
            "settling": settling && !marks_final,
            "canonical": canonical,
            "settle_ms": if canonical { settle_ms } else { None },
            "fold_ms": at.timings.then_some(done.ms),
            "bytes": {"key": b.key, "resolve": b.resolve, "stamps": b.stamps, "tiles": b.tiles},
            "charts": run.charts.iter().map(|c| json!({"item": c.item, "face": c.face, "rect": c.rect})).collect::<Vec<_>>(),
            "probes": probes,
        });
        Ok((report, read_entry))
    }
}

fn age_of(s: &Stamp, t: i64) -> f64 {
    (t - s.at) as f64 / FLICKS as f64
}

fn growing(stamps: &[Stamp], shapes: &[rules::Shape], t: i64, of: Vec<usize>) -> Vec<usize> {
    of.into_iter()
        .filter(|&i| age_of(&stamps[i], t) < shapes[stamps[i].shape].settle())
        .collect()
}

fn work(
    stamp: usize,
    chart: usize,
    age: f32,
    word: u32,
    rect: [u32; 4],
    slot: u32,
    tile: [u32; 2],
) -> GpuWork {
    GpuWork {
        stamp: stamp as u32,
        chart: chart as u32,
        age,
        word,
        rect,
        slot,
        pad0: 0,
        tile,
        pad1: [0; 4],
    }
}

fn gpu_stamp(s: &Stamp) -> GpuStamp {
    GpuStamp {
        pos: s.pos.map(|v| v as f32),
        radius: s.radius as f32,
        shape: s.shape as u32,
        seed: s.seed,
        pad: [0; 2],
    }
}

fn gpu_shape(s: &rules::Shape) -> GpuShape {
    let mut keys = [[0.0f32; 4]; 4];
    for (k, key) in s.keys.iter().enumerate() {
        keys[k / 2][2 * (k % 2)] = key[0] as f32;
        keys[k / 2][2 * (k % 2) + 1] = key[1] as f32;
    }
    let drip = s.drip.unwrap_or([0.0, 0.0]);
    GpuShape {
        keys,
        count: s.keys.len() as u32,
        metres: u32::from(s.metres),
        lobes: s.lobes as f32,
        stretch: s.stretch as f32,
        drip_len: drip[0] as f32,
        drip_secs: drip[1] as f32,
        specks: s.specks,
        pad: 0,
    }
}

fn make(device: &Device, b: &Batch) -> Gpu {
    let d = &device.device;
    let cs = wgpu::ShaderStages::COMPUTE;
    let entry = |binding, ty| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: cs,
        ty: wgpu::BindingType::Buffer {
            ty,
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    };
    let read = wgpu::BufferBindingType::Storage { read_only: true };
    let write = wgpu::BufferBindingType::Storage { read_only: false };
    let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("paint.layer fold"),
        entries: &[
            entry(0, write),
            entry(1, read),
            entry(2, read),
            entry(3, read),
            entry(4, read),
            entry(5, wgpu::BufferBindingType::Uniform),
            entry(6, write),
        ],
    });
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("paint.layer fold"),
        source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
    });
    let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("paint.layer fold"),
        bind_group_layouts: &[Some(&layout)],
        immediate_size: 0,
    });
    let pipeline = |entry: &str| {
        d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: Some("paint.layer fold"),
            layout: Some(&pipeline_layout),
            module: &module,
            entry_point: Some(entry),
            compilation_options: Default::default(),
            cache: None,
        })
    };
    let buffer = |label, size: u64, usage| {
        d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(label),
            size: size.max(16),
            usage,
            mapped_at_creation: false,
        })
    };
    let storage =
        wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::COPY_SRC;
    let words = u64::from(b.size) * u64::from(b.size);
    let tiles = u64::from(rules::MAX_TILES * rules::TILE * rules::TILE);
    Gpu {
        fold: pipeline("fold"),
        copy: pipeline("copy_tiles"),
        keys: buffer("paint.layer key", words * 4, storage),
        stamps: buffer("paint.layer stamps", 16, storage),
        shapes: d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("paint.layer shapes"),
            contents: bytemuck::cast_slice(&b.shapes),
            usage: storage,
        }),
        charts: d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("paint.layer charts"),
            contents: bytemuck::cast_slice(&b.charts),
            usage: storage,
        }),
        tiles: buffer("paint.layer tiles", tiles * 4, storage),
        layout,
    }
}

fn dispatch(
    device: &Device,
    gpu: &Gpu,
    encoder: &mut wgpu::CommandEncoder,
    pipeline: &wgpu::ComputePipeline,
    works: &[GpuWork],
    params: GpuParams,
) {
    if works.is_empty() {
        return;
    }
    let d = &device.device;
    let init = |label, contents: &[u8], usage| {
        d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents,
            usage,
        })
    };
    let works_buffer = init(
        "paint.layer works",
        bytemuck::cast_slice(works),
        wgpu::BufferUsages::STORAGE,
    );
    let uniform = init(
        "paint.layer params",
        bytemuck::bytes_of(&params),
        wgpu::BufferUsages::UNIFORM,
    );
    let buffers = [
        &gpu.keys,
        &gpu.stamps,
        &gpu.shapes,
        &gpu.charts,
        &works_buffer,
        &uniform,
        &gpu.tiles,
    ];
    let entries: Vec<wgpu::BindGroupEntry> = buffers
        .iter()
        .enumerate()
        .map(|(k, b)| wgpu::BindGroupEntry {
            binding: k as u32,
            resource: b.as_entire_binding(),
        })
        .collect();
    let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("paint.layer fold"),
        layout: &gpu.layout,
        entries: &entries,
    });
    let count = works.len() as u32;
    let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
        label: Some("paint.layer fold"),
        timestamp_writes: None,
    });
    pass.set_pipeline(pipeline);
    pass.set_bind_group(0, &bind, &[]);
    pass.dispatch_workgroups(count.min(ROW), count.div_ceil(ROW), 1);
}

fn read_words(device: &Device, b: &wgpu::Buffer, words: u64) -> Vec<u32> {
    let size = (words * 4).min(b.size()).max(4);
    let copy = |e: &mut wgpu::CommandEncoder, back: &wgpu::Buffer| {
        e.copy_buffer_to_buffer(b, 0, back, 0, size)
    };
    crate::readback::read_back(device, "paint.layer read back", size, copy).map_or_else(
        Vec::new,
        |v| {
            v.as_chunks::<4>()
                .0
                .iter()
                .map(|b| u32::from_le_bytes(*b))
                .collect()
        },
    )
}

fn submit(device: &Device, held: &mut Option<Gpu>, b: Batch) -> Result<Done, String> {
    let started = Instant::now();
    let gpu = held.get_or_insert_with(|| make(device, &b));
    let d = &device.device;
    if let Some(stamps) = &b.stamps {
        let contents: &[u8] = if stamps.is_empty() {
            &[0; 32]
        } else {
            bytemuck::cast_slice(stamps)
        };
        gpu.stamps = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("paint.layer stamps"),
            contents,
            usage: wgpu::BufferUsages::STORAGE,
        });
    }
    let mut encoder = d.create_command_encoder(&Default::default());
    if b.clear {
        encoder.clear_buffer(&gpu.keys, 0, None);
    }
    let params = |count: usize| GpuParams {
        size: b.size,
        mode: b.mode,
        feather: b.feather,
        count: count as u32,
    };
    dispatch(
        device,
        gpu,
        &mut encoder,
        &gpu.fold,
        &b.folds,
        params(b.folds.len()),
    );
    dispatch(
        device,
        gpu,
        &mut encoder,
        &gpu.copy,
        &b.copies,
        params(b.copies.len()),
    );
    dispatch(
        device,
        gpu,
        &mut encoder,
        &gpu.fold,
        &b.tile_folds,
        GpuParams {
            mode: 0,
            ..params(b.tile_folds.len())
        },
    );
    device.queue.submit([encoder.finish()]);
    if b.wait {
        deep_gpu::wait::poll(d, "paint.layer fold").map_err(|e| format!("{e:?}"))?;
    }
    let ms = started.elapsed().as_secs_f64() * 1e3;
    let words = u64::from(b.size) * u64::from(b.size);
    let keys = b.read.then(|| read_words(device, &gpu.keys, words));
    let tile_words = u64::from(b.read_tiles * rules::TILE * rules::TILE);
    let tiles = (b.read_tiles > 0).then(|| read_words(device, &gpu.tiles, tile_words));
    Ok(Done { keys, tiles, ms })
}

fn srgb(v: f64) -> u8 {
    (deep_canvas::color::srgb_encode(v.clamp(0.0, 1.0)) * 255.0).round() as u8
}

fn colour(s: &Stamp, t: i64) -> [u8; 3] {
    let base = TEAMS[s.team.rem_euclid(TEAMS.len() as i64) as usize];
    let dry = (((t - s.at) as f64 / FLICKS as f64) / DRY_SECS).clamp(0.0, 1.0);
    let light = (0.8 + 0.4 * s.tone) * (1.15 - 0.25 * dry);
    base.map(|c| srgb(c * light))
}

#[derive(Clone)]
struct Picture {
    item: String,
    id: String,
    key: String,
    at: Affine3,
    size: [f64; 2],
    texels: Arc<Texels>,
}

fn pictures(
    run: &Run,
    keys: &[u32],
    slots: &BTreeMap<[u32; 2], u32>,
    tiles: &[u32],
    t: i64,
) -> Vec<Picture> {
    let size = run.rules.size as usize;
    let colours: Vec<[u8; 3]> = run.stamps.iter().map(|s| colour(s, t)).collect();
    let tile = rules::TILE as usize;
    let mut out = Vec::new();
    for chart in &run.charts {
        let [w, h] = chart.texels;
        let mut rgba = vec![0u8; w as usize * h as usize * 4];
        let mut any = false;
        for j in 0..h as usize {
            for i in 0..w as usize {
                let (x, y) = (chart.rect[0] as usize + i, chart.rect[1] as usize + j);
                let mut k = keys[y * size + x];
                if let Some(&slot) = slots.get(&[(x / tile) as u32, (y / tile) as u32]) {
                    let at = (slot as usize - 1) * tile * tile + (y % tile) * tile + x % tile;
                    if let Some(&o) = tiles.get(at) {
                        k = k.max(o);
                    }
                }
                let Some(c) = (k >> 8)
                    .checked_sub(1)
                    .and_then(|s| colours.get(s as usize))
                else {
                    continue;
                };
                let alpha = (((f64::from(k & 255) / 255.0) - 0.5) * 4.0).clamp(0.0, 1.0);
                let p = (j * w as usize + i) * 4;
                rgba[p..p + 3].copy_from_slice(c);
                rgba[p + 3] = (alpha * 255.0).round() as u8;
                any = true;
            }
        }
        if !any {
            continue;
        }
        deep_canvas_scene3d::inset::bleed(&mut rgba, [w, h]);
        let id = format!("{}:{}:{}", run.id, chart.item, chart.face);
        let unchanged = |p: &&Picture| p.id == id && *p.texels.data == rgba;
        if let Some(p) = run.pictures.iter().find(unchanged) {
            out.push(p.clone());
            continue;
        }
        let texels = Texels {
            format: super::FORMAT.into(),
            size: [w, h],
            mips: 1,
            data: Arc::new(rgba),
        };
        out.push(Picture {
            item: chart.item.clone(),
            key: format!("paint:{id}@{t}"),
            id,
            at: chart.at(),
            size: chart.size,
            texels: Arc::new(texels),
        });
    }
    out
}
