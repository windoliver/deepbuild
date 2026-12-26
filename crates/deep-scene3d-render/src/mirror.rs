//! Material: mirror (#465): one extra pass, the scene from the camera mirrored in the mirror's
//! plane at half the frame's internal size (deep_canvas_scene3d::mirror::view; #2691), drawn by
//! a renderer of its own with no mirror, and laid over the mirror's parts in the linear target
//! after the geometry. It keeps no history, so seeking equals playing; a mirror seen in it draws
//! its fallback.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::mirror::Mirror;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;

use crate::{Renderer, LINEAR, MIRROR_PASS, OUTPUT_PASS};
use deep_gpu::degradations::Pipelined as _;

static MADE: AtomicU64 = AtomicU64::new(0);

pub fn renderers_made() -> u64 {
    MADE.load(Ordering::Relaxed)
}

const SOURCE: &str = include_str!("mirror.wgsl");
/// What the planted overlay changes in [`SOURCE`]: its uniform gains the frame's full size, and
/// the lookup divides the pixel's place by it.
const PARAMS: &str = "    flip: vec4<f32>,\n}";
const PARAMS_FULL: &str = "    flip: vec4<f32>,\n    full: vec4<f32>,\n}";
const SIZE: &str = "let size = vec2<f32>(textureDimensions(ids));";
const SIZE_FULL: &str = "let size = params.full.xy;";

/// The mirror's wrong programs, each reachable only through `deep-gpu --planted` (#2691).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    /// The pass draws at half of half the internal size.
    pub halves_twice: bool,
    /// The overlay looks its picture up by the pixel's place in the internal target over the
    /// frame's full size.
    pub samples_full_frame: bool,
    pub leaves_out_as_its_camera: bool,
}

/// The mirror's pass: its own renderer and the pass that lays its picture over the parts.
pub struct Mirrorer {
    planted: Planted,
    /// #3016: the mirrored view's renderer, which draws from what the view lends it.
    pub(crate) view: Box<Renderer>,
    /// The mirrored view of the scene and the size it was made at, kept while the scene holds
    /// (#3024) and made the frame's in place when it doesn't (#3016).
    pub(crate) mirrored: Option<(Scene, [u32; 2])>,
    layout: wgpu::BindGroupLayout,
    /// The overlay without and with #166's `reflection` target.
    pipeline: [wgpu::RenderPipeline; 2],
    sampler: wgpu::Sampler,
    nearest: wgpu::Sampler,
    /// This frame's uniform and part IDs, set by [`Mirrorer::prepare`], and the values they hold.
    frame: Option<(wgpu::Buffer, wgpu::Buffer)>,
    held: ([f32; 4], Vec<u32>),
    /// The overlay's bind group, with the picture, the IDs and the samples it binds.
    bind: Option<([wgpu::TextureView; 4], wgpu::BindGroup)>,
    /// How many parts the picture lays over this frame.
    parts: usize,
}

/// The mirrored pass's size: half the frame's internal size, rounded up.
pub fn half(size: [u32; 2]) -> [u32; 2] {
    size.map(|s| s.div_ceil(2).max(1))
}

impl Renderer {
    /// The size the mirror's pass drew this frame's picture at (#2691); `None` with no mirror.
    pub fn mirror_px(&self) -> Option<[u32; 2]> {
        let picture = self.mirrorer.as_ref().filter(|_| self.mirroring)?;
        picture.view.linear().map(|(t, _)| [t.width(), t.height()])
    }
}

