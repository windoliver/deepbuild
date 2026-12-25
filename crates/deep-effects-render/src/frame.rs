//! The shipped effects in a 3D view's frame (canvas primitives: Place in the frame): scene3d's
//! [`Post`] passes, after its geometry and before its output. The effects chain runs in order (the
//! ground grid, the key light's shadow, sparks, the selection outline), each pass reading the last
//! one's linear target and writing its own (sparks draw into it in place); then the glow's chain
//! in the bloom place, whose result the output pass tone-maps. Each pass is one GPU operator's,
//! and each GPU pass is timed with wgpu-profiler when a profiler is set.

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_effects::emit::Options;
use deep_canvas_effects::shipped::{self, PARTICLE_FLOATS};
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;
use deep_scene3d_render::{timed, Post, PostFrame};

use crate::compile::{compile_with, Compiled};
pub use crate::handoff::{Effects, Emit, Haze, Settings, Sparks};
use crate::reference::{target, texture, upload, Camera};
use crate::runner::{lens_of, stage_key, with_lens, Frame, Groups, Runner, Window, LINEAR};
use crate::slot::{regroup, Bind, Slot};
use crate::uniforms::Of;

mod audit;
pub use audit::{pass_ms, profiler};
use deep_canvas_effects::graph::Tex;
use deep_canvas_effects::interp::Image;
use deep_gpu::degradations::Pipelined as _;

/// #853: the draw of a stepped item's dots: grains, each over what is behind it.
pub const GRAINS: u32 = 5;

/// The wrong programs, each reachable only through the binary's `--planted`.
#[derive(Clone, Copy, Debug, Default)]
pub struct Planted {
    /// The glow's first downsample takes a plain average.
    pub without_karis: bool,
    /// Every shipped pass's GPU output is two 10-bit codes higher in red.
    pub off_by_two: bool,
    /// The glow blurs at full resolution 64 more times.
    pub slow_glow: bool,
    /// #418: the lens dirt laid over the frame, `intensity × d` added to every pixel.
    pub dirt_overlay: bool,
    /// #1173: a half-resolution puff shaded once per 2 × 2 px block, that value copied to all
    /// four, as the base drew it.
    pub block_copy: bool,
    /// #508: a plume's haze run before the check readbacks are taken (and the document's
    /// operators), so they hold its displaced color.
    pub haze_feeds_check_readback: bool,
    pub kept_after_resize: bool,
    pub bloom_clamps_to_target: bool,
    pub edges_ignores: Option<&'static str>,
    pub edges_previous_ids: bool,
}

/// A pass of the frame, for the view's reply: its name, the targets it reads and writes, and the
/// GPU operator it runs.
#[derive(Clone, Debug)]
pub struct PassInfo {
    pub name: &'static str,
    pub reads: Vec<&'static str>,
    pub writes: Vec<&'static str>,
    pub operator: Option<&'static str>,
}

pub use deep_canvas_effects::module::{
    ARC, CHECKS, EDGES, GLOW, GRID, HAZE, OUTLINE, SHADOW, SPARKS, WAVE_FIELD,
};

pub(crate) struct SparkDraw {
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    /// #853: grains, each drawn over what is behind it in place of adding to it.
    grains: wgpu::RenderPipeline,
    count: wgpu::RenderPipeline,
    /// The half-resolution puffs' draw into their half-size target, and the filtered upsample
    /// adding that to the linear target, with its sampler (#1173).
    half: wgpu::RenderPipeline,
    upsample: wgpu::RenderPipeline,
    /// #508: the same add from a full-size and a quarter-size target.
    upsample_full: wgpu::RenderPipeline,
    upsample_quarter: wgpu::RenderPipeline,
    sampler: wgpu::Sampler,
}

#[derive(Clone)]
pub(crate) struct SparkGroups {
    closed: Vec<wgpu::BindGroup>,
    chunks: Vec<Groups>,
    draw: wgpu::BindGroup,
    halved: Option<(wgpu::BindGroup, wgpu::BindGroup)>,
}

/// An instance buffer for `count` particles.
fn instance_buffer(d: &deep_gpu::counted::Wgpu, count: u32) -> wgpu::Buffer {
    d.create_buffer(&wgpu::BufferDescriptor {
        label: Some("particles instances"),
        size: u64::from(count) * u64::from(PARTICLE_FLOATS) * 4,
        usage: wgpu::BufferUsages::STORAGE,
        mapped_at_creation: false,
    })
}

/// The library's stage graph with this ID, compiled (the GPU's planted pass when asked).
pub fn stage(id: &str, karis: bool, options: Options) -> Compiled {
    let json = shipped::library(karis)
        .into_iter()
        .flat_map(|s| s.stages)
        .find(|o| o["id"] == id)
        .expect("a shipped stage");
    compile_with(&json, &BTreeMap::new(), options).expect("every shipped operator passes its check")
}

fn planted_edges(ignored: &str, options: Options) -> Compiled {
    let kept: Vec<&str> = shipped::EDGE_SIGNALS
        .into_iter()
        .filter(|s| *s != ignored)
        .collect();
    compile_with(&shipped::edges_reading(&kept), &BTreeMap::new(), options)
        .expect("every shipped operator passes its check")
}

/// #508: a film effect's emission pass's name in the frame.
pub fn emit_label(kind: &str) -> &'static str {
    if kind == "arc" {
        ARC
    } else {
        WAVE_FIELD
    }
}

/// #508: an effect item's pass label in the frame's timings, `effect/<item ID>`, kept while the
/// item is drawn.
pub fn effect_label(item: &str) -> Arc<str> {
    use deep_canvas::gauge::{Gauge, Kept, Place};
    static GAUGE: Gauge = Gauge::new("HELD", Place::Heap, 4_096, 1_048_576);
    // cache: entries 4_096, bytes 1_048_576
    static HELD: std::sync::Mutex<Option<Kept<String, Arc<str>>>> = std::sync::Mutex::new(None);
    let mut held = HELD.lock().unwrap_or_else(|e| e.into_inner());
    let held = held.get_or_insert_with(|| Kept::new(&GAUGE));
    held.turn();
    let key = item.to_string();
    if let Some(l) = held.get(&key) {
        return l.clone();
    }
    let l: Arc<str> = Arc::from(format!("effect/{item}"));
    let bytes = (key.len() + l.len() + 2 * std::mem::size_of::<usize>()) as u64;
    held.insert(key, l.clone(), bytes);
    held.evict();
    l
}

