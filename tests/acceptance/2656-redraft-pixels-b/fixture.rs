use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_effects::check::CheckOptions;
use deep_canvas_effects::emit::Options;
use deep_canvas_effects::interp::Image;
use deep_canvas_effects::particles::draws::{self, Ribbon};
use deep_canvas_effects::particles::eval::Baked;
use deep_canvas_effects::particles::pack::{self, Tables};
use deep_canvas_effects::particles::spec;
use deep_effects_render::docops::Hooks;
use deep_effects_render::frame::{self, Effects, Planted, Settings, Sparks};
use deep_effects_render::reference::{depth_texture, f32_to_f16, linear_image, read};
use deep_effects_render::runner::LINEAR;
use deep_effects_render::strokes::{self, Dab};
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{Post, PostFrame};
use serde_json::{json, Value};

pub const SIZE: [u32; 2] = [128, 96];
pub const FRAMES: usize = 10;
pub const GROUND: [f64; 3] = [0.25, 0.125, 0.0625];

pub const STROKES: &str = strokes::STROKES;
pub const SPARKS: &str = frame::SPARKS;
pub const KERNEL: &str = "particles closed form";
pub const TALLY: &str = "op.tally";
pub const FLOOD: &str = "op.flood";
pub const MARCH: &str = "op.march";
pub const SOFT: &str = "op.soft";
pub const PASSES: [&str; 7] = [STROKES, SPARKS, KERNEL, TALLY, FLOOD, MARCH, SOFT];
pub const OPERATORS: [&str; 4] = [TALLY, FLOOD, MARCH, SOFT];
pub const TOGETHER: &str = "every pass together";

const STEPS: [u32; FRAMES] = [2, 3, 4, 4, 7, 8, 9, 9, 10, 11];
const STEPS_A_SECOND: u32 = 8;
const TURNS: [f64; FRAMES] = [0.0, 0.1, 0.2, 0.2, 0.3, 0.3, 0.4, 0.4, 0.5, 0.6];
const LEVELS: [u32; FRAMES] = [1, 2, 3, 3, 4, 5, 6, 6, 7, 8];
const EMBERS: [u32; FRAMES] = [60_000, 60_000, 60_000, 60_000, 60_000, 69_632, 69_632, 69_632, 69_632, 69_632];

const NEAR: f64 = 0.1;
const ZOOM: f64 = 2.4;
const EYE_HEIGHT: f64 = 3.0;
const EYE_RADIUS: f64 = 8.0;
const MARKER: [f32; 4] = [0.25, 0.5, 0.75, 1.0];

#[derive(Clone, Copy)]
pub struct Moment {
    pub step: u32,
    pub t: f64,
    pub turn: f64,
    pub level: f64,
    embers: u32,
    dabs: usize,
}

pub fn moment(n: usize) -> Moment {
    Moment {
        step: STEPS[n],
        t: f64::from(STEPS[n]) / f64::from(STEPS_A_SECOND),
        turn: TURNS[n],
        level: f64::from(LEVELS[n]) / 16.0,
        embers: EMBERS[n],
        dabs: 3 + LEVELS[n] as usize % 4,
    }
}

pub fn cases() -> Vec<(&'static str, Vec<&'static str>)> {
    PASSES
        .into_iter()
        .map(|pass| (pass, vec![pass]))
        .chain([(TOGETHER, PASSES.to_vec())])
        .collect()
}

#[derive(Clone, Copy, Default)]
pub struct Program<'a> {
    pub passes: &'a [&'static str],
    pub on_last_frames_words: Option<&'static str>,
    pub skips_the_clears: bool,
    pub without_item: Option<&'static str>,
}

struct View {
    clip: [f64; 16],
    eye: [f64; 3],
    right: [f64; 3],
    up: [f64; 3],
    distance: f64,
}