impl Mirrorer {
    pub(crate) fn new(
        device: &Device,
        planted: crate::Planted,
        families: &crate::Families,
    ) -> Self {
        let samples = families.samples;
        MADE.fetch_add(1, Ordering::Relaxed);
        let d = &device.device;
        let entry = |binding, ty| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty,
            count: None,
        };
        let texture = |sample_type, multisampled| wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled,
        };
        let tex = |sample_type| texture(sample_type, false);
        let sampled = |sample_type| texture(sample_type, samples > 1);
        let buffer = |ty| wgpu::BindingType::Buffer {
            ty,
            has_dynamic_offset: false,
            min_binding_size: None,
        };
        let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(MIRROR_PASS),
            entries: &[
                entry(0, buffer(wgpu::BufferBindingType::Uniform)),
                entry(1, tex(wgpu::TextureSampleType::Float { filterable: true })),
                entry(
                    2,
                    wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                ),
                entry(3, tex(wgpu::TextureSampleType::Uint)),
                entry(
                    4,
                    buffer(wgpu::BufferBindingType::Storage { read_only: true }),
                ),
                entry(
                    5,
                    wgpu::BindingType::Sampler(wgpu::SamplerBindingType::NonFiltering),
                ),
                entry(6, sampled(wgpu::TextureSampleType::Uint)),
                entry(
                    7,
                    sampled(wgpu::TextureSampleType::Float { filterable: false }),
                ),
            ],
        });
        let mut source = if planted.mirror.samples_full_frame {
            SOURCE.replace(PARAMS, PARAMS_FULL).replace(SIZE, SIZE_FULL)
        } else {
            SOURCE.to_string()
        };
        if samples == 1 {
            source = source
                .replace("multisampled_2d", "2d")
                .replace("SAMPLES: i32 = 4", "SAMPLES: i32 = 1");
        }
        if families.first_sample {
            source = source.replace("FIRST_SAMPLE: bool = false", "FIRST_SAMPLE: bool = true");
        }
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(MIRROR_PASS),
            source: wgpu::ShaderSource::Wgsl(source.into()),
        });
        let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(MIRROR_PASS),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = |reflection: bool| {
            let targets = [
                // Premultiplied: the picture × strength over the part × (1 − strength).
                Some(wgpu::ColorTargetState {
                    format: LINEAR,
                    blend: Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                    write_mask: wgpu::ColorWrites::COLOR,
                }),
                reflection.then_some(wgpu::ColorTargetState {
                    format: crate::water::REFLECTION,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                }),
            ];
            d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(MIRROR_PASS),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState {
                    module: &module,
                    entry_point: Some("vs"),
                    compilation_options: Default::default(),
                    buffers: &[],
                },
                primitive: Default::default(),
                depth_stencil: None,
                multisample: Default::default(),
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some("fs"),
                    compilation_options: Default::default(),
                    targets: &targets[..1 + usize::from(reflection)],
                }),
                multiview_mask: None,
                cache: None,
            })
        };
        let pipeline = [pipeline(false), pipeline(true)];
        let sampler = d.create_sampler(&wgpu::SamplerDescriptor {
            label: Some(MIRROR_PASS),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            ..Default::default()
        });
        let nearest = d.create_sampler(&wgpu::SamplerDescriptor {
            label: Some(MIRROR_PASS),
            ..Default::default()
        });
        Mirrorer {
            planted: planted.mirror,
            view: Renderer::view_of(device, planted),
            mirrored: None,
            layout,
            pipeline,
            sampler,
            nearest,
            frame: None,
            held: ([0.0; 4], Vec::new()),
            bind: None,
            parts: 0,
        }
    }

    pub(crate) fn free_targets(&mut self, device: &Device) {
        self.view.free_targets(device);
        self.bind = None;
    }

    /// Prepares the mirrored view of `scene`, whose frame draws at `internal`, and this frame's
    /// parameters. `held`: `scene` is the one the frame before prepared, unchanged, so the view
    /// made then is drawn again if it is the size this frame wants (#3024).
    #[allow(clippy::too_many_arguments)]
    pub fn prepare(
        &mut self,
        device: &Device,
        scene: &Scene,
        internal: [u32; 2],
        mirror: &Mirror,
        look: &Look3,
        picks: &BTreeMap<String, u32>,
        overlay: bool,
        held: bool,
    ) {
        let size = if self.planted.halves_twice {
            half(half(internal))
        } else {
            half(internal)
        };
        // #3024: a held scene draws the view made then at the same size; #3016: any other frame
        // makes the kept view this frame's in place, so no frame copies the scene.
        let mut view = match self.mirrored.take() {
            Some((view, s)) if held && s == size => view,
            Some((mut view, _)) => {
                deep_canvas_scene3d::mirror::view_into(&mut view, scene, mirror, size);
                view
            }
            None => deep_canvas_scene3d::mirror::view(scene, mirror, size),
        };
        if self.planted.leaves_out_as_its_camera {
            view.camera.leaves_out = scene.camera.leaves_out.clone();
        }
        self.view.prepare(device, &view, look);
        self.mirrored = Some((view, size));
        let mut ids: Vec<u32> = mirror
            .parts
            .iter()
            .filter_map(|p| picks.get(p).copied())
            .filter(|_| overlay)
            .collect();
        let count = ids.len();
        self.parts = count;
        ids.push(0);
        let flip = [
            (2.0 * scene.camera.centre[0] / f64::from(scene.size[0])) as f32,
            mirror.strength as f32,
            (mirror.blur * f64::from(size[0]) / f64::from(scene.size[0])) as f32,
            count as f32,
        ];
        // A frame whose values hold binds the buffers the last one made.
        let full = self.planted.samples_full_frame;
        if !full && self.frame.is_some() && self.held.0 == flip && self.held.1 == ids {
            return;
        }
        // The planted overlay's uniform holds the frame's full size after the shipped values.
        let params = [flip, [scene.size[0] as f32, scene.size[1] as f32, 0.0, 0.0]];
        let d = &device.device;
        let uniform = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(MIRROR_PASS),
            contents: bytemuck::cast_slice(&params[..1 + usize::from(full)]),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let parts = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(MIRROR_PASS),
            contents: bytemuck::cast_slice(&ids),
            usage: wgpu::BufferUsages::STORAGE,
        });
        self.frame = Some((uniform, parts));
        self.held = (flip, ids);
        self.bind = None;
    }

    /// The mirrored picture, linear, at half the frame's internal size (#166's water reads it).
    pub fn picture(&self) -> Option<wgpu::TextureView> {
        self.view.linear().map(|(_, v)| v.clone())
    }

    /// The mirrored view's passes up to its output, then the pass laying its picture over the
    /// parts of what the geometry has `drawn`.
    pub(crate) fn jobs(
        &mut self,
        device: &Device,
        slot: &wgpu::TextureView,
        drawn: &crate::Drawn,
        reflection: Option<wgpu::TextureView>,
        profiler: &Option<crate::Profiler>,
        keep: bool,
    ) -> Vec<(String, Job)> {
        let Some((uniform, parts)) = &self.frame else {
            return Vec::new();
        };
        // #506's planted core keeps the picture the view before it drew.
        let mut jobs: Vec<(String, Job)> = match keep {
            true => Vec::new(),
            false => self
                .view
                .jobs(device, slot, None, None)
                .into_iter()
                .take_while(|(name, _)| name != OUTPUT_PASS)
                .map(|(_, job)| (MIRROR_PASS.to_string(), job))
                .collect(),
        };
        let Some((_, picture)) = self.view.linear() else {
            return Vec::new();
        };
        // #166: a water's own mirror lays no picture over parts; the water's pass reads it.
        if self.parts == 0 {
            self.bind = None;
            return jobs;
        }
        let (linear, lights) = match &drawn.color {
            (samples, Some(resolved)) => (resolved, samples),
            (only, None) => (only, picture),
        };
        let views = [picture, &drawn.ids, &drawn.ids_ms, lights];
        let bind = match &self.bind {
            Some((held, bind)) if held.iter().eq(views) => bind.clone(),
            _ => {
                let bind = device.device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some(MIRROR_PASS),
                    layout: &self.layout,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: uniform.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: wgpu::BindingResource::TextureView(picture),
                        },
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: wgpu::BindingResource::Sampler(&self.sampler),
                        },
                        wgpu::BindGroupEntry {
                            binding: 3,
                            resource: wgpu::BindingResource::TextureView(&drawn.ids),
                        },
                        wgpu::BindGroupEntry {
                            binding: 4,
                            resource: parts.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 5,
                            resource: wgpu::BindingResource::Sampler(&self.nearest),
                        },
                        wgpu::BindGroupEntry {
                            binding: 6,
                            resource: wgpu::BindingResource::TextureView(&drawn.ids_ms),
                        },
                        wgpu::BindGroupEntry {
                            binding: 7,
                            resource: wgpu::BindingResource::TextureView(lights),
                        },
                    ],
                });
                self.bind = Some((views.map(Clone::clone), bind.clone()));
                bind
            }
        };
        let pipeline = self.pipeline[usize::from(reflection.is_some())].clone();
        let (linear, profiler) = (linear.clone(), profiler.clone());
        jobs.push((
            MIRROR_PASS.into(),
            Box::new(move |encoder| {
                crate::timed(&profiler, MIRROR_PASS, encoder, |encoder, timestamps| {
                    let ops = wgpu::Operations {
                        load: wgpu::LoadOp::Load,
                        store: wgpu::StoreOp::Store,
                    };
                    let mut colors = vec![Some(wgpu::RenderPassColorAttachment {
                        view: &linear,
                        resolve_target: None,
                        depth_slice: None,
                        ops,
                    })];
                    if let Some(r) = &reflection {
                        colors.push(Some(wgpu::RenderPassColorAttachment {
                            view: r,
                            resolve_target: None,
                            depth_slice: None,
                            ops,
                        }));
                    }
                    let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                        label: Some(MIRROR_PASS),
                        color_attachments: &colors,
                        timestamp_writes: timestamps,
                        ..Default::default()
                    });
                    pass.uses(&pipeline);
                    pass.set_bind_group(0, &bind, &[]);
                    pass.draw(0..3, 0..1);
                })
            }),
        ));
        jobs
    }
}
