use std::collections::BTreeSet;
use std::hash::{Hash, Hasher};

use deep_canvas_scene3d::scene::{Scene, Solid};
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use crate::module::Clocked;
use crate::{air, Job};

pub mod shade_probe;

pub use deep_canvas_scene3d::module::COLORED_PASS as PASS;

pub const PLANTED: [&str; 16] = [
    "colored_into_depth",
    "colored_no_depth",
    "colored_key_omits_color",
    "shadow_filter_in_color_pass",
    "shadow_filter_unclamped",
    "mix_prefilter_blended_each_frame",
    "area_light_as_point",
    "ambient_ignores_normal",
    "penumbra_four_fixed_taps",
    "area_light_skips_horizon_clip",
    "transmission_nearest_level",
    "transmission_coarsest_past_last",
    "coat_share_twice",
    "coat_base_undimmed",
    "ambient_dropped",
    "published_bare_lobes",
];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted(pub u32);

impl Planted {
    pub fn of(name: Option<&str>) -> Planted {
        Planted(
            PLANTED
                .iter()
                .position(|p| Some(*p) == name)
                .map_or(0, |k| 1 << k),
        )
    }

    pub fn has(self, name: &str) -> bool {
        PLANTED
            .iter()
            .position(|p| *p == name)
            .is_some_and(|k| self.0 & (1 << k) != 0)
    }

    pub fn shader_bits(self) -> u32 {
        [
            ("colored_no_depth", 1),
            ("shadow_filter_in_color_pass", 2),
            ("shadow_filter_unclamped", 4),
            ("ambient_ignores_normal", 8),
            ("area_light_as_point", 16),
            ("penumbra_four_fixed_taps", 64),
            ("area_light_skips_horizon_clip", 128),
            ("transmission_nearest_level", 256),
            ("transmission_coarsest_past_last", 512),
            ("coat_share_twice", 1024),
            ("coat_base_undimmed", 2048),
            ("ambient_dropped", 4096),
            ("published_bare_lobes", 8192),
        ]
        .iter()
        .filter(|(n, _)| self.has(n))
        .map(|(_, b)| b)
        .sum()
    }
}
pub const FORMAT: wgpu::TextureFormat = air::TINT_FORMAT;
const CLEAR: wgpu::Color = wgpu::Color {
    r: 1.0,
    g: 1.0,
    b: 1.0,
    a: 1.0,
};

pub const BLEND: wgpu::BlendState = wgpu::BlendState {
    color: wgpu::BlendComponent {
        src_factor: wgpu::BlendFactor::Zero,
        dst_factor: wgpu::BlendFactor::Src,
        operation: wgpu::BlendOperation::Add,
    },
    alpha: wgpu::BlendComponent {
        src_factor: wgpu::BlendFactor::One,
        dst_factor: wgpu::BlendFactor::One,
        operation: wgpu::BlendOperation::Min,
    },
};

impl crate::Renderer {
    pub(crate) fn colored_on(&mut self, device: &Device, scene: &Scene) -> bool {
        let on = scene.sun.is_some()
            && scene.cascaded()
            && (scene.layers.iter().flat_map(|l| &l.solids)).any(colors);
        if on
            && self.colored.ensure_pipeline(
                &device.device,
                &self.scene_module,
                &self.frame_layout,
                &self.maps.layout,
                self.planted.colored,
            )
        {
            self.compiled += 1;
            self.names.push(PASS);
        }
        on
    }
}

pub fn colors(s: &Solid) -> bool {
    s.cast_shadow && s.material.as_ref().is_some_and(|m| m.colored)
}

pub fn hash_color(s: &Solid, h: &mut impl Hasher) {
    let Some(m) = s.material.as_ref().filter(|m| m.colored) else {
        return;
    };
    let l = &m.lobes;
    for v in (m.base.iter()).chain([&l.transmission, &l.flake_weight, &s.alpha]) {
        v.to_bits().hash(h);
    }
    if let Some(maps) = &s.maps {
        maps.key.hash(h);
    }
}

