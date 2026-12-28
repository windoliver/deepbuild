//! `calibrate` (issue #429; tests/acceptance/429/README.md, New calls; canvas primitives:
//! Operator cost and limits): the release preflight's calibration run. It times every shipped
//! operator and the fixture graphs on this GPU, each graph in passes of its own bracketed by
//! their timestamp writes, a sizing run of [`FRAMES`] frames, a warm-up run as long as a timed
//! run (the first graph's until the GPU has worked [`WARM_UP_NS`]), then five runs of at least
//! [`RUN_NS`] of GPU time each (up to what one query set holds), and holds each graph's estimate
//! from the op table to the largest of the five runs' 95th percentiles: the run passes only when
//! every estimate is within 25% of it, and only then do composed graphs ship. Times are in ns per
//! pixel (a pass, at [`SIZE`]) or per element (a compute operator, at [`ELEMENTS`]); a frame's
//! time is its stages' charges, as the meter reads a frame (#2889).

use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_effects::graph::{Kind, Step, Tex, Ty};
use deep_canvas_effects::interp::{self, Image};
use deep_canvas_effects::shipped;
use deep_effects_render::compile::{compile_planted, Compiled};
use deep_effects_render::reference;
use deep_effects_render::runner::{Frame, Runner, LINEAR};
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;
use deep_gpu::stamps::Stamps;
use serde_json::{json, Value};

use crate::effects::operator_plants;
use crate::{refused, App, Planted};

/// A pass's output, in px: 1080p, the size the design scales estimates from.
pub const SIZE: [u32; 2] = [1920, 1080];
/// A compute operator's elements.
pub const ELEMENTS: u32 = 1 << 20;
/// Frames the sizing run takes, and the fewest a timed run takes.
pub const FRAMES: u32 = 64;
/// The GPU time a timed run spans at least, so other work on the GPU (the compositor, say)
/// spreads over its frames as it does over any second of use, rather than landing in one run.
pub const RUN_NS: f64 = 250e6;
/// Timestamps one query set holds.
const QUERIES: u32 = 4096;
pub const RUNS: usize = 5;
pub const WARM_UP_NS: f64 = 20e9;
/// How far an estimate may be from its measured 95th percentile.
pub const BOUND: f64 = 0.25;

/// A graph the run times: its stages run in order, each its own pass.
struct Graph {
    name: String,
    origin: &'static str,
    stages: Vec<Value>,
    /// Costed by this measurement, not by the op table: the shipped blur's passes, which a
    /// composed pass that calls the blur costs at what they measure (#432).
    measured: bool,
}

/// Whether any step of `steps`, in any body, is a seeded noise step, whose octave weight the
/// estimates take from the op table.
fn uses_noise(steps: &BTreeMap<String, Step>) -> bool {
    steps.values().any(|s| {
        matches!(s.op.as_str(), "noise@1" | "fbm@1")
            || s.body.as_ref().is_some_and(|b| uses_noise(&b.steps))
    })
}

/// Every op a graph's steps name, in any body.
fn ops(steps: &BTreeMap<String, Step>, out: &mut BTreeSet<String>) {
    for s in steps.values() {
        out.insert(s.op.clone());
        if let Some(b) = &s.body {
            ops(&b.steps, out);
        }
    }
}

/// The 95th percentile, as the acceptance test reads it.
fn p95(xs: &[f64]) -> f64 {
    let mut s = xs.to_vec();
    s.sort_by(f64::total_cmp);
    s[((0.95 * s.len() as f64).ceil() as usize).clamp(1, s.len()) - 1]
}

#[derive(Default)]
struct Outside {
    listed: Vec<Value>,
    fails: bool,
}

impl Outside {
    fn read(
        &mut self,
        name: &str,
        costed_by_measurement: bool,
        steps: &BTreeSet<String>,
        estimate: f64,
        measured: f64,
    ) {
        if (estimate - measured).abs() > BOUND * measured {
            self.fails |= !costed_by_measurement;
            self.listed.push(json!({"name": name, "steps": steps, "estimate_ns": estimate, "measured_ns": measured}));
        }
    }
}