fn upsample_group(
    device: &Device,
    label: &str,
    pipeline: &wgpu::RenderPipeline,
    from: &wgpu::TextureView,
    sampler: &wgpu::Sampler,
) -> wgpu::BindGroup {
    device.device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some(label),
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[
            wgpu::BindGroupEntry {
                binding: 3,
                resource: wgpu::BindingResource::TextureView(from),
            },
            wgpu::BindGroupEntry {
                binding: 4,
                resource: wgpu::BindingResource::Sampler(sampler),
            },
        ],
    })
}

fn make(device: &Device, size: [u32; 2], format: wgpu::TextureFormat) -> wgpu::TextureView {
    target(device, "effects chain", size, format).counted_view(&Default::default())
}

impl Effects {
    pub fn new(settings: Settings, planted: Planted) -> Effects {
        Effects {
            settings,
            planted,
            profiler: None,
            runners: BTreeMap::new(),
            targets: Vec::new(),
            linear: LINEAR,
            used: 0,
            crop: None,
            window: None,
            bound: Vec::new(),
            passes: 0,
            uniforms: Default::default(),
            sparks: None,
            instances: None,
            sparked: Vec::new(),
            strokes: None,
            stroked: None,
            previous_ids: None,
            upsampled: Vec::new(),
            checked: None,
            closed: None,
            closed_tables: BTreeMap::new(),
            half: None,
            dirt: None,
            op_doc: None,
            op_hooks: crate::docops::Hooks::default(),
            op_images: BTreeMap::new(),
            docops: None,
            op_resolution: BTreeMap::new(),
            op_canonical: false,
            op_rows: Vec::new(),
            clouds: BTreeMap::new(),
            checks: None,
            counts: None,
            built_on: None,
            wrote: Vec::new(),
        }
    }

    /// The lens dirt's texture: the settings' image, or one black texel with none.
    fn dirt_view(&mut self, device: &Device) -> wgpu::TextureView {
        let want = self.settings.dirt.clone();
        let same = |held: &Option<Arc<Image>>| match (held, &want) {
            (None, None) => true,
            (Some(a), Some(b)) => Arc::ptr_eq(a, b),
            _ => false,
        };
        if !self.dirt.as_ref().is_some_and(|(held, _)| same(held)) {
            let black = Image::new(1, 1);
            let (tex, _) = upload(device, Tex::Float, want.as_deref().unwrap_or(&black));
            self.dirt = Some((want, tex.counted_view(&Default::default())));
        }
        self.dirt.as_ref().expect("made above").1.clone()
    }

    pub(crate) fn runner(&mut self, device: &Device, id: &str) -> Arc<Runner> {
        self.runner_with(device, id, false)
    }

    fn runner_with(&mut self, device: &Device, id: &str, windowed: bool) -> Arc<Runner> {
        let karis = !self.planted.without_karis;
        let options = Options {
            off_by_two: self.planted.off_by_two,
            windowed,
            ..Options::default()
        };
        let ignored = self.planted.edges_ignores.filter(|_| id == "ink.edges@1");
        let linear = self.linear;
        self.runners
            .entry(stage_key(id, windowed))
            .or_insert_with(|| {
                let compiled = match ignored {
                    Some(ignored) => planted_edges(ignored, options),
                    None => stage(id, karis, options),
                };
                Arc::new(Runner::new(&device.device, compiled, linear))
            })
            .clone()
    }

    fn target(&mut self, device: &Device, i: usize, size: [u32; 2]) -> wgpu::TextureView {
        self.used = self.used.max(i + 1);
        while self.targets.len() <= i {
            self.targets
                .push(([0, 0], make(device, [1, 1], self.linear)));
        }
        if self.targets[i].0 != size {
            self.targets[i] = (size, make(device, size, self.linear));
        }
        self.targets[i].1.clone()
    }