pub struct Draw {
    pub vertices: wgpu::Buffer,
    pub indices: wgpu::Buffer,
    pub count: u32,
    pub instances: wgpu::Buffer,
    pub at: u32,
    pub pipeline: wgpu::RenderPipeline,
    pub group: wgpu::BindGroup,
}

pub struct Colored {
    pub layout: wgpu::BindGroupLayout,
    pub lobes: wgpu::BindGroup,
    pub pipeline: Option<wgpu::RenderPipeline>,
    pub texture: Option<(
        wgpu::Texture,
        wgpu::TextureView,
        Vec<wgpu::TextureView>,
        u32,
    )>,
    copied: Option<(wgpu::Texture, u64)>,
}

impl Colored {
    pub fn new(d: &deep_gpu::counted::Wgpu, lobe_buffer: &wgpu::Buffer) -> Colored {
        let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(PASS),
            entries: &[crate::buffer_entry(
                12,
                wgpu::ShaderStages::FRAGMENT,
                wgpu::BufferBindingType::Uniform,
            )],
        });
        let lobes = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(PASS),
            layout: &layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 12,
                resource: lobe_buffer.as_entire_binding(),
            }],
        });
        Colored {
            layout,
            lobes,
            pipeline: None,
            texture: None,
            copied: None,
        }
    }

    pub fn view(&self) -> Option<&wgpu::TextureView> {
        self.texture.as_ref().map(|t| &t.1)
    }

    pub fn ensure(&mut self, device: &Device, on: bool, side: u32, layers: u32) -> bool {
        if !on {
            self.copied = None;
            return self.texture.take().is_some();
        }
        let side = side.max(air::ATLAS[0]).max(air::ATLAS[1]);
        let held = |t: &(_, _, Vec<_>, u32)| t.3 == side && t.2.len() as u32 == layers;
        if self.texture.as_ref().is_some_and(held) {
            return false;
        }
        let t = device.device.create_texture(&wgpu::TextureDescriptor {
            label: Some(PASS),
            size: wgpu::Extent3d {
                width: side,
                height: side,
                depth_or_array_layers: layers,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: FORMAT,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT
                | wgpu::TextureUsages::TEXTURE_BINDING
                | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let array = t.counted_view(&wgpu::TextureViewDescriptor {
            dimension: Some(wgpu::TextureViewDimension::D2Array),
            ..Default::default()
        });
        let views = (0..layers)
            .map(|z| {
                t.counted_view(&wgpu::TextureViewDescriptor {
                    dimension: Some(wgpu::TextureViewDimension::D2),
                    base_array_layer: z,
                    array_layer_count: Some(1),
                    ..Default::default()
                })
            })
            .collect();
        self.texture = Some((t, array, views, side));
        self.copied = None;
        true
    }

    pub fn ensure_pipeline(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        module: &wgpu::ShaderModule,
        frame: &wgpu::BindGroupLayout,
        maps: &wgpu::BindGroupLayout,
        planted: Planted,
    ) -> bool {
        if self.pipeline.is_some() {
            return false;
        }
        let layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(PASS),
            bind_group_layouts: &[Some(frame), Some(&self.layout), None, Some(maps)],
            immediate_size: 0,
        });
        self.pipeline = Some(pipeline(d, &layout, module, "colored_fs", planted));
        true
    }

    pub fn copy_job(&mut self, from: Option<(&wgpu::Texture, u64)>) -> Option<Job> {
        let (texture, ..) = self.texture.as_ref()?;
        let (source, writes) = from?;
        if self
            .copied
            .as_ref()
            .is_some_and(|(t, w)| t == source && *w == writes)
        {
            return None;
        }
        self.copied = Some((source.clone(), writes));
        let (source, target) = (source.clone(), texture.clone());
        Some(Box::new(move |encoder: &mut wgpu::CommandEncoder| {
            encoder.copy_texture_to_texture(
                source.as_image_copy(),
                target.as_image_copy(),
                crate::extent(air::ATLAS),
            );
        }))
    }

    pub fn band_job(&self, from: &wgpu::Texture, rows: [u32; 2], width: u32) -> Option<Job> {
        let target = self.texture.as_ref()?.0.clone();
        let source = from.clone();
        Some(Box::new(move |encoder: &mut wgpu::CommandEncoder| {
            let origin = wgpu::Origin3d {
                x: 0,
                y: rows[0],
                z: 0,
            };
            encoder.copy_texture_to_texture(
                wgpu::TexelCopyTextureInfo {
                    origin,
                    ..source.as_image_copy()
                },
                wgpu::TexelCopyTextureInfo {
                    origin,
                    ..target.as_image_copy()
                },
                crate::extent([width, rows[1]]),
            );
        }))
    }

    pub(crate) fn job(
        &self,
        layer: usize,
        frame: wgpu::BindGroup,
        draws: Vec<Draw>,
    ) -> Option<Clocked> {
        let view = self.texture.as_ref()?.2.get(layer)?.clone();
        let lobes = self.lobes.clone();
        Some(Box::new(move |clock, encoder| {
            clock.timed(PASS, encoder, &mut |encoder, timestamp_writes| {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(PASS),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &view,
                        depth_slice: None,
                        resolve_target: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Clear(CLEAR),
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    timestamp_writes,
                    ..Default::default()
                });
                pass.set_bind_group(0, &frame, &[]);
                pass.set_bind_group(1, &lobes, &[]);
                for d in &draws {
                    pass.set_pipeline(&d.pipeline);
                    pass.set_bind_group(3, &d.group, &[]);
                    pass.set_vertex_buffer(0, d.vertices.slice(..));
                    pass.set_vertex_buffer(1, d.instances.slice(..));
                    pass.set_index_buffer(d.indices.slice(..), wgpu::IndexFormat::Uint32);
                    pass.draw_indexed(0..d.count, 0, d.at..d.at + 1);
                }
            });
        }))
    }
}