/// A composed fixture pass: `steps` writing `color`.
fn fixture_pass(id: &str, about: &str, inputs: Value, steps: Value) -> Value {
    json!({
        "id": id, "kind": "pass", "origin": "composed", "about": about,
        "inputs": inputs, "steps": steps, "outputs": {"color": "out"},
        "determinism": "same_machine", "cost": {"ns_per_px": 50.0},
        "resolution": "full", "fallback": "look", "chain": "effects", "order": "a0",
    })
}

/// The fixture graphs: composed graphs over the op table's families (arithmetic,
/// transcendentals, texture taps, integer hashing, seeded noise from one octave to eight, and
/// noise in a compute operator), so each family's weight is held to a measurement beside the
/// shipped operators.
fn fixtures() -> Vec<Graph> {
    let uv = json!({"op": "screen_uv@1", "args": {}});
    let scaled = json!({"op": "mul@1", "args": {"a": "uv", "b": 64.0}});
    let gray = |v: &str| json!({"op": "compose@1", "args": {"x": v, "y": v, "z": v, "w": 1.0}});
    let noisy = |id: &str, about: &str, step: Value| Graph {
        name: id.into(),
        origin: "fixture",
        measured: false,
        stages: vec![fixture_pass(
            id,
            about,
            json!({}),
            json!({"uv": uv, "p": scaled, "n": step, "out": gray("n")}),
        )],
    };
    let fbm =
        |octaves: u32| json!({"op": "fbm@1", "args": {"p": "p", "seed": 7, "octaves": octaves}});
    // Arithmetic and transcendentals: a chain the compiler can't fold.
    let mut math = serde_json::Map::new();
    math.insert("uv".into(), uv.clone());
    math.insert(
        "x0".into(),
        json!({"op": "split@1", "args": {"x": "uv", "pick": "x"}}),
    );
    let mut last = "x0".to_string();
    for k in 0..8 {
        let (s, c, q, d, m) = (
            format!("s{k}"),
            format!("c{k}"),
            format!("q{k}"),
            format!("d{k}"),
            format!("x{}", k + 1),
        );
        math.insert(s.clone(), json!({"op": "sin@1", "args": {"x": last}}));
        math.insert(c.clone(), json!({"op": "cos@1", "args": {"x": s}}));
        math.insert(q.clone(), json!({"op": "sqrt@1", "args": {"x": c}}));
        math.insert(
            d.clone(),
            json!({"op": "div@1", "args": {"a": q, "b": 1.5}}),
        );
        math.insert(
            m.clone(),
            json!({"op": "add@1", "args": {"a": d, "b": last}}),
        );
        last = m;
    }
    math.insert("out".into(), gray(&last));
    // Sixteen bilinear taps of the scene color.
    let mut taps = serde_json::Map::new();
    taps.insert("uv".into(), uv.clone());
    let mut sum: Option<String> = None;
    for k in 0..16u32 {
        let (o, at, s) = (format!("o{k}"), format!("at{k}"), format!("s{k}"));
        let off = [f64::from(k % 4) * 0.003, f64::from(k / 4) * 0.003];
        taps.insert(o.clone(), json!({"op": "const@1", "args": {"value": off}}));
        taps.insert(
            at.clone(),
            json!({"op": "add@1", "args": {"a": "uv", "b": o}}),
        );
        taps.insert(
            s.clone(),
            json!({"op": "sample@1", "args": {"tex": "color", "uv": at, "lod": 0.0}}),
        );
        sum = Some(match sum {
            None => s,
            Some(p) => {
                let a = format!("a{k}");
                taps.insert(a.clone(), json!({"op": "add@1", "args": {"a": p, "b": s}}));
                a
            }
        });
    }
    taps.insert(
        "out".into(),
        json!({"op": "mul@1", "args": {"a": sum.expect("taps"), "b": 0.0625}}),
    );
    // Integer hashing of each pixel.
    let mut hashes = serde_json::Map::new();
    hashes.insert("px".into(), json!({"op": "pixel@1", "args": {}}));
    hashes.insert(
        "x".into(),
        json!({"op": "split@1", "args": {"x": "px", "pick": "x"}}),
    );
    hashes.insert(
        "y".into(),
        json!({"op": "split@1", "args": {"x": "px", "pick": "y"}}),
    );
    hashes.insert(
        "h0".into(),
        json!({"op": "hash@1", "args": {"a": "x", "b": "y"}}),
    );
    hashes.insert(
        "h1".into(),
        json!({"op": "hash@1", "args": {"a": "h0", "b": 1}}),
    );
    hashes.insert("r".into(), json!({"op": "rand@1", "args": {"key": "h1"}}));
    hashes.insert("out".into(), gray("r"));
    // fbm per element, written to storage.
    let compute = json!({
        "id": "fixture.fbm_elements@1", "kind": "compute", "origin": "composed",
        "about": "Calibration fixture: six octaves of fbm per element, written to storage.",
        "inputs": {},
        "steps": {
            "e": {"op": "element@1", "args": {}},
            "lo": {"op": "and@1", "args": {"a": "e", "b": 1023}},
            "hi": {"op": "shr@1", "args": {"a": "e", "b": 10}},
            "xy": {"op": "compose@1", "args": {"x": "lo", "y": "hi"}},
            "xyf": {"op": "convert@1", "args": {"x": "xy", "to": "vec2<f32>"}},
            "p": {"op": "mul@1", "args": {"a": "xyf", "b": 0.0625}},
            "n": {"op": "fbm@1", "args": {"p": "p", "seed": 3, "octaves": 6}},
            "w": {"op": "write@1", "args": {"buf": "out", "i": "e", "v": "n"}},
        },
        "outputs": {"out": {"storage": {"type": "f32", "count": ELEMENTS}}},
        "elements": ELEMENTS, "workgroup": 64,
        "determinism": "same_machine", "cost": {"ns_per_element": 50.0},
    });
    let tex = json!({"color": {"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}}});
    vec![
        Graph {
            name: "fixture.math@1".into(),
            origin: "fixture",
            measured: false,
            stages: vec![fixture_pass(
                "fixture.math@1",
                "Calibration fixture: eight rounds of sin, cos, sqrt, a divide and an add.",
                json!({}),
                Value::Object(math),
            )],
        },
        Graph {
            name: "fixture.taps@1".into(),
            origin: "fixture",
            measured: false,
            stages: vec![fixture_pass(
                "fixture.taps@1",
                "Calibration fixture: sixteen bilinear taps of the scene color, averaged.",
                tex,
                Value::Object(taps),
            )],
        },
        Graph {
            name: "fixture.hash@1".into(),
            origin: "fixture",
            measured: false,
            stages: vec![fixture_pass(
                "fixture.hash@1",
                "Calibration fixture: two integer hashes of each pixel, then a rand.",
                json!({}),
                Value::Object(hashes),
            )],
        },
        noisy(
            "fixture.noise@1",
            "Calibration fixture: one octave of gradient noise.",
            json!({"op": "noise@1", "args": {"p": "p", "seed": 7}}),
        ),
        noisy(
            "fixture.noise_period@1",
            "Calibration fixture: one octave of gradient noise repeating every 16 cells.",
            json!({"op": "noise@1", "args": {"p": "p", "seed": 7, "period": 16}}),
        ),
        noisy(
            "fixture.fbm2@1",
            "Calibration fixture: two octaves of fbm.",
            fbm(2),
        ),
        noisy(
            "fixture.fbm4@1",
            "Calibration fixture: four octaves of fbm.",
            fbm(4),
        ),
        noisy(
            "fixture.fbm8@1",
            "Calibration fixture: eight octaves of fbm.",
            fbm(8),
        ),
        Graph {
            name: "fixture.fbm_elements@1".into(),
            origin: "fixture",
            measured: false,
            stages: vec![compute],
        },
    ]
}

/// A compute operator as the run times it: over [`ELEMENTS`], every storage it reads or writes
/// holding at least that many words.
fn at_scale(mut op: Value) -> Value {
    if op["kind"] != "compute" {
        return op;
    }
    op["elements"] = json!(ELEMENTS);
    let grow = |v: &mut Value| {
        if v.get("count").and_then(Value::as_u64).unwrap_or(0) < u64::from(ELEMENTS) {
            v["count"] = json!(ELEMENTS);
        }
    };
    if let Some(inputs) = op["inputs"].as_object_mut() {
        for i in inputs.values_mut() {
            if i.get("count").is_some() {
                grow(i);
            }
        }
    }
    if let Some(outs) = op["outputs"].as_object_mut() {
        for o in outs.values_mut() {
            if let Some(s) = o.get_mut("storage") {
                grow(s);
            }
        }
    }
    op
}

/// A seeded fill, so no input reads as a constant the GPU could compress.
fn filled(kind: Tex, [w, h]: [u32; 2]) -> Image {
    let mut img = Image::new(w, h);
    for (i, px) in img.px.iter_mut().enumerate() {
        let r = interp::hash1(i as u32);
        let unit = |k: u32| f64::from(interp::hash1(r ^ k) >> 8) / 16_777_216.0;
        *px = match kind {
            Tex::Uint => [f64::from(r % 600), 0.0, 0.0, 0.0],
            Tex::Depth => [unit(1), 0.0, 0.0, 0.0],
            _ => [unit(1), unit(2), unit(3), 1.0],
        };
    }
    img
}

/// One stage ready to run: its pipeline and bind groups, and what it writes.
struct Ready {
    runner: Runner,
    groups: (wgpu::BindGroup, wgpu::BindGroup),
    _keep: Vec<wgpu::Buffer>,
    target: Option<wgpu::TextureView>,
}

fn ready(
    device: &Device,
    c: Compiled,
    textures: &BTreeMap<u8, wgpu::Texture>,
) -> Result<Ready, String> {
    let d = &device.device;
    let scope = deep_gpu::device::push_scope(d, wgpu::ErrorFilter::Validation);
    let runner = Runner::new(&d.programs(), c.clone(), LINEAR);
    let views: Vec<wgpu::TextureView> = c
        .checked
        .textures
        .iter()
        .map(|name| {
            let Ty::Tex(kind) = c.checked.op.inputs[name].ty else {
                unreachable!("a texture input")
            };
            textures[&tex_key(kind)].counted_view(&Default::default())
        })
        .collect();
    let refs: Vec<&wgpu::TextureView> = views.iter().collect();
    let words = |name: &str| match &c.checked.op.inputs[name].ty {
        Ty::Storage(_, n) => *n,
        _ => 1,
    };
    let storage: Vec<wgpu::Buffer> = c
        .checked
        .storage_inputs
        .iter()
        .map(|n| words(n))
        .chain(c.checked.op.storage.values().map(|s| s.count))
        .map(|n| {
            d.create_buffer(&wgpu::BufferDescriptor {
                label: Some("calibrate storage"),
                size: u64::from(n.max(1)) * 4,
                usage: wgpu::BufferUsages::STORAGE,
                mapped_at_creation: false,
            })
        })
        .collect();
    let srefs: Vec<&wgpu::Buffer> = storage.iter().collect();
    let values = interp::inputs(&c.checked, &BTreeMap::new(), &BTreeMap::new());
    // A camera a metre above the ground looking along it, so the ground grid has a horizon.
    let mut frame = Frame {
        t: 1.25,
        seed: 7,
        eye: [0.0, 1.0, 0.0, 0.1],
        ..Frame::default()
    };
    for k in 0..4 {
        frame.clip[k * 5] = 1.0;
        frame.inverse_clip[k * 5] = 1.0;
    }
    let size = match c.kind() {
        Kind::Compute => [ELEMENTS, 1],
        _ => SIZE,
    };
    let (g0, g1, bufs) = runner.bind(d, &frame, size, &values, &refs, &srefs);
    let target = (c.kind() != Kind::Compute).then(|| {
        d.create_texture(&wgpu::TextureDescriptor {
            label: Some("calibrate output"),
            size: wgpu::Extent3d {
                width: SIZE[0],
                height: SIZE[1],
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: LINEAR,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        })
        .counted_view(&Default::default())
    });
    if let Some(e) = crate::effects::pollster_block(scope.pop()) {
        return Err(e.to_string());
    }
    let mut keep: Vec<wgpu::Buffer> = storage;
    keep.extend(bufs);
    Ok(Ready {
        runner,
        groups: (g0, g1),
        _keep: keep,
        target,
    })
}

fn tex_key(kind: Tex) -> u8 {
    match kind {
        Tex::Float => 0,
        Tex::Uint => 1,
        Tex::Depth => 2,
    }
}

/// A run's timestamps: two per stage per frame.
struct Clock {
    stamps: Stamps,
    count: u32,
}

impl Clock {
    fn new(d: &deep_gpu::counted::Wgpu, stages: u32, frames: u32) -> Clock {
        let count = stages * 2 * frames;
        Clock {
            stamps: Stamps::new(d, "calibrate", count),
            count,
        }
    }

    /// One run: its frames submitted back to back, so the GPU stays busy through the run, each
    /// frame each stage in its own pass bracketed by its timestamps; every pass's interval in ns,
    /// in submission order, or none if any reading is zero or reversed.
    fn run(&self, device: &Device, stages: &[Ready], period: f64) -> Option<Vec<[f64; 2]>> {
        let d = &device.device;
        let mut q = 0u32;
        for _ in 0..self.count / (2 * stages.len() as u32) {
            let mut enc = d.create_command_encoder(&Default::default());
            for r in stages {
                let (begin, end) = (Some(q), Some(q + 1));
                q += 2;
                match &r.target {
                    Some(view) => r.runner.encode(
                        &mut enc,
                        view,
                        &r.groups,
                        Some(wgpu::RenderPassTimestampWrites {
                            query_set: &self.stamps.set,
                            beginning_of_pass_write_index: begin,
                            end_of_pass_write_index: end,
                        }),
                    ),
                    None => r.runner.dispatch(
                        &mut enc,
                        r.runner.compiled.checked.op.elements,
                        &r.groups,
                        Some(wgpu::ComputePassTimestampWrites {
                            query_set: &self.stamps.set,
                            beginning_of_pass_write_index: begin,
                            end_of_pass_write_index: end,
                        }),
                    ),
                }
            }
            device.queue.submit([enc.finish()]);
        }
        let spans = (self.stamps).spans(d, &device.queue, self.count / 2, "calibrate::run")?;
        let spans: Vec<[u64; 2]> = spans.into_iter().collect::<Option<_>>()?;
        let first = spans.iter().map(|[b, _]| *b).min()?;
        Some(
            spans
                .into_iter()
                .map(|s| s.map(|t| (t - first) as f64 * period))
                .collect(),
        )
    }
}

struct Reading {
    added: Vec<f64>,
    charged: Vec<f64>,
    total: f64,
    extent: f64,
}

fn read_both_ways(intervals: &[[f64; 2]], stages: usize, planted: Option<Planted>) -> Reading {
    let whole: Vec<f64> = intervals.iter().map(|[a, b]| b - a).collect();
    let mut charge = whole.clone();
    if planted != Some(Planted::AddsWholeIntervals) {
        deep_gpu::meter::charges(intervals, &mut charge);
    }
    let frames =
        |each: &[f64]| -> Vec<f64> { each.chunks(stages).map(|f| f.iter().sum()).collect() };
    let first = intervals.iter().map(|i| i[0]).fold(f64::INFINITY, f64::min);
    let last = intervals
        .iter()
        .map(|i| i[1])
        .fold(f64::NEG_INFINITY, f64::max);
    Reading {
        added: frames(&whole),
        charged: frames(&charge),
        total: charge.iter().sum(),
        extent: last - first,
    }
}

#[derive(Default)]
struct Readings {
    charged: Vec<f64>,
    added: Vec<f64>,
    totals: Vec<f64>,
    extents: Vec<f64>,
    frames: Vec<Vec<f64>>,
}

impl Readings {
    fn push(&mut self, r: Reading, per: f64) {
        let at = |frames: &[f64]| p95(&frames.iter().map(|t| t / per).collect::<Vec<_>>());
        self.charged.push(at(&r.charged));
        self.added.push(at(&r.added));
        self.totals.push(r.total);
        self.extents.push(r.extent);
        self.frames.push(r.charged);
    }

    fn judged(&self, planted: Option<Planted>) -> &[f64] {
        match planted {
            Some(Planted::JudgesAddedIntervals) => &self.added,
            _ => &self.charged,
        }
    }

    fn row(&self, planted: Option<Planted>, outside: &mut Outside, graph: Judged) -> Value {
        let judged = self.judged(planted);
        let measured = judged.iter().copied().fold(0.0, f64::max);
        outside.read(
            graph.name,
            graph.measured,
            graph.steps,
            graph.estimate,
            measured,
        );
        let differ: Vec<f64> = self
            .added
            .iter()
            .zip(&self.charged)
            .map(|(a, c)| a - c)
            .collect();
        json!({
            "name": graph.name, "estimate_ns": graph.estimate, "measured_ns": measured,
            "costed_by": if graph.measured { "measurement" } else { "estimate" },
            "p95_ns": judged, "p95_charged_ns": self.charged, "p95_added_ns": self.added,
            "p95_differ_ns": differ, "charged_total_ns": self.totals, "extent_ns": self.extents,
        })
    }
}

struct Judged<'a> {
    name: &'a str,
    measured: bool,
    steps: &'a BTreeSet<String>,
    estimate: f64,
}

fn verdict(rows: Vec<Value>, outside: Outside) -> Value {
    let pass = !outside.fails;
    json!({
        "result": if pass { "PASS" } else { "FAIL" },
        "composed": if pass { "ships" } else { "held" },
        "graphs": rows, "outside": outside.listed, "bound": BOUND,
    })
}

struct RecordedGraph<'a> {
    name: &'a str,
    stages: usize,
    estimate: f64,
    runs: Vec<Vec<[f64; 2]>>,
}

fn recorded_graph(g: &Value) -> Option<RecordedGraph<'_>> {
    let pair = |p: &Value| Some([p.get(0)?.as_f64()?, p.get(1)?.as_f64()?]);
    let run = |r: &Value| r.as_array()?.iter().map(pair).collect::<Option<Vec<_>>>();
    let stages = usize::try_from(g["stages"].as_u64()?)
        .ok()
        .filter(|s| *s > 0)?;
    let runs = g["runs"]
        .as_array()?
        .iter()
        .map(run)
        .collect::<Option<Vec<_>>>()?;
    let whole_frames = |r: &Vec<[f64; 2]>| !r.is_empty() && r.len().is_multiple_of(stages);
    (!runs.is_empty() && runs.iter().all(whole_frames)).then_some(RecordedGraph {
        name: g["name"].as_str()?,
        stages,
        estimate: g["estimate_ns"].as_f64()?,
        runs,
    })
}

fn recorded(planted: Option<Planted>, graphs: &[Value]) -> Value {
    let (mut rows, mut outside) = (Vec::new(), Outside::default());
    for g in graphs {
        let Some(RecordedGraph {
            name,
            stages,
            estimate,
            runs,
        }) = recorded_graph(g)
        else {
            return refused(
                "bad_input",
                "a recorded graph is {name, stages, estimate_ns, runs: [[[begin_ns, end_ns], …]]}, each run whole frames of `stages` passes",
            );
        };
        let mut readings = Readings::default();
        for run in &runs {
            readings.push(read_both_ways(run, stages, planted), 1.0);
        }
        let steps = BTreeSet::new();
        let judged = Judged {
            name,
            measured: false,
            steps: &steps,
            estimate,
        };
        let mut row = readings.row(planted, &mut outside, judged);
        row["origin"] = json!("recorded");
        row["stages"] = json!(stages);
        row["frames_ns"] = json!(readings.frames);
        rows.push(row);
    }
    verdict(rows, outside)
}

/// `calibrate`: the calibration run (module docs).
pub fn calibrate(app: &mut App, call: &Value) -> Value {
    if let Some(graphs) = call["recorded"].as_array() {
        return recorded(app.planted, graphs);
    }
    let planted = app.planted;
    let karis = app.planted != Some(Planted::BloomWithoutKaris);
    let (emit, check) = operator_plants(app.planted);
    let mut graphs: Vec<Graph> = shipped::library(karis)
        .into_iter()
        .map(|s| {
            // #508: the film effects' passes are costed by a frame's measurement.
            let measured = shipped::EFFECT_MEASURED_NS_PER_PX
                .iter()
                .any(|(n, _)| *n == s.name);
            Graph {
                name: s.name.into(),
                origin: "shipped",
                stages: s.stages,
                measured,
            }
        })
        .collect();
    graphs.extend(fixtures());
    graphs.extend(["x", "y"].map(|axis| Graph {
        name: format!("blur.{axis}@1"),
        origin: "shipped",
        stages: vec![shipped::blur(axis)],
        measured: true,
    }));
    // #161: fx@1's operators, each timed in its own pass against the cost it declares.
    graphs.extend(
        deep_canvas_effects::fx::library()
            .into_iter()
            .map(|n| Graph {
                name: n.name,
                origin: "pack",
                stages: vec![n.graph],
                measured: true,
            }),
    );
    app.worker.run(move |state| {
        let device = state.gpu.device();
        let Some(period) = device.timestamps.period_ns.map(f64::from) else {
            return refused("no_timestamps", "the device writes no pass timestamps");
        };
        let mut textures = BTreeMap::new();
        for kind in [Tex::Float, Tex::Uint, Tex::Depth] {
            textures.insert(
                tex_key(kind),
                reference::upload(&device, kind, &filled(kind, SIZE)).0,
            );
        }
        let mut rows = Vec::new();
        let mut outside = Outside::default();
        let mut worked = 0.0;
        for g in &graphs {
            let mut stages = Vec::new();
            let (mut estimate, mut noise, mut names) = (0.0, false, BTreeSet::new());
            let mut per = 1.0;
            for stage in &g.stages {
                let c = match compile_planted(
                    &at_scale(stage.clone()),
                    &BTreeMap::new(),
                    emit,
                    check,
                ) {
                    Ok(c) => c,
                    Err(issues) => {
                        return refused(
                            "operator_refused",
                            format!(
                                "{}: {:?}",
                                g.name,
                                issues.iter().map(|i| i.message.clone()).collect::<Vec<_>>()
                            ),
                        )
                    }
                };
                estimate += c.checked.estimate;
                noise |= uses_noise(&c.checked.op.steps);
                ops(&c.checked.op.steps, &mut names);
                per = match c.kind() {
                    Kind::Compute => f64::from(ELEMENTS),
                    _ => f64::from(SIZE[0]) * f64::from(SIZE[1]),
                };
                match ready(&device, c, &textures) {
                    Ok(r) => stages.push(r),
                    Err(e) => return refused("operator_compile", format!("{}: {e}", g.name)),
                }
            }
            let n = stages.len() as u32;
            let mut clock = Clock::new(&device.device, n, FRAMES);
            let mut readings = Readings::default();
            for run in 0.. {
                if readings.charged.len() == RUNS {
                    break;
                }
                let Some(intervals) = clock.run(&device, &stages, period) else {
                    return refused(
                        "no_timestamps",
                        format!("{}: a pass's timestamps read zero or reversed", g.name),
                    );
                };
                let r = read_both_ways(&intervals, stages.len(), planted);
                worked += r.extent;
                match run {
                    0 => {
                        let mut t = r.charged;
                        t.sort_by(f64::total_cmp);
                        let frame_ns = t[t.len() / 2].max(1.0);
                        let frames =
                            ((RUN_NS / frame_ns).ceil() as u32).clamp(FRAMES, QUERIES / (2 * n));
                        clock = Clock::new(&device.device, n, frames);
                    }
                    1 => {}
                    _ if worked < WARM_UP_NS => {}
                    _ => readings.push(r, per),
                }
            }
            let judged = Judged {
                name: &g.name,
                measured: g.measured,
                steps: &names,
                estimate,
            };
            let mut row = readings.row(planted, &mut outside, judged);
            row["origin"] = json!(g.origin);
            row["uses_noise"] = json!(noise);
            row["own_pass"] = json!(true);
            row["warmup"] = json!(true);
            row["stages"] = json!(g.stages.len());
            if g.origin == "pack" {
                row["declared_ns"] = g.stages[0]["cost"]["ns_per_px"].clone();
            }
            rows.push(row);
        }
        let mut reply = verdict(rows, outside);
        reply["size"] = json!(SIZE);
        reply["elements"] = json!(ELEMENTS);
        reply
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(outside: &Outside) -> Vec<&str> {
        outside
            .listed
            .iter()
            .filter_map(|o| o["name"].as_str())
            .collect()
    }

    #[test]
    fn a_graph_costed_by_measurement_is_listed_outside_the_bound_and_fails_no_run() {
        let steps = BTreeSet::from(["fbm@1".to_string()]);
        let mut outside = Outside::default();
        outside.read("arc@1", true, &steps, 0.0418, 0.0737);
        outside.read("blur.x@1", true, &steps, 0.30, 0.31);
        assert_eq!(names(&outside), ["arc@1"]);
        assert!(!outside.fails);
        outside.read("fixture.noise@1", false, &steps, 0.0188, 0.0564);
        assert_eq!(names(&outside), ["arc@1", "fixture.noise@1"]);
        assert!(outside.fails);
    }
}