    /// The frame's passes in order, for the reply.
    pub fn passes(&self) -> Vec<PassInfo> {
        let s = &self.settings;
        let chain = |name, operator, reads: Vec<&'static str>| PassInfo {
            name,
            reads,
            writes: vec!["linear"],
            operator: Some(operator),
        };
        let mut out = Vec::new();
        if s.grid.is_some() {
            out.push(chain(GRID, "grid.ground@1", vec!["linear", "depth"]));
        }
        if s.shadow.is_some() {
            out.push(chain(
                SHADOW,
                "shadow.resolve@1",
                vec!["linear", "depth", "shadow"],
            ));
        }
        if s.edges.is_some() {
            out.push(chain(
                EDGES,
                "ink.edges@1",
                vec!["linear", "depth", "normal", "ids"],
            ));
        }
        if !s.sparks.is_empty() {
            out.push(chain(SPARKS, "particles.sparks@1", vec!["linear", "depth"]));
        }
        for e in &s.emits {
            out.push(chain(emit_label(e.kind), e.op, vec!["linear", "depth"]));
        }
        if !s.selection.is_empty() {
            out.push(chain(OUTLINE, "outline.select@1", vec!["linear", "ids"]));
        }
        if s.bloom.is_some() {
            out.push(chain(GLOW, "glow@1", vec!["linear"]));
        }
        if !s.hazes.is_empty() {
            out.push(chain(HAZE, "plume.haze@1", vec!["linear"]));
        }
        out
    }

    /// #508: what this frame's film effects price their passes at, ms: each declared cost per px
    /// at its resolution of a view of `size`; the presets' at their particles' pass.
    pub fn declared_ms(&self, size: [u32; 2]) -> Vec<(Arc<str>, f64)> {
        let px = |k: f64| (f64::from(size[0]) * k).ceil() * (f64::from(size[1]) * k).ceil();
        let ns = |op: &str| {
            shipped::EFFECT_MEASURED_NS_PER_PX
                .iter()
                .find(|(n, _)| *n == op)
                .map_or(0.0, |(_, c)| *c)
        };
        let mut out: BTreeMap<Arc<str>, f64> = BTreeMap::new();
        for e in &self.settings.emits {
            *out.entry(effect_label(&e.item)).or_default() += ns(e.op) * px(e.scale) / 1e6;
        }
        for h in &self.settings.hazes {
            *out.entry(effect_label(&h.item)).or_default() += ns("plume.haze@1") * px(1.0) / 1e6;
        }
        for sp in &self.settings.sparks {
            if let (Some(c), Some(e)) = (sp.cost_ns, &sp.effect) {
                let k = if sp.half { 0.5 } else { 1.0 };
                *out.entry(effect_label(e)).or_default() += c * px(k) / 1e6;
            }
        }
        out.into_iter().collect()
    }

    /// One pass operator's run: its bind groups now, its encode later.
    #[allow(clippy::too_many_arguments)]
    fn pass_job(
        &mut self,
        device: &Device,
        label: impl Into<Arc<str>>,
        id: &str,
        camera: &Camera,
        of: Of,
        textures: &BTreeMap<&str, wgpu::TextureView>,
        out: wgpu::TextureView,
        size: [u32; 2],
    ) -> Job {
        let label = label.into();
        let windowed = self.window.is_some();
        let runner = self.runner_with(device, id, windowed);
        let views: Vec<wgpu::TextureView> = runner
            .compiled
            .checked
            .textures
            .iter()
            .map(|n| {
                textures
                    .get(n.as_str())
                    .cloned()
                    .expect("a planned texture")
            })
            .collect();
        let refs: Vec<&wgpu::TextureView> = views.iter().collect();
        let clamped = self.planted.bloom_clamps_to_target && &*label == GLOW;
        let window = (self.window.as_ref())
            .map(|(rect, size, framed)| Window::new(*rect, *size, &views, framed, clamped));
        let values = self.uniforms.values(&runner, of, &self.settings);
        // The run at this place in the frame binds what it bound last frame, while its stage is
        // the same.
        let place = self.passes;
        self.passes += 1;
        if self.bound.len() <= place {
            self.bound.resize_with(place + 1, || None);
        }
        let key = stage_key(id, windowed);
        let (stage, held) = match self.bound[place].take() {
            Some((stage, bound)) if stage == key => (stage, Some(bound)),
            _ => (key, None),
        };
        let frame = Frame {
            window,
            ..camera.frame()
        };
        let bound = runner.rebind(device, held, &frame, size, values, &refs, &[], &[]);
        let groups = bound.groups.clone();
        self.bound[place] = Some((stage, bound));
        let (profiler, crop) = (self.profiler.clone(), self.crop);
        Box::new(move |encoder| {
            timed(&profiler, &label, encoder, |e, ts| {
                runner.encode_within(e, &out, &groups, ts, crop)
            });
        })
    }

    fn spark_draw(&mut self, device: &Device) {
        if self.sparks.is_some() {
            return;
        }
        let d = &device.device;
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(SPARKS),
            source: wgpu::ShaderSource::Wgsl(with_lens(include_str!("particles.wgsl"))),
        });
        let additive = wgpu::BlendState {
            color: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::One,
                dst_factor: wgpu::BlendFactor::One,
                operation: wgpu::BlendOperation::Add,
            },
            alpha: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::Zero,
                dst_factor: wgpu::BlendFactor::One,
                operation: wgpu::BlendOperation::Add,
            },
        };
        let over = wgpu::BlendState {
            color: wgpu::BlendComponent::REPLACE,
            ..additive
        };
        let into = |vs, fs, depth_stencil, blend| {
            d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(SPARKS),
                layout: None,
                vertex: wgpu::VertexState {
                    module: &module,
                    entry_point: Some(vs),
                    compilation_options: Default::default(),
                    buffers: &[],
                },
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some(fs),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format: LINEAR,
                        blend: Some(blend),
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                primitive: Default::default(),
                depth_stencil,
                multisample: Default::default(),
                multiview_mask: None,
                cache: None,
            })
        };
        let tested = Some(wgpu::DepthStencilState {
            format: wgpu::TextureFormat::Depth32Float,
            depth_write_enabled: Some(false),
            depth_compare: Some(wgpu::CompareFunction::GreaterEqual),
            stencil: Default::default(),
            bias: Default::default(),
        });
        let pipeline = into("vs", "fs", tested.clone(), additive);
        let layout = pipeline.get_bind_group_layout(0);
        self.sparks = Some(SparkDraw {
            pipeline,
            layout,
            grains: into("vs", "fs", tested.clone(), over),
            count: into("vs", "count_fs", tested, additive),
            half: into("vs", "half_fs", None, additive),
            upsample: into("upsample_vs", "upsample_fs", None, additive),
            upsample_full: into("upsample_vs", "upsample_full_fs", None, additive),
            upsample_quarter: into("upsample_vs", "upsample_quarter_fs", None, additive),
            sampler: d.create_sampler(&wgpu::SamplerDescriptor {
                label: Some(SPARKS),
                mag_filter: wgpu::FilterMode::Linear,
                min_filter: wgpu::FilterMode::Linear,
                ..Default::default()
            }),
        });
    }

    /// Sparks: the compute operator writes the item's instance columns, and the core's instanced
    /// draw adds its dots into `target` where they show in front of the scene.
    fn sparks_job(
        &mut self,
        device: &Device,
        camera: &Camera,
        (i, s): (usize, &Sparks),
        target: wgpu::TextureView,
        depth: wgpu::TextureView,
        size: [u32; 2],
    ) -> Job {
        let d = &device.device;
        let compute = self.runner(device, "particles.sparks@1");
        self.spark_draw(device);
        let counting = self
            .settings
            .overdraw
            .then(|| self.counts.as_ref().map(|c| c.2.clone()))
            .flatten();
        // A half-resolution puff draws into a half-size target, filtered up into `target` (#1173).
        let small = (s.half && !self.planted.block_copy && counting.is_none()).then(|| {
            if self.half.as_ref().is_none_or(|(k, _)| *k != size) {
                self.half = Some((size, make(device, size.map(|n| n.div_ceil(2)), LINEAR)));
            }
            self.half.as_ref().expect("made above").1.clone()
        });
        let stepped = s.rows.as_ref().and_then(|(op, output)| {
            self.build_docops(device);
            let ops = self.docops.as_mut()?;
            if let Some((bytes, step)) = &s.baked {
                ops.load(device, &s.item, "buffer", bytes, *step);
            }
            ops.buffer_of(op, output).cloned()
        });
        let rows = s.count * s.ribbon.map_or(1, |r| r.0 + 1);
        let grows = stepped.is_none();
        let (capacity, instances) = (self.instances.take())
            .filter(|(capacity, _)| !grows || *capacity >= rows)
            .unwrap_or_else(|| {
                let capacity = if grows { rows } else { 0 }.max(shipped::MAX_PARTICLES);
                (capacity, instance_buffer(d, capacity))
            });
        self.instances = Some((capacity, instances.clone()));
        let kernel = s.closed.as_ref().map(|(uniforms, words, now)| {
            let closed = self
                .closed
                .get_or_insert_with(|| Arc::new(crate::closed::Closed::new(device)))
                .clone();
            let held = self
                .closed_tables
                .get(&s.item)
                .filter(|(w, _)| Arc::ptr_eq(w, words));
            let tables = match held {
                Some((_, b)) => b.clone(),
                None => {
                    let b = crate::closed::Closed::tables(device, words);
                    self.closed_tables
                        .insert(s.item.clone(), (words.clone(), b.clone()));
                    b
                }
            };
            let blocks: Vec<Vec<u8>> = std::iter::once(crate::closed::Closed::surface(now))
                .chain(uniforms.iter().map(|u| crate::closed::Closed::words(u)))
                .collect();
            (closed, tables, blocks)
        });
        let draw = self.sparks.as_ref().expect("made above");
        let mut c = *camera;
        c.seed = s.seed;
        c.t = s.local.unwrap_or(c.t);
        // #508: a preset's particles time as its effect's pass.
        let label = s
            .effect
            .as_deref()
            .map_or_else(|| Arc::from(SPARKS), effect_label);
        // One dispatch per operator's worth of particles, each from its offset (a showpiece's
        // count runs past one); none when the closed-form kernel writes them.
        let chunk = shipped::MAX_PARTICLES;
        let drawn = stepped.clone().unwrap_or_else(|| instances.clone());
        let chunks = if kernel.is_some() || stepped.is_some() {
            0
        } else {
            s.count.div_ceil(chunk).max(1)
        };
        let dispatched: Vec<[Vec<u8>; 2]> = (0..chunks)
            .map(|k| {
                let values =
                    self.uniforms
                        .values(&compute, Of::Spark(i, k * chunk), &self.settings);
                compute.blocks(&c.frame(), [1, 1], values)
            })
            .collect();
        let mut uni: Vec<u8> = Vec::with_capacity(256);
        // #508: more than two opacity keys draw piecewise linear (particles.wgsl); two or fewer,
        // its birth and death values as before.
        let keys: Vec<(f64, f64)> = if s.fade_keys.len() > 2 {
            s.fade_keys.iter().take(12).copied().collect()
        } else {
            Vec::new()
        };
        let mut stops = s.stops.clone();
        stops.truncate(4);
        let n_stops = stops.len().max(1) as f32;
        while stops.len() < 4 {
            stops.push(*stops.last().unwrap_or(&(0.0, [1.0, 1.0, 1.0])));
        }
        let floats = camera
            .clip
            .iter()
            .map(|x| *x as f32)
            .chain([
                size[0] as f32,
                size[1] as f32,
                s.size_px as f32,
                s.opacity as f32,
            ])
            .chain([s.size[0], s.size[1], s.fade[0], s.fade[1]].map(|x| x as f32))
            .chain([
                s.draw as f32,
                f32::from(u8::from(s.half)),
                n_stops,
                f32::from(u8::from(s.half && self.planted.block_copy)),
            ])
            .chain(match s.ribbon {
                Some((n, w, taper, fade)) => [
                    s.count as f32,
                    n as f32,
                    w as f32,
                    taper as f32,
                    fade as f32,
                ],
                None => [0.0; 5],
            })
            .chain([keys.len() as f32, camera.lens[0], 0.0])
            .chain(stops.iter().map(|st| st.0 as f32))
            .chain(
                stops
                    .iter()
                    .flat_map(|st| [st.1[0] as f32, st.1[1] as f32, st.1[2] as f32, 0.0]),
            )
            .chain((0..12).map(|k| keys.get(k).map_or(1.0, |x| x.0) as f32))
            .chain((0..12).map(|k| keys.get(k).map_or(0.0, |x| x.1) as f32))
            .chain([camera.lens[1], camera.lens[2], 0.0, 0.0]);
        for v in floats {
            uni.extend_from_slice(&v.to_le_bytes());
        }
        // Grains (#853) draw through their own pipeline, bound by its own layout.
        let (pipeline, layout, shape) = match s.draw {
            _ if counting.is_some() => (draw.count.clone(), draw.count.get_bind_group_layout(0), 0),
            GRAINS => (draw.grains.clone(), draw.grains.get_bind_group_layout(0), 1),
            _ => (draw.pipeline.clone(), draw.layout.clone(), 2),
        };
        let closed_blocks = kernel.as_ref().map_or(0, |k| k.2.len());
        let blocks: Vec<&[u8]> = std::iter::once(&uni[..])
            .chain(kernel.iter().flat_map(|k| k.2.iter().map(Vec::as_slice)))
            .chain(dispatched.iter().flatten().map(Vec::as_slice))
            .collect();
        let mut binds = vec![
            Bind::Buffer(instances.clone()),
            Bind::Buffer(drawn.clone()),
            Bind::Shape(shape),
        ];
        binds.extend(kernel.iter().map(|k| Bind::Buffer(k.1.clone())));
        if let Some(small) = &small {
            binds.extend([Bind::View(depth.clone()), Bind::View(small.clone())]);
        }
        let held = self.sparked.get_mut(i).and_then(Option::take);
        let slot = Slot::fill(device, held, SPARKS, &blocks, binds, |w| SparkGroups {
            closed: (kernel.iter())
                .flat_map(|(closed, tables, _)| {
                    (2..1 + closed_blocks)
                        .map(|b| closed.group(d, w.binding(b), tables, w.binding(1), &instances))
                })
                .collect(),
            chunks: (0..dispatched.len())
                .map(|k| {
                    let at = 1 + closed_blocks + 2 * k;
                    let uniforms = [w.binding(at), w.binding(at + 1)];
                    compute.groups(d, uniforms, &[], &[&instances], &[])
                })
                .collect(),
            draw: d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("particles draw"),
                layout: &layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: w.binding(0),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: drawn.as_entire_binding(),
                    },
                ],
            }),
            halved: small.as_ref().map(|small| {
                let half = d.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("particles half"),
                    layout: &draw.half.get_bind_group_layout(0),
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: w.binding(0),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: drawn.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: wgpu::BindingResource::TextureView(&depth),
                        },
                    ],
                });
                let up = d.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("particles upsample"),
                    layout: &draw.upsample.get_bind_group_layout(0),
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 3,
                            resource: wgpu::BindingResource::TextureView(small),
                        },
                        wgpu::BindGroupEntry {
                            binding: 4,
                            resource: wgpu::BindingResource::Sampler(&draw.sampler),
                        },
                    ],
                });
                (half, up)
            }),
        });
        let groups = slot.groups.clone();
        if self.sparked.len() <= i {
            self.sparked.resize_with(i + 1, || None);
        }
        self.sparked[i] = Some(slot);
        let closed = kernel.map(|k| k.0);
        let halved = small.zip(groups.halved).map(|(small, (drawn, up))| {
            (small, drawn, up, (draw.half.clone(), draw.upsample.clone()))
        });
        let bind = groups.draw;
        let dispatches: Vec<(Groups, u32)> = (groups.chunks.into_iter().enumerate())
            .map(|(k, g)| (g, (s.count - k as u32 * chunk).min(chunk)))
            .collect();
        let (closed_groups, n) = (groups.closed, s.count);
        let profiler = self.profiler.clone();
        // A ribbon draws a quad a segment of each particle (#450).
        let count = s.count * s.ribbon.map_or(1, |r| r.0);
        Box::new(move |encoder| {
            for group in &closed_groups {
                let closed = closed.as_ref().expect("a bound kernel");
                match &profiler {
                    Some(p) => {
                        let p = p.lock().unwrap_or_else(|e| e.into_inner());
                        let q = p.begin_pass_query(&*label, encoder);
                        closed.dispatch(encoder, group, n, q.compute_pass_timestamp_writes());
                        p.end_query(encoder, q);
                    }
                    None => closed.dispatch(encoder, group, n, None),
                }
            }
            for (groups, n) in &dispatches {
                match &profiler {
                    Some(p) => {
                        let p = p.lock().unwrap_or_else(|e| e.into_inner());
                        let q = p.begin_pass_query(&*label, encoder);
                        compute.dispatch(encoder, *n, groups, q.compute_pass_timestamp_writes());
                        p.end_query(encoder, q);
                    }
                    None => compute.dispatch(encoder, *n, groups, None),
                }
            }
            if let Some((small, drawn, up, (half, upsample))) = &halved {
                timed(&profiler, &label, encoder, |e, ts| {
                    let mut pass = e.begin_render_pass(&wgpu::RenderPassDescriptor {
                        label: Some(SPARKS),
                        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                            view: small,
                            resolve_target: None,
                            depth_slice: None,
                            ops: wgpu::Operations {
                                load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                                store: wgpu::StoreOp::Store,
                            },
                        })],
                        timestamp_writes: ts,
                        ..Default::default()
                    });
                    pass.uses(half);
                    pass.set_bind_group(0, drawn, &[]);
                    pass.draw(0..6, 0..count);
                    drop(pass);
                    let mut pass = e.begin_render_pass(&wgpu::RenderPassDescriptor {
                        label: Some(SPARKS),
                        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                            view: &target,
                            resolve_target: None,
                            depth_slice: None,
                            ops: wgpu::Operations {
                                load: wgpu::LoadOp::Load,
                                store: wgpu::StoreOp::Store,
                            },
                        })],
                        ..Default::default()
                    });
                    pass.uses(upsample);
                    pass.set_bind_group(0, up, &[]);
                    pass.draw(0..3, 0..1);
                });
                return;
            }
            let target = counting.as_ref().unwrap_or(&target);
            timed(&profiler, &label, encoder, |e, ts| {
                let mut pass = e.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(SPARKS),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: target,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Load,
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                        view: &depth,
                        depth_ops: None,
                        stencil_ops: None,
                    }),
                    timestamp_writes: ts,
                    ..Default::default()
                });
                pass.uses(&pipeline);
                pass.set_bind_group(0, &bind, &[]);
                pass.draw(0..6, 0..count);
            });
        })
    }
}

