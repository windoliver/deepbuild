//! The core's velocity and emission targets (#431; canvas primitives: Operator input: `target
//! {op: core, output: velocity | emission}`). Each is built only while an effect or operator of the
//! document reads it, at the frame's internal size, and drawn after the geometry against the
//! frame's own depth, so only what shows writes it: velocity, each pixel's travel over the shutter
//! in px from the evaluations at t ± s/2 (4 B a pixel), and emission, the emitted radiance of what
//! shows, before bloom (8 B a pixel). Both are same machine.

use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use crate::{pipeline, target, texture2d, DEPTH};
use deep_gpu::degradations::Pipelined as _;

pub mod lens;

/// The emission target's format: linear radiance, half floats.
pub const EMISSION: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;

pub const PLANTED: [&str; 18] = [
    "normal_hidden_face_through_bias",
    "emission_hidden_face_through_bias",
    "hair_lobe_over_base",
    "slabs_unattenuated",
    "slab_absorption_ignored",
    "compensates_stretched_as_round",
    "emission_outside_coat",
    "emission_under_full_coat",
    "emission_dimmed_without_coat",
    "emission_target_undimmed",
    "final_emission_outside_coat",
    "final_ignores_rotation",
    "final_stretches_refraction_only",
    "final_stretches_reflection_only",
    "final_refracts_round",
    "published_flakes_and_retroreflection",
    "softbox_from_its_nearest_point",
    "softbox_lights_the_base_alone",
];

pub(crate) fn planted_source(source: &str, planted: &crate::Planted) -> String {
    let mut source = source.to_string();
    for (on, name) in [
        (planted.normal_through_bias, "NORMAL_THROUGH_BIAS"),
        (planted.emission_through_bias, "EMISSION_THROUGH_BIAS"),
        (planted.hair_over_base, "HAIR_OVER_BASE"),
        (planted.slabs_unattenuated, "SLABS_UNATTENUATED"),
        (planted.slabs_clear, "SLABS_CLEAR"),
        (planted.brush_reads_round, "BRUSH_READS_ROUND"),
        (planted.emission_outside_coat, "GLOW_OUTSIDE_COAT"),
        (planted.emission_under_full_coat, "GLOW_UNDER_FULL_COAT"),
        (
            planted.emission_dimmed_without_coat,
            "GLOW_DIMMED_WITHOUT_COAT",
        ),
        (planted.emission_target_undimmed, "TARGET_GLOW_UNDIMMED"),
        (planted.flakes_as_published, "FLAKES_AS_PUBLISHED"),
        (
            planted.lamp_from_its_nearest_point,
            "LAMP_FROM_ITS_NEAREST_POINT",
        ),
        (planted.lamp_on_the_base_alone, "LAMP_ON_THE_BASE_ALONE"),
    ] {
        if on {
            let off = format!("const {name}: bool = false;");
            source = source.replace(&off, &format!("const {name}: bool = true;"));
        }
    }
    source
}

/// #431's planted emission target: the color target's excess over 1, as a bloom threshold would
/// make it, never the emitted radiance.
const THRESHOLD: &str = "
@group(0) @binding(0) var color: texture_2d<f32>;

@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let c = textureLoad(color, vec2<i32>(pos.xy), 0);
    return vec4<f32>(max(c.rgb - vec3<f32>(1.0), vec3<f32>(0.0)), 1.0);
}
";

/// One core target on the device.
#[derive(Clone)]
pub struct Target {
    pub texture: wgpu::Texture,
    pub view: wgpu::TextureView,
}

/// Which core targets a frame builds.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Want {
    pub velocity: bool,
    pub emission: bool,
    /// #458: the opaque solids' world normals where they show, which the parity suite's
    /// instances relation reads.
    pub normal: bool,
}

/// The core targets the renderer holds, with the pipelines that draw them.
#[derive(Default)]
pub struct Core {
    pub want: Want,
    pub lens: lens::Stage,
    size: [u32; 2],
    view: Option<[u32; 2]>,
    pub velocity: Option<Target>,
    pub emission: Option<Target>,
    pub normal: Option<Target>,
    alone: [Option<Target>; 3],
    emission_pipe: Option<wgpu::RenderPipeline>,
    normal_pipe: [Option<wgpu::RenderPipeline>; 2],
    threshold_pipe: Option<wgpu::RenderPipeline>,
    shown: Option<(wgpu::BindGroupLayout, wgpu::PipelineLayout)>,
}

