// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::collections::HashMap;
use std::sync::Arc;

use deep_gpu::counted::{CountedView as _, Wgpu};
use wgpu::util::DeviceExt;

use super::chrome_layers::{
    operator, planted, BackdropScale, Chrome, ChromeEffect, ChromeInput, ChromeLayer,
    ChromeOperator, Planted,
};
use super::geometry::{Bounds, Corners, Pixels};
use super::scene::{merge, Paint, Primitive};

const RUN_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;

const IDENTITY: [f32; 16] = [
    1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1.,
];

pub(super) fn spread<'a>(
    scene: &[Primitive],
    damage: Option<&'a [Bounds<Pixels>]>,
) -> Option<std::borrow::Cow<'a, [Bounds<Pixels>]>> {
    let damage = damage?;
    let reads: Vec<Bounds<Pixels>> = scene
        .iter()
        .filter(|p| match &p.paint {
            Paint::Chrome(Chrome::Backdrop(..)) => true,
            Paint::Chrome(Chrome::Effect(effect)) => effect.backdrop.is_some(),
            _ => false,
        })
        .map(Primitive::visible)
        .filter(|r| !r.is_empty())
        .collect();
    if reads.is_empty() {
        return Some(std::borrow::Cow::Borrowed(damage));
    }
    let mut rects = damage.to_vec();
    loop {
        let grown: Vec<Bounds<Pixels>> = reads
            .iter()
            .filter(|r| rects.iter().any(|d| d.intersects(r)) && !rects.iter().any(|d| d.covers(r)))
            .copied()
            .collect();
        if grown.is_empty() {
            return Some(std::borrow::Cow::Owned(rects));
        }
        rects.extend(grown);
        rects = merge(rects);
    }
}

struct Compiled {
    pipeline: wgpu::RenderPipeline,
    frame_layout: wgpu::BindGroupLayout,
    input_layout: wgpu::BindGroupLayout,
}

type Built = (usize, Option<Arc<Compiled>>);

struct Open {
    layer: ChromeLayer,
    bounds: Bounds<Pixels>,
    drawn: [u32; 4],
}

pub(super) struct Frame {
    targets: Vec<(wgpu::Texture, wgpu::TextureView)>,
    open: Vec<Open>,
    skipping: usize,
    captures: HashMap<u64, wgpu::Texture>,
    size: [u32; 2],
    scale: f32,
}

impl Frame {
    pub(super) fn new(target: &wgpu::TextureView, size: [u32; 2], scale: f32) -> Frame {
        Frame {
            targets: vec![(target.texture().clone(), target.clone())],
            open: Vec::new(),
            skipping: 0,
            captures: HashMap::new(),
            size,
            scale,
        }
    }

    pub(super) fn target(&self) -> &wgpu::TextureView {
        &self.targets[self.targets.len() - 1].1
    }

    pub(super) fn drawing(&self) -> bool {
        self.skipping == 0
    }

    fn top(&self) -> &wgpu::Texture {
        &self.targets[self.targets.len() - 1].0
    }

    fn device(&self, b: &Bounds<Pixels>) -> [f32; 4] {
        [b.origin.x.0, b.origin.y.0, b.size.width.0, b.size.height.0].map(|v| v * self.scale)
    }

    fn drawn(&self, p: &Primitive) -> Option<[u32; 4]> {
        let [x, y, w, h] = self.device(&p.visible());
        let left = x.floor().max(0.);
        let top = y.floor().max(0.);
        let right = (x + w).ceil().min(self.size[0] as f32);
        let bottom = (y + h).ceil().min(self.size[1] as f32);
        (right > left && bottom > top)
            .then(|| [left, top, right - left, bottom - top].map(|v| v as u32))
    }
}

fn overlap(a: [u32; 4], b: [u32; 4]) -> Option<[u32; 4]> {
    let left = a[0].max(b[0]);
    let top = a[1].max(b[1]);
    let right = (a[0] + a[2]).min(b[0] + b[2]);
    let bottom = (a[1] + a[3]).min(b[1] + b[3]);
    (right > left && bottom > top).then_some([left, top, right - left, bottom - top])
}

fn corners(r: &Corners<Pixels>, scale: f32) -> [f32; 4] {
    [r.top_left, r.top_right, r.bottom_right, r.bottom_left].map(|v| v.0 * scale)
}

fn bytes(values: impl IntoIterator<Item = f32>) -> Vec<u8> {
    values.into_iter().flat_map(f32::to_le_bytes).collect()
}