impl Effects {
    /// #508: a wave field's or an arc's emission pass into a target at its resolution, which the
    /// filtered upsample adds into `target`.
    #[allow(clippy::too_many_arguments)]
    fn emit_job(
        &mut self,
        device: &Device,
        camera: &Camera,
        (i, e): (usize, &Emit),
        small: (usize, [u32; 2]),
        target: wgpu::TextureView,
        depth: wgpu::TextureView,
    ) -> Job {
        let label = effect_label(&e.item);
        let out = self.target(device, small.0, small.1);
        let mut c = *camera;
        c.seed = e.seed;
        let tex = BTreeMap::from([("depth", depth)]);
        let run = self.pass_job(
            device,
            label.clone(),
            e.op,
            &c,
            Of::Emit(i),
            &tex,
            out.clone(),
            small.1,
        );
        self.spark_draw(device);
        let draw = self.sparks.as_ref().expect("made above");
        let (pipeline, shape) = match e.scale {
            k if k >= 1.0 => (draw.upsample_full.clone(), 0),
            k if k <= 0.25 => (draw.upsample_quarter.clone(), 1),
            _ => (draw.upsample.clone(), 2),
        };
        if self.upsampled.len() <= i {
            self.upsampled.resize_with(i + 1, || None);
        }
        let binds = vec![Bind::View(out.clone()), Bind::Shape(shape)];
        let pinned = self.planted.kept_after_resize;
        let bind = regroup(&mut self.upsampled[i], binds, pinned, || {
            upsample_group(device, &label, &pipeline, &out, &draw.sampler)
        });
        let profiler = self.profiler.clone();
        Box::new(move |encoder| {
            run(encoder);
            timed(&profiler, &label, encoder, |e, ts| {
                let mut pass = e.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(&label),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &target,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Load,
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    timestamp_writes: ts,
                    ..Default::default()
                });
                pass.uses(&pipeline);
                pass.set_bind_group(0, &bind, &[]);
                pass.draw(0..3, 0..1);
            });
        })
    }

    /// #508: each plume's haze, a chain pass reading `cur` into a target of its own.
    fn haze_jobs(
        &mut self,
        device: &Device,
        camera: &Camera,
        cur: &mut wgpu::TextureView,
        next: &mut usize,
        size: [u32; 2],
        jobs: &mut Vec<(String, Job)>,
    ) {
        for i in 0..self.settings.hazes.len() {
            let out = self.target(device, *next, size);
            *next += 1;
            let h = &self.settings.hazes[i];
            let mut c = *camera;
            c.seed = h.seed;
            let tex = BTreeMap::from([("color", cur.clone())]);
            let label = effect_label(&h.item);
            let job = self.pass_job(
                device,
                label,
                "plume.haze@1",
                &c,
                Of::Haze(i),
                &tex,
                out.clone(),
                size,
            );
            jobs.push((HAZE.into(), job));
            *cur = out;
            self.wrote.push((HAZE, cur.texture().clone()));
        }
    }

    /// #508: a copy of `cur` into the checks' readback target, exact at each pixel (the full-size
    /// upsample's add over a cleared target samples each texel at its centre).
    fn checks_job(&mut self, device: &Device, cur: &wgpu::TextureView, size: [u32; 2]) -> Job {
        if self.checks.as_ref().is_none_or(|c| c.0 != size) {
            let tex = target(device, "effects checks", size, LINEAR);
            let view = tex.counted_view(&Default::default());
            self.checks = Some((size, tex, view));
        }
        let into = self.checks.as_ref().expect("made above").2.clone();
        self.spark_draw(device);
        let draw = self.sparks.as_ref().expect("made above");
        let pipeline = draw.upsample_full.clone();
        let pinned = self.planted.kept_after_resize;
        let bind = regroup(
            &mut self.checked,
            vec![Bind::View(cur.clone())],
            pinned,
            || upsample_group(device, "effects checks", &pipeline, cur, &draw.sampler),
        );
        Box::new(move |encoder| {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("effects checks"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &into,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.uses(&pipeline);
            pass.set_bind_group(0, &bind, &[]);
            pass.draw(0..3, 0..1);
        })
    }

    /// #508: the last frame's check color readback, rgba16float rows top-down, 8 bytes a pixel.
    pub fn read_checks(&self, device: &Device) -> Option<Vec<u8>> {
        let (_, tex, _) = self.checks.as_ref()?;
        Some(crate::reference::read(
            device,
            tex,
            wgpu::TextureAspect::All,
            8,
        ))
    }
}