/// One solid set's emission draw: its vertices, indices, index count, instances, instance count
/// and its maps' bind group.
pub type EmissionDraw = (
    wgpu::Buffer,
    wgpu::Buffer,
    u32,
    wgpu::Buffer,
    u32,
    wgpu::BindGroup,
);

/// What a frame records into the emission target.
#[derive(Clone)]
pub enum EmissionFrame {
    /// Every opaque solid's emission where its depth shows, under the frame's bind groups.
    Draws {
        pipe: wgpu::RenderPipeline,
        binds: [wgpu::BindGroup; 2],
        draws: Vec<EmissionDraw>,
        shown: wgpu::BindGroup,
    },
    /// The planted threshold of the color target.
    Threshold {
        pipe: wgpu::RenderPipeline,
        bind: wgpu::BindGroup,
    },
}

pub(crate) fn made(
    d: &deep_gpu::counted::Wgpu,
    label: &str,
    size: [u32; 2],
    format: wgpu::TextureFormat,
) -> Target {
    let texture = texture2d(
        d,
        label,
        size,
        format,
        wgpu::TextureUsages::RENDER_ATTACHMENT
            | wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::COPY_SRC
            | wgpu::TextureUsages::COPY_DST,
    );
    let view = texture.counted_view(&Default::default());
    Target { texture, view }
}