fn view(turn: f64) -> View {
    let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let unit = |v: [f64; 3]| v.map(|x| x / dot(v, v).sqrt());
    let eye = [EYE_RADIUS * turn.sin(), EYE_HEIGHT, EYE_RADIUS * turn.cos()];
    let forward = unit(eye.map(|x| -x));
    let right = unit([-forward[2], 0.0, forward[0]]);
    let up = [
        right[1] * forward[2] - right[2] * forward[1],
        right[2] * forward[0] - right[0] * forward[2],
        right[0] * forward[1] - right[1] * forward[0],
    ];
    let x = right.map(|v| v * ZOOM * f64::from(SIZE[1]) / f64::from(SIZE[0]));
    let y = up.map(|v| v * ZOOM);
    let rows = [x, y, [0.0; 3], forward];
    let moved = [-dot(x, eye), -dot(y, eye), NEAR, -dot(forward, eye)];
    let mut clip = [0.0; 16];
    for row in 0..4 {
        for col in 0..3 {
            clip[col * 4 + row] = rows[row][col];
        }
        clip[12 + row] = moved[row];
    }
    View { clip, eye, right, up, distance: dot(eye, eye).sqrt() }
}

pub fn dabs(at: Moment) -> Vec<Dab> {
    let seen = view(at.turn);
    (0..at.dabs)
        .map(|i| {
            let centre = [20.5 + 40.0 * (i % 3) as f64, 24.5 + 44.0 * (i / 3) as f64];
            let across = (centre[0] / f64::from(SIZE[0]) * 2.0 - 1.0) * seen.distance * f64::from(SIZE[0]) / f64::from(SIZE[1]) / ZOOM;
            let above = (1.0 - centre[1] / f64::from(SIZE[1]) * 2.0) * seen.distance / ZOOM;
            Dab {
                at: centre,
                near: [0, 1, 2].map(|k| seen.right[k] * across + seen.up[k] * above),
                angle: 0.4 * i as f64 + at.t,
                length: 26.0,
                width: 12.0,
                color: [1.0 + at.level, 0.5 + at.level, 2.0 - at.level],
                seed: 0.125 * (i as f64 + 1.0),
            }
        })
        .collect()
}

fn open_sparks(at: Moment) -> Vec<Sparks> {
    let params = |count: u32, more: Value| {
        let mut all = BTreeMap::from([("particles.count".to_string(), json!(count))]);
        all.extend(more.as_object().expect("params by name").clone());
        all
    };
    vec![
        Sparks {
            item: "embers".into(),
            params: params(
                at.embers,
                json!({"particles.rate": 280000, "particles.life_min": 0.3, "particles.life_max": 0.6, "particles.v0_min": 2, "particles.v0_max": 14, "particles.shape": 2}),
            ),
            count: at.embers,
            seed: 7,
            size_px: 1.0,
            opacity: at.level / 4.0,
            size: [2.0, 1.0],
            fade: [1.0, 0.25],
            stops: vec![(0.0, [1.0, 0.5, 0.25]), (1.0, [0.5, 0.125, 0.0625])],
            draw: 1,
            ..Sparks::default()
        },
        Sparks {
            item: "puffs".into(),
            params: params(
                64,
                json!({"particles.rate": 64, "particles.motion": 3, "particles.amplitude": 1.5, "particles.frequency": 1, "particles.shape": 2, "particles.radius": 2.5}),
            ),
            count: 64,
            seed: 11,
            size_px: 1.0,
            opacity: 0.25 + at.level,
            size: [12.0, 20.0],
            fade: [0.0, 0.0],
            fade_keys: vec![(0.0, 0.25), (0.5, 1.0), (1.0, 0.5)],
            stops: vec![(0.0, [0.25, 0.5, 1.0])],
            draw: 2,
            half: true,
            ..Sparks::default()
        },
    ]
}

struct Bake {
    baked: Baked,
    tables: Tables,
    ribbon: Option<Ribbon>,
}

fn bake(id: &str, seed: u32, params: Value) -> Bake {
    let spec = spec::read(&json!({}), id, &params).unwrap_or_else(|r| panic!("{id}: {}", r.what));
    let ribbon = draws::read(id, &params).unwrap_or_else(|r| panic!("{id}: {}", r.what)).ribbon;
    let baked = Baked::new(id, spec, seed, [0.0, 0.5, 0.5]);
    let tables = pack::tables(&baked);
    Bake { baked, tables, ribbon }
}