impl Post for Effects {
    fn sources(&mut self, device: &Device) -> Vec<deep_scene3d_render::cull::Source> {
        self.build_docops(device);
        self.docops.as_ref().map_or(Vec::new(), |ops| ops.sources())
    }

    fn shadows(&self) -> bool {
        self.settings.shadow.is_some()
    }

    fn written(&self, pass: &str) -> Option<wgpu::Texture> {
        let wrote = self.wrote.iter().rev().find(|(p, _)| *p == pass);
        wrote.map(|(_, texture)| texture.clone())
    }

    fn jobs(
        &mut self,
        device: &Device,
        frame: &PostFrame<'_>,
    ) -> (Vec<(String, Job)>, Option<wgpu::TextureView>) {
        let s = self.settings.clone();
        let size = frame.size;
        let camera = Camera {
            clip: frame.clip,
            eye: frame.eye,
            near: frame.near,
            t: s.t,
            seed: 0,
            lens: lens_of(frame.lens, size),
        };
        let mut jobs: Vec<(String, Job)> = Vec::new();
        let mut cur = frame.linear.clone();
        self.linear = cur.texture().format();
        let mut next = 1usize;
        self.used = 0;
        self.crop = frame.crop;
        let framed = [frame.linear, frame.depth, frame.ids]
            .into_iter()
            .chain(frame.core.iter().map(|(_, v)| *v))
            .cloned()
            .collect();
        self.window = frame.rect.map(|r| (r, size, framed));
        self.passes = 0;
        self.uniforms.begin();
        self.wrote.clear();
        if self.planted.kept_after_resize {
            self.bound.iter_mut().flatten().for_each(|(_, b)| b.pin());
            self.sparked.iter_mut().flatten().for_each(Slot::pin);
            self.stroked.iter_mut().for_each(Slot::pin);
        }
        if s.grid.is_some() {
            let out = self.target(device, next, size);
            next += 1;
            let tex = BTreeMap::from([("color", cur.clone()), ("depth", frame.depth.clone())]);
            jobs.push((
                GRID.into(),
                self.pass_job(
                    device,
                    GRID,
                    "grid.ground@1",
                    &camera,
                    Of::Grid,
                    &tex,
                    out.clone(),
                    size,
                ),
            ));
            cur = out;
            self.wrote.push((GRID, cur.texture().clone()));
        }
        if let (Some((_, seed)), Some(map), Some(light)) =
            (&s.shadow, frame.shadow, frame.light_clip)
        {
            let out = self.target(device, next, size);
            next += 1;
            let tex = BTreeMap::from([
                ("color", cur.clone()),
                ("depth", frame.depth.clone()),
                ("shadow_map", map.clone()),
            ]);
            let mut c = camera;
            c.seed = *seed;
            jobs.push((
                SHADOW.into(),
                self.pass_job(
                    device,
                    SHADOW,
                    "shadow.resolve@1",
                    &c,
                    Of::Shadow(light),
                    &tex,
                    out.clone(),
                    size,
                ),
            ));
            cur = out;
            self.wrote.push((SHADOW, cur.texture().clone()));
        }
        let held = self.stroked.take();
        if let Some(dabs) = s.strokes.as_ref().filter(|d| !d.is_empty()) {
            let draw = self
                .strokes
                .get_or_insert_with(|| crate::strokes::Draw::new(device));
            let (job, slot) = draw.job(
                device,
                held,
                frame.clip,
                dabs,
                cur.clone(),
                frame.depth.clone(),
                size,
                self.profiler.clone(),
            );
            self.stroked = Some(slot);
            jobs.push((crate::strokes::STROKES.into(), job));
            self.wrote
                .push((crate::strokes::STROKES, cur.texture().clone()));
        }
        let normal = frame.core.iter().find(|(n, _)| *n == "normal");
        if let (Some(_), Some((_, normal))) = (&s.edges, normal) {
            let out = self.target(device, next, size);
            next += 1;
            let ids = match (self.planted.edges_previous_ids, &self.previous_ids) {
                (true, Some(p)) => p.counted_view(&Default::default()),
                _ => frame.ids.clone(),
            };
            let tex = BTreeMap::from([
                ("color", cur.clone()),
                ("depth", frame.depth.clone()),
                ("normal", (*normal).clone()),
                ("ids", ids),
            ]);
            jobs.push((
                EDGES.into(),
                self.pass_job(
                    device,
                    EDGES,
                    "ink.edges@1",
                    &camera,
                    Of::Edges,
                    &tex,
                    out.clone(),
                    size,
                ),
            ));
            cur = out;
            self.wrote.push((EDGES, cur.texture().clone()));
            if self.planted.edges_previous_ids {
                let from = frame.ids.texture().clone();
                let usage = wgpu::TextureUsages::COPY_DST | wgpu::TextureUsages::TEXTURE_BINDING;
                let to = texture(&device.device, "ids", size, from.format(), usage);
                self.previous_ids = Some(to.clone());
                jobs.push((
                    EDGES.into(),
                    Box::new(move |e: &mut wgpu::CommandEncoder| {
                        e.copy_texture_to_texture(
                            from.as_image_copy(),
                            to.as_image_copy(),
                            to.size(),
                        )
                    }),
                ));
            }
        }
        if s.overdraw {
            jobs.push((SPARKS.into(), self.counts_job(device, size)));
        }
        for (i, sp) in s.sparks.iter().enumerate() {
            let job = self.sparks_job(
                device,
                &camera,
                (i, sp),
                cur.clone(),
                frame.depth.clone(),
                size,
            );
            jobs.push((SPARKS.into(), job));
            self.wrote.push((SPARKS, cur.texture().clone()));
        }
        for (i, e) in s.emits.iter().enumerate() {
            let small = size.map(|n| ((f64::from(n) * e.scale).ceil() as u32).max(1));
            let job = self.emit_job(
                device,
                &camera,
                (i, e),
                (next, small),
                cur.clone(),
                frame.depth.clone(),
            );
            next += 1;
            jobs.push((emit_label(e.kind).into(), job));
            self.wrote.push((emit_label(e.kind), cur.texture().clone()));
        }
        if self.planted.haze_feeds_check_readback {
            self.haze_jobs(device, &camera, &mut cur, &mut next, size, &mut jobs);
        }
        if !s.selection.is_empty() {
            let out = self.target(device, next, size);
            next += 1;
            let mut bits = [0u64; 16];
            for id in &s.selection {
                if let Some(&pick) = frame.picks.get(id) {
                    if pick > 0 && pick < 512 {
                        bits[(pick >> 5) as usize] |= 1 << (pick & 31);
                    }
                }
            }
            let selection = Of::Selection(bits, s.outline_width.max(1));
            let tex = BTreeMap::from([("color", cur.clone()), ("ids", frame.ids.clone())]);
            jobs.push((
                OUTLINE.into(),
                self.pass_job(
                    device,
                    OUTLINE,
                    "outline.select@1",
                    &camera,
                    selection,
                    &tex,
                    out.clone(),
                    size,
                ),
            ));
            cur = out;
            self.wrote.push((OUTLINE, cur.texture().clone()));
        }
        // #508: the color the checks read back, where the document's operators read the chain.
        if s.checks {
            jobs.push((CHECKS.into(), self.checks_job(device, &cur, size)));
        }
        self.build_docops(device);
        if let Some(ops) = self.docops.as_mut() {
            ops.core = frame.core.iter().map(|(n, v)| (*n, (*v).clone())).collect();
            let res = self.op_resolution.clone();
            ops.clock = Some(s.t);
            let (rows, recs, out) = ops.plan(
                device,
                &cur,
                Some(frame.ids),
                Some(frame.depth),
                size,
                &camera.frame(),
                &s.roles,
                &|i| res.get(i).copied().unwrap_or(1.0),
                self.op_canonical,
            );
            self.op_rows = rows;
            for r in recs {
                let profiler = self.profiler.clone();
                jobs.push((
                    r.mark.to_string(),
                    Box::new(move |e| {
                        r.record(e, &mut crate::docops::Profiled::new(profiler));
                    }),
                ));
            }
            if let Some(o) = out {
                cur = o;
            }
        }
        let overlay = self.planted.dirt_overlay;
        if let Some(runs) = self.uniforms.glow(size, overlay, &self.settings) {
            let ids = [
                if self.planted.without_karis {
                    "glow.down@1"
                } else {
                    "glow.down_karis@1"
                },
                "glow.down@1",
                "glow.up@1",
                "glow.mix@1",
            ];
            let first = next;
            let scene = cur.clone();
            let dirt = self.dirt_view(device);
            let mut levels: BTreeMap<usize, wgpu::TextureView> = BTreeMap::new();
            let mut parts: Vec<Job> = Vec::new();
            for r in &runs {
                let level = |i: Option<usize>| i.map_or(scene.clone(), |k| levels[&k].clone());
                let tex = BTreeMap::from([
                    ("src", level(r.a)),
                    ("small", level(r.a)),
                    ("bloom", level(r.a)),
                    ("large", level(r.b)),
                    ("scene", scene.clone()),
                    ("dirt", dirt.clone()),
                ]);
                let out = self.target(device, first + r.out.unwrap_or(runs.len()), r.size);
                parts.push(self.pass_job(
                    device,
                    GLOW,
                    ids[r.stage],
                    &camera,
                    Of::Glow,
                    &tex,
                    out.clone(),
                    r.size,
                ));
                match r.out {
                    Some(k) => {
                        levels.insert(k, out);
                    }
                    None => cur = out,
                }
            }
            if self.planted.slow_glow {
                // The planted glow: 64 more full-resolution blurs of its result.
                for k in 0..64 {
                    let out = self.target(device, first + runs.len() + 1 + (k % 2), size);
                    let tex = BTreeMap::from([("small", cur.clone()), ("large", cur.clone())]);
                    parts.push(self.pass_job(
                        device,
                        GLOW,
                        "glow.up@1",
                        &camera,
                        Of::Glow,
                        &tex,
                        out.clone(),
                        size,
                    ));
                    cur = out;
                }
            }
            jobs.push((
                GLOW.into(),
                Box::new(move |encoder| {
                    for p in parts {
                        p(encoder);
                    }
                }),
            ));
            self.wrote.push((GLOW, cur.texture().clone()));
            // Past the chain's levels and the planted glow's two targets.
            next = first + runs.len() + 3;
        }
        // #508: a plume's haze, the last pass of the chain: display only, after every readback.
        if !self.planted.haze_feeds_check_readback {
            self.haze_jobs(device, &camera, &mut cur, &mut next, size, &mut jobs);
        }
        // A target no pass of this frame asked for is released: a pass switched off no longer
        // holds its full-size targets for the view's life. Each job keeps its own views. What a
        // run that didn't happen had bound goes with it.
        self.targets.truncate(self.used);
        self.bound.truncate(self.passes);
        self.sparked.truncate(s.sparks.len());
        self.upsampled.truncate(s.emits.len());
        if s.sparks.is_empty() {
            self.instances = None;
        }
        if !s.sparks.iter().any(|sp| sp.half) {
            self.half = None;
        }
        (self.closed_tables).retain(|item, _| s.sparks.iter().any(|sp| sp.item == *item));
        if !s.checks {
            self.checked = None;
        }
        self.uniforms.end(s);
        (jobs, Some(cur))
    }
}