impl Core {
    fn shown_layout(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        groups: &[wgpu::BindGroupLayout; 4],
    ) -> &(wgpu::BindGroupLayout, wgpu::PipelineLayout) {
        self.shown.get_or_insert_with(|| {
            let depth = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some("scene3d.shown depth"),
                entries: &[wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Depth,
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                }],
            });
            let [frame, lights, _, maps] = groups;
            let layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some("scene3d.shown"),
                bind_group_layouts: &[Some(frame), Some(lights), Some(&depth), Some(maps)],
                immediate_size: 0,
            });
            (depth, layout)
        })
    }

    pub fn shown_bind(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        groups: &[wgpu::BindGroupLayout; 4],
        depth: &wgpu::TextureView,
    ) -> wgpu::BindGroup {
        let layout = &self.shown_layout(d, groups).0;
        d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d.shown depth"),
            layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(depth),
            }],
        })
    }

    /// Makes the wanted targets at `size` and drops the others, so an unread target holds no
    /// memory.
    pub fn ensure(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        (view, target): ([u32; 2], Option<[u32; 2]>),
        look_reads_normal: bool,
    ) {
        let (size, placed) = (target.unwrap_or(view), target.map(|_| view));
        if (size, placed) != (self.size, self.view) {
            self.velocity = None;
            self.emission = None;
            self.normal = None;
            self.alone = Default::default();
            (self.size, self.view) = (size, placed);
        }
        if !self.want.normal && !look_reads_normal {
            self.normal = None;
        } else if self.normal.is_none() {
            self.normal = Some(deep_gpu::alloc::outside(|| {
                made(d, "scene3d.normal", size, EMISSION)
            }));
        }
        if !self.want.velocity {
            self.velocity = None;
        } else if self.velocity.is_none() {
            self.velocity = Some(deep_gpu::alloc::outside(|| {
                made(d, "scene3d.velocity", size, crate::motion::TARGET)
            }));
        }
        if !self.want.emission {
            self.emission = None;
        } else if self.emission.is_none() {
            self.emission = Some(deep_gpu::alloc::outside(|| {
                made(d, "scene3d.emission", size, EMISSION)
            }));
        }
        let held = [&self.velocity, &self.emission, &self.normal];
        for (alone, t) in self.alone.iter_mut().zip(held) {
            *alone = match (t, placed) {
                (Some(t), Some(view)) => alone.take().or_else(|| {
                    let format = t.texture.format();
                    Some(deep_gpu::alloc::outside(|| {
                        made(d, "scene3d.core alone", view, format)
                    }))
                }),
                _ => None,
            };
        }
    }

    pub(crate) fn drawn(&self) -> [Option<wgpu::TextureView>; 3] {
        let held = [&self.velocity, &self.emission, &self.normal];
        std::array::from_fn(|k| {
            (self.alone[k].as_ref().or(held[k].as_ref())).map(|t| t.view.clone())
        })
    }

    pub(crate) fn places(&self, at: [u32; 4]) -> Vec<crate::rect::Place> {
        let held = [&self.velocity, &self.emission, &self.normal];
        (held.into_iter().zip(&self.alone))
            .filter_map(|(t, a)| {
                let (into, from) = (t.as_ref()?.texture.clone(), a.as_ref()?.texture.clone());
                Some(crate::rect::Place { from, into, at })
            })
            .collect()
    }

    /// Each target held, by its output's name, with the bytes it takes: width × height × its
    /// texel's bytes.
    pub fn held(&self) -> Vec<(&'static str, &Target, u64)> {
        let px = u64::from(self.size[0]) * u64::from(self.size[1]);
        [
            ("velocity", self.velocity.as_ref(), 4),
            ("emission", self.emission.as_ref(), 8),
            ("normal", self.normal.as_ref(), 8),
        ]
        .into_iter()
        .filter_map(|(name, t, b)| Some((name, t?, px * b)))
        .collect()
    }

    /// The emission target's frame: the solids' draws, or the planted threshold of `linear`.
    pub fn emission_frame(
        &mut self,
        device: &Device,
        module: &wgpu::ShaderModule,
        (groups, depth): (&[wgpu::BindGroupLayout; 4], &wgpu::TextureView),
        binds: [wgpu::BindGroup; 2],
        draws: Vec<EmissionDraw>,
        threshold_of: Option<&wgpu::TextureView>,
    ) -> Option<EmissionFrame> {
        self.emission.as_ref()?;
        let d = &device.device;
        if let Some(linear) = threshold_of {
            let pipe = self
                .threshold_pipe
                .get_or_insert_with(|| {
                    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
                        label: Some("scene3d.emission threshold"),
                        source: wgpu::ShaderSource::Wgsl(THRESHOLD.into()),
                    });
                    pipeline(
                        d,
                        "scene3d.emission threshold",
                        None,
                        &module,
                        ("vs", &[]),
                        Some(("fs", &[target(EMISSION, None)])),
                        None,
                    )
                })
                .clone();
            let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("scene3d.emission threshold"),
                layout: &pipe.get_bind_group_layout(0),
                entries: &[wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(linear),
                }],
            });
            return Some(EmissionFrame::Threshold { pipe, bind });
        }
        let shown = self.shown_bind(d, groups, depth);
        let layout = self.shown_layout(d, groups).1.clone();
        let pipe = self
            .emission_pipe
            .get_or_insert_with(|| {
                pipeline(
                    d,
                    "scene3d.emission",
                    Some(&layout),
                    module,
                    ("mesh_vs", &crate::mesh_buffers()),
                    Some(("emission_fs", &[target(EMISSION, None)])),
                    // The frame's resolved depth, read only (#1173: from a pixel's first covered
                    // sample, not its centre): a few units of bias toward the eye (reversed Z:
                    // greater is nearer) keep its own surface's ties, while what lies behind it
                    // fails.
                    Some(wgpu::DepthStencilState {
                        format: DEPTH,
                        depth_write_enabled: Some(false),
                        depth_compare: Some(wgpu::CompareFunction::GreaterEqual),
                        stencil: Default::default(),
                        bias: wgpu::DepthBiasState {
                            constant: 64,
                            slope_scale: 1.0,
                            clamp: 0.0,
                        },
                    }),
                )
            })
            .clone();
        Some(EmissionFrame::Draws {
            pipe,
            binds,
            draws,
            shown,
        })
    }
}

/// #458: the normal target's frame: each opaque solid's world normal where its depth shows, an
/// instance a solid, in the scene's order.
#[derive(Clone)]
pub struct NormalFrame {
    pub pipe: wgpu::RenderPipeline,
    pub binds: [wgpu::BindGroup; 4],
    pub instances: wgpu::Buffer,
    /// Each solid's vertices, indices and index count, at its instance.
    pub draws: Vec<(wgpu::Buffer, wgpu::Buffer, u32)>,
}

