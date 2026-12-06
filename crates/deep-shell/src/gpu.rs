use std::sync::Arc;

use deep_text::PAGE;
use wgpu::util::DeviceExt;
use winit::window::Window;

use crate::layout::Rect;
use crate::paint::{self, Quad, Text};
use crate::shell::{Frame, Shell};

pub struct Gpu {
    device: wgpu::Device,
    queue: wgpu::Queue,
    surface: wgpu::Surface<'static>,
    config: wgpu::SurfaceConfiguration,
    retained: wgpu::Texture,
    pipeline: wgpu::RenderPipeline,
    bind_group: wgpu::BindGroup,
    screen: wgpu::Buffer,
    atlas: wgpu::Texture,
    atlas_generation: Option<u32>,
    atlas_written: u64,
    filled: bool,
    unshown: bool,
}

const QUAD_BYTES: u64 = std::mem::size_of::<Quad>() as u64;

fn retained(device: &wgpu::Device, config: &wgpu::SurfaceConfiguration) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some("deep-shell retained frame"),
        size: wgpu::Extent3d {
            width: config.width,
            height: config.height,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: config.format,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        view_formats: &[],
    })
}

impl Gpu {
    pub fn new(window: Arc<Window>, size: [u32; 2]) -> Result<Gpu, String> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_with_display_handle(
            Box::new(window.clone()),
        ));
        let surface = instance
            .create_surface(window)
            .map_err(|e| format!("no surface: {e}"))?;
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            compatible_surface: Some(&surface),
            ..Default::default()
        }))
        .map_err(|e| format!("no adapter: {e}"))?;
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            label: Some("deep-shell"),
            ..Default::default()
        }))
        .map_err(|e| format!("no device: {e}"))?;
        let caps = surface.get_capabilities(&adapter);
        let format = caps
            .formats
            .iter()
            .copied()
            .find(|f| !f.is_srgb())
            .unwrap_or(caps.formats[0]);
        if !caps.usages.contains(wgpu::TextureUsages::COPY_DST) {
            return Err("the surface can't be copied to".into());
        }
        let mut config = surface
            .get_default_config(&adapter, size[0].max(1), size[1].max(1))
            .ok_or("the surface has no configuration")?;
        config.format = format;
        config.usage = wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_DST;
        config.present_mode = wgpu::PresentMode::Fifo;
        config.desired_maximum_frame_latency = 2;
        surface.configure(&device, &config);
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("deep-shell"),
            source: wgpu::ShaderSource::Wgsl(include_str!("shell.wgsl").into()),
        });
        let atlas = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("deep-shell glyphs"),
            size: wgpu::Extent3d {
                width: PAGE,
                height: PAGE,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::R8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let screen = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("deep-shell screen"),
            size: 16,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor::default());
        let entry = |binding, ty| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
            ty,
            count: None,
        };
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("deep-shell"),
            entries: &[
                entry(
                    0,
                    wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                ),
                entry(
                    1,
                    wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                ),
                entry(
                    2,
                    wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                ),
            ],
        });
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("deep-shell"),
            layout: &layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: screen.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(
                        &atlas.create_view(&Default::default()),
                    ),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::Sampler(&sampler),
                },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("deep-shell"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("deep-shell quads"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("vs"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: QUAD_BYTES,
                    step_mode: wgpu::VertexStepMode::Instance,
                    attributes: &wgpu::vertex_attr_array![0 => Float32x4, 1 => Float32x4, 2 => Float32x4],
                })],
            },
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("fs"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleStrip,
                ..Default::default()
            },
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let retained = retained(&device, &config);
        Ok(Gpu {
            device,
            queue,
            surface,
            config,
            retained,
            pipeline,
            bind_group,
            screen,
            atlas,
            atlas_generation: None,
            atlas_written: 0,
            filled: false,
            unshown: false,
        })
    }

    pub fn resize(&mut self, size: [u32; 2]) {
        self.config.width = size[0].max(1);
        self.config.height = size[1].max(1);
        self.surface.configure(&self.device, &self.config);
        self.retained = retained(&self.device, &self.config);
        self.filled = false;
    }

    fn upload_atlas(&mut self, text: &Text) {
        let Some(page) = text.atlas().pages().first() else {
            return;
        };
        let write = |rect: deep_text::Rect| {
            self.queue.write_texture(
                wgpu::TexelCopyTextureInfo {
                    texture: &self.atlas,
                    mip_level: 0,
                    origin: wgpu::Origin3d {
                        x: rect.x,
                        y: rect.y,
                        z: 0,
                    },
                    aspect: wgpu::TextureAspect::All,
                },
                page.bytes(),
                wgpu::TexelCopyBufferLayout {
                    offset: u64::from(rect.y * PAGE + rect.x),
                    bytes_per_row: Some(PAGE),
                    rows_per_image: None,
                },
                wgpu::Extent3d {
                    width: rect.w,
                    height: rect.h,
                    depth_or_array_layers: 1,
                },
            );
        };
        if self.atlas_generation != Some(page.generation()) {
            write(deep_text::Rect {
                x: 0,
                y: 0,
                w: PAGE,
                h: PAGE,
            });
        } else {
            for rect in page.changed_since(self.atlas_written) {
                write(rect);
            }
        }
        self.atlas_generation = Some(page.generation());
        self.atlas_written = page.written();
    }

    pub fn draw(&mut self, shell: &Shell, frame: &Frame, text: &mut Text, scale: f32) {
        let bounds = Rect::new(0., 0., self.config.width as f32, self.config.height as f32);
        let mut quads: Vec<Quad> = Vec::new();
        let mut ranges = Vec::new();
        let whole = Rect::new(0., 0., bounds.w / scale, bounds.h / scale);
        let passes: Vec<_> = if self.filled {
            frame
                .passes
                .iter()
                .map(|p| (p.damage, p.layers.clone()))
                .collect()
        } else {
            vec![(whole, shell.layers())]
        };
        text.tick();
        for (damage, layers) in &passes {
            let start = quads.len() as u32;
            for layer in layers {
                paint::layer(shell, layer, text, scale, &mut quads);
            }
            let x = (damage.x * scale).floor();
            let y = (damage.y * scale).floor();
            let device = Rect::new(
                x,
                y,
                (damage.right() * scale).ceil() - x,
                (damage.bottom() * scale).ceil() - y,
            );
            if let Some(scissor) = device.clipped(&bounds) {
                ranges.push((scissor, start..quads.len() as u32));
            }
        }
        self.upload_atlas(text);
        self.queue.write_buffer(
            &self.screen,
            0,
            &[bounds.w, bounds.h, scale, 0.]
                .iter()
                .flat_map(|v| v.to_le_bytes())
                .collect::<Vec<u8>>(),
        );
        let bytes: Vec<u8> = quads
            .iter()
            .flatten()
            .flat_map(|v| v.to_le_bytes())
            .collect();
        let instances = self
            .device
            .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("deep-shell quads"),
                contents: if bytes.is_empty() {
                    &[0; QUAD_BYTES as usize]
                } else {
                    &bytes
                },
                usage: wgpu::BufferUsages::VERTEX,
            });
        let mut encoder = self.device.create_command_encoder(&Default::default());
        let view = self.retained.create_view(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("deep-shell damage"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: if self.filled {
                            wgpu::LoadOp::Load
                        } else {
                            wgpu::LoadOp::Clear(wgpu::Color::WHITE)
                        },
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.bind_group, &[]);
            pass.set_vertex_buffer(0, instances.slice(..));
            for (scissor, range) in ranges {
                pass.set_scissor_rect(
                    scissor.x as u32,
                    scissor.y as u32,
                    scissor.w as u32,
                    scissor.h as u32,
                );
                pass.draw(0..4, range);
            }
        }
        self.queue.submit([encoder.finish()]);
        self.filled = true;
        self.unshown = true;
    }

    pub fn unshown(&self) -> bool {
        self.unshown
    }

    pub fn show(&mut self) -> bool {
        let surface = match self.surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(t)
            | wgpu::CurrentSurfaceTexture::Suboptimal(t) => t,
            wgpu::CurrentSurfaceTexture::Outdated | wgpu::CurrentSurfaceTexture::Lost => {
                self.surface.configure(&self.device, &self.config);
                return false;
            }
            _ => return false,
        };
        let mut encoder = self.device.create_command_encoder(&Default::default());
        encoder.copy_texture_to_texture(
            self.retained.as_image_copy(),
            surface.texture.as_image_copy(),
            wgpu::Extent3d {
                width: self.config.width,
                height: self.config.height,
                depth_or_array_layers: 1,
            },
        );
        self.queue.submit([encoder.finish()]);
        self.queue.present(surface);
        self.unshown = false;
        true
    }
}