/// A frame's GPU time from its profiler results: the span from the first pass's start to the
/// last's end, and each frame pass's share, the time it extended the frame by (passes overlap on
/// a tiled GPU, so a pass's own interval would count time another pass already counted).
pub fn timings(results: &[wgpu_profiler::GpuTimerQueryResult]) -> (f64, BTreeMap<String, f64>) {
    let mut spans: Vec<(&str, f64, f64)> = results
        .iter()
        .filter_map(|r| r.time.as_ref().map(|t| (r.label.as_str(), t.start, t.end)))
        .collect();
    spans.sort_by(|a, b| a.2.total_cmp(&b.2));
    let mut per = BTreeMap::new();
    let (Some(first), Some(last)) = (
        spans.iter().map(|s| s.1).reduce(f64::min),
        spans.last().map(|s| s.2),
    ) else {
        return (0.0, per);
    };
    let mut reached = first;
    for (label, start, end) in &spans {
        let own = (end - start.max(reached)).max(0.0);
        *per.entry(label.to_string()).or_insert(0.0) += own * 1e3;
        reached = reached.max(*end);
    }
    ((last - first) * 1e3, per)
}

/// The effects as scene3d's [`Post`] while the driver updates their settings between frames.
pub struct Shared(pub Arc<std::sync::Mutex<Effects>>);