impl Bake {
    fn sparks(&self, at: Moment) -> Sparks {
        let words = match &self.ribbon {
            Some(ribbon) => pack::ribbon(&self.baked, ribbon, at.t, &self.tables, 0, true),
            None => vec![pack::uniform(&self.baked, at.t, &self.tables, 0)],
        };
        Sparks {
            item: self.baked.id.clone(),
            count: self.baked.spec.count,
            seed: self.baked.seed,
            size_px: 1.0,
            opacity: 0.5 + at.level,
            size: [5.0, 3.0],
            fade: [1.0, 0.5],
            stops: vec![(0.0, [0.25, 1.0, 0.5])],
            draw: if self.ribbon.is_some() { 4 } else { 0 },
            ribbon: self.ribbon.map(|r| (r.segments, r.width, r.taper, r.fade)),
            closed: Some((words, self.tables.words.clone(), Vec::new())),
            ..Sparks::default()
        }
    }
}

fn step(op: &str, args: Value) -> Value {
    json!({"op": op, "args": args})
}

fn level_of(pass: &str) -> Value {
    json!({"type": "vec3", "from": {"role": pass}})
}

fn cell_of_eight_by_eight() -> Value {
    json!({
        "px": step("pixel@1", json!({})),
        "x": step("split@1", json!({"x": "px", "pick": "x"})),
        "y": step("split@1", json!({"x": "px", "pick": "y"})),
        "x_cell": step("div@1", json!({"a": "x", "b": 16})),
        "y_cell": step("div@1", json!({"a": "y", "b": 12})),
        "col": step("min@1", json!({"a": "x_cell", "b": 7})),
        "row": step("min@1", json!({"a": "y_cell", "b": 7})),
        "cell": step("compose@1", json!({"x": "col", "y": "row"})),
    })
}

fn joined(a: Value, b: Value) -> Value {
    let mut all = a.as_object().expect("steps").clone();
    all.extend(b.as_object().expect("steps").clone());
    Value::Object(all)
}

fn view_pass(order: &str, about: &str, inputs: Value, steps: Value, blend: &str) -> Value {
    json!({"kind": "gpu.pass@1", "params": {
        "origin": "composed", "about": about, "inputs": inputs, "steps": steps,
        "outputs": {"color": "out", "blend": blend}, "chain": "effects", "order": order,
        "resolution": "full", "fuse": "none", "cost": {"ns_per_px": 10},
    }})
}