impl Core {
    /// The normal target's pipeline: the solids' vertex stage and the ao prepass's normal, against
    /// the frame's resolved depth as the emission target reads it.
    pub fn normal_pipe(
        &mut self,
        device: &Device,
        module: &wgpu::ShaderModule,
        groups: &[wgpu::BindGroupLayout; 4],
        held: bool,
    ) -> wgpu::RenderPipeline {
        let layout = self.shown_layout(&device.device, groups).1.clone();
        let (entry, bias) = match held {
            true => ("held_normal_fs", wgpu::DepthBiasState::default()),
            false => (
                "normal_fs",
                wgpu::DepthBiasState {
                    constant: 64,
                    slope_scale: 1.0,
                    clamp: 0.0,
                },
            ),
        };
        self.normal_pipe[usize::from(held)]
            .get_or_insert_with(|| {
                pipeline(
                    &device.device,
                    "scene3d.normal",
                    Some(&layout),
                    module,
                    ("mesh_vs", &crate::mesh_buffers()),
                    Some((entry, &[target(EMISSION, None)])),
                    Some(wgpu::DepthStencilState {
                        format: DEPTH,
                        depth_write_enabled: Some(held),
                        depth_compare: Some(wgpu::CompareFunction::GreaterEqual),
                        stencil: Default::default(),
                        bias,
                    }),
                )
            })
            .clone()
    }
}

impl NormalFrame {
    /// Records the normal target `view`, cleared first, against `depth`.
    pub fn record(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        view: &wgpu::TextureView,
        depth: &wgpu::TextureView,
        over: Option<f32>,
    ) {
        let color = match over {
            Some(_) => wgpu::LoadOp::Load,
            None => wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
        };
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("scene3d.normal"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load: color,
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                view: depth,
                depth_ops: over.map(|far| wgpu::Operations {
                    load: wgpu::LoadOp::Clear(far),
                    store: wgpu::StoreOp::Discard,
                }),
                stencil_ops: None,
            }),
            ..Default::default()
        });
        pass.uses(&self.pipe);
        for (i, b) in self.binds.iter().enumerate() {
            pass.set_bind_group(i as u32, b, &[]);
        }
        pass.set_vertex_buffer(1, self.instances.slice(..));
        for (k, (vertices, indices, count)) in self.draws.iter().enumerate() {
            pass.set_vertex_buffer(0, vertices.slice(..));
            pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
            pass.draw_indexed(0..*count, 0, k as u32..k as u32 + 1);
        }
    }
}

impl EmissionFrame {
    /// Records the emission target `view`, cleared to no emission first, against `depth`.
    pub fn record(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        view: &wgpu::TextureView,
        depth: &wgpu::TextureView,
    ) {
        let color = wgpu::RenderPassColorAttachment {
            view,
            resolve_target: None,
            depth_slice: None,
            ops: wgpu::Operations {
                load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                store: wgpu::StoreOp::Store,
            },
        };
        match self {
            EmissionFrame::Threshold { pipe, bind } => {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("scene3d.emission threshold"),
                    color_attachments: &[Some(color)],
                    ..Default::default()
                });
                pass.uses(pipe);
                pass.set_bind_group(0, bind, &[]);
                pass.draw(0..3, 0..1);
            }
            EmissionFrame::Draws {
                pipe,
                binds,
                draws,
                shown,
            } => {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("scene3d.emission"),
                    color_attachments: &[Some(color)],
                    depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                        view: depth,
                        depth_ops: None,
                        stencil_ops: None,
                    }),
                    ..Default::default()
                });
                pass.uses(pipe);
                for (i, b) in binds.iter().enumerate() {
                    pass.set_bind_group(i as u32, b, &[]);
                }
                pass.set_bind_group(2, shown, &[]);
                for (vertices, indices, count, instances, len, maps) in draws {
                    pass.set_bind_group(3, maps, &[]);
                    pass.set_vertex_buffer(0, vertices.slice(..));
                    pass.set_vertex_buffer(1, instances.slice(..));
                    pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                    pass.draw_indexed(0..*count, 0, 0..*len);
                }
            }
        }
    }
}
