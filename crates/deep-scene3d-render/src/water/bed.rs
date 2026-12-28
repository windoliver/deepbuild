use deep_gpu::counted::{CountedView as _, Wgpu};
use deep_gpu::degradations::Pipelined as _;

use super::Resolve;
use crate::{LINEAR, WATER_PASS};

const DEPTHS: wgpu::TextureFormat = wgpu::TextureFormat::Rg32Float;

pub(super) struct Bed {
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    targets: Option<([u32; 2], [wgpu::TextureView; 2])>,
    source: Option<([wgpu::TextureView; 2], wgpu::Buffer, wgpu::BindGroup)>,
}

impl Bed {
    pub(super) fn new(
        d: &Wgpu,
        module: &wgpu::ShaderModule,
        samples_layout: &wgpu::BindGroupLayout,
    ) -> Self {
        let entry = |binding, ty| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty,
            count: None,
        };
        let texture = |sample_type| wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        };
        let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(WATER_PASS),
            entries: &[
                entry(
                    0,
                    wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                ),
                entry(15, texture(wgpu::TextureSampleType::Depth)),
                entry(
                    16,
                    texture(wgpu::TextureSampleType::Float { filterable: false }),
                ),
            ],
        });
        let pipeline = d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(WATER_PASS),
            layout: Some(&d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(WATER_PASS),
                bind_group_layouts: &[Some(&layout), Some(samples_layout)],
                immediate_size: 0,
            })),
            vertex: wgpu::VertexState {
                module,
                entry_point: Some("full_vs"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(wgpu::FragmentState {
                module,
                entry_point: Some("bed_fs"),
                compilation_options: Default::default(),
                targets: &[Some(LINEAR.into()), Some(DEPTHS.into())],
            }),
            multiview_mask: None,
            cache: None,
        });
        Self {
            pipeline,
            layout,
            targets: None,
            source: None,
        }
    }

    pub(super) fn free_targets(&mut self) {
        (self.targets, self.source) = (None, None);
    }

    pub(super) fn targets(&mut self, d: &Wgpu, size: [u32; 2]) -> [wgpu::TextureView; 2] {
        if let Some((held, views)) = &self.targets {
            if *held == size {
                return views.clone();
            }
        }
        let made = |label, format| {
            let usage =
                wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT;
            crate::texture2d(d, label, size, format, usage).counted_view(&Default::default())
        };
        let views = [
            made("scene3d.water bed", LINEAR),
            made("scene3d.water bed depth", DEPTHS),
        ];
        self.targets = Some((size, views.clone()));
        views
    }

    pub(super) fn read(
        &mut self,
        d: &Wgpu,
        uniform: &wgpu::Buffer,
        frame: [&wgpu::TextureView; 2],
    ) {
        if let Some((views, held, _)) = &self.source {
            if views.iter().eq(frame) && held == uniform {
                return;
            }
        }
        let entry = |binding, resource| wgpu::BindGroupEntry { binding, resource };
        let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(WATER_PASS),
            layout: &self.layout,
            entries: &[
                entry(0, uniform.as_entire_binding()),
                entry(15, wgpu::BindingResource::TextureView(frame[0])),
                entry(16, wgpu::BindingResource::TextureView(frame[1])),
            ],
        });
        self.source = Some((frame.map(Clone::clone), uniform.clone(), bind));
    }

    pub(super) fn linear(&self) -> Option<wgpu::TextureView> {
        self.source.as_ref().map(|(views, ..)| views[1].clone())
    }

    pub(super) fn job(
        &self,
        samples: &wgpu::BindGroup,
        within: Option<[u32; 4]>,
    ) -> Option<Resolve> {
        let (size, views) = self.targets.clone()?;
        let [x, y, w, h] = within.unwrap_or([0, 0, size[0], size[1]]);
        let source = self.source.as_ref()?.2.clone();
        let (pipeline, samples) = (self.pipeline.clone(), samples.clone());
        Some(Box::new(move |encoder, timestamps| {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(WATER_PASS),
                color_attachments: &views.each_ref().map(|view| {
                    Some(wgpu::RenderPassColorAttachment {
                        view,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Clear(Default::default()),
                            store: wgpu::StoreOp::Store,
                        },
                    })
                }),
                timestamp_writes: timestamps,
                ..Default::default()
            });
            pass.set_scissor_rect(x, y, w, h);
            pass.uses(&pipeline);
            pass.set_bind_group(0, &source, &[]);
            pass.set_bind_group(1, &samples, &[]);
            pass.draw(0..3, 0..1);
        }))
    }
}