fn items_of(pass: &str) -> Vec<(&'static str, Value)> {
    match pass {
        TALLY => vec![
            ("tally", json!({"kind": "gpu.compute@1", "params": {
                "origin": "composed",
                "about": "Writes eight bars, adds their numbers up by parity and leaves a sheet at its clear value.",
                "inputs": {"level": level_of(TALLY)},
                "steps": {
                    "e": step("element@1", json!({})),
                    "n": step("add@1", json!({"a": "e", "b": 1})),
                    "nf": step("convert@1", json!({"x": "n", "to": "f32"})),
                    "share": step("mul@1", json!({"a": "nf", "b": 0.125})),
                    "lx": step("split@1", json!({"x": "level", "pick": "x"})),
                    "tall": step("mul@1", json!({"a": "share", "b": "lx"})),
                    "now": step("t@1", json!({})),
                    "bar": step("add@1", json!({"a": "tall", "b": "now"})),
                    "put": step("write@1", json!({"buf": "bars", "i": "e", "v": "bar"})),
                    "odd": step("and@1", json!({"a": "e", "b": 1})),
                    "hit": step("atomic_add@1", json!({"buf": "hits", "i": "odd", "v": "n"})),
                },
                "outputs": {
                    "bars": {"storage": {"type": "f32", "count": 8}},
                    "hits": {"storage": {"type": "u32", "count": 2}},
                    "sheet": {"texture": {"format": "rgba8unorm", "size": [8, 8]}},
                },
                "elements": 8, "workgroup": 64, "cost": {"ns_per_element": 10},
            }})),
            ("tally_view", view_pass(
                "a2",
                "Adds each column's bar, its parity's sum and the sheet's texel.",
                json!({
                    "bars": {"type": "f32", "count": 8, "range": [0, 4], "from": {"storage": {"op": "tally", "output": "bars"}}},
                    "hits": {"type": "u32", "count": 2, "range": [0, 64], "from": {"storage": {"op": "tally", "output": "hits"}}},
                    "sheet": {"type": "texture", "from": {"texture": {"target": {"op": "tally", "output": "sheet"}}}},
                }),
                joined(cell_of_eight_by_eight(), json!({
                    "bar": step("read@1", json!({"buf": "bars", "i": "col"})),
                    "odd": step("and@1", json!({"a": "col", "b": 1})),
                    "hit": step("read@1", json!({"buf": "hits", "i": "odd"})),
                    "hf": step("convert@1", json!({"x": "hit", "to": "f32"})),
                    "hs": step("mul@1", json!({"a": "hf", "b": 0.03125})),
                    "texel": step("load@1", json!({"tex": "sheet", "ixy": "cell"})),
                    "kept": step("split@1", json!({"x": "texel", "pick": "z"})),
                    "left": step("clamp@1", json!({"x": "kept", "lo": 0, "hi": 1})),
                    "out": step("compose@1", json!({"x": "bar", "y": "hs", "z": "left", "w": 0})),
                })),
                "add",
            )),
        ],
        FLOOD => vec![("flood", view_pass(
            "a0",
            "Adds three runs, run k adding k + 1 levels and the time.",
            json!({"level": level_of(FLOOD)}),
            json!({
                "px": step("pixel@1", json!({})),
                "runs": step("iterate@1", json!({
                    "count": 3, "index": "k", "ping_pong": {"format": "rgba16float", "resolution": "full"},
                    "body": {
                        "steps": {
                            "b_px": step("pixel@1", json!({})),
                            "b_held": step("load@1", json!({"tex": "prev", "ixy": "b_px"})),
                            "b_last": step("clamp@1", json!({"x": "b_held", "lo": 0, "hi": 8})),
                            "b_n": step("add@1", json!({"a": "k", "b": 1})),
                            "b_nf": step("convert@1", json!({"x": "b_n", "to": "f32"})),
                            "b_lx": step("split@1", json!({"x": "level", "pick": "x"})),
                            "b_rise": step("mul@1", json!({"a": "b_nf", "b": "b_lx"})),
                            "b_now": step("t@1", json!({})),
                            "b_more": step("compose@1", json!({"x": "b_rise", "y": "b_now", "z": 0, "w": 0})),
                            "b_res": step("add@1", json!({"a": "b_last", "b": "b_more"})),
                        },
                        "outputs": {"color": "b_res"},
                    },
                })),
                "sum": step("load@1", json!({"tex": "runs", "ixy": "px"})),
                "out": step("clamp@1", json!({"x": "sum", "lo": 0, "hi": 8})),
            }),
            "add",
        ))],
        MARCH => vec![
            ("march", json!({"kind": "gpu.compute@1", "params": {
                "origin": "composed",
                "about": "Each fixed step lights one column of a cleared board and adds the step to eight carried sums.",
                "inputs": {
                    "level": level_of(MARCH),
                    "k": {"type": "u32", "from": {"time": "step"}},
                    "held": {"type": "u32", "count": 8, "from": {"storage": {"op": "march", "output": "sums", "step": "previous"}}},
                },
                "steps": {
                    "e": step("element@1", json!({})),
                    "was": step("read@1", json!({"buf": "held", "i": "e"})),
                    "more": step("add@1", json!({"a": "k", "b": "e"})),
                    "sum": step("add@1", json!({"a": "was", "b": "more"})),
                    "put": step("write@1", json!({"buf": "sums", "i": "e", "v": "sum"})),
                    "col": step("rem@1", json!({"a": "k", "b": 8})),
                    "cell": step("compose@1", json!({"x": "col", "y": "e"})),
                    "lx": step("split@1", json!({"x": "level", "pick": "x"})),
                    "now": step("t@1", json!({})),
                    "lit": step("add@1", json!({"a": "lx", "b": "now"})),
                    "light": step("store@1", json!({"tex": "board", "ixy": "cell", "v": "lit"})),
                },
                "outputs": {
                    "sums": {"storage": {"type": "u32", "count": 8}, "carry": {"every": 60, "budget": 1048576}},
                    "board": {"texture": {"format": "r32float", "size": [8, 8]}},
                },
                "stepped": {"rate": STEPS_A_SECOND},
                "elements": 8, "workgroup": 64, "cost": {"ns_per_element": 10},
            }})),
            ("march_view", view_pass(
                "a1",
                "Adds the board's texel and each row's carried sum.",
                json!({
                    "sums": {"type": "u32", "count": 8, "range": [0, 1024], "from": {"storage": {"op": "march", "output": "sums"}}},
                    "board": {"type": "texture", "from": {"texture": {"target": {"op": "march", "output": "board"}}}},
                }),
                joined(cell_of_eight_by_eight(), json!({
                    "texel": step("load@1", json!({"tex": "board", "ixy": "cell"})),
                    "held": step("split@1", json!({"x": "texel", "pick": "x"})),
                    "lit": step("clamp@1", json!({"x": "held", "lo": 0, "hi": 8})),
                    "sum": step("read@1", json!({"buf": "sums", "i": "row"})),
                    "sf": step("convert@1", json!({"x": "sum", "to": "f32"})),
                    "ss": step("mul@1", json!({"a": "sf", "b": 0.0078125})),
                    "out": step("compose@1", json!({"x": "lit", "y": "ss", "z": 0, "w": 0})),
                })),
                "add",
            )),
        ],
        SOFT => vec![("soft", view_pass(
            "z",
            "Adds the level and the time to the frame it samples, below full resolution.",
            json!({
                "src": {"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}},
                "level": level_of(SOFT),
            }),
            json!({
                "uv": step("screen_uv@1", json!({})),
                "under": step("sample@1", json!({"tex": "src", "uv": "uv", "lod": 0})),
                "lx": step("split@1", json!({"x": "level", "pick": "x"})),
                "now": step("t@1", json!({})),
                "lit": step("add@1", json!({"a": "lx", "b": "now"})),
                "more": step("compose@1", json!({"x": 0, "y": 0, "z": "lit", "w": 0})),
                "out": step("add@1", json!({"a": "under", "b": "more"})),
            }),
            "replace",
        ))],
        _ => Vec::new(),
    }
}

pub fn added_by_the_steps_of(operator: &str, at: Moment, [x, y]: [u32; 2]) -> [f64; 3] {
    let (col, row) = (x / 16, y / 12);
    match operator {
        TALLY => {
            let sum_of_its_parity: u32 = (0..8).filter(|e| e % 2 == col % 2).map(|e| e + 1).sum();
            [f64::from(col + 1) / 8.0 * at.level + at.t, f64::from(sum_of_its_parity) / 32.0, 0.0]
        }
        FLOOD => [(1.0 + 2.0 + 3.0) * at.level, 3.0 * at.t, 0.0],
        MARCH => {
            let sum: u32 = (0..=at.step).map(|k| k + row).sum();
            let lit = if col == at.step % 8 { at.level + at.t } else { 0.0 };
            [lit, f64::from(sum) / 128.0, 0.0]
        }
        SOFT => [0.0, 0.0, at.level + at.t],
        other => panic!("{other} is no operator of the document"),
    }
}

pub struct Stage {
    gpu: Arc<Gpu>,
    ground: wgpu::Texture,
    depth: wgpu::Texture,
    ids: wgpu::Texture,
    bakes: [Bake; 2],
}

fn texture(device: &Device, format: wgpu::TextureFormat, more: wgpu::TextureUsages) -> wgpu::Texture {
    device.device.create_texture(&wgpu::TextureDescriptor {
        label: Some("stage"),
        size: wgpu::Extent3d { width: SIZE[0], height: SIZE[1], depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT | more,
        view_formats: &[],
    })
}

impl Stage {
    pub fn open() -> Stage {
        let gpu = Gpu::open(Backend::Gpu).unwrap_or_else(|e| panic!("BLOCKED: no Metal device: {e}"));
        let device = gpu.device();
        let mut plane_through_the_origin = Image::new(SIZE[0], SIZE[1]);
        plane_through_the_origin.px.fill([NEAR / view(0.0).distance, 0.0, 0.0, 0.0]);
        Stage {
            ground: texture(&device, LINEAR, wgpu::TextureUsages::COPY_DST | wgpu::TextureUsages::COPY_SRC),
            depth: depth_texture(&device, &plane_through_the_origin),
            ids: texture(&device, wgpu::TextureFormat::R32Uint, wgpu::TextureUsages::empty()),
            bakes: [
                bake("shower", 3, json!({
                    "count": 512, "life": [0.5, 1.0], "emit": {"rate": 600, "shape": {"ring": {"r": 1.0}}},
                    "motion": {"ballistic": {"v0": [2, 5]}, "bounce": {"planes": [{"normal": [0, 1, 0], "offset": -1}], "restitution": 0.6, "max": 3}},
                })),
                bake("trails", 5, json!({
                    "count": 48, "life": [0.8, 1.2], "emit": {"rate": 48, "shape": "sphere", "radius": 0.5},
                    "motion": {"ballistic": {"v0": [2, 6], "gravity": [0, -4, 0]}},
                    "draw": {"ribbon": {"segments": 4, "length": 0.25, "width": 5}},
                })),
            ],
            gpu,
        }
    }

    pub fn device_name(&self) -> String {
        self.gpu.device().name.clone()
    }

    fn settings(&self, program: Program<'_>, n: usize) -> Settings {
        let words = |pass: &str| match program.on_last_frames_words {
            Some(stale) if stale == pass => moment(n.saturating_sub(1)),
            _ => moment(n),
        };
        let runs = |pass: &str| program.passes.contains(&pass);
        let mut sparks = Vec::new();
        if runs(SPARKS) {
            sparks.extend(open_sparks(words(SPARKS)));
        }
        if runs(KERNEL) {
            sparks.extend(self.bakes.iter().map(|b| b.sparks(words(KERNEL))));
        }
        sparks.retain(|s| program.without_item != Some(s.item.as_str()));
        Settings {
            t: moment(n).t,
            strokes: runs(STROKES).then(|| Arc::new(dabs(words(STROKES)))),
            sparks,
            roles: OPERATORS.into_iter().map(|op| (op.to_string(), [words(op).level; 3])).collect(),
            ..Settings::default()
        }
    }

    pub fn frames(&self, program: Program<'_>) -> Vec<Vec<u8>> {
        let device = self.gpu.device();
        let mut chain = Effects::new(Settings::default(), Planted::default());
        let items: serde_json::Map<String, Value> = program
            .passes
            .iter()
            .flat_map(|pass| items_of(pass))
            .map(|(id, item)| (id.to_string(), item))
            .collect();
        if !items.is_empty() {
            chain.op_doc = Some((json!({"items": items}), Options::default(), CheckOptions::default()));
            chain.op_hooks = Hooks { marker: Some(MARKER), no_clear: program.skips_the_clears, ..Hooks::default() };
            chain.op_resolution = BTreeMap::from([("soft".to_string(), 0.5)]);
        }
        let drawn = (0..FRAMES).map(|n| self.frame(&device, &mut chain, self.settings(program, n), moment(n).turn)).collect();
        let raised = device.take_raised();
        assert!(raised.is_empty(), "the device raised: {raised:?}");
        drawn
    }

    fn frame(&self, device: &Device, chain: &mut Effects, settings: Settings, turn: f64) -> Vec<u8> {
        let texel: Vec<u8> = [GROUND[0], GROUND[1], GROUND[2], 1.0].into_iter().flat_map(|c| f32_to_f16(c as f32).to_le_bytes()).collect();
        device.queue.write_texture(
            self.ground.as_image_copy(),
            &texel.repeat((SIZE[0] * SIZE[1]) as usize),
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(SIZE[0] * 8), rows_per_image: None },
            self.ground.size(),
        );
        let [linear, depth, ids] = [&self.ground, &self.depth, &self.ids].map(|t| t.counted_view(&Default::default()));
        let seen = view(turn);
        chain.settings = settings;
        let (jobs, out) = chain.jobs(
            device,
            &PostFrame {
                size: SIZE,
                linear: &linear,
                depth: &depth,
                ids: &ids,
                shadow: None,
                clip: seen.clip,
                eye: seen.eye,
                near: NEAR,
                light_clip: None,
                picks: &BTreeMap::new(),
                core: Vec::new(),
                crop: None,
                rect: None,
            },
        );
        let mut encoder = device.device.create_command_encoder(&Default::default());
        for (_, job) in jobs {
            job(&mut encoder);
        }
        device.queue.submit([encoder.finish()]);
        let out = out.expect("the chain hands on its target");
        read(device, out.texture(), wgpu::TextureAspect::All, 8)
    }
}

pub fn pixels(frame: &[u8]) -> Image {
    linear_image(frame, SIZE)
}

pub fn hash(frame: &[u8]) -> String {
    let h = frame.iter().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(*b)).wrapping_mul(0x0000_0100_0000_01b3));
    format!("{h:016x}")
}