impl Post for Shared {
    fn sources(&mut self, device: &Device) -> Vec<deep_scene3d_render::cull::Source> {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .sources(device)
    }

    fn passes(&self) -> Vec<deep_gpu::render::Pass> {
        use deep_gpu::render::{Determinism, Pass, Resolution};
        let pass = |name: &str, place, order, reads: Vec<&'static str>, ns_per_px| Pass {
            name: name.into(),
            place,
            order,
            reads,
            writes: vec!["linear"],
            keeps: Vec::new(),
            resolution: Resolution::Full,
            ns_per_px,
            determinism: Determinism::SameMachine,
        };
        // The document's composed operators, after the shipped effects in the effects chain.
        let fx = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let marks = fx.operator_marks();
        drop(fx);
        let ns = |label: &str| {
            let op = match label {
                WAVE_FIELD => "wave_field@1",
                ARC => "arc@1",
                _ => "plume.haze@1",
            };
            shipped::EFFECT_MEASURED_NS_PER_PX
                .iter()
                .find(|(n, _)| *n == op)
                .map_or(0.0, |(_, c)| *c as f32)
        };
        let mut out = vec![
            pass(GRID, "effects", 0, vec!["linear", "depth"], 0.12),
            pass(
                SHADOW,
                "effects",
                1,
                vec!["linear", "depth", "shadow"],
                0.15,
            ),
            // #462: a look's strokes on surfaces, before the particles (an estimate).
            pass(
                crate::strokes::STROKES,
                "effects",
                2,
                vec!["linear", "depth"],
                deep_canvas_effects::module::passes::STROKES_NS_PER_PX as f32,
            ),
            pass(
                EDGES,
                "effects",
                2,
                vec!["linear", "depth", "ids"],
                deep_canvas_effects::module::passes::EDGES_NS_PER_PX as f32,
            ),
            pass(SPARKS, "effects", 3, vec!["linear", "depth"], 0.05),
            // #508: the film effects' emission, after the particles, and a plume's haze after the
            // bloom and before the flare, display only.
            pass(
                WAVE_FIELD,
                "effects",
                3,
                vec!["linear", "depth"],
                ns(WAVE_FIELD),
            ),
            pass(ARC, "effects", 3, vec!["linear", "depth"], ns(ARC)),
            pass(OUTLINE, "effects", 4, vec!["linear", "ids"], 0.06),
            Pass {
                writes: Vec::new(),
                ..pass(
                    CHECKS,
                    "effects",
                    4,
                    vec!["linear"],
                    deep_canvas_effects::module::passes::CHECKS_NS_PER_PX as f32,
                )
            },
            pass(GLOW, "bloom", 0, vec!["linear"], 0.25),
            pass(HAZE, "bloom", 1, vec!["linear"], ns(HAZE)),
        ];
        for (k, (name, ns, early)) in marks.into_iter().enumerate() {
            // What feeds an instances output runs before the frame's draws (#484).
            let (place, reads) = if early {
                ("compute", Vec::new())
            } else {
                ("effects", vec!["linear"])
            };
            out.push(Pass {
                name,
                place,
                order: 5 + k as u32,
                reads,
                writes: if early { Vec::new() } else { vec!["linear"] },
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: ns as f32,
                determinism: Determinism::SameMachine,
            });
        }
        out
    }

    fn shadows(&self) -> bool {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).shadows()
    }

    fn written(&self, pass: &str) -> Option<wgpu::Texture> {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .written(pass)
    }

    fn jobs(
        &mut self,
        device: &Device,
        frame: &PostFrame<'_>,
    ) -> (Vec<(String, Job)>, Option<wgpu::TextureView>) {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .jobs(device, frame)
    }
}

#[cfg(test)]
mod tests;