pub(super) struct Passes {
    device: Wgpu,
    format: wgpu::TextureFormat,
    composite: wgpu::RenderPipeline,
    composite_straight: wgpu::RenderPipeline,
    composite_layout: wgpu::BindGroupLayout,
    downsample: wgpu::RenderPipeline,
    downsample_layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
    layers: Vec<wgpu::Texture>,
    compiled: HashMap<(String, usize), Built>,
}

fn entry(binding: u32, ty: wgpu::BindingType) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
        ty,
        count: None,
    }
}

fn uniform() -> wgpu::BindingType {
    wgpu::BindingType::Buffer {
        ty: wgpu::BufferBindingType::Uniform,
        has_dynamic_offset: false,
        min_binding_size: None,
    }
}

fn texture(filterable: bool) -> wgpu::BindingType {
    wgpu::BindingType::Texture {
        sample_type: wgpu::TextureSampleType::Float { filterable },
        view_dimension: wgpu::TextureViewDimension::D2,
        multisampled: false,
    }
}

fn sampler() -> wgpu::BindingType {
    wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering)
}

impl Passes {
    pub(super) fn new(device: &Wgpu, format: wgpu::TextureFormat) -> Passes {
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("deep-shell chrome"),
            source: wgpu::ShaderSource::Wgsl(include_str!("chrome.wgsl").into()),
        });
        let composite_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("deep-shell chrome composite"),
            entries: &[
                entry(0, uniform()),
                entry(1, texture(true)),
                entry(2, sampler()),
            ],
        });
        let downsample_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("deep-shell chrome downsample"),
            entries: &[entry(0, uniform()), entry(1, texture(false))],
        });
        let pipeline = |label, layout: &wgpu::BindGroupLayout, vs, fs, blend, topology| {
            let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(label),
                bind_group_layouts: &[Some(layout)],
                immediate_size: 0,
            });
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&layout),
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
                        format,
                        blend,
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                primitive: wgpu::PrimitiveState {
                    topology,
                    ..Default::default()
                },
                depth_stencil: None,
                multisample: wgpu::MultisampleState::default(),
                multiview_mask: None,
                cache: None,
            })
        };
        let strip = wgpu::PrimitiveTopology::TriangleStrip;
        let straight = wgpu::BlendState {
            color: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::SrcAlpha,
                dst_factor: wgpu::BlendFactor::OneMinusSrcAlpha,
                operation: wgpu::BlendOperation::Add,
            },
            alpha: wgpu::BlendComponent::OVER,
        };
        Passes {
            device: device.clone(),
            format,
            composite: pipeline(
                "deep-shell chrome composite",
                &composite_layout,
                "composite_vs",
                "composite_fs",
                Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                strip,
            ),
            composite_straight: pipeline(
                "deep-shell chrome composite straight",
                &composite_layout,
                "composite_vs",
                "composite_fs",
                Some(straight),
                strip,
            ),
            downsample: pipeline(
                "deep-shell chrome downsample",
                &downsample_layout,
                "fullscreen_vs",
                "downsample_fs",
                None,
                wgpu::PrimitiveTopology::TriangleList,
            ),
            composite_layout,
            downsample_layout,
            sampler: device.create_sampler(&wgpu::SamplerDescriptor {
                label: Some("deep-shell chrome"),
                address_mode_u: wgpu::AddressMode::ClampToEdge,
                address_mode_v: wgpu::AddressMode::ClampToEdge,
                mag_filter: wgpu::FilterMode::Linear,
                min_filter: wgpu::FilterMode::Linear,
                ..Default::default()
            }),
            layers: Vec::new(),
            compiled: HashMap::new(),
        }
    }

    pub(super) fn step(
        &mut self,
        encoder: &mut wgpu::CommandEncoder,
        frame: &mut Frame,
        p: &Primitive,
        scissor: [u32; 4],
    ) {
        let Paint::Chrome(chrome) = &p.paint else {
            return;
        };
        if frame.skipping > 0 {
            match chrome {
                Chrome::LayerStart(_) => frame.skipping += 1,
                Chrome::LayerEnd => frame.skipping -= 1,
                _ => {}
            }
            return;
        }
        let drawn = frame.drawn(p).filter(|d| overlap(*d, scissor).is_some());
        match (chrome, drawn) {
            (Chrome::LayerStart(_), None) => frame.skipping = 1,
            (Chrome::LayerStart(layer), Some(drawn)) => {
                let target = self.layer_target(frame.targets.len() - 1, frame.size);
                let view = target.counted_view(&Default::default());
                encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("deep-shell chrome layer"),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &view,
                        depth_slice: None,
                        resolve_target: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    depth_stencil_attachment: None,
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                frame.targets.push((target, view));
                frame.open.push(Open {
                    layer: *layer,
                    bounds: p.bounds,
                    drawn,
                });
            }
            (Chrome::LayerEnd, _) => self.close_layer(encoder, frame, scissor),
            (Chrome::Backdrop(scale, key), Some(drawn)) => {
                let copy = self.copy_backdrop(encoder, frame.top(), drawn, *scale);
                frame.captures.insert(*key, copy);
            }
            (Chrome::Effect(effect), Some(drawn)) => {
                self.run_effect(encoder, frame, effect, p.bounds, drawn, scissor)
            }
            _ => {}
        }
    }

    pub(super) fn finish(
        &mut self,
        encoder: &mut wgpu::CommandEncoder,
        frame: &mut Frame,
        scissor: [u32; 4],
    ) {
        while !frame.open.is_empty() {
            self.close_layer(encoder, frame, scissor);
        }
        frame.skipping = 0;
        frame.captures.clear();
    }

    fn close_layer(
        &mut self,
        encoder: &mut wgpu::CommandEncoder,
        frame: &mut Frame,
        scissor: [u32; 4],
    ) {
        let Some(open) = frame.open.pop() else {
            return;
        };
        let Some((_, source)) = frame.targets.pop() else {
            return;
        };
        let bounds = frame.device(&open.bounds);
        let radii = corners(&open.layer.radii, frame.scale);
        let edge = open.layer.edge.0 * frame.scale;
        self.composite(
            encoder,
            frame,
            scissor,
            &source,
            [bounds, radii],
            open.drawn,
            [open.layer.opacity, edge, 1.],
            [0., 0.],
        );
    }

    fn layer_target(&mut self, index: usize, size: [u32; 2]) -> wgpu::Texture {
        let fits = self
            .layers
            .get(index)
            .is_some_and(|t| t.width() == size[0].max(1) && t.height() == size[1].max(1));
        if !fits {
            let texture = self.texture(
                "deep-shell chrome layer",
                size,
                self.format,
                wgpu::TextureUsages::RENDER_ATTACHMENT
                    | wgpu::TextureUsages::TEXTURE_BINDING
                    | wgpu::TextureUsages::COPY_SRC,
            );
            if index < self.layers.len() {
                self.layers[index] = texture;
            } else {
                self.layers.push(texture);
            }
        }
        self.layers[index].clone()
    }

    fn texture(
        &self,
        label: &str,
        size: [u32; 2],
        format: wgpu::TextureFormat,
        usage: wgpu::TextureUsages,
    ) -> wgpu::Texture {
        self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some(label),
            size: wgpu::Extent3d {
                width: size[0].max(1),
                height: size[1].max(1),
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage,
            view_formats: &[],
        })
    }

    fn copy_backdrop(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        source: &wgpu::Texture,
        drawn: [u32; 4],
        scale: BackdropScale,
    ) -> wgpu::Texture {
        let usage = wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::COPY_DST
            | wgpu::TextureUsages::RENDER_ATTACHMENT;
        let full = self.texture(
            "deep-shell chrome backdrop",
            [drawn[2], drawn[3]],
            self.format,
            usage,
        );
        encoder.copy_texture_to_texture(
            wgpu::TexelCopyTextureInfo {
                texture: source,
                mip_level: 0,
                origin: wgpu::Origin3d {
                    x: drawn[0],
                    y: drawn[1],
                    z: 0,
                },
                aspect: wgpu::TextureAspect::All,
            },
            full.as_image_copy(),
            wgpu::Extent3d {
                width: drawn[2],
                height: drawn[3],
                depth_or_array_layers: 1,
            },
        );
        if scale == BackdropScale::Full {
            return full;
        }
        let size = scaled(drawn, scale.factor());
        let out = self.texture("deep-shell chrome backdrop", size, self.format, usage);
        let step = (1. / scale.factor()) as u32;
        let uniform = self
            .device
            .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("deep-shell chrome downsample"),
                contents: &[step, 0, 0, 0]
                    .into_iter()
                    .flat_map(u32::to_le_bytes)
                    .collect::<Vec<u8>>(),
                usage: wgpu::BufferUsages::UNIFORM,
            });
        let group = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("deep-shell chrome downsample"),
            layout: &self.downsample_layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: uniform.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(
                        &full.counted_view(&Default::default()),
                    ),
                },
            ],
        });
        let view = out.counted_view(&Default::default());
        let mut pass = clearing_pass(encoder, &view, "deep-shell chrome downsample");
        pass.set_pipeline(&self.downsample);
        pass.set_bind_group(0, &group, &[]);
        pass.draw(0..3, 0..1);
        drop(pass);
        out
    }

    fn run_effect(
        &mut self,
        encoder: &mut wgpu::CommandEncoder,
        frame: &mut Frame,
        effect: &ChromeEffect,
        bounds: Bounds<Pixels>,
        drawn: [u32; 4],
        scissor: [u32; 4],
    ) {
        let Some(op) = operator(&effect.operator) else {
            return;
        };
        let factor = effect.backdrop.map_or(1., BackdropScale::factor);
        let size = scaled(drawn, factor);
        let captured = effect
            .captured
            .and_then(|key| frame.captures.remove(&key))
            .filter(|t| t.width() == size[0] && t.height() == size[1]);
        let backdrop = effect.backdrop.map(|scale| {
            captured.unwrap_or_else(|| self.copy_backdrop(encoder, frame.top(), drawn, scale))
        });
        let frame_bytes = bytes(
            IDENTITY
                .into_iter()
                .chain(IDENTITY)
                .chain([0.; 4])
                .chain([
                    size[0] as f32,
                    size[1] as f32,
                    1. / size[0] as f32,
                    1. / size[1] as f32,
                ])
                .chain([0.; 4]),
        )
        .into_iter()
        .chain([0u8; 16])
        .collect::<Vec<u8>>();
        let mut outputs: Vec<wgpu::Texture> = Vec::new();
        for run in (op.plan)(&effect.params) {
            let Some(compiled) =
                self.compiled(&effect.operator, &op, run.graph, run.textures.len())
            else {
                return;
            };
            let mut views = Vec::with_capacity(run.textures.len());
            for input in &run.textures {
                let texture = match input {
                    ChromeInput::Backdrop => backdrop.as_ref(),
                    ChromeInput::Run(index) => outputs.get(*index),
                };
                let Some(texture) = texture else {
                    return;
                };
                views.push(texture.counted_view(&Default::default()));
            }
            let mut inputs = run.inputs;
            inputs.resize(inputs.len().max(16).next_multiple_of(16), 0);
            let buffer = |contents: &[u8]| {
                self.device
                    .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                        label: Some("deep-shell chrome operator"),
                        contents,
                        usage: wgpu::BufferUsages::UNIFORM,
                    })
            };
            let (frame_buffer, input_buffer) = (buffer(&frame_bytes), buffer(&inputs));
            let frame_group = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("deep-shell chrome operator frame"),
                layout: &compiled.frame_layout,
                entries: &[wgpu::BindGroupEntry {
                    binding: 0,
                    resource: frame_buffer.as_entire_binding(),
                }],
            });
            let mut entries = vec![
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: input_buffer.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(&self.sampler),
                },
            ];
            entries.extend(
                views
                    .iter()
                    .zip(2..)
                    .map(|(view, binding)| wgpu::BindGroupEntry {
                        binding,
                        resource: wgpu::BindingResource::TextureView(view),
                    }),
            );
            let input_group = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("deep-shell chrome operator inputs"),
                layout: &compiled.input_layout,
                entries: &entries,
            });
            let output = self.texture(
                "deep-shell chrome operator",
                size,
                RUN_FORMAT,
                wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
            );
            let view = output.counted_view(&Default::default());
            let mut pass = clearing_pass(encoder, &view, "deep-shell chrome operator");
            pass.set_pipeline(&compiled.pipeline);
            pass.set_bind_group(0, &frame_group, &[]);
            pass.set_bind_group(1, &input_group, &[]);
            pass.draw(0..3, 0..1);
            drop(pass);
            outputs.push(output);
        }
        let Some(source) = outputs.pop().or(backdrop) else {
            return;
        };
        let texel = effect.backdrop.is_none_or(|b| b == BackdropScale::Full);
        let bounds = frame.device(&bounds);
        self.composite(
            encoder,
            frame,
            scissor,
            &source.counted_view(&Default::default()),
            [bounds, corners(&effect.radii, frame.scale)],
            drawn,
            [1., effect.edge.0 * frame.scale, f32::from(u8::from(texel))],
            [drawn[0] as f32, drawn[1] as f32],
        );
    }

    #[allow(clippy::too_many_arguments)]
    fn composite(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        frame: &Frame,
        scissor: [u32; 4],
        source: &wgpu::TextureView,
        [bounds, radii]: [[f32; 4]; 2],
        drawn: [u32; 4],
        [opacity, edge, texel]: [f32; 3],
        origin: [f32; 2],
    ) {
        let Some(clip) = overlap(drawn, scissor) else {
            return;
        };
        let uniform = bytes(
            bounds
                .into_iter()
                .chain(drawn.map(|v| v as f32))
                .chain(radii)
                .chain([frame.size[0] as f32, frame.size[1] as f32])
                .chain(origin)
                .chain([opacity, edge, texel, 0.]),
        );
        let uniform = self
            .device
            .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("deep-shell chrome composite"),
                contents: &uniform,
                usage: wgpu::BufferUsages::UNIFORM,
            });
        let group = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("deep-shell chrome composite"),
            layout: &self.composite_layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: uniform.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(source),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::Sampler(&self.sampler),
                },
            ],
        });
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("deep-shell chrome composite"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: frame.target(),
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Load,
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        pass.set_pipeline(match planted() {
            Planted::StraightAlpha => &self.composite_straight,
            Planted::None => &self.composite,
        });
        pass.set_bind_group(0, &group, &[]);
        pass.set_scissor_rect(clip[0], clip[1], clip[2], clip[3]);
        pass.draw(0..4, 0..1);
    }

    fn compiled(
        &mut self,
        name: &str,
        op: &Arc<ChromeOperator>,
        graph: usize,
        textures: usize,
    ) -> Option<Arc<Compiled>> {
        let key = (name.to_string(), graph);
        let registered = Arc::as_ptr(op) as usize;
        if let Some((at, compiled)) = self.compiled.get(&key) {
            if *at == registered {
                return compiled.clone();
            }
        }
        let compiled = op
            .graphs
            .get(graph)
            .and_then(|g| self.compile(name, &g.label, &g.wgsl, textures))
            .map(Arc::new);
        self.compiled.insert(key, (registered, compiled.clone()));
        compiled
    }

    fn compile(&self, name: &str, label: &str, wgsl: &str, textures: usize) -> Option<Compiled> {
        let scope = self.device.push_error_scope(wgpu::ErrorFilter::Validation);
        let module = self
            .device
            .create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some(label),
                source: wgpu::ShaderSource::Wgsl(wgsl.into()),
            });
        let frame_layout = self
            .device
            .create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some("deep-shell chrome operator frame"),
                entries: &[entry(0, uniform())],
            });
        let mut entries = vec![entry(0, uniform()), entry(1, sampler())];
        entries.extend((0..textures as u32).map(|slot| entry(2 + slot, texture(true))));
        let input_layout = self
            .device
            .create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some("deep-shell chrome operator inputs"),
                entries: &entries,
            });
        let layout = self
            .device
            .create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(label),
                bind_group_layouts: &[Some(&frame_layout), Some(&input_layout)],
                immediate_size: 0,
            });
        let pipeline = self
            .device
            .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&layout),
                vertex: wgpu::VertexState {
                    module: &module,
                    entry_point: Some("vs"),
                    compilation_options: Default::default(),
                    buffers: &[],
                },
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some("fs"),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format: RUN_FORMAT,
                        blend: None,
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                primitive: Default::default(),
                depth_stencil: None,
                multisample: Default::default(),
                multiview_mask: None,
                cache: None,
            });
        if let Some(error) = pollster::block_on(scope.pop()) {
            eprintln!(
                "deep-shell: the chrome operator {name}'s graph {label} didn't build: {error}"
            );
            return None;
        }
        Some(Compiled {
            pipeline,
            frame_layout,
            input_layout,
        })
    }
}

fn scaled(drawn: [u32; 4], factor: f32) -> [u32; 2] {
    [drawn[2], drawn[3]].map(|v| ((v as f32 * factor).ceil() as u32).max(1))
}

fn clearing_pass<'e>(
    encoder: &'e mut wgpu::CommandEncoder,
    view: &wgpu::TextureView,
    label: &str,
) -> wgpu::RenderPass<'e> {
    encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some(label),
        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
            view,
            depth_slice: None,
            resolve_target: None,
            ops: wgpu::Operations {
                load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                store: wgpu::StoreOp::Store,
            },
        })],
        depth_stencil_attachment: None,
        timestamp_writes: None,
        occlusion_query_set: None,
        multiview_mask: None,
    })
}