pub fn pipeline(
    d: &deep_gpu::counted::Wgpu,
    layout: &wgpu::PipelineLayout,
    module: &wgpu::ShaderModule,
    fs: &str,
    planted: Planted,
) -> wgpu::RenderPipeline {
    let constants = [("COLORED_PLANT", f64::from(planted.shader_bits()))];
    let options = wgpu::PipelineCompilationOptions {
        constants: &constants,
        ..Default::default()
    };
    d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(PASS),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module,
            entry_point: Some("colored_vs"),
            compilation_options: Default::default(),
            buffers: &crate::mesh_buffers(),
        },
        primitive: Default::default(),
        depth_stencil: None,
        multisample: Default::default(),
        fragment: Some(wgpu::FragmentState {
            module,
            entry_point: Some(fs),
            compilation_options: options,
            targets: &[Some(wgpu::ColorTargetState {
                format: FORMAT,
                blend: Some(BLEND),
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

impl crate::Renderer {
    pub(crate) fn colored_draws(&self, only: Option<&BTreeSet<String>>) -> Vec<Draw> {
        let mut draws = Vec::new();
        let Some(plain) = &self.colored.pipeline else {
            return draws;
        };
        for id in &self.order {
            let batch = &self.batches[id];
            let Some(buffer) = &batch.clear.buffer else {
                continue;
            };
            for (k, ((shape, maps), _)) in batch.clear_draws.iter().enumerate() {
                if !batch.clear_colored.get(k).copied().unwrap_or(false) {
                    continue;
                }
                let owner = batch.clear.owners.get(k);
                if only.is_some_and(|o| owner.is_none_or(|i| !o.contains(i))) {
                    continue;
                }
                let Some(mesh) = self.meshes.peek(shape) else {
                    continue;
                };
                let op = batch.clear_ops.get(k).copied().unwrap_or(0);
                let (pipeline, group) = match self.see_through_op(op, *maps) {
                    Some((m, g)) if m.colored.is_some() => (m.colored.clone(), g.clone()),
                    _ => (Some(plain.clone()), self.maps.by_index(*maps).clone()),
                };
                let Some(pipeline) = pipeline else { continue };
                draws.push(Draw {
                    vertices: mesh.vertices.clone(),
                    indices: mesh.indices.clone(),
                    count: mesh.count,
                    instances: buffer.clone(),
                    at: k as u32,
                    pipeline,
                    group,
                });
            }
        }
        draws
    }
}
